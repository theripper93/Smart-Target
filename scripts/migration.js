import { MODULE_ID, getSetting, setSetting } from "./settings.js";

const CLIENT_KEYS = ["targetingMode", "release", "target-indicator", "crossairColor"];
const WORLD_KEYS = ["templateTargeting", "portraitPips", "useToken", "useTokenGm", "pipPosition", "insidePips", "pipImgScale", "pipOffsetManualY", "pipOffsetManualX", "pipScale", "pipOffset", "borderThicc", "target-image", "target-image-scale", "use-player-color"];
const CLIENT_READS = ["use-player-color", "target-image-scale"];
const INDICATORS =["foundry", "crosshair1", "crosshair2", "bullseye1", "bullseye2", "better", "image"];
const POSITIONS = { topleft: "topLeft", topright: "topRight", bottomleft: "bottomLeft", bottomright: "bottomRight", centertop: "topCenter", centerbottom: "bottomCenter", random: "topLeft" };

const parse = (raw) => {
    if (raw === null || raw === undefined) return undefined;
    try {
        return JSON.parse(raw);
    } catch {
        return raw;
    }
};

function readClient(key) {
    return parse(game.settings.storage.get("client").getItem(`${MODULE_ID}.${key}`));
}

function readWorld(key) {
    const doc = game.settings.storage.get("world").getSetting(`${MODULE_ID}.${key}`);
    return doc ? parse(doc._source.value) : undefined;
}

const defined = (v) => v !== undefined && v !== null && v !== "";

async function migrateClient() {
    if (getSetting("migratedClient")) return;
    const old = Object.fromEntries(CLIENT_KEYS.map((k) => [k, readClient(k)]));
    if (Object.values(old).some(defined)) {
        const targeting = foundry.utils.deepClone(getSetting("targeting"));
        if (defined(old.targetingMode)) targeting.mode = ["default", "alt", "always"][Number(old.targetingMode)] ?? targeting.mode;
        if (defined(old.release)) targeting.release = Number(old.release) === 1 ? "sticky" : "standard";
        await setSetting("targeting", targeting);

        const reticle = foundry.utils.deepClone(getSetting("reticle"));
        if (defined(old["target-indicator"])) reticle.style = INDICATORS[Number(old["target-indicator"])] ?? reticle.style;
        if (defined(old.crossairColor)) {
            reticle.color = `#${String(old.crossairColor).replace(/^#|^0x/, "")}`;
            reticle.colorMode = "custom";
        }
        const usePlayerColor = readWorld("use-player-color");
        if (usePlayerColor) reticle.colorMode = "player";
        const imageScale = readWorld("target-image-scale");
        if (reticle.style === "image" && defined(imageScale)) reticle.scale = Number(imageScale);
        await setSetting("reticle", reticle);
    }
    const storage = game.settings.storage.get("client");
    for (const key of CLIENT_KEYS) storage.removeItem(`${MODULE_ID}.${key}`);
    await setSetting("migratedClient", true);
}

async function migrateWorld() {
    if (!game.user.isGM || getSetting("migratedWorld")) return;
    const old = Object.fromEntries(WORLD_KEYS.map((k) => [k, readWorld(k)]));
    if (defined(old.templateTargeting)) await setSetting("regionTargeting", !!old.templateTargeting);
    if (defined(old["target-image"])) await setSetting("reticleImage", old["target-image"]);

    const pips = foundry.utils.deepClone(getSetting("pips"));
    if (old.portraitPips) {
        pips.mode = "portrait";
        pips.position = "topLeft";
        pips.size = 12;
        pips.spacing = 16 / 24;
        if (defined(old.pipPosition)) pips.position = POSITIONS[old.pipPosition] ?? pips.position;
        if (defined(old.insidePips)) pips.placement = old.insidePips ? "inside" : "edge";
        if (defined(old.pipScale)) pips.size = Math.clamp(Number(old.pipScale), 3, 40);
        if (defined(old.pipOffset)) pips.spacing = Math.clamp(Number(old.pipOffset) / (2 * (old.pipScale || 12)), 0.3, 2);
        if (defined(old.borderThicc)) pips.border = Math.clamp(Number(old.borderThicc), 0, 8);
    }
    if (defined(old.useToken)) pips.imageSource = old.useToken ? "token" : "portrait";
    await setSetting("pips", pips);

    const ids = WORLD_KEYS.filter((k) => !CLIENT_READS.includes(k)).map((k) => game.settings.storage.get("world").getSetting(`${MODULE_ID}.${k}`)?.id).filter(Boolean);
    if (ids.length) await foundry.documents.Setting.deleteDocuments(ids);
    await setSetting("migratedWorld", true);
}

export async function migrateSettings() {
    try {
        await migrateClient();
        await migrateWorld();
    } catch (err) {
        console.error(`${MODULE_ID} | Settings migration failed`, err);
    }
}
