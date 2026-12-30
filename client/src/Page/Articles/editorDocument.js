import { $getRoot, $isElementNode, $isTextNode } from "lexical";
import { $isListNode } from "@lexical/list";
import { Insert } from "./Insert";

function collect(node, runs) {
    if ($isListNode(node)) return;
    if ($isElementNode(node)) {
        for (const child of node.getChildren()) collect(child, runs);
        return;
    }
    const text = node.getTextContent();
    const flags = $isTextNode(node) ? node.getFormat() & 23 : 0;
    if (!text) return;
    if (runs.at(-1)?.[0] === flags) runs.at(-1)[1] += text;
    else runs.push([flags, text]);
}

// Convert only supported primitives. Never store pasted DOM, styles or URLs.
export function $document() {
    const blocks = [];
    const images = [];
    function append(node, listType) {
        if (node instanceof Insert) {
            const asset = node.getAsset();
            if (asset) images.push(asset);
            blocks.push(asset ? {type:"image", alt:asset.alt} : {type:"break"});
        } else if ($isListNode(node)) {
            for (const item of node.getChildren()) append(item, node.getTag());
        } else {
            const runs = [];
            collect(node, runs);
            const tags = {heading:node.getTag?.() === "h2" ? "h2" : "h3", quote:"quote", code:"pre"};
            const type = listType || tags[node.getType()] || "p";
            blocks.push({type, runs});
            if (listType) node.getChildren().filter($isListNode).forEach(child => append(child));
        }
    }
    for (const node of $getRoot().getChildren()) append(node);
    while (blocks.at(-1)?.runs?.length === 0) blocks.pop();
    return {blocks, images};
}
