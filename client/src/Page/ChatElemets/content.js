import { b64, un64, dec } from "./vault";
function check(value) {
    if (!value) throw Error("Unsupported or unsafe message or file");
}
const safe = (s) =>
    typeof s === "string" && s.trim() && s.length <= 180 && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(s);
function filename(name) {
    check(safe(name) && !/[/\\:<>]/.test(name) && name === name.trim());
    return name;
}
function textFile(data, name) {
    check(data.length <= 16384 && /\.txt$/i.test(filename(name)));
    const text = dec.decode(data);
    check(!/[\x00-\x08\x0b-\x1f\x7f<>]/.test(text.replace(/[\r\n]/g, "")));
    return { name, text, type: "Plain text" };
}
async function png(bytes) {
    check(bytes.length <= 1048576);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    check(
        view.getUint32(0) === 0x89504e47 &&
            view.getUint32(4) === 0x0d0a1a0a &&
            view.getUint32(12) === 0x49484452,
    );
    const w = view.getUint32(16),
        h = view.getUint32(20);
    check(w && h && w <= 2048 && h <= 2048 && w * h <= 2097152);
    const chunks = [bytes.slice(0, 8)];
    let end = false;
    for (let i = 8; i + 12 <= bytes.length;) {
        const length = view.getUint32(i) + 12;
        check(i + length <= bytes.length);
        const kind = String.fromCharCode(...bytes.slice(i + 4, i + 8));
        if (["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(kind)) chunks.push(bytes.slice(i, i + length));
        i += length;
        if (kind === "IEND") {
            end = i === bytes.length;
            break;
        }
    }
    check(end);
    const bitmap = await createImageBitmap(new Blob(chunks, { type: "image/png" }));
    check(bitmap.width === w && bitmap.height === h);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    if (!blob || blob.size > 94000) throw Error("Choose a smaller PNG (92 KiB after encoding)");
    return new Uint8Array(await blob.arrayBuffer());
}
export async function prepare(file, room) {
    check(file.size > 0 && file.size <= 1048576);
    const name = filename(file.name);
    const raw = new Uint8Array(await file.arrayBuffer());
    const image = raw[0] === 137;
    const kind = image ? "image" : "file";
    if (!room[kind + "s"]) throw Error("Sharing this category is disabled");
    if (image) {
        const data = await png(raw);
        return { kind, content: { name: /\.png$/i.test(name) ? name : name + ".png", data: b64(data) } };
    }
    textFile(raw, name);
    return { kind, content: { name, data: b64(raw) } };
}
export async function display(kind, content) {
    if (kind === "text") {
        check(typeof content === "string" && content.trim() && content.length <= 4000);
        return { text: content };
    }
    if (kind === "poll") {
        const { question, options } = content;
        check(
            safe(question) &&
                Array.isArray(options) &&
                options.length >= 2 &&
                options.length <= 8 &&
                options.every(safe) &&
                new Set(options).size === options.length,
        );
        return { text: question, options };
    }
    if (kind === "vote") {
        check(Number.isInteger(content) && content >= 0 && content < 8);
        return { choice: content };
    }
    if (kind === "close") {
        check(content === true);
        return {};
    }
    const { name, data } = content;
    check(typeof data === "string" && data.length <= 126000);
    if (kind === "file") return { file: textFile(un64(data), name) };
    check(kind === "image" && /\.png$/i.test(filename(name)));
    const bytes = await png(un64(data));
    return { file: { name, type: "PNG", url: "data:image/png;base64," + b64(bytes) } };
}
