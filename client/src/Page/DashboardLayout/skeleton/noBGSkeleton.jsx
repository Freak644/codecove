import { useLocation } from "react-router-dom";
import PostSkeleton from "./postSkeleton";
import { CommentListSkeleton } from "../maximizeThings/commentSkeL";

export default function PostRouteSkeleton() {
    const { pathname, state } = useLocation();
    if (pathname.startsWith("/post/")) {
        if (!state?.background) {
            return <div className="underTaker p-10! overflow-hidden"><PostSkeleton /></div>;
        }
        return (
            <div className="underTaker">
                <div className="commentAndImage h-9/10 w-5/6 rounded-lg p-2 flex items-center justify-center overflow-hidden bg-[rgb(9,9,29)]">
                    <div className="ImageCon h-full flex-1 overflow-hidden"><PostSkeleton /></div>
                    <div className="h-full flex-1 min-w-0"><CommentListSkeleton /></div>
                </div>
            </div>
        );
    }
    return (
        <div className="underTaker gap-4">
            <div className="ImageCon bg-gray-700 animate-pulse w-2/4 h-full" />
            <div className="bg-gray-700 w-2/4 animate-pulse h-full" />
        </div>
    );
}
