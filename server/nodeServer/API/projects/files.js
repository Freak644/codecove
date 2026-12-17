import { getProjectPath } from "../../utils/getImagePath.js";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { statfs, mkdir, writeFile, readFile, rm, rename, copyFile, constants } from "node:fs/promises";

export const MAX_FILES = 100;
export const FILE_BYTES = 2 * 1024 * 1024;
export const TOTAL_BYTES = 20 * 1024 * 1024;
export class ProjectError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export function problem(status, message) { return new ProjectError(status, message); }

export function repoSlug(value) {
    if (value == null || value === "") return null;
    if (typeof value !== "string") throw problem(400, "Invalid repository URL.");
    const match = /^https:\/\/github\.com\/([\w-]{1,39})\/([\w.-]{1,100})\/?$/i.exec(value);
    const name = match?.[2].replace(/\.git$/i, "");
    if (!name || /^\.+$/.test(name)) throw problem(400, "Enter a GitHub repository URL.");
    return match[1] + "/" + name;
}
export function validatePath(name) {
    if (typeof name !== "string" || !name || !name.isWellFormed() || name.length > 384 || /[\\:\u0000-\u001f\u007f]/.test(name) ||
        name.split("/").some(part => !part || Buffer.byteLength(part) > 255 || part === "." || part === ".." || part.toLowerCase() === ".git"))
        throw problem(400, "Invalid project file path.");
    return name;
}
export function preferredReadme(files) {
    const first = files[0]?.path.split("/")[0];
    const nested = first && files.every(file => file.path.startsWith(first + "/"));
    for (const prefix of nested ? ["", first.toLowerCase() + "/"] : [""]) {
        for (const candidate of [".github/readme.md", "readme.md", "docs/readme.md"]) {
            const file = files.find(file => file.path.toLowerCase() === prefix + candidate);
            if (file) return file;
        }
    }
}
export function archiveName(name) {
    return /\.(zip|jar|war|apk|whl|docx|xlsx|pptx)$/i.test(name.trimEnd());
}
export function isZip(name, bytes) {
    return archiveName(name) ||
        [0x504b0304, 0x504b0506, 0x504b0708].some(magic => bytes.length >= 4 && bytes.readUInt32BE(0) === magic) ||
        bytes.includes(Buffer.from("PK\x05\x06", "latin1"));
}
export function validateFile(name, bytes) {
    validatePath(name);
    if (bytes.length > FILE_BYTES) throw problem(413, "Each project file must fit within 2 MiB.");
    if (isZip(name, bytes))
        throw problem(400, "ZIP containers must be extracted before upload.");
}
export function validateTree(files) {
    if (files.length > MAX_FILES) throw problem(413, "Too many source files.");
    const paths = new Set(files.map(file => validatePath(file.path).normalize("NFC").toLowerCase()));
    const folders = new Set();
    if (paths.size !== files.length) throw problem(400, "Duplicate file paths.");
    for (const name of paths) {
        let parent = name;
        while (parent.includes("/")) {
            parent = parent.slice(0, parent.lastIndexOf("/"));
            folders.add(parent);
            if (folders.size > 512) throw problem(413, "A project can contain up to 512 source folders.");
            if (paths.has(parent)) throw problem(400, "A file cannot also be a folder.");
        }
    }
}
const langs = {
    js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", ts: "TypeScript", tsx: "TypeScript",
    py: "Python", rs: "Rust", go: "Go", java: "Java", kt: "Kotlin", cpp: "C++", hpp: "C++", cc: "C++", c: "C", h: "C", cs: "C#",
    rb: "Ruby", php: "PHP", swift: "Swift", html: "HTML", css: "CSS", scss: "SCSS", vue: "Vue", svelte: "Svelte", sh: "Shell",
    sql: "SQL", dart: "Dart", lua: "Lua", r: "R", zig: "Zig", scala: "Scala", ex: "Elixir", yml: "YAML", yaml: "YAML", bash: "Shell", zsh: "Shell",
    ipynb: "Jupyter Notebook", jl: "Julia", fs: "F#", fsx: "F#", hs: "Haskell", erl: "Erlang",
    exs: "Elixir", pl: "Perl", pm: "Perl", clj: "Clojure", cljs: "ClojureScript", groovy: "Groovy",
    cu: "CUDA", cshtml: "Razor", asm: "Assembly", sol: "Solidity", proto: "Protocol Buffer",
    tf: "HCL", hcl: "HCL", toml: "TOML", xml: "XML", less: "Less", sass: "Sass",
    cxx: "C++", hxx: "C++", kts: "Kotlin", ps1: "PowerShell", mli: "OCaml", ml: "OCaml", json: "JSON", md: "Markdown"
};
export function fileInfo(name, bytes) {
    const extension = path.extname(name).slice(1).toLowerCase();
    return {
        path: name, version: createHash("sha256").update(bytes).digest("hex"), size: bytes.length,
        language: Object.hasOwn(langs, extension) ? langs[extension] : (path.basename(name) === "Dockerfile" ? "Dockerfile" : null)
    };
}
export function asText(bytes) {
    try { if (!bytes.includes(0)) return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); } catch { }
    return null;
}
export function directory(id) {
    if (typeof id !== "string" || !/^[\w-]{21}$/.test(id)) throw problem(400, "Invalid project ID.");
    return getProjectPath(id);
}
// Only server-generated keys are valid outside the isolated source tree.
export function assetPath(id, key) {
    if (typeof key !== "string" || !/^(?:thumbnail\.webp|release-[\w-]{21}|[a-f0-9]{64})$/.test(key)) {
        throw problem(400, "Invalid project asset.");
    }
    return path.join(directory(id), key);
}

// Leave space for other services and for writes already in progress.
export async function checkCapacity(dir, bytes, entries = 1) {
    const { bavail, bsize, files, ffree } = await statfs(dir);
    if (bavail * bsize < bytes + 512 * 1024 * 1024 || (files > 0 && ffree < 1024 + entries)) {
        throw problem(507, "Project storage is low. Try again later.");
    }
}

export async function createDirectory(id) {
    const dir = directory(id);
    await mkdir(path.dirname(dir), { recursive: true, mode: 0o700 });
    await checkCapacity(path.dirname(dir), 0);
    await mkdir(dir, { mode: 0o700 });
}
export async function store(id, version, bytes) {
    const target = assetPath(id, version);
    const dir = path.dirname(target);
    await checkCapacity(dir, bytes.length);
    const temp = path.join(dir, randomUUID());
    try {
        await writeFile(temp, bytes, { flag: "wx", mode: 0o600 });
        await rename(temp, target);
    } finally { await rm(temp, { force: true }); }
}
export function load(id, version) { return readFile(assetPath(id, version)); }
export function removeVersion(id, version) { return rm(assetPath(id, version), { force: true }); }
export function discard(id) { return rm(directory(id), { recursive: true, force: true }); }
export function cloneFile(source, destination, version) {
    return copyFile(assetPath(source, version), assetPath(destination, version), constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
}
export function manifest(value) { return typeof value === "string" ? JSON.parse(value) : value; }

export function textField(value, max, label, required = true) {
    if (typeof value !== "string" || value.length > max || !value.isWellFormed() || value.includes("\0") || (required && !value.trim())) throw problem(400, "Invalid " + label + ".");
    return label === "README" && value.trim() ? value : value.trim();
}
