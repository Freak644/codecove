import { debounceClick } from "../../utils/debounceFun.js";
import { Virtuoso } from "react-virtuoso";
import PostsCon from "./postContainer";

function FeedFooter({ context: { status, error, retry, loadMore } }) {
  return (
    <div className="h-20 w-full flex justify-center items-center">
      {status === "ready" && <button className="text-skin-text" onClick={loadMore}>Load more posts</button>}
      {status === "more" && <div role="status" aria-label="Loading more posts" className="miniLoader" />}
      {status === "error" && <button className="text-skin-text" onClick={debounceClick("feed:retry", retry)}>{error} · Retry</button>}
      {status === "end" && (
        <div className="Logotxt flex items-center justify-center w-full">
          <i className="bx bxs-check-circle text-5xl transition-all duration-500 ease-in-out bg-size-[200%_200%] bg-linear-to-tl from-pink-500 via-purple-500 to-yellow-500 bg-clip-text text-transparent" />
          <h2 className="font-bold text-2xl transition-all duration-500 ease-in-out bg-size-[200%_200%] bg-linear-to-tl from-pink-500 via-purple-500 to-yellow-500 bg-clip-text text-transparent">
            No More Posts
          </h2>
        </div>
      )}
    </div>
  );
}

const components = { Footer: FeedFooter };
const postKey = (_, post) => post.post_id;
const renderPost = (_, post, context) => (
  <div className="w-full flex justify-center"><PostsCon feed posts={post} onUpdate={context.onUpdate} watchSource={context.trackWatches ? "feed" : null} /></div>
);

export default function PostFeedMGMT({ posts, paging, trackWatches, onUpdate }) {
  if (!posts.length && paging.status === "ready") return <button className="text-skin-text" onClick={debounceClick("feed:more", paging.loadMore)}>Load more posts</button>;
  if (!posts.length && paging.status === "end") return <p role="status" className="text-skin-text">No posts yet.</p>;
  if (!posts.length) return <FeedFooter context={paging} />;
  return (
    <Virtuoso
      style={{ height: "100%", width: "100%" }}
      className="my-scroll"
      data={posts}
      initialItemCount={Math.min(2,posts.length)}
      computeItemKey={postKey}
      itemContent={renderPost}
      endReached={paging.loadMore}
      components={components}
      context={{ ...paging, trackWatches, onUpdate }}
      increaseViewportBy={400}
    />
  );
}
