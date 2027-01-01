import {ReportButton} from "../../components/safety/Reports";
import { ReaderToolsWait, BookWait } from "../../components/loading/ArticleWait";
import { ArrowLeft, Maximize, Minimize, Minus, Moon, Plus, Share2, Sun } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { useCurrentPost } from "../DashboardLayout/maximizeThings/useCurrentPost";
import CommentEl from "../DashboardLayout/maximizeThings/commentContainer";
import { usePostWatch } from "../../hooks/usePostWatch";
import { Actions } from "./ArticleMeta";
import Book from "./Book";
import "./articles.css";
import "./reader.css";

function legacy(caption, images = []) {
    const [first,...rest] = (caption || "").split("\n");
    const blocks = [{type:"p", runs:[[0,[first.slice(100),...rest].join("\n").trim()]]}];
    images?.slice(1).forEach(() => blocks.push({type:"image",alt:""}));
    return {title:first.slice(0,100) || "Article", has_cover:true, blocks};
}

function ReaderTools({post, doc, root, dark, setDark, size, setSize}) {
    const [expanded, setExpanded] = useState(false);
    const [open, setOpen] = useState(false);
    const sizes = useRef(null);
    useEffect(() => {
        const fullscreen = () => setExpanded(document.fullscreenElement === root.current);
        function outside(e) {
            if (!sizes.current?.contains(e.target)) setOpen(false);
        }
        function escape(e) {
            if (e.key === "Escape" && open) {
                e.stopPropagation();
                setOpen(false);
                sizes.current.querySelector("button").focus();
            }
        }
        document.addEventListener("fullscreenchange",fullscreen);
        document.addEventListener("pointerdown",outside);
        document.addEventListener("keydown",escape);
        return () => {
            document.removeEventListener("fullscreenchange",fullscreen);
            document.removeEventListener("pointerdown",outside);
            document.removeEventListener("keydown",escape);
        };
    },[root,open]);

    async function share() {
        const url = new URL("/Articles/"+post.post_id,window.location.origin).href;
        try {
            if (navigator.share) await navigator.share({title:doc.title,url});
            else {
                await navigator.clipboard.writeText(url);
                toast.success("Article link copied");
            }
        } catch (error) {
            if (error.name !== "AbortError") toast.error("Could not share the article. Copy the address from your browser.");
        }
    }
    async function fullscreen() {
        try {
            if (document.fullscreenEnabled) {
                if (expanded) await document.exitFullscreen();
                else await root.current.requestFullscreen();
            } else {
                root.current.classList.toggle("bk-expanded", !expanded);
                setExpanded(!expanded);
            }
        } catch {
            toast.error("Fullscreen is unavailable in this browser.");
        }
    }
    return <div className="bk-tools">
        <div ref={sizes} className="bk-size">
            <button aria-label="Text size" title="Text size" aria-expanded={open} onClick={() => setOpen(!open)}>Aa</button>
            {open && <div role="group" aria-label="Adjust text size">
                <button aria-label="Smaller text" onClick={() => setSize(size-1)} disabled={size<=8}><Minus/></button>
                <button aria-label="Reset text size" onClick={() => setSize(10)}>{size*10}%</button>
                <button aria-label="Larger text" onClick={() => setSize(size+1)} disabled={size>=15}><Plus/></button>
            </div>}
        </div>
        <button aria-label="Night mode" title="Night mode" aria-pressed={dark} onClick={() => setDark(!dark)}>
            {dark ? <Sun/> : <Moon/>}
        </button>
        <Actions post={post} bookmarkOnly/>
        <ReportButton kind="article" target={post.post_id}/><button aria-label="Share article" title="Share article" onClick={share}><Share2/></button>
        <button aria-label={expanded ? "Exit fullscreen" : "Fullscreen"} title="Fullscreen" onClick={fullscreen}>
            {expanded ? <Minimize/> : <Maximize/>}
        </button>
    </div>;
}

export default function Reader() {
    const {id} = useParams();
    const {hash,state} = useLocation();
    const navigate = useNavigate();
    const {post,error,retry} = useCurrentPost(id);
    const active = post?.post_moment === "article";
    const watch = usePostWatch(active ? id : null,"detail");
    const discussion = useRef(null);
    const root = useRef(null);
    const [size,setSize] = useState(10);
    const [dark,setDark] = useState(false);
    const doc = useMemo(() => active && (post.article || legacy(post.caption,post.images_url)),
        [active,post?.article,post?.caption,post?.images_url]);
    const showComments = () => discussion.current?.scrollIntoView({block:"start"});
    useEffect(() => {
        const trigger = document.activeElement;
        root.current.focus({preventScroll:true});
        return () => { if (trigger?.isConnected) trigger.focus({preventScroll:true}); };
    },[]);
    useEffect(() => {
        if (active && hash === "#comments") showComments();
    }, [active,hash]);
    useEffect(() => {
        function close(event) {
            if (event.key !== "Escape" || document.fullscreenElement || event.defaultPrevented ||
                document.querySelector("dialog[open], .thornPrincess")) return;
            // The browser moves focus to body when a turn disables the last Next button.
            if (document.activeElement !== document.body && !root.current?.contains(document.activeElement)) return;
            if (root.current.classList.contains("bk-expanded")) {
                root.current.querySelector('[aria-label="Exit fullscreen"]')?.click();
            } else if (state?.background) navigate(-1);
            else navigate("/Articles",{replace:true});
        }
        window.addEventListener("keydown",close);
        return () => window.removeEventListener("keydown",close);
    },[state,navigate]);

    return <main ref={root} className="ar-page ar-reader my-scroll-visible" data-dark={dark}
        aria-label="Article reader" tabIndex={-1}>
        <div className="bk-layout">
            <div className="bk-toolbar">
                <Link to={state?.background || "/Articles"} onClick={event => {
                    if (state?.background && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                        event.preventDefault();
                        navigate(-1);
                    }
                }}><ArrowLeft/><span>{state?.background && state.background.pathname.toLowerCase() !== "/articles"
                    ? "Back" : "Back to articles"}</span></Link>
                {!active && !post && !error && <ReaderToolsWait/>}
                {active && <ReaderTools {...{post,doc,root,dark,setDark,size,setSize}}/>}
            </div>
            {active ? <Book {...{doc,post,size,watch}}/> :
                error ? <button role="alert" onClick={retry}>{error} · Retry</button> :
                post ? <p role="status">Article unavailable.</p> : <BookWait/>}
        </div>
        {active && <div className="bk-discussion" ref={discussion} id="comments">
            <Actions post={post} comments={showComments}/>
            <section className="ar-comments">
                <h2>Comments</h2>
                <CommentEl pID={id}/>
            </section>
        </div>}
    </main>;
}
