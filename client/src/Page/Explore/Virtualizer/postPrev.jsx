import Badges from "../../../components/safety/Badges";
import ReadyImage, { ThumbnailLink } from "../../../components/loading/ReadyImage";
import { avatarSrc } from "../../../utils/avatar.js";
import { debounceClick } from "../../../utils/debounceFun.js";
import { PostActionButton } from "../../DashboardLayout/miniCom/PostActions";
import { useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bookmark, Code2, EllipsisVertical, Eye, FileText, Heart, Image, MessageSquare } from "lucide-react";
import axios from "axios";
import { toast } from "react-toastify";
import { formatCount } from "../../../utils/formatCount";
import { univPostStore } from "../../../lib/basicUserinfo";

const pending = new Set();

function age(date) {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
    if (minutes < 1) return "just now";
    if (minutes < 60) return minutes + "m ago";
    if (minutes < 1440) return Math.floor(minutes / 60) + "h ago";
    return Math.floor(minutes / 1440) + "d ago";
}

export default function PostPreview({ post, onTag, onUpdate }) {
    const { post_id: id, ownerName, username, created_at, cover } = post;
    const location = useLocation();
    const target = post.post_moment === "article" ? { to: "/Articles/" + id, state: { background:location } } : post.post_moment === "project" ? { to: "/project/" + id } : { to: "/post/" + id, state: { background: location } };

    const [busy, setBusy] = useState({});
    const menu = useRef(null);
    const type = ["project", "article"].includes(post.post_moment) ? post.post_moment : "moment";
    const Icon = type === "project" ? Code2 : type === "article" ? FileText : Image;
    const [first, ...rest] = (post.excerpt || "").trim().split(/\n+/);
    const title = first.replace(/^#{1,6}\s+/, "") || type[0].toUpperCase() + type.slice(1);
    const canSave = Boolean(post.canSave) && post.canSave !== "0";
    async function toggle(action) {
        const key = id + ":" + action;
        if (pending.has(key)) return;
        pending.add(key);
        setBusy(current => ({ ...current, [action]: true }));
        try {
            const like = action === "like";
            const { data } = await axios.post("/myServer/writePost/" + (like ? "addStar" : "savePost"),
                like ? { post_id: id, active: !post.isLiked } : { pst_id: id, active: !post.isSaved });
            const changes = like ? {
                isLiked: data.isLiked,
                isDisliked: data.isDisliked, totalDislike: data.totalDislike, totalLike: data.totalLike,
            } : { isSaved: data.isSaved };
            onUpdate(id, changes);
            const store = univPostStore.getState();
            if (store.postsById[id]) store.setUnivPost({ [id]: changes });
        } catch (error) {
            toast.error(error.response?.data?.err || "Could not update this post.");
        } finally {
            pending.delete(key);
            setBusy(current => ({ ...current, [action]: false }));
        }
    }
    return <article className={'ex-card ex-' + type}>
        <div className="ex-byline">
            <Link to={'/Lab/' + encodeURIComponent(username)} state={{ surface: "explore", sourcePostId: id }} className="ex-author">
                <span className="ex-avatar">{ownerName?.[0]}{post.avatar && <ReadyImage src={avatarSrc(post.avatar)} alt="" loading="lazy" onError={event => {event.currentTarget.hidden = true;}} />}</span>
                <span><strong>{ownerName}<Badges username={username} verified={post.verified}/></strong>
                    <small>@{username} · <time dateTime={created_at}>{age(created_at)}</time></small>
                </span>
            </Link>
            <span className="ex-badge">{type}</span>
            <details ref={menu} className="ex-menu" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) menu.current.open = false; }}
                onKeyDown={event => { if (event.key === "Escape") { menu.current.open = false; menu.current.querySelector("summary").focus(); } }}>
                <summary aria-label="Post options"><EllipsisVertical size={17} /></summary>
                <div><Link {...target}>Open post</Link><button onClick={async () => {
                    menu.current.open = false;
                    try { await navigator.clipboard.writeText(new URL(target.to, window.location.origin).href); toast.success("Post link copied"); }
                    catch { toast.error("Could not copy the link"); }
                }}>Copy link</button>
                    <PostActionButton post={post} onUpdate={onUpdate} closeMenu={() => { menu.current.open = false; }} />
                </div>
            </details>
        </div>
        {cover ? <ThumbnailLink {...target} className="ex-preview" src={cover} aria-label={'Read ' + title}/>
            : <Link {...target} className="ex-preview" aria-label={'Read ' + title}><Icon aria-hidden="true"/></Link>}
        <div className="ex-copy"><Link {...target}><h2>{title}</h2>{rest.length > 0 && <p>{rest.join(" ")}</p>}</Link>
            <div className="ex-tags">{post.tags.slice(0, 3).map(t => <button key={t.tag_id} onClick={() => onTag(t.tag_name)}>#{t.tag_name}</button>)}</div>
        </div>
        <footer><Link {...target} aria-label={"View post, " + post.totalViews + " views"} title="Unique viewers"><Eye size={19}/>{formatCount(post.totalViews)}</Link>
            <Link {...target} to={type === "project" ? target.to + "?tab=comments#project-files" : type === "article" ? target.to+"#comments" : target.to} aria-label={post.totalComment + " comments"}><MessageSquare size={17}/>{formatCount(post.totalComment)}</Link>
            <button aria-label="Like post" aria-pressed={Boolean(post.isLiked)} className="ex-like" disabled={busy.like} onClick={debounceClick("post:like:" + id, () => toggle("like"))}>
                <Heart size={19}/>{Boolean(post.likeCount) && formatCount(post.totalLike)}</button>
            <button aria-label="Save post" aria-pressed={Boolean(post.isSaved)} disabled={!canSave || busy.save} className="ex-bookmark" onClick={debounceClick("post:save:" + id, () => toggle("save"))}><Bookmark size={19}/></button>
        </footer>
    </article>;
}
