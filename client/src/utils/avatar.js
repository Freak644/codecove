// The mobile slot is 4.9rem. Desktop uses clamp(7rem, 13cqw, 11rem).
// Leave two pixels of headroom, rounding up to a reusable server size.
export function profileAvatarSize(width) {
    const pixels = Math.round(width) + 2;
    if (pixels <= 80) return 80;
    if (pixels <= 114) return 114;
    if (pixels <= 146) return 146;
    return 178;
}

export function avatarSrc(avatar, size = 80) {
    if (avatar === "/myServer/Images/Avtar/default.png") return undefined;
    if (!avatar?.startsWith("/myServer/avatar/")) return avatar || undefined;
    const [path, query] = avatar.split("?");
    // Use a fresh URL for the switch from public immutable to private delivery.
    const params = new URLSearchParams(query);
    const version = params.get("v") || "2";
    params.delete("v");
    params.set("size", size);
    params.set("v", version);
    return path + "?" + params;
}
