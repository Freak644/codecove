import { useEffect, useRef, useState } from "react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createParagraphNode, $getSelection, $isRangeSelection, $setSelection,
    FORMAT_TEXT_COMMAND, UNDO_COMMAND, REDO_COMMAND } from "lexical";
import { $setBlocksType } from "@lexical/selection";
import { HeadingNode, QuoteNode, $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import { ListNode, ListItemNode, INSERT_UNORDERED_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND, REMOVE_LIST_COMMAND } from "@lexical/list";
import { CodeNode, $createCodeNode } from "@lexical/code";
import { Bold, Italic, Strikethrough, List, ListOrdered, Quote, Code, SquareCode, ImagePlus, SeparatorHorizontal, Undo2, Redo2 } from "lucide-react";
import { $insertBlock, Insert } from "./Insert";
import { $document } from "./editorDocument";

const config = {
    namespace: "EchoNexyArticle",
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, CodeNode, Insert],
    theme: {code:"my-scroll-x", text:{bold:"font-bold", italic:"italic", strikethrough:"line-through", code:"ar-code"}},
    onError(error) { throw error; },
};

function Toolbar({choose, count, disabled}) {
    const [editor] = useLexicalComposerContext();
    const input = useRef(null);
    const cursor = useRef(null);
    const [state, setState] = useState({});
    useEffect(() => {
        editor.setEditable(!disabled);
    }, [editor, disabled]);
    useEffect(() => editor.registerUpdateListener(({editorState}) => editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        cursor.current = selection.clone();
        const node = selection.anchor.getNode().getTopLevelElement();
        setState({
            block: node?.getTag?.() || node?.getType(),
            bold:selection.hasFormat("bold"), italic:selection.hasFormat("italic"),
            strikethrough:selection.hasFormat("strikethrough"), code:selection.hasFormat("code"),
        });
    })), [editor]);

    function update(callback) {
        editor.update(() => {
            if (!$getSelection() && cursor.current) $setSelection(cursor.current.clone());
            callback();
        });
        editor.focus();
    }
    function block(type) {
        update(() => {
            const selection = $getSelection();
            if (!$isRangeSelection(selection)) return;
            const create = {paragraph:$createParagraphNode, quote:$createQuoteNode, code:$createCodeNode,
                h2:() => $createHeadingNode("h2"), h3:() => $createHeadingNode("h3")};
            $setBlocksType(selection, create[type === state.block ? "paragraph" : type]);
        });
    }
    function button(Icon, label, action, active, unavailable) {
        return <button type="button" title={label} aria-label={label} aria-pressed={active}
            disabled={unavailable} onMouseDown={event => event.preventDefault()} onClick={action}><Icon size={19}/></button>;
    }
    const format = type => () => update(() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, type));
    const list = (tag, command) => () => update(() =>
        editor.dispatchCommand(state.block === tag ? REMOVE_LIST_COMMAND : command));
    return <fieldset className="ar-tools" aria-label="Formatting" disabled={disabled}>
        <select aria-label="Text style" value={["h2","h3","quote","code"].includes(state.block) ? state.block : "paragraph"}
            onChange={e => block(e.target.value)}>
            <option value="paragraph">Paragraph</option>
            <option value="h2">Heading</option>
            <option value="h3">Subheading</option>
            <option value="quote">Quote</option>
            <option value="code">Code block</option>
        </select>
        <i/>
        {button(Bold,"Bold",format("bold"),state.bold)}
        {button(Italic,"Italic",format("italic"),state.italic)}
        {button(Strikethrough,"Strikethrough",format("strikethrough"),state.strikethrough)}
        <i/>
        {button(List,"Bullet list",list("ul",INSERT_UNORDERED_LIST_COMMAND),state.block === "ul")}
        {button(ListOrdered,"Numbered list",list("ol",INSERT_ORDERED_LIST_COMMAND),state.block === "ol")}
        <i/>
        {button(Quote,"Quote",() => block("quote"),state.block === "quote")}
        {button(Code,"Inline code",format("code"),state.code)}
        {button(SquareCode,"Code block",() => block("code"),state.block === "code")}
        <i/>
        {button(SeparatorHorizontal,"Insert page break",() => update(() => $insertBlock(null)))}
        {button(ImagePlus,"Insert image",() => input.current.click(),undefined,count >= 2)}
        <input hidden ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Inline image"
            onChange={async event => {
                const file = event.target.files[0];
                event.target.value = "";
                if (!file || count >= 2) return;
                const asset = await choose(file);
                if (asset && editor.getRootElement()) update(() => $insertBlock(asset));
            }}/>
        <i/>
        {button(Undo2,"Undo",() => editor.dispatchCommand(UNDO_COMMAND))}
        {button(Redo2,"Redo",() => editor.dispatchCommand(REDO_COMMAND))}
    </fieldset>;
}

export default function Editor({onChange, ...props}) {
    return <div className="ar-editor">
        <LexicalComposer initialConfig={config}>
            <Toolbar {...props}/>
            <div className="ar-area">
                <RichTextPlugin contentEditable={<ContentEditable className="ar-copy ar-editable" aria-label="Article body"/>}
                    placeholder={<span className="ar-placeholder">Start writing…</span>} ErrorBoundary={LexicalErrorBoundary}/>
            </div>
            <HistoryPlugin/>
            <ListPlugin/>
            <OnChangePlugin ignoreSelectionChange ignoreHistoryMergeTagChange={false}
                onChange={state => onChange(state.read($document))}/>
        </LexicalComposer>
    </div>;
}
