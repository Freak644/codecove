import { avatarSrc } from "../../../utils/avatar.js";
import { debounceClick } from "../../../utils/debounceFun.js";
import { sessionFetch } from "../../../lib/session.js";
import { interactionRequestId } from "../../../utils/interactionRequestId";
import { lazy, memo, Suspense, useCallback, useRef, useState } from "react";
import { Virtuoso } from "react-virtuoso";
import { toast } from "react-toastify";
import { univPostStore, UnivuUserInfo } from "../../../lib/basicUserinfo";
import { starAudio } from "../../../utils/sound";
import { KeyBoardSvg, SendSvg } from "../../../utils/SVG/menuSVG";
import { CrossIcon, SmileEmoji } from "../../../utils/SVG/TODOsvg";
import { useCursorPages } from "../useCursorPages";
import CommentsContainer from "./comment";
import { CommentListSkeleton } from "./commentSkeL";

const EmojiPicker = lazy(() => import("emoji-picker-react"));
const CommentRow = memo(CommentsContainer);
const commentKey = (_, comment) => comment.commentID;

function CommentFooter({ context: { pID, status, error, retry, manualNext, loadMore } }) {
    return (
        <div className="h-20 w-full flex justify-center items-center">
            {status === "more" && <div role="status" aria-label="Loading more comments" className="miniLoader" />}
            {status === "ready" && manualNext && <button onClick={debounceClick("comments:more:" + pID, loadMore)} className="text-skin-text">Load more comments</button>}
            {status === "end" && <p className="text-skin-text/20">No more Comment</p>}
            {status === "error" && <button onClick={debounceClick("comments:retry:" + pID, retry)} className="text-skin-text">{error} · Retry</button>}
        </div>
    );
}

const components = { Footer: CommentFooter };

function updateCount(postID, delta) {
    const { postsById, setUnivPost } = univPostStore.getState();
    if (postsById[postID]) {
        setUnivPost({ [postID]: { totalComment: Math.max(0, Number(postsById[postID].totalComment || 0) + delta) } });
    }
}

function playStar() {
    starAudio.currentTime = 0;
    starAudio.play().catch(() => {});
}

const MODERATION_LEVELS = {
        0: {
            label: "Relaxed",
            description: "Only extreme abuse is hidden with ****.",
            styles: "bg-sky-400/10 border-sky-800 text-sky-900! dark:text-sky-400",
        },
        1: {
            label: "Balanced",
            description: "Hides severe words, blocks spam and links.",
            styles: "bg-yellow-400/10 border-yellow-800 text-yellow-900! dark:text-yellow-400!",
        },
        2: {
            label: "Strict",
            description: "Hides abuse, blocks violence, spam and links.",
            styles: "bg-orange-400/10 border-orange-800 text-orange-900! dark:text-orange-400!",
        },
        3: {
            label: "Clean",
            description: "Hides every flagged word, blocks spam and links.",
            styles: "bg-red-400/10 border-red-800 text-red-900! dark:text-red-400!",
        },
        4: {
            label: "LockDown",
            description: "Rejects any comment containing a flagged word.",
            styles: "bg-red-600/20 border-2 border-red-700 text-red-950! dark:text-red-400! font-bold",
        },
    };

function ModerationWarning({ level }) {
  const { label, description, styles } = MODERATION_LEVELS[level];

  return (
    <div role="status" className={`h-full w-full rounded-lg border p-1 pl-3 flex items-center flex-row gap-2.5 ${styles}`}>
      ⚠️
      <div>
        <p className="font-semibold">Comment moderation: {label}</p>
        <p className="text-sm">{description}</p>
      </div>
    </div>
  );
}


export default function CommentEl({ pID, scrollerRef }) {
    const [isEmoji, setEmoji] = useState(false);
    const [warningOpen, setWarningOpen] = useState(true);
    const [ownerInfo, setOwnerInfo] = useState({});
    const [canComment, setCanComment] = useState(true);
    const [comments, setComments] = useState([]);
    const seenIDs = useRef(new Set());
    const [pageAddedRows, setPageAddedRows] = useState(true);
    const commentRef = useRef(null);
    const draftRequest = useRef(null);
    const sending = useRef(false);
    const level = univPostStore(state => state.postsById[pID]?.moderationLevel);
    const showWarning = warningOpen && MODERATION_LEVELS[level];
    const avatar = UnivuUserInfo(state => state.userInfo.avatar);

    const readPage = useCallback(async (cursor, signal) => {
        const params = new URLSearchParams(cursor ?? "");
        params.set("post_id", pID);
        params.set("Limit", 20);
        const response = await sessionFetch(`/myServer/readPost/getComment?${params}`, { signal });
        const data = await response.json();
        if (signal.aborted) return null;
        if (data.isComment === false) {
            setCanComment(false);
            return null;
        }
        if (!response.ok || data.err) throw new Error(data.err || "Could not load comments");
        if (cursor == null) setOwnerInfo(data.OwnerInfo?.[0] ?? {});
        if (!Array.isArray(data.commentrows)) throw new Error("Could not load comments");
        const incoming = [];
        for (const comment of data.commentrows) {
            if (seenIDs.current.has(comment.commentID)) continue;
            seenIDs.current.add(comment.commentID);
            incoming.push(comment);
        }
        setPageAddedRows(incoming.length > 0);
        if (incoming.length) setComments(previous => [...previous, ...incoming]);
        if (!data.hasMore || data.cursorObj?.cursorComment_sr == null) return null;
        const next = new URLSearchParams({ cursorComment_sr: data.cursorObj.cursorComment_sr });
        const score = data.cursorObj.cursorScore ?? data.commentrows.at(-1)?.score;
        if (score != null) next.set("cursorScore", score);
        return next.toString();
    }, [pID]);

    const paging = useCursorPages(readPage);
    const listContext = { pID, ...paging, manualNext: !comments.length || !pageAddedRows };

    const updateComment = useCallback((commentID, changes) => {
        setComments(previous => {
            const credited = changes.canAccept === false
                ? previous.find(row => row.commentID === commentID)?.user_id : null;
            return previous.map(comment => {
                if (comment.commentID === commentID) return { ...comment, ...changes };
                if (credited && comment.user_id === credited) return { ...comment, canAccept: false };
                return comment;
            });
        });
    }, []);

    const removeComment = useCallback(commentID => {
        setComments(previous => previous.filter(comment => comment.commentID !== commentID));
        updateCount(pID, -1);
    }, [pID]);

    const handleSubmit = async () => {
        if (sending.current) return;
        const input = commentRef.current;
        const text = input.value;
        if (!text.trim() || text.length > 400) {
            toast.error("Enter a comment between 1 and 400 characters.");
            return;
        }
        sending.current = true;
        setEmoji(false);
        try {
            if (draftRequest.current?.text !== text || draftRequest.current?.pID !== pID) {
                draftRequest.current = { pID, text, requestId: interactionRequestId() };
            }
            const response = await sessionFetch("/myServer/writePost/addComment", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(draftRequest.current),
            });
            const data = await response.json();
            if (!response.ok || data.err) throw new Error(data.err || "Could not send comment");
            draftRequest.current = null;
            if (!seenIDs.current.has(data.pass.commentID)) updateCount(pID, 1);
            if (commentRef.current !== input) return;
            seenIDs.current.add(data.pass.commentID);
            setComments(previous => [data.pass, ...previous.filter(row => row.commentID !== data.pass.commentID)]);
            if (input.value === text) input.value = "";
            playStar();
        } catch (error) {
            toast.error(error.message);
        } finally {
            sending.current = false;
        }
    };
    return(
         <div className="underTaker">
            {canComment ? <div 
             className={`h-full w-full mainInnerCC comment-sheet flex items-center flex-col p-1 min-h-0`}>
                {showWarning && <div className="h-1/15 w-full relative comment-warn">
                    <ModerationWarning level={level} />
                    <p onClick={()=>setWarningOpen(false)} className="text-amber-200 h-6 flex items-center justify-center w-6 rounded-md border-amber-300 hover:border
                     absolute right-[2%] top-3/10 cursor-pointer duration-300">
                        <CrossIcon/>
                    </p>
                </div>}
                <div className={`virtuoso mt-2 relative ${showWarning ? "h-13/15" : "h-14/15"} w-full bg-black/50 rounded-lg flex items-start justify-start flex-wrap gap-4 `}>
                    {paging.status === "initial" && comments.length === 0 ? <CommentListSkeleton /> :
                        comments.length === 0 ? <CommentFooter context={listContext} /> :
                        <Virtuoso
                            style={{ height: "100%", width: "100%" }}
                            className="my-scroll"
                            scrollerRef={scrollerRef}
                            data={comments}
                            computeItemKey={commentKey}
                            itemContent={(_, comment) => (
                                <div className="w-full flex justify-center">
                                    <CommentRow commentData={comment} crntPost={ownerInfo}
                                        updateComment={updateComment} removeComment={removeComment} />
                                </div>
                            )}
                            endReached={paging.loadMore}
                            components={components}
                            context={listContext}
                            increaseViewportBy={200}
                        />
                    }
                </div>
                <div className="w-full h-7/100 absolute bottom-0 shadow rounded-md">
                    
                    <div className="enterComment w-full h-full relative p-2 flex items-center rounded-lg flex-row gap-2.5">
                        {
                            isEmoji && 
                            <Suspense fallback={null} >
                                <div id="emojiDiv" className="p-1 absolute left-0 bottom-10 w-full">
                                    <EmojiPicker theme="dark" onEmojiClick={(emoji)=>{
                                        let prevText = commentRef.current.value
                                        commentRef.current.value = prevText + emoji.emoji
                                    }
                                    } lazyLoadEmojis
                                    skinTonePickerLocation="PREVIEW"
                                    previewConfig={{showPreview:false}} >

                                    </EmojiPicker>
                                </div>
                            </Suspense>
                        }
                        
                        <div className="absolute  right-1/7  text-[20px] flex items-center justify-center cursor-pointer text-skin-text" onClick={()=> setEmoji(prev=>!prev)}>
                             {isEmoji ? <KeyBoardSvg/> : <SmileEmoji/>}
                        </div>
                        <div className="avtDiv rounded-full h-10 w-10 relative">
                            <img src={avatarSrc(avatar)} className="rounded-full" alt="" />
                            <div className="h-2.5 w-2.5 bg-green-600 absolute right-0.5 bottom-px rounded-full"/>
                        </div>
                        <form action="" className="h-full w-8/10 flex items-center justify-center">
                            <textarea autoCorrect="off" spellCheck={false} ref={commentRef} onClick={()=>setEmoji(false)}  className="my-scroll bg-black/80 rounded-lg p-2 resize-none text-skin-ptext h-full border border-violet-700/50  text-sm  placeholder:pt-px w-full placeholder:text-sm!" 
                                placeholder="Share your thought...">
                            </textarea>
                        </form>
                        <button
                        onClick={debounceClick("comment:send:" + pID, handleSubmit)}
                        className={`flex items-center justify-center w-15 rounded-md border border-blue-800/50
                    cursor-pointer hover:text-skin-text hover:scale-95 duration-300 bg-indigo-900/50`}
                        
                        ><div className="h-full w-full  text-skin-ptext hover:text-skin-text"> <SendSvg className="text-3xl ml-4.5"/>
                        </div></button>
                    </div>
                </div>
            </div> : "Comment not allow"}
        </div>
    )
}
