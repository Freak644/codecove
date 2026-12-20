export const mediaPrefix = "/myServer/media/";

export function legacyImage(url) {
    if (typeof url !== "string" || !process.env.cloudinary_name) return false;
    const prefix = "https://res.cloudinary.com/" + process.env.cloudinary_name + "/image/upload/";
    return url.startsWith(prefix) && /^[\w./-]+$/.test(url.slice(prefix.length)) && !url.includes("..");
}

export function postImageUrl(postId, url, index = 0) {
    if (legacyImage(url)) return mediaPrefix + "posts/" + postId + "/legacy/" + index;
    return url;
}

export function postImages(postId, value) {
    const images = typeof value === "string" ? JSON.parse(value) : value;
    if (!Array.isArray(images)) return [];
    return images.map((url, index) => postImageUrl(postId, url, index));
}
