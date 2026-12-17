const apiRoot = "https://api.github.com/repos/";
const encodePath = path => path.split("/").map(encodeURIComponent).join("/");

async function request(repo, suffix, signal, { optional = false, raw = false } = {}) {
    const response = await fetch(apiRoot + repo + suffix, {
        signal, credentials: "omit", headers: { Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json" },
    });
    if (optional && response.status === 404) return null;
    if (!response.ok) {
        if (response.status === 403 || response.status === 429) throw new Error("GitHub temporarily limited access. Try again later or open the repository.");
        throw new Error(response.status === 404 ? "This repository or file is no longer public." : "GitHub could not load this repository.");
    }
    return response;
}

export async function publicRepoUrl(value) {
    const match = /^https:\/\/github\.com\/([\w-]{1,39})\/([\w.-]{1,100})\/?$/i.exec(value.trim());
    const name = match?.[2].replace(/\.git$/i, "");
    if (!name || /^\.+$/.test(name)) throw new Error("Enter a public GitHub repository URL.");
    const repo = match[1] + "/" + name;
    const response = await request(repo, "", undefined);
    return (await response.json()).html_url;
}

export async function repositoryInfo(repo, signal) {
    const [info, languages, contributors, readme] = await Promise.all([
        request(repo, "", signal).then(r => r.json()),
        request(repo, "/languages", signal).then(r => r.json()),
        githubContributors(repo, 1, signal),
        githubReadme(repo, signal),
    ]);
    return { info, languages, contributors, readme: readme.text, readmePath: readme.path };
}

export async function githubReadme(repo, signal) {
    const response = await request(repo, "/readme", signal, { optional: true });
    if (!response) return { text: "", path: "README.md" };
    const data = await response.json();
    const text = data.encoding === "base64" && data.size <= 512 * 1024 ?
        new TextDecoder().decode(Uint8Array.from(atob(data.content), c => c.charCodeAt(0))) : "";
    return { text, path: data.path || "README.md" };
}
export async function githubContributors(repo, page, signal) {
    const response = await request(repo, "/contributors?per_page=50&page=" + page, signal);
    const rows = response.status === 204 ? [] : await response.json();
    return { rows, next: response.headers.get("link")?.includes('rel="next"') ? page + 1 : null };
}

export async function githubDirectory(repo, path, signal) {
    const response = await request(repo, "/contents/" + encodePath(path), signal, { optional: !path });
    if (!response) return [];
    const entries = await response.json();
    return entries.map(({ path, name, type, size, html_url }) => ({ path, name, type, size, url: html_url }));
}

export async function githubText(repo, path, signal) {
    const response = await request(repo, "/contents/" + encodePath(path), signal, { raw: true });
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > 2 * 1024 * 1024 || bytes.includes(0)) return null;
    try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
    catch { return null; }
}
export function editorUrl(repo) {
    return "https://github.dev/" + repo;
}
