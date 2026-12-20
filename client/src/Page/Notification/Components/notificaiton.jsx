import CommentNoti from "./prebuildCmnt";
import MentionNoti from "./prebuildMention";
import LikesNoti from "./preBuildNoti";
import FollowNoti from "./prebuilFollow";

const notificationComponents = {
    Like: LikesNoti,
    Comment: CommentNoti,
    Follow: FollowNoti,
    Mention: MentionNoti,
};

export default function NotificationMgmt({ data }) {
    return (
        <div className="h-full w-full p-px my-scroll">
            {data.map((item, index) => {
                const Component = notificationComponents[item.type];
                return Component ? <Component key={index} crntData={item} /> : null;
            })}
        </div>
    );
}
