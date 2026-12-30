import { debounceClick } from "../../../utils/debounceFun.js";
import { Navigate, useParams } from "react-router-dom";
import PostsCon from "../postContainer";
import PostSkeleton from "../skeleton/postSkeleton";
import { useCurrentPost } from "./useCurrentPost";

function StandalonePost({ postID, trackWatches }) {
    const { post, error, retry } = useCurrentPost(postID);
    if (post?.post_moment === "project") return <Navigate replace to={"/project/" + postID} />;
    if (post?.post_moment === "article") return <Navigate replace to={"/Articles/" + postID} />;
    return (
        <div className="underTaker p-10!">
            {post ? <PostsCon posts={post} watchSource={trackWatches ? "detail" : null} /> : error ?
                <button onClick={debounceClick("post:retry:" + postID, retry)} className="text-skin-text">{error} · Retry</button> :
                <PostSkeleton />}
        </div>
    );
}

export default function PostANDComment({ trackWatches }) {
    const { pID } = useParams();
    return <StandalonePost key={pID} postID={pID} trackWatches={trackWatches} />;
}
