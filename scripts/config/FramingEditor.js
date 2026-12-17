import { MODULE_ID } from "../settings.js";
import { autoFrame, clampFrame, getFrame, hasOverride, saveOverride } from "../framing.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const VIEW = 300;
const MARGIN = 1.5;

function svgShape(shape) {
    const polygon = (points) => `M${points.map((p) => p.join(",")).join(" L")} Z`;
    switch (shape) {
        case "roundedSquare":
            return "M20,0 H80 A20,20 0 0 1 100,20 V80 A20,20 0 0 1 80,100 H20 A20,20 0 0 1 0,80 V20 A20,20 0 0 1 20,0 Z";
        case "hexagon":
            return polygon(Array.from({ length: 6 }, (_, i) => {
                const a = (Math.PI / 3) * i - Math.PI / 2;
                return [50 + 54 * Math.cos(a), 50 + 54 * Math.sin(a)];
            }));
        case "diamond":
            return polygon([[50, -12.5], [112.5, 50], [50, 112.5], [-12.5, 50]]);
        default:
            return "M50,0 A50,50 0 1,1 50,100 A50,50 0 1,1 50,0 Z";
    }
}

export class FramingEditor extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
        tag: "form",
        classes: [MODULE_ID, "smarttarget-framing-editor"],
        window: { title: "smarttarget.config.framing.title", icon: "fa-solid fa-crop-simple", contentClasses: ["standard-form"] },
        position: { width: 340 },
        form: { handler: FramingEditor.#onSubmit, closeOnSubmit: true },
        actions: { reset: FramingEditor.#onReset },
    };

    static PARTS = {
        editor: { template: `modules/${MODULE_ID}/templates/config/framing.hbs` },
        footer: { template: "templates/generic/form-footer.hbs" },
    };

    static idFor(src) {
        return `${MODULE_ID}-framing-${src.slugify({ strict: true })}`;
    }

    static open(src, shape) {
        const existing = foundry.applications.instances.get(this.idFor(src));
        if (existing) return existing.bringToFront();
        return new this({ id: this.idFor(src), src, shape }).render({ force: true });
    }

    constructor(options) {
        super(options);
        this.src = options.src;
        this.shape = options.shape ?? "circle";
        this.override = hasOverride(this.src);
    }

    async _prepareContext() {
        const pad = (MARGIN - 1) * 50;
        const box = `${-pad} ${-pad} ${100 * MARGIN} ${100 * MARGIN}`;
        return {
            src: this.src,
            isVideo: foundry.helpers.media.VideoHelper.hasVideoExtension(this.src),
            viewBox: box,
            mask: `M${-pad},${-pad} H${100 + pad} V${100 + pad} H${-pad} Z ${svgShape(this.shape)}`,
            outline: svgShape(this.shape),
            buttons: [
                { type: "button", action: "reset", icon: "fa-solid fa-wand-magic-sparkles", label: "smarttarget.config.framing.auto" },
                { type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save" },
            ],
        };
    }

    async _onRender(context, options) {
        super._onRender(context, options);
        this.viewport = this.element.querySelector(".viewport");
        this.media = this.viewport.querySelector(".subject");
        this.zoomInput = this.element.querySelector("[name=zoom]");
        this.texture = await foundry.canvas.loadTexture(this.src).catch(() => null);
        if (!this.texture) return;
        const base = this.texture.baseTexture;
        this.size = { W: base.realWidth, H: base.realHeight };
        this.frame = this.override ? getFrame(this.src, this.texture) : await autoFrame(this.src, this.texture);
        this.bind();
        this.update();
    }

    bind() {
        let drag = null;
        this.viewport.addEventListener("pointerdown", (event) => {
            drag = { x: event.clientX, y: event.clientY };
            this.viewport.setPointerCapture(event.pointerId);
        });
        this.viewport.addEventListener("pointermove", (event) => {
            if (!drag) return;
            const scale = this.scale;
            this.setFrame({ x: this.frame.x - (event.clientX - drag.x) / (this.size.W * scale), y: this.frame.y - (event.clientY - drag.y) / (this.size.H * scale) });
            drag = { x: event.clientX, y: event.clientY };
        });
        this.viewport.addEventListener("pointerup", () => (drag = null));
        this.viewport.addEventListener("wheel", (event) => {
            event.preventDefault();
            this.setFrame({ zoom: this.frame.zoom * Math.exp(-event.deltaY * 0.0015) });
        }, { passive: false });
        this.zoomInput.addEventListener("input", () => this.setFrame({ zoom: Number(this.zoomInput.value) }));
    }

    get scale() {
        const side = Math.min(this.size.W, this.size.H) / this.frame.zoom;
        return VIEW / MARGIN / side;
    }

    setFrame(changes) {
        this.override = true;
        this.frame = clampFrame({ ...this.frame, ...changes, zoom: Math.clamp(changes.zoom ?? this.frame.zoom, 1, 6) }, this.size.W, this.size.H);
        this.update();
    }

    update() {
        const { W, H } = this.size;
        const scale = this.scale;
        Object.assign(this.media.style, {
            width: `${W * scale}px`,
            height: `${H * scale}px`,
            left: `${VIEW / 2 - this.frame.x * W * scale}px`,
            top: `${VIEW / 2 - this.frame.y * H * scale}px`,
        });
        if (Number(this.zoomInput.value) !== this.frame.zoom) this.zoomInput.value = this.frame.zoom;
    }

    static async #onReset() {
        if (!this.texture) return;
        this.frame = await autoFrame(this.src, this.texture);
        this.override = false;
        this.update();
    }

    static async #onSubmit() {
        if (!this.frame) return;
        await saveOverride(this.src, this.override ? this.frame : null);
    }
}
