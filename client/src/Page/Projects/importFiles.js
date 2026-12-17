import { archiveName, checkDirectory, SOURCE_LIMIT as fileLimit, TOTAL_LIMIT as totalLimit, ZIP_GUIDE, zipContent } from "./archiveChecks.js";

const encoder = new TextEncoder();
function checkPath(path) {
    if (!path || path.length > 384 || /[\\:\x00-\x1f\x7f]/.test(path) ||
        path.split("/").some(p => !p || encoder.encode(p).length > 255 || [".", "..", ".git"].includes(p.toLowerCase()))) throw new Error("Invalid file path: " + path);
    if (archiveName(path)) throw new Error(ZIP_GUIDE);
}
async function inflate(entry, limit) {
    return new Promise((resolve, reject) => {
        const stream = entry.internalStream("uint8array"), chunks = [];
        let size = 0;
        stream.on("data", chunk => {
            size += chunk.length;
            if (size > limit) { stream.pause(); reject(new Error("Expanded ZIP exceeds the project size limits.")); return; }
            chunks.push(chunk);
        }).on("error", reject).on("end", () => resolve(new Blob(chunks))).resume();
    });
}
export async function importFiles(selection, existing = [], { root = false, folder = "" } = {}) {
    const next = [...existing], names = new Set(existing.map(f => f.path.toLowerCase()));
    let bytes = existing.reduce((n, f) => n + f.file.size, 0);
    function add(path, file) {
        path = folder ? folder + "/" + path : path;
        checkPath(path);
        if (next.length >= 100 || bytes + file.size > totalLimit || file.size > fileLimit) throw new Error("Use up to 100 files, 2 MiB each and 20 MiB total.");
        if (names.has(path.toLowerCase())) throw new Error("Duplicate file: " + path);
        bytes += file.size; names.add(path.toLowerCase()); next.push({ path, file });
    }
    for (const file of selection) {
        const relative = file.webkitRelativePath;
        if (relative || !/\.zip$/i.test(file.name)) {
            const path = relative && root ? relative.split("/").slice(1).join("/") : relative || file.name;
            checkPath(path);
            if (file.size > fileLimit) throw new Error("Each source file must fit within 2 MiB.");
            if (zipContent(new Uint8Array(await file.arrayBuffer()))) throw new Error(ZIP_GUIDE);
            add(path, file);
            continue;
        }
        if (file.size > totalLimit) throw new Error("Choose a ZIP under 20 MiB.");
        const buffer = await file.arrayBuffer();
        checkDirectory(buffer, 100 - next.length, totalLimit - bytes);
        const { default: JSZip } = await import("jszip");
        const zip = await JSZip.loadAsync(buffer);
        const entries = Object.values(zip.files).filter(f => !f.dir);
        for (const entry of entries) checkPath((entry.unsafeOriginalName || entry.name).replace(/^(?:\.\/)+/, ""));
        for (const entry of entries) {
            const path = entry.name;
            const blob = await inflate(entry, Math.min(fileLimit, totalLimit - bytes));
            if (zipContent(new Uint8Array(await blob.arrayBuffer()))) throw new Error(ZIP_GUIDE);
            add(path, new File([blob], path.split("/").at(-1)));
        }
    }
    for (const path of names) {
        const pieces = path.split("/");
        while (pieces.length > 1) {
            pieces.pop();
            if (names.has(pieces.join("/"))) throw new Error("A file and folder have the same path.");
        }
    }
    return next;
}
