import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { articlePages } from "../../../../server/shared/articles";

function renderRuns(runs) {
    return runs.map(([flags, text], index) => {
        let value = text;
        if (flags & 1) value = <strong>{value}</strong>;
        if (flags & 2) value = <em>{value}</em>;
        if (flags & 4) value = <s>{value}</s>;
        if (flags & 16) value = <code className="ar-code">{value}</code>;
        return <span key={index}>{value}</span>;
    });
}

function body(blocks, images) {
    const elements = [];
    for (let i = 0; i < blocks.length; i++) {
        const {type:Tag, runs, index, alt} = blocks[i];
        if (Tag === "image") {
            elements.push(<img key={i} src={images[index]} alt={alt} loading="lazy"/>);
        } else if (Tag === "ol" || Tag === "ul") {
            const items = [];
            do {
                items.push(<li key={i}>{renderRuns(blocks[i].runs)}</li>);
                i++;
            } while (blocks[i]?.type === Tag);
            elements.push(<Tag key={i-1}>{items}</Tag>);
            i--;
        } else if (["h2","h3","pre","p","quote"].includes(Tag)) {
            const Element = Tag === "quote" ? "blockquote" : Tag;
            elements.push(<Element key={i} className={Tag === "pre" ? "my-scroll-x" : undefined}>{runs.length ? renderRuns(runs) : <br/>}</Element>);
        }
    }
    return elements;
}

export default function Document({title, description, cover, blocks, images}) {
    const pages = articlePages(blocks);
    const [page, setPage] = useState(0);
    const top = useRef(null);
    function move(index) {
        setPage(index);
        top.current.focus({preventScroll:true});
        top.current.scrollIntoView({block:"start"});
    }
    return <article className="ar-document" ref={top} tabIndex={-1}>
        <h1>{title || "Untitled article"}</h1>
        {page === 0 && <>
            <p className="ar-summary">{description}</p>
            {cover && <img className="ar-hero" src={cover} alt=""/>}
        </>}
        <div className="ar-copy">{body(pages[page], images)}</div>
        {pages.length > 1 && <nav className="ar-pages" aria-label="Article pages">
            <button disabled={!page} onClick={() => move(page-1)}><ChevronLeft/> Previous</button>
            <span aria-live="polite">Page {page+1} of {pages.length}</span>
            <button disabled={page === pages.length-1} onClick={() => move(page+1)}>Next <ChevronRight/></button>
        </nav>}
    </article>;
}
