// A mention is a standalone handle in prose. Ignore code, links, URLs, escapes and email addresses.
const tokens = /\x60\x60\x60[\s\S]*?(?:\x60\x60\x60|$)|~~~[\s\S]*?(?:~~~|$)|\x60[^\x60\n]*\x60|\\@|https?:\/\/[^\s]+|!?\[[^\]\n]*\]\([^)\n]*\)|<[^>\n]*>|(?<![\p{L}\p{N}_.+\/@-])@([a-z0-9_]{1,50})(?![\p{L}\p{N}_])/giu;
export const mentionLimit = 2;
export const mentionError = "Mention up to two different people per post or project.";

export function mentions(text = "") {
    const names = new Set();
    for (const match of text.matchAll(tokens)) {
        if (match[1]) names.add(match[1].toLowerCase());
        if (names.size > mentionLimit) break;
    }
    return [...names];
}

export function linkMentions(text = "") {
    return text.replace(tokens, (raw, handle) =>
        handle ? "[" + raw + "](/Lab/" + handle.toLowerCase() + ")" : raw);
}
