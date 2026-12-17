export const MODULE_ID = "smarttarget";

export const RETICLE_STYLES = ["foundry", "pointers", "cornerDots", "crosshair1", "crosshair2", "bullseye1", "bullseye2", "better", "brackets", "chevrons", "dashedRing", "diamond", "triLock", "hexFrame", "image"];
export const COLOR_MODES = ["disposition", "player", "custom"];
export const PIP_MODES = ["color", "portrait", "initials"];
export const PIP_SHAPES = ["circle", "roundedSquare", "hexagon", "diamond"];
export const IMAGE_SOURCES = ["token", "portrait", "avatar"];
export const PIP_POSITIONS = ["topLeft", "topCenter", "topRight", "middleLeft", "middleRight", "bottomLeft", "bottomCenter", "bottomRight"];
export const PIP_PLACEMENTS = ["inside", "edge", "outside"];

const { SchemaField, StringField, NumberField, ColorField, BooleanField, ArrayField } = foundry.data.fields;

const choices = (list, key) => Object.fromEntries(list.map((k) => [k, `smarttarget.config.${key}.choices.${k}`]));
const label = (key) => ({ label: `smarttarget.config.${key}.label` });
const labelHint = (key) => ({ ...label(key), hint: `smarttarget.config.${key}.hint` });

const SCHEMAS = {
    targeting: () =>
        new SchemaField({
            mode: new StringField({ required: true, blank: false, initial: "alt", choices: choices(["default", "alt", "always"], "targeting.mode"), ...labelHint("targeting.mode") }),
            release: new StringField({ required: true, blank: false, initial: "standard", choices: choices(["standard", "sticky"], "targeting.release"), ...labelHint("targeting.release") }),
        }),
    reticle: () =>
        new SchemaField({
            style: new StringField({ required: true, blank: false, initial: "foundry", choices: choices(RETICLE_STYLES, "reticle.style"), ...label("reticle.style") }),
            colorMode: new StringField({ required: true, blank: false, initial: "disposition", choices: choices(COLOR_MODES, "reticle.colorMode"), ...label("reticle.colorMode") }),
            color: new ColorField({ nullable: false, initial: "#ff9829", ...label("reticle.color") }),
            scale: new NumberField({ initial: 1, min: 0.25, max: 3, step: 0.05, nullable: false, ...label("reticle.scale") }),
            thickness: new NumberField({ initial: 1, min: 0.25, max: 3, step: 0.05, nullable: false, ...label("reticle.thickness") }),
            animate: new BooleanField({ initial: true, ...label("reticle.animate") }),
        }),
    pips: () =>
        new SchemaField({
            mode: new StringField({ required: true, blank: false, initial: "color", choices: choices(PIP_MODES, "pips.mode"), ...label("pips.mode") }),
            shape: new StringField({ required: true, blank: false, initial: "circle", choices: choices(PIP_SHAPES, "pips.shape"), ...label("pips.shape") }),
            imageSource: new StringField({ required: true, blank: false, initial: "token", choices: choices(IMAGE_SOURCES, "pips.imageSource"), ...labelHint("pips.imageSource") }),
            position: new StringField({ required: true, blank: false, initial: "topCenter", choices: choices(PIP_POSITIONS, "pips.position"), ...label("pips.position") }),
            placement: new StringField({ required: true, blank: false, initial: "edge", choices: choices(PIP_PLACEMENTS, "pips.placement"), ...label("pips.placement") }),
            size: new NumberField({ initial: 8, min: 3, max: 40, step: 1, nullable: false, ...label("pips.size") }),
            spacing: new NumberField({ initial: 1.25, min: 0.3, max: 2, step: 0.05, nullable: false, ...label("pips.spacing") }),
            border: new NumberField({ initial: 2, min: 0, max: 8, step: 0.5, nullable: false, ...label("pips.border") }),
        }),
    framing: () =>
        new ArrayField(
            new SchemaField({
                src: new StringField({ required: true, blank: false }),
                x: new NumberField({ initial: 0.5, min: 0, max: 1 }),
                y: new NumberField({ initial: 0.5, min: 0, max: 1 }),
                zoom: new NumberField({ initial: 1, min: 1, max: 6 }),
            }),
        ),
};

export function getSetting(key) {
    return game.settings.get(MODULE_ID, key);
}

export function setSetting(key, value) {
    return game.settings.set(MODULE_ID, key, value);
}

export function settingField(key) {
    return game.settings.settings.get(`${MODULE_ID}.${key}`).type;
}

export function refreshTargets() {
    for (const token of canvas.tokens?.placeables ?? []) token.renderFlags.set({ refreshTarget: true });
}

export function registerSettings({ onReticleChange, onFramingChange, menu }) {
    const register = (key, data) => game.settings.register(MODULE_ID, key, { config: false, onChange: refreshTargets, ...data });

    register("targeting", { scope: "client", type: SCHEMAS.targeting(), onChange: null });
    register("regionTargeting", { scope: "world", type: new BooleanField({ initial: true, ...labelHint("regionTargeting") }), onChange: null });
    register("reticle", { scope: "client", type: SCHEMAS.reticle(), onChange: onReticleChange });
    register("reticleImage", { scope: "world", type: new StringField({ initial: "", ...labelHint("reticleImage") }), onChange: onReticleChange });
    register("pips", { scope: "world", type: SCHEMAS.pips() });
    register("framing", {
        scope: "world",
        type: SCHEMAS.framing(),
        onChange: onFramingChange,
    });
    register("migratedClient", { scope: "client", type: new BooleanField({ initial: false }), onChange: null });
    register("migratedWorld", { scope: "world", type: new BooleanField({ initial: false }), onChange: null });

    game.settings.registerMenu(MODULE_ID, "config", {
        name: game.i18n.localize("smarttarget.config.menu.name"),
        label: game.i18n.localize("smarttarget.config.menu.label"),
        hint: game.i18n.localize("smarttarget.config.menu.hint"),
        icon: "fa-solid fa-crosshairs",
        restricted: false,
        type: menu,
    });
}
