// The wire format contains only text, formatting flags and ordered image slots.
// Bit flags follow Lexical's bold, italic, strikethrough and inline-code formats.
export const pageSize = 1700;
export const bodyLimit = 5000;
export const textBlocks = ["p", "h2", "h3", "quote", "pre", "ul", "ol"];
export const lengthOf = text => Array.from(text).length;

export function articleText(blocks) {
    return blocks.flatMap(block => block.runs ? [block.runs.map(run => run[1]).join("")] : []).join("\n");
}

// Count authored characters, including explicit soft line breaks. Structural
// boundaries, image descriptions and page breaks do not consume text space.
export function articleLength(blocks) {
    let length = 0;
    for (const block of blocks) {
        for (const [, text] of block.runs || []) length += lengthOf(text);
    }
    return length;
}

export function articlePages(blocks) {
    const pages = [[]];
    let used = 0;
    let image = 0;
    function next() {
        if (pages.at(-1).length) pages.push([]);
        used = 0;
    }
    for (const block of blocks) {
        if (block.type === "break") {
            next();
            continue;
        }
        if (block.type === "image") {
            pages.at(-1).push({...block, index: image++});
            continue;
        }
        if (used >= pageSize) next();
        let part = {...block, runs: []};
        pages.at(-1).push(part);
        for (const [format, value] of block.runs) {
            const chars = Array.from(value);
            let offset = 0;
            while (offset < chars.length) {
                if (used === pageSize) {
                    next();
                    part = {...block, runs: [], continued: true};
                    pages.at(-1).push(part);
                }
                const count = Math.min(pageSize - used, chars.length - offset);
                part.runs.push([format, chars.slice(offset, offset + count).join("")]);
                used += count;
                offset += count;
            }
        }
    }
    if (pages.length > 1 && !pages.at(-1).length) pages.pop();
    return pages;
}
