import smartcrop from "smartcrop";
import { MODULE_ID, getSetting, setSetting } from "./settings.js";

const ANALYSIS_SIZE = 256;
const ALPHA_THRESHOLD = 26;
const cache = new Map();
let overrides = null;

export function invalidateOverrides() {
    overrides = null;
}

function getOverride(src) {
    overrides ??= new Map(getSetting("framing").map((f) => [f.src, f]));
    return overrides.get(src);
}

export async function saveOverride(src, frame) {
    const list = getSetting("framing").filter((f) => f.src !== src);
    if (frame) list.push({ src, x: frame.x, y: frame.y, zoom: frame.zoom });
    await setSetting("framing", list);
}

function sourceOf(texture) {
    const source = texture?.baseTexture?.resource?.source;
    if (!source || source instanceof HTMLVideoElement) return null;
    return source;
}

function textureSize(texture) {
    const base = texture.baseTexture;
    return { W: base.realWidth || base.width, H: base.realHeight || base.height };
}

export function fallbackFrame(texture) {
    const { W, H } = textureSize(texture);
    const side = Math.min(W, H);
    const y = H > W ? (side / 2 + (H - side) * 0.1) / H : 0.5;
    return { x: 0.5, y, zoom: 1 };
}

export function clampFrame(frame, W, H) {
    const zoom = Math.max(1, frame.zoom);
    const side = Math.min(W, H) / zoom;
    const hx = side / 2 / W;
    const hy = side / 2 / H;
    return {
        x: Math.clamp(frame.x, hx, 1 - hx),
        y: Math.clamp(frame.y, hy, 1 - hy),
        zoom,
    };
}

export function getFrame(src, texture) {
    const { W, H } = textureSize(texture);
    const override = getOverride(src);
    if (override) return clampFrame(override, W, H);
    const cached = ensureAnalysis(src, texture);
    return cached instanceof Promise ? fallbackFrame(texture) : cached;
}

function ensureAnalysis(src, texture) {
    if (cache.has(src)) return cache.get(src);
    const { W, H } = textureSize(texture);
    const pending = analyse(texture)
        .catch(() => null)
        .then((frame) => {
            cache.set(src, frame ? clampFrame(frame, W, H) : fallbackFrame(texture));
            Hooks.callAll(`${MODULE_ID}.framed`, src);
        });
    cache.set(src, pending);
    return pending;
}

export async function autoFrame(src, texture) {
    await ensureAnalysis(src, texture);
    return cache.get(src);
}

export function hasOverride(src) {
    return !!getOverride(src);
}

async function analyse(texture) {
    const source = sourceOf(texture);
    if (!source) return null;
    const { W, H } = textureSize(texture);
    const k = Math.min(1, ANALYSIS_SIZE / Math.max(W, H));
    const cw = Math.max(1, Math.round(W * k));
    const ch = Math.max(1, Math.round(H * k));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, cw, ch);
    const data = ctx.getImageData(0, 0, cw, ch).data;
    const toFrame = ({ cx, cy, side }) => ({ x: cx / cw, y: cy / ch, zoom: Math.min(cw, ch) / side });

    const alpha = new Uint8Array(cw * ch);
    let transparent = 0;
    for (let i = 0; i < alpha.length; i++) {
        alpha[i] = data[i * 4 + 3] >= ALPHA_THRESHOLD ? 1 : 0;
        if (!alpha[i]) transparent++;
    }
    if (transparent === alpha.length) return null;
    if (transparent / alpha.length > 0.05) return toFrame(subjectCrop(alpha, cw, ch));

    const mask = backgroundMask(data, cw, ch);
    if (mask) return toFrame(subjectCrop(mask, cw, ch));

    const result = await smartcrop.crop(canvas, {
        width: 100,
        height: 100,
        minScale: 0.5,
        maxScale: 0.8,
        ruleOfThirds: false,
        prescale: false,
        boost: [{ x: 0, y: 0, width: cw, height: Math.round(ch * 0.6), weight: 0.5 }],
    });
    const crop = result.topCrop;
    return toFrame({ cx: crop.x + crop.width / 2, cy: crop.y + crop.height / 2, side: crop.width });
}

function backgroundMask(data, cw, ch) {
    const band = Math.max(1, Math.round(Math.min(cw, ch) * 0.04));
    const samples = [];
    for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
            if (x >= band && x < cw - band && y >= band && y < ch - band) continue;
            const i = (y * cw + x) * 4;
            samples.push([data[i], data[i + 1], data[i + 2]]);
        }
    }
    const mean = [0, 1, 2].map((c) => samples.reduce((s, p) => s + p[c], 0) / samples.length);
    const dist = (r, g, b) => Math.hypot(r - mean[0], g - mean[1], b - mean[2]);
    const spread = Math.sqrt(samples.reduce((s, p) => s + dist(...p) ** 2, 0) / samples.length);
    if (spread > 45) return null;
    const threshold = Math.max(40, spread * 2.5);
    const mask = new Uint8Array(cw * ch);
    let count = 0;
    for (let i = 0; i < mask.length; i++) {
        mask[i] = dist(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) > threshold ? 1 : 0;
        count += mask[i];
    }
    const fraction = count / mask.length;
    return fraction > 0.04 && fraction < 0.6 ? mask : null;
}

function trimmedBounds(counts, total) {
    const cut = total * 0.02;
    let lo = 0, hi = counts.length - 1, acc = 0;
    while (lo < hi && (acc += counts[lo]) < cut) lo++;
    acc = 0;
    while (hi > lo && (acc += counts[hi]) < cut) hi--;
    return [lo, hi + 1];
}

function subjectCrop(mask, cw, ch) {
    const cols = new Float64Array(cw);
    const rows = new Float64Array(ch);
    let total = 0;
    for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
            if (!mask[y * cw + x]) continue;
            cols[x]++;
            rows[y]++;
            total++;
        }
    }
    const [x0, x1] = trimmedBounds(cols, total);
    const [y0, y1] = trimmedBounds(rows, total);
    const w = x1 - x0;
    const h = y1 - y0;
    const aspect = w / h;
    const centroidX = (top, bottom) => {
        let sum = 0, n = 0;
        for (let y = top; y < bottom; y++) {
            for (let x = x0; x < x1; x++) {
                if (!mask[y * cw + x]) continue;
                sum += x;
                n++;
            }
        }
        return n ? sum / n : x0 + w / 2;
    };
    if (aspect >= 0.8 && aspect <= 1.25) return { cx: x0 + w / 2, cy: y0 + h / 2, side: Math.max(w, h) };
    if (aspect < 0.8) {
        const side = Math.min(w, h * 0.55);
        return { cx: centroidX(y0, Math.round(y0 + side)), cy: y0 + side * 0.45, side };
    }
    return { cx: centroidX(y0, Math.round(y0 + h * 0.4)), cy: y0 + h / 2, side: h };
}

export function frameMatrix(texture, frame, x, y, r) {
    const W = texture.width;
    const H = texture.height;
    const side = Math.min(W, H) / frame.zoom;
    const s = (2 * r) / side;
    return new PIXI.Matrix(s, 0, 0, s, x - r - (frame.x * W - side / 2) * s, y - r - (frame.y * H - side / 2) * s);
}
