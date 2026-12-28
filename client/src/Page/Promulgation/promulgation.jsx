import { mentions, mentionLimit, mentionError } from "../../../../server/shared/mentions";
import { debounceClick } from "../../utils/debounceFun.js";
import { useRef, useState } from "react";
import { SendSvg } from "../../utils/SVG/menuSVG";
import { usePostStore } from "../../lib/basicUserinfo";
import { toast } from "react-toastify";
import axios from "axios";

const draftFields = ["caption", "postType", "post_moment", "canComment", "canSave", "likeCount", "moderationLevel", "tags", "images_url"];
const sameDraft = (first, second) => first && draftFields.every(field => first[field] === second[field]);
const labels = { moment: "Moment", project: "Project", article: "Article" };

export default function Promulgation() {
    const post = usePostStore(state => state.postOBJ);
    const { setPostOBJ } = usePostStore();
    const inFlight = useRef(false);
    const attempt = useRef(null);
    const [publishedPost, setPublishedPost] = useState(null);

    async function publish() {
        if (inFlight.current || sameDraft(publishedPost, post)) return;
        if (!post.caption?.trim()) return toast.info("Enter post text");
        if (mentions(post.caption).length > mentionLimit) return toast.warning(mentionError);
        if (!labels[post.postType]) return toast.info("Choose Moment, Project or Article");
        if (post.postType === "moment" && !post.images_url.length) return toast.info("Attach an image");
        if (post.tags.some(tag => !tag.tag_id)) return toast.info("Save your new tags before publishing");

        const form = new FormData();
        for (const field of ["caption", "postType", "post_moment", "canComment", "canSave", "likeCount"]) {
            form.set(field, post[field]);
        }
        form.set("moderationLevel", post.moderationLevel ?? 0);
        form.set("tags", JSON.stringify(post.tags.map(({ tag_id }) => ({ tag_id }))));
        for (const { file } of post.images_url) form.append("postFiles", file);

        if (!sameDraft(attempt.current?.post, post)) {
            attempt.current = { post, key: crypto.randomUUID() };
        }
        inFlight.current = true;
        setPostOBJ({ isUploading: true, uploadingAttachments: post.images_url, progress: 0 });
        try {
            await axios.post("/myServer/writePost/CreatePost", form, {
                headers: { "Idempotency-Key": attempt.current.key },
                onUploadProgress: ({ loaded, total }) => {
                    if (total) setPostOBJ({ progress: Math.round(loaded * 100 / total) });
                },
            });
            toast.success(`${labels[post.postType]} published`);
        } catch (error) {
            toast.error(error.response?.data?.err || error.response?.data?.error || "Unable to publish post");
            return;
        } finally {
            setPostOBJ({ isUploading: false, uploadingAttachments: [] });
            inFlight.current = false;
        }
        setPublishedPost(post);
    }

    return (
        <footer className="flex shrink-0 justify-end border-t border-gray-900 pt-2 text-skin-text">
            <button type="button" onClick={debounceClick("post:publish", publish)}
                className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-violet-800/70 px-4 font-bold md:w-auto"
                disabled={post.isUploading || sameDraft(publishedPost, post)}>
                <SendSvg /> {post.isUploading ? "Publishing…" : `Publish ${labels[post.postType] ?? "post"}`}
            </button>
        </footer>
    );
}
