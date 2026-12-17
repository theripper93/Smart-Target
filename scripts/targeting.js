import { getSetting } from "./settings.js";

export const state = { altModifier: false };

const shiftActive = () => game.keyboard.isModifierActive(foundry.helpers.interaction.KeyboardManager.MODIFIER_KEYS.SHIFT);

function releaseOthers(shift) {
    const standard = getSetting("targeting").release === "standard";
    return shift ? !standard : standard;
}

function handleTargeting(token, shift) {
    token.setTarget(!token.isTargeted, { releaseOthers: releaseOthers(shift) });
}

export function clearTargets() {
    game.user.targets.forEach((t) => t.setTarget(false, { releaseOthers: true }));
}

export function tokenOnClickLeft(wrapped, ...args) {
    if (canvas.regions._placementContext) return wrapped(...args);
    const mode = getSetting("targeting").mode;
    const event = args[0];
    const target =
        (mode === "alt" && state.altModifier) ||
        (mode === "always" && ((!game.user.isGM && !this.isOwner) || (this.isOwner && state.altModifier)));
    if (!target) return wrapped(...args);
    handleTargeting(this, shiftActive());
    return event.stopPropagation();
}

export function canvasOnClickLeft(wrapped, ...args) {
    if (canvas.regions._placementContext || !state.altModifier || canvas.tokens.hover || !getSetting("regionTargeting")) return wrapped(...args);
    const point = args[0].interactionData.origin;
    let distance = Infinity;
    let closest = null;
    for (const region of canvas.regions.placeables) {
        const doc = region.document;
        if (!doc.isOwner) continue;
        if (!doc.testPoint({ ...point, elevation: doc.elevation?.bottom ?? 0 })) continue;
        const d = Math.hypot(doc.bounds.center.x - point.x, doc.bounds.center.y - point.y);
        if (d < distance) {
            distance = d;
            closest = doc;
        }
    }
    if (closest) {
        if (releaseOthers(shiftActive())) clearTargets();
        closest.tokens.forEach((token) => token.object?.setTarget(!token.object.isTargeted, { releaseOthers: false }));
    }
    return wrapped(...args);
}

export function canControl(wrapped, ...args) {
    if (canvas.regions._placementContext || !args[1]) return wrapped(...args);
    const mode = getSetting("targeting").mode;
    if (mode === "alt" && state.altModifier) return true;
    if (mode === "always" && !game.user.isGM && !this.isOwner) return true;
    return wrapped(...args);
}
