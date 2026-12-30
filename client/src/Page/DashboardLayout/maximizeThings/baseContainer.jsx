import { debounceClick } from "../../../utils/debounceFun.js";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { useState } from "react";
import { ZoomOutSvg, ZoomSvg } from "../../../utils/SVG/SVG";
import TODOList from "../miniCom/TODOCompunent";
import { Caption } from "../showCaption";
import SheetMiddleWhare from "./slideMiddleWr";
import PostSkeleton from "../skeleton/postSkeleton";
import { usePostWatch } from "../../../hooks/usePostWatch";
import { useCurrentPost } from "./useCurrentPost";

import PostMedia from "../miniCom/postMedia";

export default function MaximizeContainer({ pramPost }) {
    const { pID = pramPost } = useParams();
    return <PostDialog key={pID} pID={pID} />;
}

function PostDialog({ pID }) {
    const { post: crntPostData, error, retry } = useCurrentPost(pID);
    const watchRef = usePostWatch(crntPostData?.post_id, "detail");
    const hasImages = crntPostData?.images_url?.length > 0;
    const navigate = useNavigate();
    const { state } = useLocation();
    const [isFull, setFull] = useState(false);
    if (crntPostData?.post_moment === "project") return <Navigate replace to={"/project/" + pID} />;
    if (crntPostData?.post_moment === "article") return <Navigate replace state={state} to={"/Articles/" + pID} />;
    return(
            <div className="underTaker" onClick={event => { if (event.target === event.currentTarget) navigate(-1); }}>
                
                <div ref={watchRef} className="commentAndImage h-9/10 w-5/6 rounded-lg p-2 flex items-center justify-center flex-wrap" style={{backgroundColor: "rgb(9, 9, 29)" }}>
                   
                    <div className="ImageCon flex-1  flex items-center flex-col h-full relative transition-all duration-200 ">
                        {hasImages && (isFull ? <ZoomOutSvg className={`absolute bottom-2 right-2 z-20 text-skin-ptext text-4xl bg-black p-2 cursor-pointer rounded-full`} onClick={()=>setFull(prev=>!prev)} /> : <ZoomSvg className={`absolute bottom-2 right-2 z-20 text-skin-ptext text-4xl bg-black p-2 cursor-pointer rounded-full`} onClick={()=>setFull(prev=>!prev)} />)}
                        {hasImages && <div className="toppppper h-8/10 w-full bg-black/10">
                            <PostMedia imgArray={crntPostData.images_url} />
                        </div>}
                        <div className={`ownerInfo ${hasImages ? "h-2/10" : "h-full"} rounded-lg w-full bg-black my-scroll`}>
                            {crntPostData ?<> <div className="TodoList flex items-center justify-between text-skin-text h-1/3 bg-violet-900/5 backdrop-blur-lg w-full rounded-lg border border-amber-200/5">
                                    <div className="w-2/5 ">
                                        <TODOList crntPost_id={pID} isOnComment={true}/>
                                    </div>
                                    
                            </div>
                            <div className="captionDiv w-full h-auto p-2.5 text-skin-text">
                                <Caption markdown={crntPostData.caption} collapsedLines={hasImages ? 2 : null} />
                            </div>
                            <div className="w-full flex items-center flex-row my-scroll-x gap-1.5 text-skin-text hover:underline p-2">
                                {
                                    crntPostData.tags?.map((obj,index)=>(
                                        <div key={index} className="miniTagDiv  HoverMe text-skin-text hover:text-gray-700 rounded-lg cursor-pointer text-[13px] p-2 border border-purple-600/50">
                                            <span className="text-skin-text">#</span>
                                        {obj.tag_name}
                                </div>
                                    ))
                                }
                            </div>
                            </> : error ? <button onClick={debounceClick("post:retry:" + pID, retry)} className="text-skin-text">{error} · Retry</button> : <PostSkeleton />}
                        </div>
                    </div>
                   <div className={`${isFull ? "w-0!" : "flex-1"} transition-all duration-200 flex items-center justify-center h-full `}>
                        <SheetMiddleWhare pID={pID} />
                    </div>
                </div>
            </div>
    )
}
