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
    if (!avatar?.startsWith("/myServer/avatar/")) return avatar || undefined;
    const [path, query] = avatar.split("?");
    const params = new URLSearchParams(query);
    params.set("size", size);
    // Previously published unversioned URLs were cached as immutable for a year.
    if (!params.has("v")) params.set("v", "1");
    return path + "?" + params;
}
