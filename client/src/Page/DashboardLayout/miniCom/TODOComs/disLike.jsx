import { DislikeFill, DislikeOL } from "../../../../utils/SVG/TODOsvg";
import { formatCount } from "../../../../utils/formatCount";
import { reactToPost } from "./postReaction";

export default function DisLikeCom({ Data }) {
    const { post_id, totalDislike, isDisliked, likeCount } = Data;
    return (
        <div className="underTaker cursor-pointer gap-1" onClick={() => reactToPost(post_id, "dislike")}>
            {isDisliked ? <DislikeFill className="svgicon" /> : <DislikeOL className="svgicon" />}
            <span>{likeCount ? formatCount(totalDislike) : ""}</span>
        </div>
    );
}
