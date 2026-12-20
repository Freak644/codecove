import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CreateIcon } from "../../utils/SVG/TODOsvg";
import CaptionAttachment from "./captionAttachment";
import PostSetting from "./postSetting";
import PostPreview from "./postPreview";
import Promulgation from "./promulgation";
import "./createPost.css";

const previewQuery = "(min-width: 48rem)";

export default function CreatePostContainer() {
    const containerRef = useRef(null);
    const navigate = useNavigate();
    const background = useLocation().state?.background;
    const [showPreview, setShowPreview] = useState(() => window.matchMedia(previewQuery).matches);

    useEffect(() => {
        const media = window.matchMedia(previewQuery);
        const updatePreview = () => setShowPreview(media.matches);
        media.addEventListener("change", updatePreview);
        updatePreview();
        return () => media.removeEventListener("change", updatePreview);
    }, []);

    useEffect(() => {
        if (!background) return;
        const handleClick = (event) => {
            if (containerRef.current && !containerRef.current.contains(event.target) &&
                !event.target.closest(".dybtn, .tags, .HoverMe")) {
                navigate(-1);
            }
        };
        document.addEventListener("click", handleClick);
        return () => document.removeEventListener("click", handleClick);
    }, [background, navigate]);

    return (
        <div ref={containerRef} role="dialog" aria-modal="true" aria-labelledby="create-post-heading"
            className="insetShadow flex h-full w-full flex-col gap-2 bg-gray-950/95 text-skin-text p-2 md:h-9/10 md:w-[95%] md:rounded-xl md:p-3">
            <header className="flex shrink-0 items-center gap-2.5 px-2 text-skin-text">
                <CreateIcon className="shrink-0 text-3xl text-violet-500" />
                <div>
                    <h1 id="create-post-heading" className="text-xl">Create Post</h1>
                    <p className="text-sm text-skin-ptext">Share your knowledge with community 🚀</p>
                </div>
                <button type="button" aria-label="Close create post" className="ml-auto size-11 shrink-0 cursor-pointer text-2xl"
                    onClick={() => background ? navigate(-1) : navigate("/", { replace: true })}>×</button>
            </header>

            <div className="create-post-panels my-scroll">
                <section aria-label="Post editor" className="create-post-panel my-scroll">
                    <CaptionAttachment />
                </section>
                {showPreview && <section aria-label="Post preview" className="create-post-panel my-scroll">
                    <PostPreview />
                </section>}
                <section aria-label="Post settings" className="create-post-panel create-post-settings my-scroll">
                    <PostSetting />
                </section>
            </div>
            <Promulgation />
        </div>
    );
}
