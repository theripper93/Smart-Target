const SPIN = new Set(["dashedRing", "triLock", "hexFrame"]);
const INTRO = 300;
const PULSE = 1600;
const SPIN_PERIOD = 6000;

export const animationKind = (style) => (SPIN.has(style) ? "spin" : "pulse");

export function animateReticle(target, { w, h, kind, elapsed }) {
    const intro = 1 - (1 - Math.min(1, elapsed / INTRO)) ** 3;
    const idle = kind === "spin" ? 1 : 1 + 0.05 * (0.5 - 0.5 * Math.cos((elapsed / PULSE) * Math.PI * 2));
    target.pivot.set(w / 2, h / 2);
    target.position.set(w / 2, h / 2);
    target.alpha = intro;
    target.scale.set(idle * (1 + 0.6 * (1 - intro)));
    target.rotation = kind === "spin" ? (elapsed / SPIN_PERIOD) * Math.PI * 2 : 0;
}

export function resetReticle(target) {
    if (!target || target.destroyed) return;
    target.pivot.set(0, 0);
    target.position.set(0, 0);
    target.scale.set(1);
    target.rotation = 0;
    target.alpha = 1;
}

const active = new Map();

function tick() {
    const now = performance.now();
    for (const [token, entry] of active) {
        const target = token.targetArrows;
        if (token.destroyed || !target || target.destroyed) {
            active.delete(token);
            continue;
        }
        animateReticle(target, { w: token.w, h: token.h, kind: entry.kind, elapsed: now - entry.start });
    }
    if (!active.size) canvas.app.ticker.remove(tick);
}

export function trackReticle(token, style, enabled) {
    const entry = active.get(token);
    if (!enabled) {
        if (!entry) return;
        active.delete(token);
        return resetReticle(token.targetArrows);
    }
    const kind = animationKind(style);
    if (entry) {
        entry.kind = kind;
        return;
    }
    if (!active.size) canvas.app.ticker.add(tick);
    active.set(token, { start: performance.now(), kind });
    animateReticle(token.targetArrows, { w: token.w, h: token.h, kind, elapsed: 0 });
}

export function clearReticleAnimations() {
    for (const token of active.keys()) resetReticle(token.targetArrows);
    active.clear();
    canvas.app?.ticker.remove(tick);
}
