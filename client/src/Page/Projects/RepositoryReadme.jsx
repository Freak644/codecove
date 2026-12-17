import { createElement, useEffect, useMemo, useState } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { BookOpen } from "lucide-react";
import { encodePath } from "./repositoryPaths";

function DraftImage({ file, alt }) {
    const [url, setUrl] = useState("");
    useEffect(() => {
        const image = URL.createObjectURL(file);
        setUrl(image);
        return () => URL.revokeObjectURL(image);
    }, [file]);
    return url && <img src={url} alt={alt || ""} />;
}
export default function RepositoryReadme({ text, path = "README.md", project, branch, navigate }) {
    const fragment = useMemo(() => DOMPurify.sanitize(marked.parse(text.slice(0, 512 * 1024), { gfm: true, async: false }), {
        RETURN_DOM_FRAGMENT: true,
        ALLOWED_TAGS: ["h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "blockquote", "ul", "ol", "li", "input", "em", "strong", "del",
            "code", "pre", "a", "img", "table", "thead", "tbody", "tr", "th", "td", "details", "summary", "kbd", "sub", "sup", "div", "span"],
        ALLOWED_ATTR: ["href", "src", "alt", "type", "checked", "start"]
    }), [text]);
    function resolve(url) {
        if (!url || /^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(url)) return null;
        try {
            const file = new URL(url, "https://repository.invalid/" + encodePath(path));
            return { path: decodeURIComponent(file.pathname.slice(1)), hash: file.hash };
        } catch { return null; }
    }
    const base = project.github_repo && "https://github.com/" + project.github_repo;
    function Link({ href, children }) {
        const ref = resolve(href);
        if (!ref) return <a href={href}>{children}</a>;
        if (base) return <a href={base + "/blob/" + encodeURIComponent(branch || "HEAD") + "/" + encodePath(ref.path) + ref.hash}>{children}</a>;
        const kind = project.files.some(f => f.path === ref.path) ? "blob" : "tree";
        const dest = { kind, path: ref.path };
        return <a href={project.post_id ? "/project/" + project.post_id + "/" + kind + "/" + encodePath(ref.path) + ref.hash : "#"}
            onClick={e => { if (navigate && !e.metaKey && !e.ctrlKey) { e.preventDefault(); navigate(dest); } }}>{children}</a>;
    }
    function Image({ src, alt }) {
        const ref = resolve(src);
        if (!ref) return <img src={src} loading="lazy" alt={alt || ""} />;
        if (base) return <img loading="lazy" alt={alt || ""} src={"https://raw.githubusercontent.com/" + project.github_repo + "/" + encodeURIComponent(branch || "HEAD") + "/" + encodePath(ref.path)} />;
        const source = project.files.find(f => f.path === ref.path);
        if (source && /\.(png|jpe?g|webp|gif)$/i.test(source.path)) {
            if (source.file) return <DraftImage file={source.file} alt={alt} />;
            return <img loading="lazy" alt={alt || ""} src={"/myServer/projects/" + project.post_id + "/file?" + new URLSearchParams({ path: source.path, image: "1" })} />;
        }
        return <Link href={src}>{alt || ref.path}</Link>;
    }
    function render(node, key) {
        if (node.nodeType === 3) return node.textContent;
        if (node.nodeType !== 1) return null;
        const tag = node.localName;
        const children = Array.from(node.childNodes, render);
        if (tag === "a") return <Link key={key} href={node.getAttribute("href")}>{children}</Link>;
        if (tag === "img") return <Image key={key} src={node.getAttribute("src")} alt={node.getAttribute("alt")} />;
        if (tag === "input") return node.getAttribute("type") === "checkbox" ?
            <input key={key} type="checkbox" checked={node.hasAttribute("checked")} disabled /> : null;
        if (tag === "br" || tag === "hr") return createElement(tag, { key });
        const props = { key };
        if (tag === "pre") props.className = "my-scroll-x";
        if (tag === "ol" && node.hasAttribute("start")) props.start = Number(node.getAttribute("start"));
        return createElement(tag, props, children);
    }
    return <article className="pj-readme my-scroll-x"><header><BookOpen size={16} />{path}</header>
        {Array.from(fragment.childNodes, render)}{text.length > 512 * 1024 && <p>Long README preview truncated. Open the file to read its full source.</p>}</article>;
}
