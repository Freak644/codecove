import { useContentInvalidation } from "../../../hooks/useContentInvalidation";
import Badges from "../../../components/safety/Badges";
import {report} from "../../../components/safety/api";
import { avatarSrc } from "../../../utils/avatar.js";
import { runAction } from "../../../utils/debounceFun.js";
import { sessionFetch } from "../../../lib/session.js";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { UnivuUserInfo } from "../../../lib/basicUserinfo";
import { starAudio } from "../../../utils/sound";
import CommentSkeleton from "./commentSkeL";
import { BadgeCheck } from "lucide-react";
import { DeleteForever, HeartBeat, ThreeDot } from "../../../utils/SVG/menuSVG";
import { ReportIcon } from "../../../utils/SVG/SVG";
import { HeartOL, PinSvg } from "../../../utils/SVG/TODOsvg";

const endpoints = {
    like: "/myServer/writePost/addLikeComment",
    delete: "/myServer/writePost/deleteComment",
    accept: "/myServer/writeAchievement/acceptComment",
};

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const timeAgoIntl = (dateString) => {

    const diff = (new Date(dateString) - Date.now()) / 1000;

    if (!Number.isFinite(diff)) return "";
    if (Math.abs(diff) < 60)
        return rtf.format(Math.round(diff), "second");

    if (Math.abs(diff) < 3600)
        return rtf.format(Math.round(diff / 60), "minute");

    if (Math.abs(diff) < 86400)
        return rtf.format(Math.round(diff / 3600), "hour");

    return rtf.format(Math.round(diff / 86400), "day");
}


export default function CommentsContainer({ commentData, crntPost, updateComment, removeComment }) {
    const { username, isPinned, post_id, inProcess, avatar, isReported, commentID, isAccepted,
        comment, isLiked, totalLike, created_at } = commentData;
    const authorID = commentData.user_id;
    useContentInvalidation(id => {
        if (String(commentID) === id) removeComment(commentID);
    });
    const warnCategory = Array.isArray(commentData.warnCategory) ? commentData.warnCategory : [];
    const { isPostOwner } = crntPost;
    const viewerID = UnivuUserInfo(state => state.userInfo?.user_id);
    const canDelete = (viewerID != null && viewerID === authorID) || Number(isPostOwner) === 1;
    const canAccept = Boolean(commentData.canAccept) && Number(isPostOwner) === 1 && viewerID !== authorID && !isAccepted;
    const [open, setOpen] = useState(false);
    const menuRef = useRef(null);
    const pending = useRef(false);

    useEffect(() => {
        if (!open) return;
        const outside = event => {
            if (!menuRef.current?.contains(event.target)) setOpen(false);
        };
        document.addEventListener("click", outside);
        return () => document.removeEventListener("click", outside);
    }, [open]);

    function performAction(action) {
        return runAction("comment:" + action + ":" + commentID, () => sendAction(action));
    }

    async function sendAction(action) {
        if (pending.current) return;
        pending.current = true;
        try {
            const response = await sessionFetch(endpoints[action], {
                method: action === "delete" ? "DELETE" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(action === "accept" ? { commentID } : { commentID, post_id,
                    ...(action === "like" && { active: !isLiked }),
                }),
            });
            const data = await response.json();
            if (action === "accept" && response.status === 409) updateComment(commentID, { canAccept: false });
            if (!response.ok || data.err) throw new Error(data.err || "Comment action failed");
            if (action === "like") {
                updateComment(commentID, { isLiked: data.isLiked, totalLike: data.totalLike });
                starAudio.currentTime = 0;
                starAudio.play().catch(() => {});
            } else {
                if (action === "delete") removeComment(commentID);
                if (action === "accept") updateComment(commentID, { isAccepted: true, canAccept: false });

                setOpen(false);
                toast.success(data.pass);
            }
        } catch (error) {
            toast.error(error.message);
        } finally {
            pending.current = false;
        }
    }

    return(
            <>{ inProcess ? <CommentSkeleton/> :
                <div key={commentID} className="h-auto border-b border-gray-500/20 mt-2.5 w-full text-skin-text flex items-center flex-col pointer-events-auto">
                    <div className="layerOne flex items-center justify-start w-full h-auto">
                        <div className="userAndComment text-sm flex items-start gap-2 w-[93%] p-2">
                            <Link className="flex items-start" to={`/Lab/${username}`} state={{ surface: "detail", sourcePostId: post_id, sourceCommentId: commentID }}>
                                <img
                                    loading="lazy"
                                    src={avatarSrc(avatar)}
                                    className="h-8.5 w-8.5 rounded-full shrink-0"
                                    alt=""
                                />
                            </Link>
                            <div className="flex flex-col gap-1">
                                <Link className="flex items-center gap-1.5" to={`/Lab/${username}`} state={{ surface: "detail", sourcePostId: post_id, sourceCommentId: commentID }}>
                                    <span className="font-semibold">{username}</span><Badges username={username} verified={commentData.verified}/>

                                    {warnCategory.length !== 0 && <div className="comment-warn warnCat ml-1">
                                        <p className="animate-pulse hoverMe">
                                            ⚠️
                                        </p>
                                        <div className="hiddenWarnSlide">
                                            {
                                               <p>Comment Containing {warnCategory.join(", ")}</p>
                                            }
                                        </div>
                                        </div>}
                                </Link>
                                {Boolean(isAccepted) && <span className="flex items-center gap-1 text-xs text-emerald-400">
                                    <BadgeCheck size={15} /> Accepted solution
                                </span>}
                                <p className="text-wrap wrap-break-words pointer-events-none text-skin-ptext">{comment}</p>
                            </div>
                        </div>
                        <div className="likeCommentd flex items-center flex-col gap-1 w-[7%] text-md">
                            <div className="relative" ref={menuRef}>
                                <ThreeDot className="text-skin-text cursor-pointer" onClick={()=>setOpen(true)} />
                                <div className={`cmtTdLi ${open ? "top-0! opacity-100" : "-top-5 opacity-0 pointer-events-none "} p-1 rounded-md bg-purple-500/20 backdrop-blur-md`}>
                                    <ul>
                                        <li className="border-b m-1 text-skin-text">
                                            <button disabled={isReported} onClick={()=>{setOpen(false);report("comment",commentID)}}>
                                                <ReportIcon/>{isReported ? "Reported" : "Report"}
                                            </button>
                                        </li>
                                        {canDelete && <li onClick={()=>performAction("delete")} className="border-b m-1 text-red-500 text-nowrap"><DeleteForever className="cursor-pointer"/>Delete</li>}
                                        {isPostOwner ? <>{ isPinned ? <li className="border-b m-1 text-red-500 text-nowrap"></li> : <li className="border-b m-1 text-skin-text text-nowrap"><PinSvg/> Pin</li>}</> : ""}

                                    </ul>
                                </div>
                            </div>
                            {isLiked
                                ? <HeartBeat onClick={() => performAction("like")} className="text-rose-500 cursor-pointer" />
                                : <HeartOL onClick={() => performAction("like")} className="cursor-pointer text-skin-text" />}
                        </div>
                    </div>
                    <div className="layerTwo flex items-center w-full pl-10  justify-start text-skin-text text-[13px] flex-wrap gap-x-4">
                        <i className="">{`${totalLike} like`}</i>
                        <i className="">{timeAgoIntl(created_at)}</i>
                        {canAccept && <button type="button" onClick={() => performAction("accept")}
                            className="flex items-center gap-1 cursor-pointer py-2 text-emerald-400 hover:underline">
                            <BadgeCheck size={15} /> Accept solution
                        </button>}
                    </div>
                </div>}
            </>
    )
}
