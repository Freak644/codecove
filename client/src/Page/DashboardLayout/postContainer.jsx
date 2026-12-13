import { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import PostMedia from "./miniCom/postMedia";
import { usePostWatch } from "../../hooks/usePostWatch";
import TODOList from "./miniCom/TODOCompunent";
const MiniDropDown = lazy(()=> import("./miniCom/threedotDropDown"));
import { toast } from "react-toastify";
import { UnivuUserInfo, univPostStore } from "../../lib/basicUserinfo";
import { Link, useLocation } from "react-router-dom";
import { ThreeDot } from "../../utils/SVG/menuSVG";
import { Caption } from "./showCaption";


function PostsCon({posts, watchSource}) {
    const watchRef = usePostWatch(posts.post_id, watchSource);
    let {caption,canComment,images_url,canSave, ownerName, tags,post_id,username,avatar,post_moment,likeCount, isLiked,visibility,totalLike,id,isFollowing} = posts;
    const viewer = UnivuUserInfo(state => state.userInfo?.user_id);
    const following = univPostStore(state => state.postsById[post_id]?.isFollowing) ?? isFollowing;
    const [followingBusy, setFollowingBusy] = useState(false);
    const { pathname } = useLocation();
    const surface = pathname.startsWith("/post/") ? "detail" : pathname.toLowerCase().startsWith("/explore") ? "explore" : "feed";
    async function followAuthor() {
        setFollowingBusy(true);
        try {
            const response = await fetch("/myServer/writeUser/follow", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user_id: posts.user_id, active: true, sourcePostId: post_id, surface }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.err || "Could not follow author");
            const store = univPostStore.getState();
            const updates = Object.fromEntries(Object.values(store.postsById)
                .filter(post => post.user_id === posts.user_id)
                .map(post => [post.post_id, { isFollowing: data.isFollowing }]));
            store.setUnivPost(updates);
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
                                    <div className="text-white rounded-md tracking-wider p-1 bg-[rgb(57,0,156)]/70">{post_moment && post_moment.charAt(0).toUpperCase() + post_moment.slice(1)}</div>
                                </div>
                            </Link>

                            <div className="fDot text-sm w-3/13 flex items-center flex-row">
                                <div className="btnDiv h-8 w-16">
                                    {posts.user_id && posts.user_id !== viewer && !following && <button onClick={followAuthor} disabled={followingBusy} className="bg-indigo-900/50 h-full w-full  rounded-md border border-blue-800/50
                                    cursor-pointer hover:text-white hover:scale-95 duration-300">Follow</button>}
                                </div>
                                <div ref={menuRef} className="w-2 flex-1 flex items-center justify-end">
                                    <ThreeDot onClick={()=>setDropDown(true)} className='text-lg cursor-pointer' />
                                    {isDropDown && <Suspense fallback={null}><MiniDropDown postInfo={{username,isFollowing,images_url,post_id,canComment,likeCount, visibility}} toggle={setDropDown}/></Suspense>}
                                </div>
                            </div>
                        </div>

                        <div className="captionDiv w-full h-auto">
                                <Caption markdown={caption}/>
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

                        <div className="flex items-center flex-row w-full p-0.5 bg-blue-600/5 backdrop-blur-lg rounded-lg border border-gray-500/15" >
                            <TODOList crntPost_id={post_id} />
                        </div>
                    </div>
                </div>
            </>
        
    )
}

export default memo(PostsCon);
