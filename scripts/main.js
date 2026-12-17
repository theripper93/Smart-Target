import "../scss/module.scss";
import { MODULE_ID, getSetting, registerSettings, refreshTargets } from "./settings.js";
import { migrateSettings } from "./migration.js";
import { state, clearTargets, tokenOnClickLeft, canvasOnClickLeft, canControl } from "./targeting.js";
import { ReticleImage, drawTargetArrows } from "./reticle.js";
import { documentImage, drawTargetPips, onTargetToken, onUpdateUser } from "./pips.js";
import { FramingEditor } from "./config/FramingEditor.js";
import { SmartTargetConfig } from "./config/SmartTargetConfig.js";
import { invalidateOverrides } from "./framing.js";
import { clearReticleAnimations } from "./reticleAnimation.js";

Hooks.once("init", () => {
    game.smartTarget = state;
    registerSettings({
        onReticleChange: () => ReticleImage.refresh(),
        onFramingChange: () => {
            invalidateOverrides();
            Hooks.callAll(`${MODULE_ID}.framed`);
        },
        menu: SmartTargetConfig,
    });

    const Token = "foundry.canvas.placeables.Token.prototype";
    libWrapper.register(MODULE_ID, `${Token}._drawTargetArrows`, drawTargetArrows, "MIXED");
    libWrapper.register(MODULE_ID, `${Token}._drawTargetPips`, drawTargetPips, "MIXED");
    libWrapper.register(MODULE_ID, `${Token}._onClickLeft`, tokenOnClickLeft, "MIXED");
    libWrapper.register(MODULE_ID, `${Token}._canControl`, canControl, "MIXED");
    libWrapper.register(MODULE_ID, "foundry.canvas.layers.TokenLayer.prototype._onClickLeft", canvasOnClickLeft, "WRAPPER");

    const { ALT } = foundry.helpers.interaction.KeyboardManager.MODIFIER_KEYS;
    game.keybindings.register(MODULE_ID, "altKey", {
        name: game.i18n.localize("smarttarget.keybindings.altkey"),
        editable: [{ key: "AltLeft" }, { key: "AltRight" }],
        onDown: () => {
            state.altModifier = true;
        },
        onUp: () => {
            state.altModifier = false;
        },
    });
    game.keybindings.register(MODULE_ID, "clearAllTargets", {
        name: game.i18n.localize("smarttarget.keybindings.clearAllTargets"),
        editable: [{ key: "KeyC", modifiers: [ALT] }],
        onDown: () => clearTargets(),
    });
});

Hooks.once("ready", migrateSettings);

Hooks.on("getSceneControlButtons", (controls) => {
    controls.tokens.tools.clearTargets = {
        name: "clearTargets",
        title: game.i18n.localize("smarttarget.controls.cleartargets.name"),
        icon: "fa-solid fa-times-circle",
        button: true,
        onChange: () => clearTargets(),
    };
});

Hooks.on("targetToken", onTargetToken);
Hooks.on("updateUser", onUpdateUser);
Hooks.on(`${MODULE_ID}.framed`, refreshTargets);
Hooks.on("canvasTearDown", clearReticleAnimations);

function injectFramingButton(app, element) {
    const pips = getSetting("pips");
    if (!game.user.isGM || pips.mode !== "portrait" || pips.imageSource === "avatar") return;
    const anchor = element.querySelector('.tab[data-tab="appearance"] .token-image-group');
    if (!anchor || element.querySelector(".smarttarget-framing-group")) return;
    const doc = app.token ?? app.document;
    const src = documentImage(app.actor ?? doc?.actor, doc, pips.imageSource);
    if (!src) return;
    const group = document.createElement("div");
    group.className = "form-group smarttarget-framing-group";
    group.innerHTML = `<label>${game.i18n.localize("smarttarget.config.framing.label")}</label>
        <div class="form-fields"><button type="button"><i class="fa-solid fa-crop-simple" inert></i> ${game.i18n.localize("smarttarget.config.framing.edit")}</button></div>`;
    group.querySelector("button").addEventListener("click", () => FramingEditor.open(src, pips.shape));
    anchor.after(group);
}

Hooks.on("renderTokenConfig", injectFramingButton);
Hooks.on("renderPrototypeTokenConfig", injectFramingButton);
