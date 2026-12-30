import ReadyImage from "../components/loading/ReadyImage";
import {useEffect, useRef, useState} from "react";
import {Link, useLocation, useMatch} from "react-router-dom";
import {Bell, ChevronDown, CodeXml, Ghost, LogOut, Menu, MessageSquare, OctagonAlert,
    Plus, Search, Settings, SquarePen, UserRound, X} from "lucide-react";
import {UnivuUserInfo, univPostStore} from "../lib/basicUserinfo";
import {toggleABMenu} from "../lib/toggleTheme";
import {handleLogoutGlobal} from "../hooks/useLogout";
import {avatarSrc} from "../utils/avatar";
import {useNotifications} from "../Page/Notification/notifications";
import SearchEl from "../Page/SearchELs/searchEl";
import "./header.css";
import { CodeBlockI } from "../utils/SVG/menuSVG";
import { GradientSVG } from "../utils/getSVG";
import { getColor } from "../utils/getGradnt";
export default function Header() {
    const location = useLocation();
    const project = useMatch("/project/:id/*")?.params.id;
    const caption = univPostStore(s=>s.postsById[project]?.caption);
    const user = UnivuUserInfo(s=>s.userInfo);
    const unread = useNotifications(s=>s.unread);
    const {isMenuToggling, toggleMenu} = toggleABMenu();
    const [menu,setMenu] = useState("");
    const bar = useRef(null);
    const trigger = useRef(null);
    const page = location.pathname.split("/")[1] || "Dashboard";
    function toggle(id) {
        return { "aria-expanded": menu===id, onClick:e=>{
            trigger.current=e.currentTarget;
            setMenu(menu===id ? "" : id);
        }};
    }
    let gradColor = getColor()
    useEffect(()=>setMenu(""),[location.key]);
    useEffect(()=>{
        function onKey(e) {
            if (e.key==="Escape") {setMenu(""); trigger.current?.focus(); trigger.current=null;}
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="k" &&
                page.toLowerCase()!=="chat" && !document.querySelector("dialog[open]")) {
                e.preventDefault();
                setMenu("search");
            }
        }
        function outside(e){if (!bar.current?.contains(e.target)) setMenu("");}
        window.addEventListener("keydown",onKey);
        document.addEventListener("pointerdown",outside);
        return ()=>{window.removeEventListener("keydown",onKey);document.removeEventListener("pointerdown",outside);};
    },[page]);
    useEffect(()=>{if(menu==="search") bar.current?.querySelector("input")?.focus();},[menu]);
    return <header ref={bar} className="en-header text-skin-text" data-search={menu==="search"}>
        <div className="en-left">
            <button aria-label="Open menu" aria-controls="account-menu" aria-expanded={isMenuToggling}
                onClick={()=>{setMenu("");toggleMenu(!isMenuToggling);}}><Menu/></button>
            <Link to="/" className="en-logo relative" aria-label="EchoNexy home">
                <GradientSVG id="header" />
                <CodeBlockI className="h-8 w-10" style={{fill: "url(#header)"}} />
                EchoNexy
            </Link>
            <nav aria-label="Current page">
                {project || page==="projects" ? <><Link to="/Explore?type=project">Projects</Link> › {project ? caption?.split("\n")[0] || "Project" : "Create project"}</> : page}
            </nav>
        </div>
        <div className="en-search" onFocus={()=>setMenu("search")}>
            <SearchEl/>
            <button className="en-small" onClick={()=>setMenu("")} aria-label="Close search"><X/></button>
        </div>
        <div className="en-actions">
            <button className="en-small" aria-label="Open search" {...toggle("search")}><Search/></button>
            <Link className="en-wide" to="/Settings?tab=privacy" aria-label="Chat privacy"><Ghost/><ChevronDown size={15}/></Link>
            <button className={"en-create"} aria-label="Create" {...toggle("create")}><Plus/><span>Create</span><ChevronDown size={16}/></button>
            <Link className="en-wide" to="/Settings" aria-label="Settings"><Settings/></Link>
            <button className="en-wide" aria-label="Report an issue" {...toggle("report")}><OctagonAlert/></button>
            <Link to="/Notifications" className="en-bell" aria-label="Notifications"><Bell/>{unread>0 && <i/>}</Link>
            <button className="en-account" aria-label="Account options" {...toggle("account")}>
                <ReadyImage src={avatarSrc(user?.avatar) || "/Icon/icon-42x38.webp"} alt=""/><ChevronDown size={16}/>
            </button>
        </div>
        {menu==="create" && <div className={`en-pop en-new `} >
            <Link to="/Create/new_post" state={{background:location.state?.background || location}}><SquarePen/> Post</Link>
            <Link to="/projects/new"><CodeXml/> Project</Link>
        </div>}
        {menu==="report" && <div className="en-pop" role="status">Issue reporting is coming soon.</div>}
        {menu==="account" && <div className="en-pop">
            {user?.username && <Link to={"/Lab/"+user.username}><UserRound/>My profile</Link>}
            <Link to="/Chat"><MessageSquare/>Messages</Link>
            <Link to="/Settings?tab=privacy"><Ghost/>Chat privacy</Link>
            <Link to="/Settings"><Settings/>Settings</Link>
            <button onClick={handleLogoutGlobal}><LogOut/>Log out</button>
        </div>}
    </header>;
}
