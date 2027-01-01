import Badges from "../../../components/safety/Badges";
import { Link } from "react-router-dom";
import { AltMail, CommentSvg, FileOL, FollowSvgL, RightArrowL } from "../../../utils/SVG/menuSVG";
import { markRead } from "../notifications";

const kinds = {
    Like: [FileOL, "liked your", "bg-indigo-600"],
    Comment: [CommentSvg, "commented on your", "bg-rose-600"],
    Mention: [AltMail, "mentioned you in a", "bg-red-500"],
    Follow: [FollowSvgL, "started following you", "bg-amber-500"],
};
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1, roundingMode: "trunc" });
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

function when(time) {
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return relative.format(-minutes, "minute");
    if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), "hour");
    return relative.format(-Math.floor(minutes / 1440), "day");
}

function Activity({ item }) {
    if(item.type==="Account"){
        const copy={hide:"Content removed",warn:"Account warning",restrict:"Temporary restriction",ban:"Account suspended",approve:"Verification approved",reject:"Verification declined",revoke:"Verification removed",restore:"Decision reversed",submitted:"Appeal received",upheld:"Appeal decision upheld",escalated:"Appeal escalated",clarification_requested:"More information requested"};
        return <Link className="customNotiContainer text-skin-text" to="/Settings?tab=status" onClick={()=>markRead(item)}>
            <div className="NotiTextdiv">{!item.isRead&&<strong>New · </strong>}{copy[item.target]||"Account update"}
            <p>Review account status · {when(item.time)}</p></div></Link>
    }
    const kind = kinds[item.type];
    if (!Array.isArray(kind) || !Number.isFinite(item.time)) return null;
    const [Icon, action, color] = kind;
    const follow = item.type === "Follow";
    const path = follow ? "/Lab/" + encodeURIComponent(item.username)
        : (item.target === "project" ? "/project/" : "/post/") + encodeURIComponent(item.entity);
    const others = item.total - 1;
    return <Link to={path} onClick={() => markRead(item)}
        className="customNotiContainer text-skin-text hover:bg-violet-500/10 focus-visible:outline-2 focus-visible:outline-violet-400">
        <div className="NotiIcons">
            {!item.isRead && <div className="endictDot"><span className="sr-only">Unread</span></div>}
            <div className={"svgHolderNI text-white " + color}><Icon /></div>
        </div>
        <div className="NotiTextdiv min-w-0">
            <div className="flex max-w-full items-center gap-1">
                <strong className="truncate">{item.name || item.username}</strong>
                <Badges username={item.username} verified={item.verified}/>
                {others > 0 && <small className="shrink-0 text-xs" title={others.toLocaleString()}>
                    and {compact.format(others)} {others === 1 ? "other" : "others"}
                </small>}
            </div>
            <p className="statusP">{action}{!follow && " " + item.target}</p>
            <time className="text-skin-ptext" dateTime={new Date(item.time).toISOString()}>{when(item.time)}</time>
        </div>
        <div className="imgOrGo flex justify-center"><RightArrowL /></div>
    </Link>;
}

export default function NotificationMgmt({ data }) {
    return data.map(item => <Activity key={item.id} item={item} />);
}
