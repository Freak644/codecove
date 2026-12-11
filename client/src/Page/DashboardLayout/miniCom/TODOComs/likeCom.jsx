import { useEffect, useRef } from "react";
import { HeartOL } from "../../../../utils/SVG/TODOsvg";
import { formatCount } from "../../../../utils/formatCount";
import { BeatLine, HeartBeat } from "../../../../utils/SVG/menuSVG";
import { reactToPost } from "./postReaction";

export default function LikeCom({ Data }) {
    const { post_id, totalLike, isLiked, likeCount } = Data;
    const container = useRef(null);
    const timeout = useRef(null);
    useEffect(() => () => clearTimeout(timeout.current), []);

    function toggleLike() {
        if (!isLiked) {
            container.current?.classList.add("starAnimActive");
            clearTimeout(timeout.current);
            timeout.current = setTimeout(() => container.current?.classList.remove("starAnimActive"), 1000);
        }
        reactToPost(post_id, "like");
    }

    return (
        <div className="underTaker cursor-pointer relative">
            <div className="underTaker gap-1.5" ref={container} onClick={toggleLike}>
                {isLiked ? <HeartBeat className="svgicon text-red-600!" active /> : <HeartOL className="svgicon" />}
                <BeatLine className="beatSVG font-extrabold hidden text-green-600" />
                <span>{likeCount ? formatCount(totalLike) : ""}</span>
            </div>
        </div>
    );
}
