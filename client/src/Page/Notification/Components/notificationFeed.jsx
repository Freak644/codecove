import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { AltMail, FileSvg, FollowSvgL, FsquareSvg } from "../../../utils/SVG/menuSVG";
import { useNotifications } from "../notifications";
import NotificationMgmt from "./notificaiton";

const tabs = [
    { label: "All", type: "", icon: FsquareSvg },
    { label: "Post", type: "posts", icon: FileSvg, kinds: ["Like", "Comment"] },
    { label: "Mentions", type: "mentions", icon: AltMail, kinds: ["Mention"] },
    { label: "Follow", type: "follows", icon: FollowSvgL, kinds: ["Follow"] },
];

export default function NotificationFeed() {
    const { items, markAllRead } = useNotifications();
    const standalone = useLocation().pathname.toLowerCase() === "/notifications";
    const [params, setParams] = useSearchParams();
    const [previewTab, setPreviewTab] = useState("");
    const type = standalone ? params.get("type") : previewTab;
    const active = tabs.find(tab => tab.type === type) || tabs[0];
    const visible = active.kinds ? items.filter(item => active.kinds.includes(item.type)) : items;

    function selectTab(next) {
        if (standalone) setParams(next ? { type: next } : {}, { replace: true });
        else setPreviewTab(next);
    }

    return (
        <section className="underTaker no-copy flex-col bg-blue-950/30 rounded-lg backdrop-blur-lg shadow-lg overflow-hidden text-skin-text">
            <header className="w-full shrink-0 px-2 py-3 border-b border-gray-400/20">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg">{standalone ? "Notifications" : <Link to="/Notifications">Notifications</Link>}</h2>
                    <button type="button" onClick={markAllRead} disabled={!items.some(item => !item.isRead)}
                        className="cursor-pointer text-sm text-purple-400 font-bold disabled:opacity-50">
                        Mark all as read
                    </button>
                </div>
                <div className="mt-3 flex justify-between rounded-lg border border-gray-500/40 bg-blue-950/40 p-1">
                    {tabs.map(({ type, label, icon: Icon }) => (
                        <button type="button" key={label} onClick={() => selectTab(type)} aria-pressed={active.type === type}
                            className="flex min-h-10 grow cursor-pointer items-center justify-center gap-1 rounded-lg text-xs aria-pressed:bg-violet-500/30">
                            <Icon className="hidden text-base min-[380px]:block" />{label}
                        </button>
                    ))}
                </div>
            </header>
            <div className="min-h-0 w-full flex-1">
                <NotificationMgmt data={visible} />
            </div>
        </section>
    );
}
