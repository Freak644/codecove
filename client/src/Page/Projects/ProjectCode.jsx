import { useMemo, useState } from "react";
import Highlighter from "react-syntax-highlighter/dist/esm/prism-async-light";
import oneDark from "react-syntax-highlighter/dist/esm/styles/prism/one-dark";

const aliases = {
    js: "javascript", mjs: "javascript", cjs: "javascript", ts: "typescript", py: "python", rs: "rust", rb: "ruby",
    sh: "bash", zsh: "bash", h: "c", hpp: "cpp", cc: "cpp", cxx: "cpp", cs: "csharp", fs: "fsharp", kt: "kotlin",
    yml: "yaml", md: "markdown", html: "markup", xml: "markup", svg: "markup", vue: "markup", svelte: "markup",
    ps1: "powershell", tf: "hcl", pl: "perl", ex: "elixir", exs: "elixir", erl: "erlang", hs: "haskell",
    ipynb: "json", lock: "json", dart: "dart", gql: "graphql", dockerfile: "docker", makefile: "makefile"
};

export default function ProjectCode({ path, text }) {
    const ext = path.split("/").at(-1).split(".").at(-1).toLowerCase();
    const language = Object.hasOwn(aliases, ext) ? aliases[ext] : ext;
    const pages = useMemo(() => {
        const result = [];
        let offset = 0, line = 1;
        while (offset < text.length) {
            const limit = Math.min(offset + 24000, text.length);
            const boundary = limit === text.length ? -1 : text.lastIndexOf("\n", limit - 1);
            const end = boundary < offset ? limit : boundary + 1;
            const chunk = text.slice(offset, end);
            result.push({ text: chunk, line });
            line += (chunk.match(/\n/g) || []).length;
            offset = end;
        }
        return result;
    }, [text]);
    const [index, setIndex] = useState(0);
    const page = Math.min(index, pages.length - 1);
    if (!pages.length || !Highlighter.supportedLanguages.includes(language)) {
        return <pre className="pj-code my-scroll-visible"><code>{text}</code></pre>;
    }
    return <>{pages.length > 1 && <div className="pj-toolbar">
        <button type="button" disabled={page === 0} onClick={() => setIndex(page - 1)}>Previous</button>
        <span>Code page {page + 1} of {pages.length}</span>
        <button type="button" disabled={page === pages.length - 1} onClick={() => setIndex(page + 1)}>Next</button>
    </div>}<Highlighter className="my-scroll-visible" language={language} startingLineNumber={pages[page].line} style={oneDark} showLineNumbers customStyle={{
        margin: 0, maxHeight: "55vh",
        fontSize: ".83rem", background: "var(--color-skin-bg)"
    }}>{pages[page].text}</Highlighter></>;
}
