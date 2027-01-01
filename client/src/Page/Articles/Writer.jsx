import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, ImagePlus, Pencil, X } from "lucide-react";
import axios from "axios";
import { articleLength, articlePages, articleText, bodyLimit, lengthOf } from "../../../../server/shared/articles";
import Document from "./Document";
import Editor from "./Editor";
import "./articles.css";
import "./writer.css";

export default function Writer() {
    const navigate = useNavigate();
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [topics, setTopics] = useState("");
    const [cover, setCover] = useState(null);
    const [{blocks, images}, setDocument] = useState({blocks:[],images:[]});
    const [preview, setPreview] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const files = useRef(new Set());
    const pending = useRef(false);
    const attempt = useRef({});
    const scroll = useRef(null);
    const position = useRef(0);
    const text = articleText(blocks);
    const count = articleLength(blocks);
    const pages = articlePages(blocks).length;
    const dirty = !!(title || description || cover || text || images.length || topics);

    useEffect(() => {
        const urls = files.current;
        return () => urls.forEach(url => URL.revokeObjectURL(url));
    }, []);
    useEffect(() => {
        if (!dirty) return;
        function warn(event) {
            event.preventDefault();
            event.returnValue = "";
        }
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    function choose(file) {
        if (!["image/jpeg","image/png","image/webp"].includes(file.type) || !file.size || file.size > 3*1024*1024) {
            setError("Choose a JPG, PNG or WebP up to 3 MB.");
            return;
        }
        const url = URL.createObjectURL(file);
        files.current.add(url);
        setError("");
        return {file, url, alt:""};
    }
    function togglePreview() {
        if (!preview) position.current = scroll.current.scrollTop;
        setPreview(!preview);
        requestAnimationFrame(() => scroll.current?.scrollTo(0, preview ? position.current : 0));
    }
    async function publish() {
        if (pending.current) return;
        if (!title.trim() || !description.trim() || !text.trim()) return setError("Enter a title, description and article body.");
        if (count > bodyLimit) return setError("Shorten the article to 5,000 characters.");
        if (blocks.length > 500 || blocks.filter(b => b.type === "break").length > 30)
            return setError("Use up to 500 blocks and 30 page breaks.");
        const tags = [...new Set(topics.split(",").map(s => s.trim().replace(/^#+/, "").toLowerCase()).filter(Boolean))];
        if (tags.length > 5 || tags.some(tag => tag.length > 50)) return setError("Use up to five topics, each up to 50 characters.");
        const article = JSON.stringify({title, description, cover:!!cover, blocks});
        if (new Blob([article]).size > 65536) return setError("Too much formatting. Simplify the article and retry.");
        const assets = cover ? [cover,...images] : images;
        const signature = JSON.stringify([article, tags, assets.map(item => item.url)]);
        if (attempt.current.signature !== signature) attempt.current = {signature,key:crypto.randomUUID()};
        pending.current = true;
        setBusy(true);
        setError("");
        try {
            const form = new FormData();
            form.set("postType","article");
            form.set("article",article);
            form.set("canComment","true");
            form.set("canSave","true");
            if (tags.length) {
                const {data} = await axios.post("/myServer/writePost/handleTag", {tagArray:tags});
                form.set("tags",JSON.stringify(data.tags_withId));
            }
            for (const asset of assets) form.append("postFiles",asset.file);
            const {data} = await axios.post("/myServer/writePost/CreatePost", form, {
                headers:{"Idempotency-Key":attempt.current.key},
            });
            if (scroll.current) navigate("/Articles/" + data.postData.post_id,{replace:true});
        } catch (e) {
            setError(e.response?.data?.err || "Publishing failed. Your work is still here. Please retry.");
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }
    return <main ref={scroll} className="ar-page ar-writer my-scroll-visible text-skin-text bg-skin-bg">
        <div className="ar-workspace">
            <div className="ar-bar">
                <Link to="/Articles" onClick={e => {
                    if (dirty && !window.confirm("Discard this unpublished article?")) e.preventDefault();
                }}><ArrowLeft/> Articles</Link>
                <button className="ar-outline" disabled={busy} onClick={togglePreview}>
                    {preview ? <><Pencil/> Edit</> : <><Eye/> Preview</>}
                </button>
                <button className="ar-primary" onClick={publish} disabled={busy}>{busy ? "Publishing…" : "Publish article"}</button>
            </div>
            {error && <p role="alert">{error}</p>}
            {preview && <Document {...{title, description, blocks}} cover={cover?.url} images={images.map(asset => asset.url)}/>}
            <fieldset className="ar-form" hidden={preview} disabled={busy}>
                <h1>Write an article</h1>
                <label><span>Title <small>{lengthOf(title)} / 100</small></span>
                    <input value={title} placeholder="Give your article a title" maxLength={100}
                        onChange={e => setTitle(e.target.value)}/>
                </label>
                <label><span>Description <small>{lengthOf(description)} / 300</small></span>
                    <textarea className="my-scroll-visible" value={description} placeholder="Write a short summary for the feed" rows={3} maxLength={300}
                        onChange={e => setDescription(e.target.value)}/>
                </label>
                <div className="ar-cover">
                    {cover && <img src={cover.url} alt="Cover preview"/>}
                    <label className="ar-outline"><ImagePlus/>{cover ? "Change cover" : "Add cover image"}
                        <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
                            onChange={e => {
                                const file = e.target.files[0];
                                e.target.value = "";
                                const asset = file && choose(file);
                                if (asset) setCover(asset);
                            }}/>
                    </label>
                    {cover ? <button aria-label="Remove cover" onClick={() => setCover(null)}><X/></button>
                        : <small>Optional · JPG, PNG or WebP up to 3 MB</small>}
                </div>
                <div className="ar-body-label">Article body <small data-over={count > bodyLimit}>{count} / {bodyLimit}</small></div>
                <Editor onChange={setDocument} choose={choose} count={images.length} disabled={busy}/>
                <div className="ar-hint"><small>{pages} {pages === 1 ? "page" : "pages"} · Automatic breaks at 1,700 characters</small>
                    <small>{images.length} / 2 inline images</small></div>
                <label><span>Topics <small>Optional</small></span>
                    <input value={topics} placeholder="Up to five topics, separated by commas" maxLength={258}
                        onChange={e => setTopics(e.target.value)}/>
                </label>
            </fieldset>
        </div>
    </main>;
}
