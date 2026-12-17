import { setFollowing } from "../../lib/follow";
import { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import PostMedia from "./miniCom/postMedia";
import { usePostWatch } from "../../hooks/usePostWatch";
import ProjectActions from "../Projects/ProjectActions";
import TODOList from "./miniCom/TODOCompunent";
const MiniDropDown = lazy(()=> import("./miniCom/threedotDropDown"));
import { toast } from "react-toastify";
import { UnivuUserInfo, univPostStore } from "../../lib/basicUserinfo";
import { Link, useLocation } from "react-router-dom";
import { ThreeDot } from "../../utils/SVG/menuSVG";
import { Caption } from "./showCaption";


function PostsCon({posts, watchSource, onUpdate}) {
    const watchRef = usePostWatch(posts.post_moment === "project" ? null : posts.post_id, watchSource);
    const { caption, images_url, ownerName, tags, post_id, username, avatar, post_moment, isLiked, totalLike, isFollowing } = posts;
    const viewer = UnivuUserInfo(state => state.userInfo?.user_id);
    const following = univPostStore(state => state.postsById[post_id]?.isFollowing) ?? isFollowing;
    const pending = univPostStore(state => state.postsById[post_id]?.requestId);
    const requestId = pending === undefined ? posts.requestId : pending;
    const [followingBusy, setFollowingBusy] = useState(false);
    const { pathname } = useLocation();
    const surface = pathname.startsWith("/post/") ? "detail" : pathname.toLowerCase().startsWith("/explore") ? "explore" : "feed";
    async function followAuthor() {
        if (followingBusy || !posts.user_id || posts.user_id === viewer) return;
        setFollowingBusy(true);
        try {
            await setFollowing(posts.user_id, !following && !requestId, { sourcePostId: post_id, surface, requestId: requestId || undefined });
        } catch (error) {
            toast.error(error.message);
        } finally {
            setFollowingBusy(false);
        }
    }
    const [isDropDown, setDropDown] = useState(false);
    const menuRef = useRef(null);
    const cached = univPostStore(state => Boolean(state.postsById[post_id]?.post_id));

    useEffect(() => {
        if (post_id && !cached) univPostStore.getState().setUnivPost({ [post_id]: posts });
    }, [posts, post_id, cached]);

    useEffect(() => {
        if (!isDropDown) return;
        const handleClick = event => {
            if (!menuRef.current?.contains(event.target)) setDropDown(false);
        };
        document.addEventListener("click", handleClick);
        return () => document.removeEventListener("click", handleClick);
    }, [isDropDown]);

    return(
        
            <>

                <div ref={watchRef} key={post_id} className="flex items-start flex-col h-auto gap-3 w-120 rounded-lg m-3 relative">
                    <div className="singlePost text-skin-text rounded-xl w-full flex items-center flex-col gap-2 p-4">
                        <div className="ownerInfo h-12 flex items-center justify-center gap-2.5 w-full">
                            <div className="imgDiv rounded-full h-10 w-10 ">
                                <img loading="lazy" decoding="async" src={avatar+"?size=40"} className="rounded-full" alt="DP" />
                            </div>
                            <Link to={"/Lab/"+username} state={{ surface, sourcePostId: post_id }} className="nameCat w-4/6 text-sm font-medium gap-1 flex items-start flex-col">
                                <p className="tracking-wide hover:underline underline-offset-1">{ownerName}</p>
                                <div className="flex items-center hover:underline underline-offset-1 flex-row gap-1.5 text-[10px] tracking-wider">{"@"+username} <span className="h-1 bg-skin-text w-1 rounded-full "></span> 
                                    <div className="text-skin-accent rounded-md tracking-wider p-1 bg-skin-accent/15">{post_moment && post_moment.charAt(0).toUpperCase() + post_moment.slice(1)}</div>
                                </div>
                            </Link>

                            <div className="fDot text-sm w-3/13 flex items-center flex-row">
                                <div className="btnDiv h-8 w-16">
                                    {posts.user_id && posts.user_id !== viewer && !following && <button type="button" title={requestId ? "Cancel follow request" : undefined} onClick={followAuthor} disabled={followingBusy} className="bg-skin-accent/15 h-full w-full  rounded-md border border-blue-800/50
                                    cursor-pointer hover:text-skin-text hover:scale-95 duration-300">{requestId ? "Cancel" : posts.private_ac ? "Request" : "Follow"}</button>}
                                </div>
                                {posts.user_id && <div ref={menuRef} className="relative flex-1 flex justify-end"
                                    onKeyDown={event => {
                                        if (event.key === "Escape") {
                                            setDropDown(false);
                                            menuRef.current.querySelector("button").focus();
                                        }
                                    }}>
                                    <button type="button" aria-label="Post options" aria-expanded={isDropDown}
                                        onClick={() => setDropDown(open => !open)} className="p-1 text-lg cursor-pointer">
                                        <ThreeDot aria-hidden="true" />
                                    </button>
                                    {isDropDown && <Suspense fallback={null}>
                                        <MiniDropDown postInfo={posts} toggle={setDropDown} onUpdate={onUpdate}
                                            requestId={requestId} following={following} followingBusy={followingBusy} onFollow={posts.user_id ? followAuthor : undefined} />
                                    </Suspense>}
                                </div>}
                            </div>
                        </div>

                        <div className="captionDiv w-full h-auto">
                                {post_moment === "project" ? <Link to={"/project/" + post_id} className="block whitespace-pre-line break-words first-line:text-lg first-line:font-bold hover:text-violet-300">{caption}</Link> : <Caption markdown={caption}/>}
                        </div>
                        
                        <div className="w-full flex items-center flex-row gap-1.5 text-indigo-600 hover:underline underline-offset-1">
                            {
                                tags?.map((tag, index)=>(
                                    <div key={index} className="shrink-0 tagsHolder HoverMe text-skin-text">
                                        <span className="text-purple-700">#</span>
                                        {tag.tag_name}
                                    </div>
                                ))
                            }
                            </div>

                        {images_url?.length > 0 && <div className="imgContainer w-full flex items-center h-100 relative">
                            <PostMedia imgArray={images_url} postInfo={{post_id,isLiked, totalLike}} />
                        </div>}

                        <div className="flex items-center flex-row w-full p-0.5 bg-skin-bg/40 backdrop-blur-lg rounded-lg border border-gray-500/15" >
                            {post_moment === "project" ? <ProjectActions post={posts} /> : <TODOList crntPost_id={post_id} />}
                        </div>
                    </div>
                </div>
            </>
        
    )
}

export default memo(PostsCon);
