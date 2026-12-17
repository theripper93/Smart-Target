import { MODULE_ID, getSetting, refreshTargets } from "./settings.js";
import { trackReticle } from "./reticleAnimation.js";

const BLACK = 0x000000;
const ROUND = { cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND };
const CARDINAL = [0, 0.5, 1, 1.5].map((a) => a * Math.PI);

function metrics({ w, h, ui, k = 1, t = 1 }) {
    const L = CONFIG.Canvas.targeting.size * 100 * ui * k;
    return { cx: w / 2, cy: h / 2, r: Math.min(w, h) / 2, L, W: 3 * ui * k * t, edge: ui };
}

function stroke(g, { color }, m, draw) {
    g.lineStyle({ ...ROUND, width: m.W + 2 * m.edge, color: BLACK });
    draw();
    g.lineStyle({ ...ROUND, width: m.W, color });
    draw();
    g.lineStyle(0);
}

function fill(g, { color }, m, draw) {
    g.beginFill(color).lineStyle({ ...ROUND, width: 2 * m.edge, color: BLACK });
    draw();
    g.endFill().lineStyle(0);
}

function dot(g, o, m) {
    fill(g, o, m, () => g.drawCircle(m.cx, m.cy, Math.max(m.W, 2.5 * o.ui)));
}

function ray(g, m, angle, from, to) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    g.moveTo(m.cx + c * from, m.cy + s * from).lineTo(m.cx + c * to, m.cy + s * to);
}

function polygonPoints(cx, cy, r, sides, offset) {
    return Array.from({ length: sides }, (_, i) => {
        const a = offset + (Math.PI * 2 * i) / sides;
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    }).flat();
}

function foundryArrows(g, { w, h, color, ui, scale = 1, t = 1 }) {
    const l = CONFIG.Canvas.targeting.size * 100 * ui * scale;
    g.beginFill(color)
        .lineStyle({ color: BLACK, width: 2 * ui * t, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.BEVEL })
        .drawPolygon([0, 0, -l, 0, 0, -l])
        .drawPolygon([w, 0, w + l, 0, w, -l])
        .drawPolygon([0, h, -l, h, 0, h + l])
        .drawPolygon([w, h, w + l, h, w, h + l])
        .endFill();
}

function crosshair(g, o) {
    const m = metrics(o);
    stroke(g, o, m, () => {
        g.drawCircle(m.cx, m.cy, m.r);
        for (const a of CARDINAL) ray(g, m, a, m.r - m.L * 0.5, m.r + m.L);
    });
}

function longCrosshair(g, o) {
    const m = metrics(o);
    stroke(g, o, m, () => {
        for (const a of CARDINAL) ray(g, m, a, m.r * 0.3, m.r + m.L);
    });
    dot(g, o, m);
}

function bullseye(g, o, center) {
    const m = metrics(o);
    stroke(g, o, m, () => {
        g.drawCircle(m.cx, m.cy, m.r);
        g.drawCircle(m.cx, m.cy, m.r * 0.55);
    });
    if (center) dot(g, o, m);
}

function scope(g, o) {
    const m = metrics(o);
    stroke(g, o, m, () => {
        g.drawCircle(m.cx, m.cy, m.r);
        for (const a of CARDINAL) ray(g, m, a, m.r * 0.35, m.r);
    });
}

function brackets(g, o) {
    const m = metrics(o);
    const { w, h } = o;
    const p = m.edge * 2;
    const l = m.L * 1.5;
    stroke(g, o, m, () => {
        for (const [x, y, sx, sy] of [[-p, -p, 1, 1], [w + p, -p, -1, 1], [-p, h + p, 1, -1], [w + p, h + p, -1, -1]]) {
            g.moveTo(x + sx * l, y).lineTo(x, y).lineTo(x, y + sy * l);
        }
    });
}

function chevrons(g, o) {
    const m = metrics(o);
    const a = m.L * 0.7;
    stroke(g, o, m, () => {
        for (const angle of CARDINAL) {
            const [nx, ny] = [Math.cos(angle), Math.sin(angle)];
            const tx = m.cx + nx * (m.r + m.W);
            const ty = m.cy + ny * (m.r + m.W);
            g.moveTo(tx + nx * a - ny * a, ty + ny * a + nx * a).lineTo(tx, ty).lineTo(tx + nx * a + ny * a, ty + ny * a - nx * a);
        }
    });
}

function dashedRing(g, o) {
    const m = metrics(o);
    const segments = 12;
    const arc = ((Math.PI * 2) / segments) * 0.55;
    stroke(g, o, m, () => {
        for (let i = 0; i < segments; i++) {
            const a = (Math.PI * 2 * i) / segments - arc / 2;
            g.moveTo(m.cx + m.r * Math.cos(a), m.cy + m.r * Math.sin(a)).arc(m.cx, m.cy, m.r, a, a + arc);
        }
    });
}

function diamond(g, o) {
    const m = metrics(o);
    stroke(g, o, m, () => g.drawPolygon(polygonPoints(m.cx, m.cy, m.r + m.L * 0.4, 4, -Math.PI / 2)));
    dot(g, o, m);
}

function triLock(g, o) {
    const m = metrics(o);
    stroke(g, o, m, () => g.drawCircle(m.cx, m.cy, m.r));
    const half = m.L * 0.55;
    fill(g, o, m, () => {
        for (const angle of [-90, 30, 150].map((d) => (d * Math.PI) / 180)) {
            const [c, s] = [Math.cos(angle), Math.sin(angle)];
            const tip = m.r + m.W / 2 + m.edge * 2;
            const base = tip + m.L;
            g.drawPolygon([
                m.cx + c * tip, m.cy + s * tip,
                m.cx + c * base - s * half, m.cy + s * base + c * half,
                m.cx + c * base + s * half, m.cy + s * base - c * half,
            ]);
        }
    });
}

function hexFrame(g, o) {
    const m = metrics(o);
    stroke(g, o, m, () => g.drawPolygon(polygonPoints(m.cx, m.cy, m.r * 1.1, 6, -Math.PI / 2)));
    dot(g, o, m);
}

function pointers(g, o) {
    const m = metrics(o);
    const { w, h, t = 1 } = o;
    const l = m.L * Math.sqrt(t);
    const half = l * 0.6;
    fill(g, o, m, () => {
        for (const [x, y, nx, ny] of [[w / 2, 0, 0, -1], [w, h / 2, 1, 0], [w / 2, h, 0, 1], [0, h / 2, -1, 0]]) {
            const bx = x + nx * l;
            const by = y + ny * l;
            g.drawPolygon([x, y, bx - ny * half, by + nx * half, bx + ny * half, by - nx * half]);
        }
    });
}

function cornerDots(g, o) {
    const m = metrics(o);
    const { w, h, t = 1 } = o;
    const r = m.L * 0.3 * Math.sqrt(t);
    const p = m.L * 0.35;
    fill(g, o, m, () => {
        for (const [x, y] of [[-p, -p], [w + p, -p], [-p, h + p], [w + p, h + p]]) g.drawCircle(x, y, r);
    });
}

export const RETICLES = {
    foundry: foundryArrows,
    pointers,
    cornerDots,
    crosshair1: crosshair,
    crosshair2: longCrosshair,
    bullseye1: (g, o) => bullseye(g, o, false),
    bullseye2: (g, o) => bullseye(g, o, true),
    better: scope,
    brackets,
    chevrons,
    dashedRing,
    diamond,
    triLock,
    hexFrame,
};

export function drawReticle(g, style, { w, h, color, scale = 1, thickness = 1, ui = 1, grid = 1 }) {
    const draw = RETICLES[style] ?? RETICLES.foundry;
    const t = thickness;
    if (draw === foundryArrows) {
        g.position.set(0, 0);
        return draw(g, { w, h, color, ui, scale, t });
    }
    const sw = w * scale;
    const sh = h * scale;
    g.position.set((w - sw) / 2, (h - sh) / 2);
    const k = Math.max(1, Math.sqrt(Math.min(sw, sh) / (100 * grid)));
    draw(g, { w: sw, h: sh, color, ui, k, t });
}

export function reticleColor(config, user, fallback) {
    if (config.colorMode === "custom") return Number(foundry.utils.Color.from(config.color));
    if (config.colorMode === "player") return Number(user.color);
    return fallback;
}

export class ReticleImage {
    static src = null;
    static texture = null;
    static loading = null;
    static failed = new Set();

    static get path() {
        return getSetting("reticleImage");
    }

    static available() {
        return !!this.path && !this.failed.has(this.path);
    }

    static getTexture() {
        const src = this.path;
        if (src !== this.src) this.release(src);
        if (this.texture?.baseTexture?.valid) return this.texture;
        if (this.texture) this.release(src);
        if (!this.loading) this.loading = this.load(src).catch(() => this.failed.add(src));
        return null;
    }

    static async load(src) {
        let texture = await foundry.canvas.loadTexture(src);
        const video = game.video.getVideoSource(texture);
        if (video) {
            texture = await game.video.cloneTexture(video);
            game.video.play(game.video.getVideoSource(texture), { volume: 0 });
        }
        if (src !== this.src) return this.destroyTexture(texture);
        this.loading = null;
        if (texture?.valid) this.texture = texture;
        else this.failed.add(src);
        refreshTargets();
        Hooks.callAll(`${MODULE_ID}.textureReady`);
    }

    static release(src) {
        this.destroyTexture(this.texture);
        this.texture = null;
        this.loading = null;
        this.src = src;
    }

    static destroyTexture(texture) {
        if (!texture) return;
        if (texture.baseTexture?.valid && game.video.getVideoSource(texture)) texture.baseTexture.destroy();
        texture.destroy();
    }

    static refresh() {
        const inUse = getSetting("reticle").style === "image" && this.available();
        if (!inUse) {
            for (const token of canvas.tokens?.placeables ?? []) {
                if (token.smartTargetImage && !token.smartTargetImage.destroyed) token.smartTargetImage.destroy();
                token.smartTargetImage = null;
            }
            this.release(null);
        }
        refreshTargets();
    }

    static place(sprite, texture, { w, h, scale }) {
        sprite.texture = texture;
        sprite.anchor.set(0.5);
        sprite.position.set(w / 2, h / 2);
        sprite.width = w * scale;
        sprite.height = h * scale;
        sprite.visible = true;
    }
}

function reticleGraphics(token) {
    let g = token.smartTargetReticle;
    if (!g || g.destroyed) g = token.smartTargetReticle = token.targetArrows.addChild(new PIXI.Graphics());
    return g;
}

export function drawTargetArrows(wrapped, ...args) {
    const config = getSetting("reticle");
    const style = config.style === "image" && !ReticleImage.available() ? "foundry" : config.style;
    const result = renderTargetArrows.call(this, wrapped, args[0] ?? {}, config, style);
    trackReticle(this, style, config.animate && this.targeted.has(game.user));
    return result;
}

function renderTargetArrows(wrapped, reticule, config, style) {
    const custom = this.smartTargetReticle;
    if (custom && !custom.destroyed) custom.clear();
    const sprite = this.smartTargetImage;
    if (sprite && !sprite.destroyed) sprite.visible = false;

    if (style === "foundry") {
        if (config.colorMode !== "disposition") reticule.color = reticleColor(config, game.user);
        reticule.size = (reticule.size ?? CONFIG.Canvas.targeting.size) * config.scale;
        reticule.border = { ...reticule.border, width: (reticule.border?.width ?? 2 * canvas.dimensions.uiScale) * config.thickness };
        return wrapped(reticule);
    }

    this.targetArrows.clear();
    if (!this.targeted.has(game.user)) return;

    if (style === "image") {
        const texture = ReticleImage.getTexture();
        if (!texture) return;
        let image = this.smartTargetImage;
        if (!image || image.destroyed) image = this.smartTargetImage = this.targetArrows.addChild(new PIXI.Sprite());
        return ReticleImage.place(image, texture, { w: this.w, h: this.h, scale: config.scale });
    }

    drawReticle(reticleGraphics(this), style, {
        w: this.w,
        h: this.h,
        color: reticleColor(config, game.user, this._getBorderColor()),
        scale: config.scale,
        thickness: config.thickness,
        ui: canvas.dimensions.uiScale,
        grid: canvas.dimensions.size / 100,
    });
}
