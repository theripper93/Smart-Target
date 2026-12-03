class SmartTargetImage {
  static src = null;
  static texture = null;
  static loading = null;
  static failed = new Set();

  static registerSettings() {
    game.settings.register(SMARTTARGET_MODULE_NAME, "target-image", {
      name: game.i18n.localize("smarttarget.settings.target-image.name"),
      hint: game.i18n.localize("smarttarget.settings.target-image.hint"),
      scope: "world",
      config: true,
      default: "",
      type: String,
      filePicker: "imagevideo",
      onChange: () => SmartTargetImage.refresh(),
    });

    game.settings.register(SMARTTARGET_MODULE_NAME, "target-image-scale", {
      name: game.i18n.localize("smarttarget.settings.target-image-scale.name"),
      hint: game.i18n.localize("smarttarget.settings.target-image-scale.hint"),
      scope: "world",
      config: true,
      type: Number,
      range: {
        min: 0.05,
        max: 10,
        step: 0.05,
      },
      default: 1,
      onChange: () => SmartTargetImage.refresh(),
    });
  }

  static available() {
    const src = game.settings.get(SMARTTARGET_MODULE_NAME, "target-image");
    return !!src && !this.failed.has(src);
  }

  static getTexture() {
    const src = game.settings.get(SMARTTARGET_MODULE_NAME, "target-image");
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
    game.user.targets.forEach((t) => t._refreshTarget());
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
    const tokens = canvas.tokens?.placeables ?? [];
    const inUse = game.settings.get(SMARTTARGET_MODULE_NAME, "target-indicator") == "6" && this.available();
    if (!inUse) {
      for (const token of tokens) {
        if (token.smartTargetImage && !token.smartTargetImage.destroyed) token.smartTargetImage.destroy();
        token.smartTargetImage = null;
      }
      this.release(null);
    }
    tokens.forEach((t) => t._refreshTarget());
  }

  static hide(token) {
    const sprite = token.smartTargetImage;
    if (sprite && !sprite.destroyed) sprite.visible = false;
  }

  static show(token) {
    const texture = this.getTexture();
    if (!texture) return;
    let sprite = token.smartTargetImage;
    if (!sprite || sprite.destroyed) {
      sprite = token.smartTargetImage = token.targetArrows.addChild(new PIXI.Sprite());
      sprite.anchor.set(0.5);
    }
    const scale = game.settings.get(SMARTTARGET_MODULE_NAME, "target-image-scale");
    sprite.texture = texture;
    sprite.position.set(token.w / 2, token.h / 2);
    sprite.width = token.w * scale;
    sprite.height = token.h * scale;
    sprite.visible = true;
  }
}
