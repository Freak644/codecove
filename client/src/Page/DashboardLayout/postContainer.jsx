import ReadyImage from "../../components/loading/ReadyImage";
import { BadgeCheck, Code2 } from "lucide-react";
import { avatarSrc } from "../../utils/avatar.js";
import { debounceClick } from "../../utils/debounceFun.js";
import { setFollowing } from "../../lib/follow";
import { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import PostMedia from "./miniCom/postMedia";
import { usePostWatch } from "../../hooks/usePostWatch";
import ProjectActions from "../Projects/ProjectActions";
import ProjectFeedPreview from "../Projects/ProjectFeedPreview";
import TODOList from "./miniCom/TODOCompunent";
const MiniDropDown = lazy(()=> import("./miniCom/threedotDropDown"));
import { toast } from "react-toastify";
import { UnivuUserInfo, univPostStore } from "../../lib/basicUserinfo";
import { Link, useLocation } from "react-router-dom";
import { ThreeDot } from "../../utils/SVG/menuSVG";
import { Caption } from "./showCaption";


function PostsCon({posts, watchSource, onUpdate, feed = false}) {
    const watchRef = usePostWatch(posts.post_moment === "project" ? null : posts.post_id, watchSource);
    const { caption, images_url, ownerName, tags, post_id, username, avatar, post_moment, isLiked, totalLike, isFollowing } = posts;
    const projectCard = feed && post_moment === "project";
    const labels = projectCard && !tags?.length ? posts.projectLanguages : tags?.map(tag => tag.tag_name);
    const viewer = UnivuUserInfo(state => state.userInfo?.user_id);
    const following = univPostStore(state => state.postsById[post_id]?.isFollowing) ?? isFollowing;
    const [followingBusy, setFollowingBusy] = useState(false);
    const { pathname } = useLocation();
    const surface = pathname.startsWith("/post/") ? "detail" : pathname.toLowerCase().startsWith("/explore") ? "explore" : "feed";
    const followAuthor = debounceClick("follow:" + posts.user_id, async () => {
        if (followingBusy || !posts.user_id || posts.user_id === viewer) return;
        setFollowingBusy(true);
        try {
            await setFollowing(posts.user_id, !following, { sourcePostId: post_id, surface });
        } catch (error) {
            toast.error(error.message);
        } finally {
            setFollowingBusy(false);
        }
    });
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

                <div ref={watchRef} key={post_id} className={`flex items-start flex-col h-auto gap-3 rounded-lg m-3 relative ${projectCard ? "project-feed-card" : "w-120"}`}>
                    <div className="singlePost text-skin-text rounded-xl w-full flex items-center flex-col gap-2 p-4">
                        <div className="ownerInfo h-12 flex items-center justify-center gap-2.5 w-full">
                            <div className="imgDiv rounded-full h-10 w-10 ">
                                <ReadyImage loading="lazy" decoding="async" src={avatarSrc(avatar)} className="rounded-full" alt="DP" />
                            </div>
                            <Link to={"/Lab/"+username} state={{ surface, sourcePostId: post_id }} className="nameCat w-4/6 text-sm font-medium gap-1 flex items-start flex-col">
                                <p className="tracking-wide hover:underline underline-offset-1">{ownerName || (projectCard && username)}{Boolean(Number(posts.verified)) && <BadgeCheck className="inline ml-1 text-sky-400" size={15} aria-label="Verified" />}</p>
                                <div className="flex items-center hover:underline underline-offset-1 flex-row gap-1.5 text-[10px] tracking-wider">
                                    {projectCard ? <><span>@{username}</span>{posts.published_at && <time dateTime={posts.published_at}>· {new Date(posts.published_at).toLocaleDateString()}</time>}</> :
                                        <>@{username} <span className="h-1 bg-skin-text w-1 rounded-full" />
                                            <div className="text-skin-text rounded-md tracking-wider p-1 bg-[rgb(57,0,156)]/70">{post_moment && post_moment.charAt(0).toUpperCase() + post_moment.slice(1)}</div></>}
                                </div>
                            </Link>

                            <div className="fDot text-sm w-3/13 flex items-center flex-row">
                                {projectCard && <Link to={"/project/" + post_id} className="project-feed-type"><Code2 size={14} />Project</Link>}
                                <div className="btnDiv h-8 w-16">
                                    {posts.user_id && posts.user_id !== viewer && !following && <button type="button" onClick={followAuthor} disabled={followingBusy} className="bg-indigo-900/50 h-full w-full  rounded-md border border-blue-800/50
                                    cursor-pointer hover:text-skin-text hover:scale-95 duration-300">Follow</button>}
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
                                            following={following} followingBusy={followingBusy} onFollow={posts.user_id ? followAuthor : undefined} />
                                    </Suspense>}
                                </div>}
                            </div>
                        </div>

                        <div className="captionDiv w-full h-auto">
                                {post_moment === "project" ? <><Link to={"/project/" + post_id} className="block whitespace-pre-line wrap-break-word first-line:text-lg first-line:font-bold hover:text-violet-300">{caption.split("\n")[0]}</Link><Caption markdown={caption.split("\n").slice(1).join("\n")} /></> : <Caption markdown={caption}/>}
                        </div>
                        
                        {(!projectCard || Boolean(labels?.length)) && <div className="w-full flex items-center flex-row gap-1.5 text-indigo-600 hover:underline underline-offset-1">
                            {
                                labels?.map((name, index)=>(
                                    <div key={index} className="shrink-0 tagsHolder HoverMe text-skin-text">
                                        <span className="text-purple-700">#</span>
                                        {name}
                                    </div>
                                ))
                            }
                            </div>}

                        {projectCard ? <ProjectFeedPreview post={posts} /> : images_url?.length > 0 && <div className="imgContainer w-full flex items-center h-100 relative">
                            <PostMedia imgArray={images_url} postInfo={{post_id,isLiked, totalLike}} />
                        </div>}

                        {projectCard ? <ProjectActions post={posts} detail /> :
                        <div className="flex items-center flex-row w-full p-0.5 bg-blue-600/5 backdrop-blur-lg rounded-lg border border-gray-500/15" >
                            {post_moment === "project" ? <ProjectActions post={posts} /> : <TODOList crntPost_id={post_id} />}
                        </div>}
                    </div>
                </div>
            </>
        
    )
}

export default memo(PostsCon);
