import { useEffect, useRef, useState } from "react";
import { univPostStore, UnivuUserInfo } from "../../../lib/basicUserinfo";
import { Eye } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { CommentIcon, DownloadIcon } from "../../../utils/SVG/SVG";
import { SendSvg } from "../../../utils/SVG/menuSVG";
import { formatCount } from "../../../utils/formatCount";
import LikeCom from "./TODOComs/likeCom";
import DisLikeCom from "./TODOComs/disLike";
import SvCom from "./TODOComs/saveCom";

export default function TODOList({crntPost_id, isOnComment}) {
    const toggleRef = useRef(null);
    const postData = univPostStore(stat=>stat.postsById[crntPost_id]);
    const crntLocation = useLocation();
    let {post_id,images_url, username,canComment, canSave, likeCount, totalComment} = postData || {};

    const [isToggle,setToggle] = useState(false);



    const downloadAll = async (choice) => {
        setToggle(false)
        if (choice) {
            try {
                let rkv = await fetch(images_url[UnivuUserInfo.getState().index] ?? images_url[0]);
                let blog = await rkv.blob();

                let link = document.createElement("a");
                link.href = URL.createObjectURL(blog);
                link.download = `ImageFrom-${username}_${Date.now()}.jpg`;
                link.click();

                URL.revokeObjectURL(link.href);
            } catch (error) {
                console.log("Download Failed",error);
            } 
        } else {
            for (let i = 0; i < images_url.length; i++) {
                let url = images_url[i];
    
                try{
                    let rkv = await fetch(url);
                    let blog = await rkv.blob();
                    
                    let link = document.createElement("a");
                    link.href = URL.createObjectURL(blog);
                    link.download = `ImageFrom-${username}.${i}_${Date.now()}.jpg`;
                    link.click();
    
                    URL.revokeObjectURL(link.href);
                } catch (error) {
                    console.log("Download Failed", error);
                }
            }
        }
    }

    useEffect(()=>{
        if (!isToggle) return;
        const handleClick = evnt=>{
            const el = toggleRef.current;
            if (el && !el.contains(evnt.target)) {
                setToggle(false)
            }
        }

        document.addEventListener("click",handleClick);
        return ()=> document.removeEventListener("click", handleClick);
    },[isToggle])

    

    const handleShare = async (post_id) => {
        let url = new URL("/post/" + post_id, window.location.origin).href
        const shareData = {
            title: "EchoNexy",
            text: "Check this post on EchoNexy!",
            url
        };

        
        if (navigator.share) {
            try {
           
            if (navigator.canShare && !navigator.canShare(shareData)) {
                throw new Error("Cannot share this data");
            }

            await navigator.share(shareData);
            console.log("Shared successfully");
            } catch (error) {
            console.log("Share cancelled or failed:", error.message);
            }
        } else {
            showCustomShareModal(shareData.url);
        }
    }

    function showCustomShareModal(url) {
        const encodedURL = encodeURIComponent(url);
        const text = encodeURIComponent("Check this post on EchoNexy!");

        window.open(
            `https://wa.me/?text=${text}%20${encodedURL}`,
            "_blank"
        );
    }

    
    return(
        <div className="crntTodo h-1/10 w-full flex items-center justify-around text-skin-ptext">
            {postData?.totalViews != null && <span className="TodoInner flex items-center gap-1" aria-label={postData.totalViews + " unique viewers"} title="Unique viewers">
                <Eye size={17} aria-hidden="true" />{formatCount(postData.totalViews)}
            </span>}
            <div name="" className="TodoInner">
                
                {postData && <div className="anmIcon">
                    <LikeCom Data={postData} />
                </div>}
                
            </div>

            {!isOnComment && <><div name="" className="TodoInner">
                
                {postData && <div className="anmIcon">
                    <DisLikeCom Data={postData} />
                </div>}
                
            </div>
             </>}
            <div className={`TodoInner ${canComment ? "" : "cursor-none pointer-events-none"}`}> <Link className="flex items-center justify-center gap-1" to={`/post/${post_id}`}
                onClick={event => { if (isOnComment) event.preventDefault(); }}
                state={{background:crntLocation.state?.background || crntLocation}}
            >
                <CommentIcon className={`svgicon`} />
                    <span>{(canComment && likeCount) ? formatCount(totalComment) : ""}</span>
                </Link>
            </div>
            <div className={`TodoInner ${(!canSave || canSave === "0") ? "pointer-events-none" : ""}`}  >
                {postData &&<SvCom Data={postData} />}
                {/* <span>{likeCount ? formatCount(totalSave) : ""}</span> */}
            </div>
            
            {!isOnComment && images_url?.length > 0 && <>
                <div ref={toggleRef} className="TodoInner relative">
                <i onClick={()=>{
                    images_url.length === 1 ? downloadAll() : setToggle(prev=>!prev);
                }}><DownloadIcon className={`svgicon`}/> </i>
                {
                    isToggle && <div className="flex items-center flex-col absolute bottom-1 z-50 p-2 border border-skin-ptext/30 bg-skin-bg/5 backdrop-blur-lg rounded-2xl"> 
                        <p onClick={()=>downloadAll(true)} className="border-b border-gray-500/50 p-2 text-nowrap">Only this </p>
                        <p onClick={()=>downloadAll(false)} className="border-b border-gray-500/50 p-2 text-nowrap">Download All {images_url.length}</p>
                    </div>
                }
            </div>
            </>}
            
            <div className="TodoInner perspective-distant" onClick={()=>handleShare(post_id)}>
                <SendSvg className={`svgicon`} />
            </div>
        </div>
    )
}