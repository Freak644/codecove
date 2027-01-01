import { useContentInvalidation } from "../../../hooks/useContentInvalidation";
import { debounceClick } from "../../../utils/debounceFun.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Virtuoso } from "react-virtuoso";
import { Link, useLocation } from "react-router-dom";
import axios from "axios";
import PostPreview from "./postPrev";
import { useCursorPages } from "../../DashboardLayout/useCursorPages";
import { univPostStore } from "../../../lib/basicUserinfo";
import { ExploreSkeletonCards } from "../skelton";

export default function ExploreFeed({ cache, query, scroller, list, type, sort, range, q, tag, onTag, onReset }) {
    const location = useLocation();
    const filtered = Boolean(q || tag || type !== "all" || range !== "all");
    // Only the first page is reused. The cache belongs to this mounted
    // Explore and is discarded on viewer updates or post mutations.
    const [seed] = useState(() => {
        const hit = cache.get(query);
        return hit?.until > Date.now() ? hit : null;
    });
    const [posts, setPosts] = useState(seed?.posts || []);
    useContentInvalidation(id => {
        cache.clear();
        setPosts(items => items.some(item => item.post_id === id)
            ? items.filter(item => item.post_id !== id) : items);
    });
    const [expired, setExpired] = useState(false);
    const seen = useRef(new Set(seed?.posts.map(post => post.post_id)));
    const [width, setWidth] = useState(scroller.clientWidth);
    useEffect(() => {
        const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        observer.observe(scroller);
        return () => observer.disconnect();
    }, [scroller]);
    const columns = list || width < 530 ? 1 : width < 820 ? 2 : 3;
    const readPage = useCallback(async (cursor, signal) => {
        const { data } = await axios.get("/myServer/readPost/explore", {
            params: { type, sort, range, q, tag, cursor }, signal,
        }).catch(error => {
            if (!signal.aborted) setExpired(error.response?.status === 401);
            throw error;
        });
        if (signal.aborted) return null;
        const fresh = data.posts.filter(post => {
            if (seen.current.has(post.post_id)) return false;
            seen.current.add(post.post_id);
            return true;
        });
        if (cursor == null && fresh.length) {
            if (cache.size >= 6) cache.delete(cache.keys().next().value);
            cache.set(query, {posts:fresh, next:data.nextCursor, until:Date.now()+20000});
        }
        setPosts(previous => previous.concat(fresh));
        return data.nextCursor;
    }, [type, sort, range, q, tag, cache, query]);
    const { status, error, retry, loadMore } = useCursorPages(readPage, seed);
    const rows = useMemo(() => {
        const result = [];
        for (let i = 0; i < posts.length; i += columns) result.push(posts.slice(i, i + columns));
        return result;
    }, [posts, columns]);

    // Reflect edits in the open post dialog when returning to this feed.
    useEffect(() => univPostStore.subscribe((current, previous) => {
        const changes = new Map();
        for (const [id, detail] of Object.entries(current.postsById)) {
            if (!seen.current.has(id) || detail === previous.postsById[id]) continue;
            const fields = {};
            for (const field of ["isLiked", "isSaved", "totalLike", "totalComment", "totalViews"]) {
                if (detail[field] != null && detail[field] !== previous.postsById[id]?.[field]) fields[field] = detail[field];
            }
            if (Object.keys(fields).length) changes.set(id, fields);
        }
        if (current.postsById !== previous.postsById) cache.clear();
        if (changes.size) setPosts(items => items.map(post => changes.has(post.post_id)
            ? { ...post, ...changes.get(post.post_id) } : post));
    }), [cache]);

    function updatePost(id, changes) {
        cache.clear();
        setPosts(previous => changes === null ? previous.filter(post => post.post_id !== id)
            : previous.map(post => post.post_id === id ? { ...post, ...changes } : post));
    }
    return <div className={'ex-feed' + (list ? ' ex-list' : '')}>
        {status === "initial" && <ExploreSkeletonCards columns={columns}/>}
        {rows.length > 0 && <Virtuoso customScrollParent={scroller} data={rows} initialItemCount={Math.min(rows.length,3)} increaseViewportBy={350}
            endReached={loadMore} computeItemKey={(_, row) => row[0].post_id}
            itemContent={(_, row) => <div className="ex-row" style={{gridTemplateColumns: 'repeat(' + columns + ', minmax(0,1fr))'}}>
                {row.map(post => <PostPreview key={post.post_id} post={post} onTag={onTag} onUpdate={updatePost} />)}
            </div>} />}
        {status === "error" && <div className="ex-feedback" role="alert">{error}{expired ? <button onClick={() => window.location.reload()}>Sign in</button> : <button onClick={debounceClick("explore:retry", retry)}>Try again</button>}</div>}
        {status === "end" && !posts.length && <div className="ex-feedback" role="status">
            {filtered ? <><h2>No matching posts</h2><button onClick={onReset}>Clear filters</button></>
                : <><h2>No public posts to explore yet</h2>
                    <Link to="/Create/new_post" state={{ background: location }}>Create a post</Link></>}
        </div>}
        {status === "more" && <p className="ex-feedback" role="status">Loading more posts…</p>}
        {status === "ready" && <button className="ex-more" onClick={debounceClick("explore:more", loadMore)}>Load more posts</button>}
    </div>;
}
