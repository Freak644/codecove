import { constants, copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { checkCapacity, directory, problem, validatePath, validateTree } from "./files.js";

function treePath(id, tree) {
    if (typeof tree !== "string" || !/^[a-f0-9-]{36}$/.test(tree)) throw problem(400, "Invalid source revision.");
    return path.join(directory(id), "source", tree);
}
function sourcePath(id, file) {
    if (file.tree) return path.join(treePath(id, file.tree), validatePath(file.path));
    // Existing manifests point to immutable files named by their SHA-256 digest.
    if (typeof file.version !== "string" || !/^[a-f0-9]{64}$/.test(file.version)) throw problem(400, "Invalid file version.");
    return path.join(directory(id), file.version);
}
export function readSource(id, file) {
    return readFile(sourcePath(id, file));
}

// Build a complete revision before the database switches readers to it. Unchanged
// files come from the previous revision, or from the original project for a fork.
export async function writeTree(id, files, changes, fromId = id) {
    if (!files.length) return [];
    validateTree(files);
    const tree = randomUUID();
    const root = treePath(id, tree);
    await mkdir(path.dirname(root), { recursive: true, mode: 0o700 });
    await checkCapacity(path.dirname(root), files.reduce((n, file) => n + file.size, 0), files.length + 512);
    await mkdir(root, { mode: 0o700 });
    try {
        for (const file of files) {
            const target = path.join(root, validatePath(file.path));
            await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
            if (changes.has(file.path)) await writeFile(target, changes.get(file.path), { flag: "wx", mode: 0o600 });
            else await copyFile(sourcePath(fromId, file), target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
        }
        return files.map(file => ({ ...file, tree }));
    } catch (error) {
        await rm(root, { recursive: true, force: true });
        throw error;
    }
}

export async function removeOldSources(id, candidates, live) {
    const location = file => file.tree ? treePath(id, file.tree) : sourcePath(id, file);
    const obsolete = new Set(candidates.map(location));
    for (const file of live) obsolete.delete(location(file));
    for (const target of obsolete) await rm(target, { recursive: true, force: true });
}
