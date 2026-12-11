import { UnivuUserInfo, usePostStore } from "../../lib/basicUserinfo";
import { EyeOpn } from "../../utils/SVG/menuSVG";
import PostsCon from "../DashboardLayout/postContainer";

export default function PostPreview () {
    const {username, avatar, name} = UnivuUserInfo(stat=>stat.userInfo);
    const {caption, images_url, tags,postType,canSave,isLiked, canComment,post_id,post_moment,likeCount,visibility,totalLike,isFollowing} = usePostStore(stat=>stat.postOBJ);


    return(
        <div className="text-skin-text pointer-events-none">
                <div className="headingDiv h-auto!">
                    <EyeOpn className="text-skin-ptext!"/> Preview
                </div>

                <div className="create-post-preview w-full pt-3">
                    <PostsCon posts={{
                        caption:caption || "",
                        canComment,
                        images_url,
                        canSave,
                        ownerName:name,
                        tags: tags || [],
                        post_id,
                        username,
                        avatar,
                        post_moment: postType === "moment" ? post_moment : postType,
                        isLiked,
                        likeCount,
                        visibility, 
                        totalLike,
                        isFollowing
                    }}/>
                </div>
        </div>
    )
}