import { MODULE_ID, RETICLE_STYLES, PIP_MODES, PIP_SHAPES, getSetting, setSetting, settingField } from "../settings.js";
import { TargetPreview } from "./preview.js";
import { FramingEditor } from "./FramingEditor.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const TEMPLATES = `modules/${MODULE_ID}/templates/config`;
const KEYS = ["targeting", "regionTargeting", "reticle", "reticleImage", "pips"];
const WORLD_KEYS = ["regionTargeting", "reticleImage", "pips"];

export class SmartTargetConfig extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        id: `${MODULE_ID}-config`,
        tag: "form",
        classes: [MODULE_ID],
        window: { title: "smarttarget.config.title", icon: "fa-solid fa-crosshairs", contentClasses: ["standard-form"] },
        position: { width: 820 },
        form: { handler: SmartTargetConfig.#onSubmit, closeOnSubmit: true },
        actions: { framing: SmartTargetConfig.#onFraming, controls: SmartTargetConfig.#onControls },
    };

    static PARTS = {
        tabs: { template: "templates/generic/tab-navigation.hbs" },
        targeting: { template: `${TEMPLATES}/targeting.hbs` },
        reticle: { template: `${TEMPLATES}/reticle.hbs`, templates: [`${TEMPLATES}/tiles.hbs`] },
        pips: { template: `${TEMPLATES}/pips.hbs`, templates: [`${TEMPLATES}/tiles.hbs`] },
        preview: { template: `${TEMPLATES}/preview.hbs` },
        footer: { template: "templates/generic/form-footer.hbs" },
    };

    static TABS = {
        primary: {
            tabs: [
                { id: "targeting", icon: "fa-solid fa-hand-pointer" },
                { id: "reticle", icon: "fa-solid fa-crosshairs" },
                { id: "pips", icon: "fa-solid fa-users" },
            ],
            initial: "targeting",
            labelPrefix: "smarttarget.config.tabs",
        },
    };

    state = Object.fromEntries(KEYS.map((k) => [k, foundry.utils.deepClone(getSetting(k))]));

    _configureRenderParts(options) {
        const parts = super._configureRenderParts(options);
        if (!game.user.isGM) delete parts.pips;
        return parts;
    }

    _prepareTabs(group) {
        const tabs = super._prepareTabs(group);
        if (!game.user.isGM) delete tabs.pips;
        return tabs;
    }

    async _prepareContext(options) {
        const tiles = (list, key, value) => list.map((id) => ({ id, label: `smarttarget.config.${key}.choices.${id}`, active: id === value }));
        return {
            tabs: this._prepareTabs("primary"),
            isGM: game.user.isGM,
            state: this.state,
            fields: Object.fromEntries(KEYS.map((k) => [k, settingField(k)])),
            reticleStyles: tiles(RETICLE_STYLES.filter((s) => s !== "image" || game.user.isGM || this.state.reticleImage), "reticle.style", this.state.reticle.style),
            pipModes: tiles(PIP_MODES, "pips.mode", this.state.pips.mode),
            pipShapes: tiles(PIP_SHAPES, "pips.shape", this.state.pips.shape),
            buttons: [{ type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save" }],
        };
    }

    async _preparePartContext(partId, context, options) {
        context = await super._preparePartContext(partId, context, options);
        context.tab = context.tabs[partId];
        return context;
    }

    _onFirstRender(context, options) {
        super._onFirstRender(context, options);
        this.element.addEventListener("input", () => this.onFormChange());
        this.element.addEventListener("change", () => this.onFormChange());
    }

    _onRender(context, options) {
        super._onRender(context, options);
        const view = this.element.querySelector(".smarttarget-preview canvas");
        if (view !== this.previewView) {
            this.preview?.destroy();
            this.previewView = view;
            this.preview = new TargetPreview(view);
            this.preview.onAssetReady = () => this.refresh();
        }
        this.refresh();
    }

    onFormChange() {
        const data = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.element).object)[MODULE_ID] ?? {};
        for (const key of KEYS) {
            if (!(key in data)) continue;
            const value = data[key];
            this.state[key] = foundry.utils.getType(value) === "Object" ? foundry.utils.mergeObject(this.state[key], value, { inplace: false }) : value;
        }
        this.refresh();
    }

    refresh() {
        if (!this.preview) return;
        this.toggleConditionals();
        this.#queueThumbnails();
        this.preview.render(this.state);
        this.renderPortraits();
    }

    toggleConditionals() {
        for (const el of this.element.querySelectorAll("[data-show]")) {
            const [path, values] = el.dataset.show.split(":");
            const negate = values.startsWith("!");
            const match = values.replace(/^!/, "").split("|").includes(String(foundry.utils.getProperty(this.state, path)));
            el.hidden = negate === match;
        }
    }

    #thumbTimeout = null;

    #queueThumbnails() {
        clearTimeout(this.#thumbTimeout);
        this.#thumbTimeout = setTimeout(() => this.renderThumbnails(), 60);
    }

    renderThumbnails() {
        if (!this.preview) return;
        for (const img of this.element.querySelectorAll("img[data-thumb]")) {
            const [group, key, id] = img.dataset.thumb.split(".");
            const state = foundry.utils.deepClone(this.state);
            state[group][key] = id;
            img.src = this.preview.thumbnail(state, { reticle: group === "reticle", pips: group === "pips" });
        }
        this.preview.render(this.state);
    }

    renderPortraits() {
        const list = this.element.querySelector(".smarttarget-portraits");
        if (!list) return;
        const portraits = foundry.utils.deepClone(this.preview.portraits).filter((p, i, all) => p.src && p.src !== CONST.DEFAULT_TOKEN && all.findIndex((o) => o.src === p.src) === i);
        const label = game.i18n.localize("smarttarget.config.framing.edit");
        list.replaceChildren(
            ...portraits.map(({ name, src }) => {
                const button = document.createElement("button");
                button.type = "button";
                button.dataset.action = "framing";
                button.dataset.src = src;
                button.dataset.tooltip = `${label}: ${name}`;
                button.ariaLabel = button.dataset.tooltip;
                const img = document.createElement("img");
                img.src = src;
                img.alt = "";
                button.append(img);
                return button;
            }),
        );
    }

    async _onClose(options) {
        clearTimeout(this.#thumbTimeout);
        this.preview?.destroy();
        this.preview = this.previewView = null;
        await super._onClose(options);
    }

    static async #onSubmit() {
        for (const key of KEYS) {
            if (WORLD_KEYS.includes(key) && !game.user.isGM) continue;
            if (foundry.utils.equals(this.state[key], getSetting(key))) continue;
            await setSetting(key, this.state[key]);
        }
    }

    static #onFraming(event, target) {
        FramingEditor.open(target.dataset.src, this.state.pips.shape);
    }

    static #onControls() {
        new foundry.applications.sidebar.apps.ControlsConfig({ initialCategory: MODULE_ID }).render({ force: true });
    }
}
