import { Rows } from "../../../components/loading/Shapes";
import { useEffect, useId, useState } from "react";
import { Settings } from "lucide-react";
import BrowserNotifications from "./BrowserNotifications";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { AltMail, FileSvg, FollowSvgL, FsquareSvg } from "../../../utils/SVG/menuSVG";
import { useNotifications, viewNotifications, loadOlder, markRead, loadLatest } from "../notifications";
import NotificationMgmt from "./notificaiton";

const tabs = [
    { label: "All", type: "", icon: FsquareSvg },
    { label: "Post", type: "posts", icon: FileSvg },
    { label: "Mentions", type: "mentions", icon: AltMail },
    { label: "Follow", type: "follows", icon: FollowSvgL },
];

export default function NotificationFeed() {
    const state = useNotifications();
    const { uid, unread } = state;
    const [settings, setSettings] = useState(false);
    const settingsId = useId();
    const standalone = useLocation().pathname.toLowerCase() === "/notifications";
    const [params, setParams] = useSearchParams();
    const [previewTab, setPreviewTab] = useState("");
    const type = standalone ? params.get("type") : previewTab;
    const active = tabs.find(tab => tab.type === type) || tabs[0];
    const {items, busy, error, next, updates} = uid && state.type === active.type
        ? state : {items:[], busy:true};
    useEffect(() => viewNotifications(active.type), [active.type]);

    function selectTab(next) {
        if (standalone) setParams(next ? { type: next } : {}, { replace: true });
        else setPreviewTab(next);
    }

    return (
        <section className="underTaker no-copy flex-col bg-blue-950/30 rounded-lg backdrop-blur-lg shadow-lg overflow-hidden text-skin-text">
            <header className="w-full shrink-0 px-2 py-3 border-b border-gray-400/20">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="mr-auto text-lg">{standalone ? "Notifications" : <Link to="/Notifications">Notifications</Link>}</h2>
                    <button type="button" aria-label="Notification settings" title="Notification settings"
                        aria-expanded={settings} aria-controls={settings ? settingsId : undefined}
                        className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-violet-500/15 aria-expanded:bg-violet-500/20 focus-visible:outline-2 focus-visible:outline-violet-400"
                        onClick={() => setSettings(open => !open)}>
                        <Settings size={18} aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => markRead()} disabled={!unread || busy}
                        className="cursor-pointer text-sm text-purple-400 font-bold disabled:opacity-50">
                        Mark all as read
                    </button>
                </div>
                {settings && <BrowserNotifications key={uid} uid={uid} id={settingsId} />}
                <div className="mt-3 flex justify-between rounded-lg border border-gray-500/40 bg-blue-950/40 p-1">
                    {tabs.map(({ type, label, icon: Icon }) => (
                        <button type="button" key={label} onClick={() => selectTab(type)} aria-pressed={active.type === type}
                            className="flex min-h-10 grow cursor-pointer items-center justify-center gap-1 rounded-lg text-xs aria-pressed:bg-violet-500/30">
                            <Icon className="hidden text-base min-[380px]:block" />{label}
                        </button>
                    ))}
                </div>
                {updates && <button type="button" className="mt-2 w-full text-sm text-violet-400"
                    disabled={busy} onClick={loadLatest}>Show updated activity</button>}
            </header>
            <div key={active.type} className="min-h-0 w-full flex-1 my-scroll p-px" aria-busy={busy}>
                <NotificationMgmt data={items} />
                {error && <p role="alert" className="p-3 text-center">{error} <button type="button"
                    className="underline" onClick={loadLatest}>Retry</button></p>}
                {busy && !items.length && <Rows label="Loading notifications" count={10}/>}
                {!busy && !error && !items.length && <p className="p-4 text-center text-skin-ptext">No notifications here yet.</p>}
                {next && <button type="button" className="w-full p-3 text-violet-400"
                    disabled={busy} onClick={loadOlder}>Load earlier activity</button>}
            </div>
        </section>
    );
}
