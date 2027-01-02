import { useEffect, useState } from "react"
import { AchievementsI, AltMail, CodeBlockI, ExploreIcon, FileSvg, HomeIcon, MeneHI } from "../utils/SVG/menuSVG";
import { GradientSVG } from "../utils/getSVG";
import { Link, useLocation } from "react-router-dom";
import MenuProfile from "./miniCom/menuProfile";
import { ProfileSkeleton } from "./menuSkel";
import { Calnder, ChatIcon, CodeBlock, dbLsmUser, dbLuser, FireSvg } from "../utils/SVG/TODOsvg";
import MenuLICon from "./miniCom/liContainer";
import { useNotifications } from "../Page/Notification/notifications";
import { NotificationBellIcon } from "../utils/SVG/SVG";


const discoverLiArray = [
    {
        expPath:"Explore",
        pTxt:"Discover people & projects",
        svgCom:ExploreIcon,
        svgClass:"svgAnim svgAnimR",
        isDot:true
    },
    {
        expPath:"Trending",
        to:"/Explore?sort=trending",
        pTxt:"What's hot in dev",
        svgCom:FireSvg,
        isDot:true
    },
    {
        expPath:"Projects",
        to:"/Explore?type=project",
        pTxt:"Open Source & side projects",
        svgCom:CodeBlock
    },
    {
        expPath:"Articles",
        to:"/Articles",
        pTxt:"Read & share knowledge",
        svgCom:FileSvg
    },
    {
        expPath:"Achievements",
        pTxt:"Badges and progress",
        svgCom:AchievementsI
    },
    {
        expPath:"Events",
        to:"/Events",
        pTxt:"Meetups & hackathons",
        svgCom:Calnder
    }
];

const connectLiArray = [
    {
        expPath:"Network",
        to:"/Network",
        pTxt:"Find & connect developers",
        svgCom:dbLuser
    },
    {
        expPath:"Communities",
        pTxt:"Join dev communmities",
        svgCom:dbLsmUser
    },
    {
        expPath:"Developers",
        pTxt:"Discover developers",
        svgCom:CodeBlock
    },
    {
        expPath:"Messages",
        to:"/Chat",
        tab:"Chat",
        pTxt:"Chats & conversations",
        svgCom:ChatIcon
    }
];

export default function WindowsMenu({ userInfo, crntTab }) {
    const [isHidden, setHidden] = useState(false);
    const location = useLocation();
    const unread = useNotifications(state => state.unread);
    const mentionCount = useNotifications(state => state.mentions);
    const mentions = new URLSearchParams(location.search).get("type") === "mentions";
    const notificationsLiArray = [
        {
            expPath: "Notification", to: "/Notifications", tab: "Notifications",
            pTxt: "Activity & updates", svgCom: NotificationBellIcon,
            count: unread || null,
        },
        {
            expPath: "Mentions", to: "/Notifications?type=mentions",
            pTxt: "Replies & mentions", svgCom: AltMail,
            count: mentionCount || null,
        }
    ];
    const activeTab = crntTab === "Notifications" && mentions ? "Mentions" : crntTab;

    useEffect(() => {
        if (!isHidden) return;
        const route = document.querySelector(".routeContainer");
        const menu = document.querySelector(".menuDiv");
        route?.classList.add("hideMenu");
        menu?.classList.add("hideMenu");

        const compact = window.matchMedia("(max-width: 1025px)");
        const expandOnResize = () => {
            if (compact.matches) setHidden(false);
        };
        compact.addEventListener("change", expandOnResize);
        expandOnResize();
        return () => {
            compact.removeEventListener("change", expandOnResize);
            route?.classList.remove("hideMenu");
            menu?.classList.remove("hideMenu");
        };
    }, [isHidden]);

    return (
        <>
            <button type="button" id="secBtn" onClick={() => setHidden(hidden => !hidden)}
                aria-label={isHidden ? "Expand menu" : "Collapse menu"} aria-expanded={!isHidden}
                className="absolute top-3 -right-2 z-10 flex size-8 cursor-pointer items-center justify-center rounded-full border border-skin-ptext/30 text-2xl">
                <MeneHI className={`text-skin-ptext ${isHidden ? "rotate-180" : ""}`} />
            </button>
            <div className="topIconDiv flex w-full shrink-0 items-center py-1">
                <div className="Logotxt ml-1.5">
                    <GradientSVG id="menu" />
                    <CodeBlockI className="h-8 w-10" style={{ fill: "url(#menu)" }} />
                </div>
                <div className="textMD text-skin-text">
                    <p>EchoNexy's</p>
                    <p className="text-[8px] text-skin-ptext">Code. Connect. Create.</p>
                </div>
            </div>
            <div className="my-scroll flex min-h-0 w-full flex-1 flex-col gap-2 pb-1">
                <nav aria-label="Main navigation" className="flex shrink-0 flex-col gap-2">
                    <div className="containerBigbos">
                        <ul>
                            <li className={crntTab === "Home" ? "activeLiContainer" : ""}>
                                <Link to="/" aria-label="Home"><HomeIcon className="svgAnim" /><p>Home</p></Link>
                            </li>
                        </ul>
                    </div>
                    {[
                        ["Discover", "text-indigo-500", discoverLiArray],
                        ["Connect", "text-sky-500", connectLiArray],
                        ["Notifications", "text-green-500", notificationsLiArray],
                    ].map(([label, color, links]) => (
                        <div key={label} className="containerBigbos flex flex-col border-b border-gray-500/15 pb-1">
                            <p className={`px-2 text-[11px] font-bold uppercase ${color}`}>{label}</p>
                            <ul>
                                {links.map(info => <MenuLICon key={info.expPath} crntTab={activeTab} crntLiInfo={info} />)}
                            </ul>
                        </div>
                    ))}
                </nav>
                <div className="mt-auto grid gap-2 px-1">
                    {userInfo?.username
                        ? <MenuProfile key={userInfo.username} userInfo={userInfo} />
                        : <ProfileSkeleton />}
                    <Link to="/Create/new_post" state={{ background: location }} aria-label="Create post"
                        className="rounded-lg border-2 border-sky-500/35 border-t-indigo-600 border-l-indigo-600 py-1 text-center text-indigo-600">
                        +<span className="max-[1025px]:hidden"> Create post</span>
                    </Link>
                </div>
            </div>
        </>
    );
}
