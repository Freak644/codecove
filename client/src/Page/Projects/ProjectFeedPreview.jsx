import { BookOpen } from "lucide-react";
import { marked } from "marked";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import "./projectFeed.css";

// Keep the feed text-only. Never load README embeds or render repository HTML.
function prose(tokens = []) {
    return tokens.map(token => {
        if (token.type === "image") return "";
        if (token.tokens) return prose(token.tokens);
        if (token.type === "br") return " ";
        return token.type === "text" || token.type === "escape" ? token.text : "";
    }).join("").trim();
}

function introduction(markdown) {
    const blocks = marked.lexer((markdown || "").slice(0, 480));
    const lines = blocks.filter(block => ["heading", "paragraph"].includes(block.type))
        .map(block => ({heading: block.type === "heading", text: prose(block.tokens)}))
        .filter(line => line.text);
    const title = lines[0]?.heading ? lines.shift().text : "";
    const text = lines.find(line => !line.heading)?.text || "";
    return {title, text: text.length > 180 ? text.slice(0, 179).trimEnd() + "…" : text};
}

export default function ProjectFeedPreview({post}) {
    const [brokenCover, setBrokenCover] = useState(null);
    const image = post.images_url?.[0];
    const cover = image && image !== brokenCover;
    const {title, text} = useMemo(() => introduction(post.readmePreview), [post.readmePreview]);
    if (!cover && !title && !text) return null;
    const url = "/project/" + post.post_id;
    return <div className="project-feed-preview">
        {cover && <Link to={url} aria-label="Open project" className="project-feed-cover">
            <img src={image} loading="lazy" decoding="async" alt="" onError={() => setBrokenCover(image)} />
        </Link>}
        {(title || text) && <Link to={url + "?tab=overview#project-files"} className="project-feed-readme">
            <span><BookOpen size={14} />README.md</span>
            {title && <strong>{title}</strong>}
            {text && <p>{text}</p>}
        </Link>}
    </div>;
}
