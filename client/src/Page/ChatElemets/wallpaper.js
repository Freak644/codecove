export const defaultWallpaper = { preset: "midnight", image: "", blur: 0 };
const key = "echonexy.chat.wallpaper.v1";
export const presets = { midnight: "Midnight", nebula: "Nebula", tide: "Tide" };

export function readWallpaper() {
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        if (!saved || !Object.hasOwn(presets, saved.preset)) return defaultWallpaper;
        return {
            preset: saved.preset,
            image: typeof saved.image === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(saved.image) ? saved.image : "",
            blur: Number.isFinite(saved.blur) ? Math.max(0, Math.min(24, saved.blur)) : 0,
        };
    } catch { return defaultWallpaper; }
}

export function saveWallpaper(value) {
    localStorage.setItem(key, JSON.stringify(value));
}

export async function prepareWallpaper(file) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPG, PNG, or WebP image.");
    if (file.size > 20 * 1024 * 1024) throw new Error("Choose an image smaller than 20 MB.");
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#171427";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/jpeg", 0.77);
    } finally { URL.revokeObjectURL(url); }
}
