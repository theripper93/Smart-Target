import { MODULE_ID } from "../settings.js";
import { drawReticle, reticleColor, ReticleImage } from "../reticle.js";
import { drawPips, pipImage, pipTexture } from "../pips.js";
import { animateReticle, animationKind, resetReticle } from "../reticleAnimation.js";

const VIEW = 200;
const TOKEN = 100;
const SAMPLE_TARGET = { id: "", document: { parent: null } };
const SAMPLES = [
    ["Aria Vale", "#e0533d"],
    ["Bram Holt", "#3d8de0"],
    ["Cyra Moon", "#5cc26b"],
];

function sampleTargeters() {
    const users = game.users.filter((u) => u !== game.user).sort((a, b) => b.active - a.active).slice(0, 3);
    for (const [name, color] of SAMPLES.slice(users.length)) {
        users.push({ name, color: foundry.utils.Color.from(color), avatar: CONST.DEFAULT_TOKEN, character: null, getFlag: () => null });
    }
    return users;
}

function sampleTokenSrc() {
    const tokens = canvas.tokens?.placeables ?? [];
    const token = tokens.find((t) => !t.isOwner && t.document.texture.src) ?? tokens.find((t) => t.document.texture.src);
    return token?.document.texture.src ?? CONST.DEFAULT_TOKEN;
}

export class TargetPreview {
    constructor(view) {
        this.renderer = new PIXI.Renderer({ view, width: VIEW, height: VIEW, antialias: true, backgroundAlpha: 0, resolution: 2 * (window.devicePixelRatio || 1) });
        this.stage = new PIXI.Container();
        this.board = this.stage.addChild(new PIXI.Graphics());
        this.token = this.stage.addChild(new PIXI.Container());
        this.art = this.token.addChild(new PIXI.Sprite());
        this.reticleLayer = this.token.addChild(new PIXI.Container());
        this.reticle = this.reticleLayer.addChild(new PIXI.Graphics());
        this.image = this.reticleLayer.addChild(new PIXI.Sprite());
        this.pips = this.token.addChild(new PIXI.Graphics());
        this.targeters = sampleTargeters();
        this.tokenSrc = sampleTokenSrc();
        this.drawBoard();
        this.hooks = [`${MODULE_ID}.textureReady`, `${MODULE_ID}.framed`].map((hook) => [hook, Hooks.on(hook, () => this.onAssetReady?.())]);
    }

    drawBoard() {
        const g = this.board;
        const extent = TOKEN * 5;
        g.beginFill(0x2a2a2a).drawRect(-extent, -extent, extent * 2 + TOKEN, extent * 2 + TOKEN).endFill();
        g.lineStyle(1, 0x000000, 0.45);
        for (let p = -extent; p <= extent + TOKEN; p += TOKEN) {
            g.moveTo(p, -extent).lineTo(p, extent + TOKEN);
            g.moveTo(-extent, p).lineTo(extent + TOKEN, p);
        }
    }

    fit(padding) {
        const bounds = this.token.getLocalBounds();
        const c = TOKEN / 2;
        const half = Math.max(c + padding, c - bounds.left, bounds.right - c, c - bounds.top, bounds.bottom - c) + 4;
        const scale = VIEW / (half * 2);
        for (const layer of [this.board, this.token]) {
            layer.scale.set(scale);
            layer.position.set(VIEW / 2 - c * scale, VIEW / 2 - c * scale);
        }
    }

    entries(pips) {
        return this.targeters.map((user) => ({ user, src: pips.mode === "portrait" ? pipImage(user, SAMPLE_TARGET, pips.imageSource) : null }));
    }

    get portraits() {
        return this.targeters.map((user) => ({ name: user.name, src: pipImage(user, SAMPLE_TARGET, "token") }));
    }

    draw(state, { reticle = true, pips = true } = {}) {
        const art = pipTexture(this.tokenSrc);
        this.art.texture = art ?? PIXI.Texture.EMPTY;
        this.art.width = this.art.height = TOKEN;

        this.reticle.clear();
        this.image.visible = false;
        if (reticle && state.reticle) {
            const config = state.reticle;
            const style = config.style === "image" && !state.reticleImage ? "foundry" : config.style;
            if (style === "image") {
                const texture = pipTexture(state.reticleImage);
                if (texture) ReticleImage.place(this.image, texture, { w: TOKEN, h: TOKEN, scale: config.scale });
            } else {
                const color = reticleColor(config, game.user, CONFIG.Canvas.dispositionColors.HOSTILE);
                drawReticle(this.reticle, style, { w: TOKEN, h: TOKEN, color, scale: config.scale, thickness: config.thickness });
            }
        }
        drawPips(this.pips, pips && state.pips ? this.entries(state.pips) : [], { w: TOKEN, h: TOKEN, config: state.pips });
    }

    render(state) {
        this.state = state;
        this.draw(state);
        resetReticle(this.reticleLayer);
        this.fit(TOKEN / 2);
        const key = `${state.reticle.style}|${state.reticleImage}|${state.reticle.animate}`;
        if (key !== this.animationKey) {
            this.animationKey = key;
            this.animationStart = performance.now();
        }
        if (state.reticle.animate) {
            this.animate();
            this.startLoop();
        } else this.stopLoop();
        this.renderer.render(this.stage);
    }

    animate() {
        const elapsed = performance.now() - this.animationStart;
        animateReticle(this.reticleLayer, { w: TOKEN, h: TOKEN, kind: animationKind(this.state.reticle.style), elapsed });
    }

    startLoop() {
        if (this.frame) return;
        const step = () => {
            this.frame = requestAnimationFrame(step);
            this.animate();
            this.renderer.render(this.stage);
        };
        this.frame = requestAnimationFrame(step);
    }

    stopLoop() {
        cancelAnimationFrame(this.frame);
        this.frame = null;
    }

    thumbnail(state, options) {
        this.draw(state, options);
        resetReticle(this.reticleLayer);
        this.fit(TOKEN * 0.15);
        this.renderer.render(this.stage);
        const source = this.renderer.extract.canvas();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 120;
        canvas.getContext("2d").drawImage(source, 0, 0, 120, 120);
        return canvas.toDataURL("image/png");
    }

    destroy() {
        this.stopLoop();
        for (const [hook, id] of this.hooks) Hooks.off(hook, id);
        for (const child of this.pips.removeChildren()) child.destroy();
        this.stage.destroy({ children: true });
        this.renderer.destroy(false);
    }
}
