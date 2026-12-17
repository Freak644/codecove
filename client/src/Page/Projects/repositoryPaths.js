export function readmeFile(files) {
    const first = files[0]?.path.split("/")[0];
    const nested = first && files.every(file => file.path.startsWith(first + "/"));
    for (const prefix of nested ? ["", first.toLowerCase() + "/"] : [""]) {
        for (const candidate of [".github/readme.md", "readme.md", "docs/readme.md"]) {
            const file = files.find(file => file.path.toLowerCase() === prefix + candidate);
            if (file) return file;
        }
    }
}
export const rootFolder = { kind: "tree", path: "" };
export const parentFolder = path => path.split("/").slice(0, -1).join("/");
export const encodePath = path => path.split("/").map(encodeURIComponent).join("/");
export function directoryEntries(files, folder) {
    const entries = new Map();
    const prefix = folder ? folder + "/" : "";
    for (const file of files) {
        if (!file.path.startsWith(prefix)) continue;
        const parts = file.path.slice(prefix.length).split("/");
        const name = parts[0];
        entries.set(name, { ...file, name, path: prefix + name, type: parts.length > 1 ? "dir" : "file" });
    }
    return [...entries.values()];
}
