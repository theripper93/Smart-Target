import { MODULE_ID, getSetting, refreshTargets } from "./settings.js";
import { getFrame, frameMatrix } from "./framing.js";

const POSITIONS = {
    topLeft: ["top", 0],
    topCenter: ["top", 0.5],
    topRight: ["top", 1],
    middleLeft: ["left", 0.5],
    middleRight: ["right", 0.5],
    bottomLeft: ["bottom", 0],
    bottomCenter: ["bottom", 0.5],
    bottomRight: ["bottom", 1],
};

export function shapePath(g, shape, x, y, r) {
    switch (shape) {
        case "roundedSquare":
            return g.drawRoundedRect(x - r, y - r, 2 * r, 2 * r, r * 0.4);
        case "hexagon": {
            const R = r * 1.08;
            const points = [];
            for (let i = 0; i < 6; i++) {
                const a = Math.PI / 3 * i - Math.PI / 2;
                points.push(x + R * Math.cos(a), y + R * Math.sin(a));
            }
            return g.drawPolygon(points);
        }
        case "diamond": {
            const R = r * 1.25;
            return g.drawPolygon([x, y - R, x + R, y, x, y + R, x - R, y]);
        }
        default:
            return g.drawCircle(x, y, r);
    }
}

export function layoutPips(count, { w, h, position, placement, r, step }) {
    const [side, align] = POSITIONS[position] ?? POSITIONS.topCenter;
    const horizontal = side === "top" || side === "bottom";
    const length = horizontal ? w : h;
    const span = (count - 1) * step;
    const start = r + align * (length - 2 * r - span);
    const outward = side === "top" || side === "left" ? -1 : 1;
    const edge = outward < 0 ? 0 : horizontal ? h : w;
    const normal = edge + outward * ({ inside: -r, edge: 0, outside: r }[placement] ?? 0);
    return Array.from({ length: count }, (_, i) => {
        const along = start + i * step;
        return horizontal ? { x: along, y: normal } : { x: normal, y: along };
    });
}

export function initials(name = "") {
    const words = name.trim().split(/\s+/).filter(Boolean);
    const letters = words.length > 1 ? [Array.from(words[0])[0], Array.from(words.at(-1))[0]] : Array.from(words[0] ?? "?").slice(0, 2);
    return letters.join("").toUpperCase();
}

function textColor(color) {
    const [r, g, b] = color.rgb;
    return 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? 0x111111 : 0xffffff;
}

const pending = new Set();

export function pipTexture(src) {
    if (!src) return null;
    const texture = foundry.canvas.getTexture(src);
    if (texture?.valid) return texture;
    if (!pending.has(src)) {
        pending.add(src);
        foundry.canvas
            .loadTexture(src)
            .then((t) => t && pending.delete(src))
            .catch(() => null)
            .finally(() => {
                refreshTargets();
                Hooks.callAll(`${MODULE_ID}.textureReady`, src);
            });
    }
    return null;
}

function fillShape(g, shape, x, y, r, color, alpha = 1) {
    if (r <= 0) return;
    g.beginFill(color, alpha);
    shapePath(g, shape, x, y, r);
    g.endFill();
}

function drawPip(g, { user, src }, { x, y }, r, ring, ui, config) {
    const color = foundry.utils.Color.from(user.color);
    const shape = config.shape;
    const outline = 1.25 * ui;
    g.lineStyle(0);
    fillShape(g, shape, x, y + r * 0.08, r + ui, 0x000000, 0.35);
    fillShape(g, shape, x, y, r, 0x0d0d0d);
    fillShape(g, shape, x, y, r - outline, color);

    if (config.mode === "portrait") {
        const inner = r - outline - ring;
        fillShape(g, shape, x, y, inner, 0x1c1c1c);
        const texture = pipTexture(src);
        if (texture && inner > 0) {
            g.beginTextureFill({ texture, matrix: frameMatrix(texture, getFrame(src, texture), x, y, inner) });
            shapePath(g, shape, x, y, inner);
            g.endFill();
        }
        if (ring > 0) {
            g.lineStyle({ width: 0.75 * ui, color: 0x000000, alpha: 0.6, alignment: 1 });
            shapePath(g, shape, x, y, inner);
            g.lineStyle(0);
        }
    } else if (config.mode === "initials") {
        const label = initials(user.name);
        const style = foundry.canvas.containers.PreciseText.getTextStyle({
            fontSize: r * (label.length > 1 ? 0.95 : 1.15),
            fontWeight: "bold",
            fill: textColor(color),
            strokeThickness: 0,
            dropShadow: false,
        });
        const text = g.addChild(new foundry.canvas.containers.PreciseText(label, style));
        text.anchor.set(0.5);
        text.position.set(x, y);
    }
}

export function drawPips(g, entries, { w, h, config, ui = 1 }) {
    for (const child of g.removeChildren()) child.destroy();
    g.clear();
    if (!entries.length) return;
    const r = config.size * ui;
    const points = layoutPips(entries.length, { w, h, position: config.position, placement: config.placement, r, step: r * 2 * config.spacing });
    entries.forEach((entry, i) => drawPip(g, entry, points[i], r, config.border * ui, ui, config));
}

const isDefault = (img) => !img || img === CONST.DEFAULT_TOKEN;

export function documentImage(actor, tokenData, source) {
    const art = (tokenData?.ring?.enabled && tokenData.ring.subject?.texture) || tokenData?.texture?.src;
    const [first, second] = source === "token" ? [art, actor?.img] : [actor?.img, art];
    if (!isDefault(first)) return first;
    return isDefault(second) ? null : second;
}

export function pipImage(user, target, source) {
    if (source !== "avatar") {
        const sourceId = user.getFlag(MODULE_ID, "sources")?.[target.id];
        const doc = sourceId ? target.document.parent?.tokens.get(sourceId) : null;
        const img = doc ? documentImage(doc.actor, doc, source) : user.character ? documentImage(user.character, user.character.prototypeToken, source) : null;
        if (img) return img;
    }
    return user.avatar || CONST.DEFAULT_TOKEN;
}

export function drawTargetPips() {
    const config = getSetting("pips");
    const others = Array.from(this.targeted).filter((u) => u !== game.user);
    const entries = others.map((user) => ({ user, src: config.mode === "portrait" ? pipImage(user, this, config.imageSource) : null }));
    drawPips(this.targetPips, entries, { w: this.w, h: this.h, config, ui: canvas.dimensions.uiScale });
}

let queued = {};
const flushSources = foundry.utils.debounce(() => {
    const update = queued;
    queued = {};
    if (!foundry.utils.isEmpty(update)) game.user.update(update);
}, 150);

export function onTargetToken(user, token, targeted) {
    if (user !== game.user) return;
    const config = getSetting("pips");
    if (config.mode !== "portrait" || config.imageSource === "avatar") return;
    const sources = game.user.getFlag(MODULE_ID, "sources") ?? {};
    const key = `flags.${MODULE_ID}.sources.${token.id}`;
    const controlled = targeted ? canvas.tokens.controlled.find((t) => t !== token) : null;
    if (controlled) {
        if (sources[token.id] === controlled.id) delete queued[key];
        else queued[key] = controlled.id;
    } else if (token.id in sources) queued[key] = _del;
    else delete queued[key];
    flushSources();
}

export function onUpdateUser(user, changes) {
    const sources = changes.flags?.[MODULE_ID]?.sources;
    if (!sources || user === game.user) return;
    for (const id of Object.keys(sources)) canvas.tokens?.get(id)?.renderFlags.set({ refreshTarget: true });
}
