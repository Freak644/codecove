export const ZIP_GUIDE = "Use one simple ZIP containing the project folders and files. Remove archives inside it.";
export const SOURCE_LIMIT = 2 * 1024 * 1024;
export const TOTAL_LIMIT = 20 * 1024 * 1024;
export const archiveName = name => /\.(zip|jar|war|apk|whl|docx|xlsx|pptx)$/i.test(name);

export function releaseLinkPrompt(file) {
    if (!file) return "";
    if (file.size > 20_000_000) return "This release exceeds 20 MB. Paste an HTTPS download link instead.";
    if (archiveName(file.name)) return "ZIP releases require an external download. Paste an HTTPS link below.";
    return "";
}

export function zipContent(bytes) {
    if (bytes.length < 4) return false;
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
    if ([0x504b0304, 0x504b0506, 0x504b0708].includes(header)) return true;
    for (let i = Math.max(0, bytes.length - 65557); i <= bytes.length - 4; i++) {
        if (bytes[i] === 80 && bytes[i + 1] === 75 && bytes[i + 2] === 5 && bytes[i + 3] === 6) return true;
    }
    return false;
}

// Bound directory records (including empty folders) before JSZip allocates an object per entry.
export function checkDirectory(buffer, remainingFiles, remainingBytes) {
    const view = new DataView(buffer);
    const word = i => view.getUint16(i, true);
    const dword = i => view.getUint32(i, true);
    const invalid = () => new Error("Choose a simple, single-volume ZIP with ordinary project files.");
    let end = buffer.byteLength - 22;
    const earliest = Math.max(0, end - 65535);
    while (end >= earliest && (dword(end) !== 0x06054b50 || end + 22 + word(end + 20) !== buffer.byteLength)) end--;
    if (end < earliest || word(end + 4) || word(end + 6) || word(end + 10) > 512) throw invalid();
    let cursor = dword(end + 16), entries = 0, files = 0, total = 0;
    if (cursor + dword(end + 12) !== end) throw invalid();
    while (cursor < end) {
        if (++entries > 512 || cursor + 46 > end || dword(cursor) !== 0x02014b50) throw invalid();
        const size = dword(cursor + 24), length = word(cursor + 28);
        const next = cursor + 46 + length + word(cursor + 30) + word(cursor + 32);
        if (next > end || !length || (word(cursor + 8) & 1)) throw invalid();
        if (view.getUint8(cursor + 46 + length - 1) !== 47) {
            total += size;
            if (++files > remainingFiles || total > remainingBytes || size > SOURCE_LIMIT) throw new Error("Expanded ZIP exceeds the source limits.");
        }
        cursor = next;
    }
    if (entries !== word(end + 10) || !files) throw invalid();
}
