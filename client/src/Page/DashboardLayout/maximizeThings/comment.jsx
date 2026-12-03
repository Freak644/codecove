import React, { useEffect, useMemo, useRef, useState } from "react";
import { UnivuUserInfo } from "../../../lib/basicUserinfo";
import { toast } from "react-toastify";
import {Link} from "react-router-dom"
import {useContext} from 'react';
import {btnContext} from './baseContainer';
import CommentSkeleton from "./commentSkeL";
import { debouncerGlob } from "../../../utils/debounceFun";
import { AchievementsI, DeleteForever, HeartBeat, ThreeDot } from "../../../utils/SVG/menuSVG";
import { ReportIcon } from "../../../utils/SVG/SVG";
import { HeartOL, PinSvg } from "../../../utils/SVG/TODOsvg";
export default function CommentsContainer({commentData, crntPost,likeFun,delComment,acceptFun}) {
    let {username, isPinned, post_id,inProcess,avatar, warnCategory, isReported, commentID, isAccepted, comment,isLiked,id,totalLike,created_at} = commentData;
    let {post_moment, isPostOwner} = crntPost;
   
    const {setToggel} = useContext(btnContext) || {};
    const flotRef = useRef({});
    const setCallback = (id)=> (el)=>{
        flotRef.current[id]=el;
    }
    const [isFloating,setFloting] = useState({
        float:false,
        clickID:""
    });

        const uID = UnivuUserInfo(stat=>stat.userInfo?.id);
    
    const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

    const timeAgoIntl = (dateString) => {
        
        const diff = (new Date(dateString) - new Date()) / 1000;

        if (Math.abs(diff) < 60)
            return rtf.format(Math.round(diff), "second");

        if (Math.abs(diff) < 3600)
            return rtf.format(Math.round(diff / 60), "minute");

        if (Math.abs(diff) < 86400)
            return rtf.format(Math.round(diff / 3600), "hour");

        return rtf.format(Math.round(diff / 86400), "day");
    }

    const handleLike = async (commentID,post_id,like) => {

        console.log(commentID)
        if (!commentID || !post_id) return;
        let newLike = !like
        try {
            if (!commentID.trim() || !post_id.trim()) throw new Error("Invalid info");
            likeFun({commentID,like:newLike})
            let rqst = await fetch("/myServer/writePost/addLikeComment",{
                method:"POST",
                headers:{
                    "Content-Type":"application/json"
                },
                body:JSON.stringify({commentID,post_id})
            })
            let result = await rqst.json();
            if (result.err) throw new Error(result.err);

        } catch (error) {
            toast.error(error.message);
        }
    }

    const likeBound = useMemo(()=>{
        return debouncerGlob(handleLike,300);
    },[])
    // const secondLastRef = (node) => {
    //     if (observerRef.current) observerRef.current.disconnect();

    //     observerRef.current = new IntersectionObserver(
    //         ([entry]) => {
    //             if (entry.isIntersecting) {
    //                 getMoreComments(pID);
    //             }
    //         },
    //         {
    //             root: null,
    //             threshold: 0.1,
    //         }
    //     );

    //     if (node) observerRef.current.observe(node);
    // };


    const reportComment = async (comment_id,post_id) => {
       console.log(comment_id, post_id);
        try {
            let rqst = await fetch("/myServer/writePost/reportComment",{
                method:"POST",
                headers:{
                    "Content-Type":"application/json"
                },
                body:JSON.stringify({commentID:comment_id,post_id})
            });
            let result = await rqst.json();
            if (result.err) throw new Error(result.err);
            toast.success(result.pass);
      
        } catch (error) {
            toast.error(error.message);
        }
    }

    const deleteComment = async (comment_id,post_id) => {
       
        try {
            if (!comment_id.trim() || !post_id.trim()) throw new Error("Invalid info");
            delComment({commentID:comment_id,post_id})
            let rqst = await fetch("/myServer/writePost/deleteComment",{
                method:"DELETE",
                headers:{
                    "Content-Type":"application/json"
                },
                body:JSON.stringify({commentID:comment_id,post_id})
            });
            let result = await rqst.json();
            if (result.err) throw new Error(result.err);
            toast.success(result.pass);
        } catch (error) {
            toast.error(error.message)
        }
    }

    const acceptSolution = async (comment_id) => {

        try {
            if (!comment_id || !comment_id.trim()) throw new Error("Invalid Info");
            acceptFun(comment_id)
            let rqst = await fetch("/myServer/writeAchievement/acceptComment",{
                method:"POST",
                headers:{
                    "Content-Type":"application/json"
                },
                body:JSON.stringify({commentID:comment_id})
            })
            let result = await rqst.json();
            if (result.err) throw new Error(result.err);
            toast.success(result.pass)
        } catch (error) {
            toast.error(error.message)
        }
    }

    useEffect(()=>{
        const handleClick = evnt=>{
            const el = flotRef.current[isFloating.clickID];
            if (el && !el.contains(evnt.target)) {
                setFloting({clickID:"",float:false});
            }
        }
        
        document.addEventListener("click",handleClick);
        return ()=> document.removeEventListener("click",handleClick);
    },[isFloating])

    const getPs = () => {
        return warnCategory.map((w,index)=> w).join(", ")
    }
    
    return(
            <>{ inProcess ? <CommentSkeleton/> :
                <div key={commentID} className="h-auto border-b border-gray-500/20 mt-2.5 w-full text-skin-text flex items-center flex-col pointer-events-auto">
                    <div className="layerOne flex items-center justify-start w-full h-auto">
                        <div className="userAndComment text-sm flex items-start gap-2 w-[93%] p-2">
                            <Link className="flex items-start" to={`/Lab/${username}`}>
                                <img
                                    loading="lazy"
                                    src={avatar+"?size=34"}
                                    className="h-8.5 w-8.5 rounded-full shrink-0"
                                    alt=""
                                />
                            </Link>
                            <div className="flex flex-col gap-1">
                                <Link className="flex items-center gap-1.5" to={`/Lab/${username}`}>
                                    <span className="font-semibold">{username}</span>
                                    {isAccepted ? <AchievementsI title="Comment accept by Post Owner" className="text-green-400"/> : ""}
                                    {warnCategory.length !== 0 && <div className="comment-warn warnCat ml-1">
                                        <p className="animate-pulse hoverMe">
                                            ⚠️
                                        </p>
                                        <div className="hiddenWarnSlide">
                                            {
                                               <p>Comment Containing {getPs()}</p>
                                            }
                                        </div>
                                        </div>}
                                </Link>
                                <p className="text-wrap wrap-break-words pointer-events-none text-skin-ptext">{comment}</p>
                            </div>
                        </div>
                        <div className="likeCommentd flex items-center flex-col gap-1 w-[7%] text-md">
                            <div className="relative" ref={setCallback(commentID)}>
                                <ThreeDot className="text-gray-500 cursor-pointer" onClick={()=>setFloting({float:true,clickID:commentID})} />
                                <div className={`cmtTdLi ${(isFloating.float && isFloating.clickID === commentID) ? "top-0! opacity-100" : "-top-5 opacity-0 pointer-events-none "} p-1 rounded-md bg-purple-500/20 backdrop-blur-md`}>
                                    <ul>
                                        <li onClick={()=>{
                                            if (isReported) return;
                                            reportComment(commentID,post_id);
                                        }}  className="border-b m-1 text-gray-500"><ReportIcon className="cursor-pointer"/>{isReported ? "Reported" : "Report"}</li>
                                        {(uID === id || isPostOwner) ? <li onClick={()=>deleteComment(commentID,post_id)} className="border-b m-1 text-red-500 text-nowrap"><DeleteForever  className="cursor-pointer"/>Delete</li> : ""}
                                        {isPostOwner ? <>{ isPinned ? <li className="border-b m-1 text-red-500 text-nowrap"></li> : <li className="border-b m-1 text-gray-500 text-nowrap"><PinSvg/> Pin</li>}</> : ""}
                                        {(isPostOwner && post_moment === "Bugs" && !isAccepted) ? <li onClick={()=>acceptSolution(commentID)} className="border-b m-1 text-nowrap cursor-pointer text-green-400"><AchievementsI />Accepte</li> : ""}
                                    </ul>
                                </div>
                            </div>
                            {isLiked ? <HeartBeat onClick={()=>{
                                setToggel(true);
                                 likeBound(commentID,post_id,isLiked)}
                                } className="text-rose-500 cursor-pointer"/> : <HeartOL onClick={()=>{
                                    setToggel(true);
                                    likeBound(commentID,post_id,isLiked)}
                                } className="cursor-pointer text-gray-500"/>}
                            
                        </div>
                    </div>
                    <div className="layerTwo flex items-center w-full pl-10  justify-start text-gray-500 text-[13px] gap-4">
                        <i className="">{`${totalLike} like`}</i>
                        <i className="">{timeAgoIntl(created_at)}</i>
                    </div>
                </div>}
            </>
    )
}