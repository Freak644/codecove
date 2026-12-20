import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const sizes = [80, 114, 146, 178];
const rendering = new Map();

export function avatarSize(requested) {
    return sizes.find(size => size >= requested) ?? sizes.at(-1);
}

// Always derive the revision from the original file, never from a query parameter.
// Atomic replacement changes the file identity even for two uploads in one second.
export async function revision(original) {
    const { ino, mtimeNs, size } = await stat(original, { bigint: true });
    return createHash("sha256").update(`${ino}:${mtimeNs}:${size}`).digest("hex").slice(0, 24);
}

function cachePath(original, version, size) {
    const id = path.basename(original, ".webp");
    return path.join(process.cwd(), "Images", "avatars", "cache", id.slice(0, 2), id.slice(2, 4),
        `${size}-${id}.${version}.webp`);
}

async function publish(file, buffer) {
    await mkdir(path.dirname(file), { recursive: true });
    const temp = file + "." + randomUUID() + ".tmp";
    try {
        await writeFile(temp, buffer, { flag: "wx" });
        await rename(temp, file);
    } catch (error) {
        await rm(temp, { force: true });
        throw error;
    }
}

export async function replaceAvatar(original, buffer) {
    let previous;
    try {
        previous = await revision(original);
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
    }
    await publish(original, buffer);
    const version = await revision(original);
    if (previous && previous !== version) {
        await Promise.all(sizes.map(size => rm(cachePath(original, previous, size), { force: true })
            .catch(error => console.warn("Avatar cache cleanup failed", error.code))));
    }
    return version;
}

async function readOrRender(original, file, version, size) {
    try {
        return await readFile(file);
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
    }
    // The path is reused on upload. Decode fresh bytes so libvips cannot reuse an old file load.
    const source = await readFile(original);
    const data = await sharp(source).resize(size, size, { fit: "cover" }).webp({ quality: 75 }).toBuffer();
    await publish(file, data);
    // An upload may have finished while Sharp was resizing the previous photo.
    if (await revision(original) !== version) {
        await rm(file, { force: true });
        return null;
    }
    return data;
}

export async function getTheCache(original, requested) {
    const size = avatarSize(requested);
    for (let attempt = 0; attempt < 2; attempt++) {
        const version = await revision(original);
        const file = cachePath(original, version, size);
        // Concurrent requests share the same disk read or resize. Keep no image
        // buffers in process memory once the operation finishes.
        if (!rendering.has(file)) {
            const work = readOrRender(original, file, version, size).finally(() => rendering.delete(file));
            rendering.set(file, work);
        }
        const data = await rendering.get(file);
        if (data) return { data, version, size };
    }
    throw new Error("Avatar changed during resize");
}
