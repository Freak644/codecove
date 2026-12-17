import path from "node:path";
import { existsSync } from "node:fs";

function shard(root, id) {
    return path.join(root, id.slice(0, 2), id.slice(2, 4));
}

export function getAvatarPath(userId) {
    const dir = shard(path.join(process.cwd(), "Images/avatars/original"), userId);
    return { dir, filePath: path.join(dir, userId + ".webp") };
}

export function getProjectPath(storageId) {
    const root = path.join(process.cwd(), "Images/projects");
    // Older projects, including their covers and releases, used just one level.
    const legacy = path.join(root, storageId.slice(0, 2), storageId);
    return existsSync(legacy) ? legacy : path.join(shard(root, storageId), storageId);
}
