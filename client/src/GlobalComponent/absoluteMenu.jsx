import {ReportButton} from "../components/safety/Reports";
import ReadyImage from "../components/loading/ReadyImage";
import { avatarSrc } from "../utils/avatar";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { CalendarDays, Share2, Ellipsis, Check, ChevronDown, ChevronRight, CirclePlus, CodeXml, Compass,
    FileText, Flame, House, Images, LogOut, MessageSquare, Palette, Plus, SquareTerminal,
    Settings, History, Trophy, X } from "lucide-react";
import { toast } from "react-toastify";
import { toggleABMenu, useThemeStore } from "../lib/toggleTheme";
import { UnivuUserInfo } from "../lib/basicUserinfo";
import { handleLogoutGlobal } from "../hooks/useLogout";
import "./absoluteMenu.css";

const exploreLinks = [
    ["Trending", "/Explore?sort=trending", Flame],
    ["Moments", "/Explore?type=moment", Images],
    ["Articles", "/Articles", FileText],
    ["Events", "/Events", CalendarDays],
];
const themes = [
    ["dark-white", "White", "bg-white"],
    ["dark-yellow", "Yellow", "bg-yellow-300"],
    ["light", "Green", "bg-green-400"],
];

function Appearance() {
    const { theme, toggleTheme } = useThemeStore();
    return <fieldset className="min-w-0">
        <legend className="mb-2 flex items-center gap-2 text-sm font-medium text-skin-text">
            <Palette size={16} /> Theme
        </legend>
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-black/20 p-1">
            {themes.map(([id, label, color]) => <button type="button" key={id} onClick={() => toggleTheme(id)}
                aria-pressed={theme === id} className="flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-sm
                text-skin-text hover:bg-white/5 aria-pressed:bg-indigo-600/20 aria-pressed:shadow-sm">
                <span className={`grid size-3.5 place-items-center rounded-full text-black ${color}`}>
                    {theme === id && <Check size={11} strokeWidth={3} />}
                </span>{label}
            </button>)}
        </div>
    </fieldset>;
}

function ProfileLink({ user, to, close }) {
    const avatar = avatarSrc(user.avatar);
    const [failed, setFailed] = useState(false);
    return <Link className="drawer-profile flex items-center gap-3 rounded-2xl border border-white/10 bg-indigo-600/10 p-3
        hover:border-cyan-500/40" to={to} onClick={close}>
        {avatar && !failed
            ? <ReadyImage src={avatar} alt="" onError={() => setFailed(true)} className="size-11 shrink-0 rounded-full object-cover" />
            : <span className="grid size-11 shrink-0 place-items-center rounded-full bg-violet-500/20 text-xl uppercase">
                {user.username?.[0]}</span>}
        <div className="min-w-0 grow">
            <strong className="block truncate font-semibold">{user.name || user.username}</strong>
            <span className="block truncate text-sm text-skin-text">@{user.username}</span>
        </div>
        <ChevronRight size={17} className="shrink-0 text-skin-text" />
    </Link>;
}

export default function AbsoluteMenu() {
    const open = toggleABMenu(state => state.isMenuToggling);
    const toggleMenu = toggleABMenu(state => state.toggleMenu);
    const user = UnivuUserInfo(state => state.userInfo);
    const location = useLocation();
    const dialog = useRef(null);
    const [expanded, setExpanded] = useState(false);
    const [busy, setBusy] = useState(false);
    const close = () => toggleMenu(false);
    const profile = "/Lab/" + encodeURIComponent(user.username || "");
    const current = location.state?.background || location;
    const query = new URLSearchParams(current.search);
    const exploring = current.pathname.toLowerCase() === "/explore";
    const project = exploring && query.get("type") === "project";

    useEffect(() => {
        if (!open) return;
        const panel = dialog.current;
        panel.showModal();
        return () => panel.close();
    }, [open]);

    useEffect(() => {
        if (!open) return;
        setExpanded(exploring && !project);
    }, [open, exploring, project]);

    async function logout() {
        if (busy) return;
        setBusy(true);
        try {
            await handleLogoutGlobal();
        } catch {
            toast.error("Could not sign out. Please try again.");
        } finally {
            setBusy(false);
        }
    }

    function item(label, to, Icon, active = current.pathname === to) {
        return <Link key={to} to={to} onClick={close} className="drawer-row" aria-current={active ? "page" : undefined}>
            <Icon size={19} />{label}
        </Link>;
    }

    return <dialog ref={dialog} id="account-menu" aria-label="EchoNexy navigation" className="absoluteMenu bg-blue-800/5 backdrop-blur-lg text-skin-text"
        onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
        {open && <div className="drawer-body my-scroll flex h-full min-h-0 flex-col">
            <header className="flex shrink-0 items-center gap-3 border-b border-white/10 px-5 py-4">
                <span className="drawer-mark grid size-9 place-items-center rounded-xl bg-violet-500/15 text-skin-text">
                    <SquareTerminal size={23} strokeWidth={2.2} />
                </span>
                <h2 className="grow text-[1.35rem] font-bold tracking-tight">EchoNexy</h2>
                <button type="button" aria-label="Close menu" onClick={close} className="drawer-icon"><X size={21} /></button>
            </header>
            <nav aria-label="Account navigation" className="my-scroll min-h-0 flex-1 overscroll-contain p-4">
                {user.username && <ProfileLink key={user.username} user={user} to={profile} close={close} />}
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm font-semibold">
                    <Link to="/Create/new_post" state={{ background:current }} onClick={close}
                        className="drawer-create bg-violet-800/70 text-skin-text"><Plus size={18} />Create post</Link>
                    <Link to="/projects/new" onClick={close} className="drawer-create border border-white/10 bg-indigo-600/10">
                        <CirclePlus size={16} className="text-skin-text" />New project
                    </Link>
                </div>

                <h3 className="drawer-heading text-skin-text">Discover</h3>
                {item("Home", "/", House)}
                <div className="flex items-center gap-1">
                    {item("Explore", "/Explore", Compass, exploring && !project && !query.has("type") && !query.has("sort"))}
                    <button type="button" aria-label="Explore categories" aria-controls="drawer-categories"
                        aria-expanded={expanded} onClick={() => setExpanded(value => !value)} className="drawer-icon">
                        <ChevronDown size={17} className={expanded ? "rotate-180" : ""} />
                    </button>
                </div>
                <div id="drawer-categories" hidden={!expanded} className="ml-5 border-l border-white/10 pl-2">
                    {exploreLinks.map(([label, to, icon]) => item(label, to, icon, current.pathname + current.search === to))}
                </div>
                {item("Projects", "/Explore?type=project", CodeXml, project || current.pathname.startsWith("/project/"))}

                <h3 className="drawer-heading text-skin-text">Personal</h3>
                {item("Network", "/Network", Share2)}
                {item("Messages", "/Chat", MessageSquare)}
                {item("Achievements", "/Achievements", Trophy)}
                {item("Settings", "/Settings", Settings, current.pathname === "/Settings" && !query.has("tab"))}
                {item("Your activity", "/Settings?tab=activity", History, current.pathname === "/Settings" && query.get("tab") === "activity")}
                <details className="drawer-more">
                    <summary className="drawer-row"><Ellipsis size={19} />More<ChevronDown size={16} className="ml-auto" /></summary>
                    <div className="rounded-xl border border-white/10 bg-indigo-600/10 p-3 text-sm text-skin-text">
                        <strong className="text-skin-text">Coming soon</strong>
                        <ul className="mt-2 grid grid-cols-2 gap-2">
                            {["Tools", "Communities", "Source code"]
                                .map(label => <li key={label}>{label}</li>)}
                        </ul>
                    </div>
                </details>
            </nav>
            <footer className="shrink-0 border-t border-white/10 px-5 pt-4">
                <ReportButton kind="site">Report a site issue</ReportButton><Appearance />
                <button type="button" className="drawer-row mt-2" disabled={busy} onClick={logout}>
                    <LogOut size={18} />{busy ? "Signing out…" : "Sign out"}
                </button>
            </footer>
        </div>}
    </dialog>;
}
