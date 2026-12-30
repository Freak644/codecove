import { articleLength, articleText, bodyLimit, lengthOf, textBlocks } from "../../../shared/articles.js";

function isText(value, limit) {
    return typeof value === "string" && value.isWellFormed() &&
        !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value) && lengthOf(value) <= limit;
}

export function parseArticle(raw, files, ValidationError) {
    const check = (valid, message = "Invalid article format.") => {
        if (!valid) throw new ValidationError(message);
    };
    check(typeof raw === "string" && Buffer.byteLength(raw) <= 65536, "Article document exceeds 64 KiB.");
    let doc;
    try {
        doc = JSON.parse(raw);
    } catch {
        throw new ValidationError("Invalid article document.");
    }
    check(doc && typeof doc === "object" && Object.keys(doc).length === 4);
    const {title, description, cover, blocks} = doc;
    check(isText(title, 100) && title.trim() && !title.includes("\n"), "Enter a title of up to 100 characters.");
    check(isText(description, 300) && description.trim(), "Enter a description of up to 300 characters.");
    check(typeof cover === "boolean" && Array.isArray(blocks) && blocks.length <= 500);
    let images = 0;
    let breaks = 0;
    for (const block of blocks) {
        check(block && typeof block === "object");
        const fields = Object.keys(block).length;
        if (block.type === "image") {
            check(fields === 2 && isText(block.alt, 180));
            images++;
        } else if (block.type === "break") {
            check(fields === 1 && ++breaks <= 30, "Use at most 30 page breaks.");
        } else {
            check(fields === 2 && textBlocks.includes(block.type) && Array.isArray(block.runs));
            for (const run of block.runs) {
                check(Array.isArray(run) && run.length === 2 && Number.isInteger(run[0]) &&
                    run[0] >= 0 && run[0] <= 23 && !(run[0] & 8) && isText(run[1], bodyLimit));
            }
        }
    }
    check(images <= 2 && files === images + Number(cover), "Attach the selected cover and up to two inline images.");
    const text = articleText(blocks);
    check(text.trim() && articleLength(blocks) <= bodyLimit, "Write an article body of up to 5,000 characters.");
    return {title:title.trim(), description:description.trim(), cover, blocks,
        minutes:Math.max(1, Math.ceil(text.trim().split(/\s+/u).length / 220))};
}

// Compatibility with the original caption-only API. Keep the text intact for
// detail reads and edits, but derive bounded listing fields using code points.
export function legacyArticle(caption, hasCover) {
    const [first, ...rest] = caption.split("\n");
    const line = Array.from(first);
    const summary = rest.join(" ") || line.slice(100).join("");
    return {
        title: line.slice(0, 100).join(""),
        description: Array.from(summary).slice(0, 300).join(""),
        cover: hasCover,
        minutes: Math.max(1, Math.ceil(caption.trim().split(/\s+/u).length / 220)),
        legacy: true,
        blocks: [{type:"p", runs:[[0, caption]]}],
    };
}
