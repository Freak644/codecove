import { DecoratorNode, $createParagraphNode, $getNodeByKey, $isParagraphNode } from "lexical";
import { $insertNodeToNearestRoot } from "@lexical/utils";
import { X } from "lucide-react";

// Files and object URLs live only in the writer (including undo history).
export class Insert extends DecoratorNode {
    static getType() { return "article-insert"; }
    static clone(node) { return new Insert(node.__asset, node.__key); }

    constructor(asset = null, key) {
        super(key);
        this.__asset = asset;
    }

    isInline() { return false; }
    createDOM() { return document.createElement("div"); }
    updateDOM() { return false; }
    getAsset() { return this.getLatest().__asset; }
    exportJSON() { return {...super.exportJSON(), type: Insert.getType(), version: 1}; }

    decorate(editor) {
        const asset = this.getAsset();
        const key = this.getKey();
        function change(callback) {
            editor.update(() => {
                const node = $getNodeByKey(key);
                if (node) callback(node);
            });
        }
        return <div className="ar-insert" contentEditable={false}>
            {asset ? <>
                <img src={asset.url} alt={asset.alt} />
                <input placeholder="Describe this image for screen readers" aria-label="Image description"
                    maxLength={180} value={asset.alt} onKeyDown={event => event.stopPropagation()}
                    onChange={event => {
                        const alt = event.target.value;
                        change(node => { node.getWritable().__asset = {...asset, alt}; });
                    }}/>
            </> : <span>Page break</span>}
            <button type="button" aria-label={asset ? "Remove image" : "Remove page break"}
                onClick={() => change(node => node.remove())}><X size={17}/></button>
        </div>;
    }
}

export function $insertBlock(asset) {
    const node = $insertNodeToNearestRoot(new Insert(asset));
    let next = node.getNextSibling();
    if (!$isParagraphNode(next)) {
        next = $createParagraphNode();
        node.insertAfter(next);
    }
    next.selectStart();
}
