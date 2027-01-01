import ReadyImage from "../../components/loading/ReadyImage";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "react-toastify";
import Highlighter from "react-syntax-highlighter/dist/esm/prism-async-light";
import oneDark from "react-syntax-highlighter/dist/esm/styles/prism/one-dark";
import { Author } from "./ArticleMeta";

function CodeSample({runs, measuring}) {
    const text = runs.map(run => run[1]).join("");
    const [copied, setCopied] = useState(false);
    async function copy() {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
        } catch {
            toast.error("Select the code and copy it manually.");
        }
    }
    return <div className="bk-code">
        <div><span>Code</span>
            <button onClick={copy} aria-label={copied ? "Code copied" : "Copy code"}>
                {copied ? <Check/> : <Copy/>}
            </button>
        </div>
        {measuring ? <pre className="my-scroll-visible">{text}</pre> :
            <Highlighter className="my-scroll-visible" language="javascript" style={oneDark}>{text}</Highlighter>}
    </div>;
}

export function BookBlock({block, images, measuring = false}) {
    const {type, runs, index, alt, ordinal, continued} = block;
    if (type === "image") {
        return <figure className="bk-picture relative">
            {!measuring && <ReadyImage retry src={images[index]} alt={alt}/>}
        </figure>;
    }
    if (type === "pre") return <CodeSample runs={runs} measuring={measuring}/>;
    const Tag = {h2:"h2",h3:"h3",quote:"blockquote"}[type] || "p";
    const item = type === "ul" || type === "ol";
    return <Tag className={item ? "bk-item" : undefined}
        data-marker={item && !continued ? (ordinal ? ordinal+"." : "•") : undefined}>
        {runs.map(([flags, value], i) => <span key={i}
            className={flags & 16 ? "bk-inline" : undefined}
            style={{
                fontWeight:flags & 1 ? "bold" : undefined,
                fontStyle:flags & 2 ? "italic" : undefined,
                textDecoration:flags & 4 ? "line-through" : undefined,
            }}>{value}</span>)}
    </Tag>;
}

export function Opening({doc, post}) {

    const cover = doc.has_cover ? post.images_url?.[0] : null;
    return <div className="bk-opening">
        <h1 data-long={doc.title.length > 60}>{doc.title}</h1>
        <div className="bk-author">
            <Author post={post}/><span>·</span><span>{doc.minutes || 1} min read</span>
        </div>
        {cover && <div className="relative"><ReadyImage retry className="ar-hero" src={cover} alt=""/></div>}
        {doc.description && <p>{doc.description}</p>}
    </div>;
}
