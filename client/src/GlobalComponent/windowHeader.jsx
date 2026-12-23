import { avatarSrc } from "../utils/avatar.js";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useMatch } from "react-router-dom"
import { UnivuUserInfo, univPostStore } from "../lib/basicUserinfo";
import { toggleABMenu } from "../lib/toggleTheme";
import {getColor} from '../utils/getGradnt';
import { toggleSlider } from "../lib/tabToggle";
import SearchEl from "../Page/SearchELs/searchEl";
import { GradientSVG } from "../utils/getSVG";

import { CommitIcon, GhotIcon, GitHubIcon, MenuIcon, ReportIcon, TringleIcon, NotificationBellIcon, UserSvg, UserLogOUtSvg, CommentIcon } from "../utils/SVG/SVG";
import { CodeBlockI, CogIcon } from "../utils/SVG/menuSVG";
import ThemeButton from "../components/toggleButton";
import { handleLogoutGlobal } from "../hooks/useLogout";
import { CodeBlock, PlusCircle } from "../utils/SVG/TODOsvg";

export default function WindowHerder() {
    let location = useLocation();
    const projectId = useMatch("/project/:id/*")?.params.id;
    const creatingProject = useMatch("/projects/new");
    const projectCaption = univPostStore(state => state.postsById[projectId]?.caption);
    let [pathName,setPath] = useState("");
    let [userData,setData] = useState({});
    let [toggleMiniOp, setMiniOp] = useState({
        isPost:false,
        isPriv:false
    });
 
    const isMenuToggling = toggleABMenu(state => state.isMenuToggling);
    const toggleMenu = toggleABMenu(state => state.toggleMenu);
    let {userInfo} = UnivuUserInfo();
    let gradColor = getColor();
    const {toggleMiniTab} = toggleSlider();
    const postToggleRef = useRef(null);
    const privToggleRef = useRef(null);
    useEffect(()=>{
        setData(userInfo)
    },[userInfo]);

    useEffect(()=>{
        switch (location.pathname) {
            case "/":
                setPath("Dashbord")
                break;
            default:
                let path = location.pathname.split("/")
                setPath(path[1])
                break;
        }
    },[location.pathname]);

    useState(()=>{
        if (toggleMiniOp.isPost) return;

        const handleClick = (evnt)=> {
          
            const el = postToggleRef.current;
            if (el && !el.contains(evnt.target)) {
                setMiniOp(prev =>({
                    ...prev,
                    isPost:false
                }));
                document.removeEventListener("click", handleClick);
            }
        }

        document.addEventListener("click", handleClick);

        return ()=> document.removeEventListener("click", handleClick);
    },[toggleMiniOp.isPost])




    return(
        <>
        <div className="spaceLoaderDiv no-copy w-screen absolute top-0 -z-1">
        <div className=" h-1 absolute w-full bg-linear-to-l from-purple-600 via-pink-600 to-yellow-500 ]"></div>
        </div>
        <div className="mainheaderCom relative w-screen h-12.5 flex items-center justify-between p-1 
            border-amber-200 border-b border-b-gray-500 bg-blue-800/10 backdrop-blur-md z-40
        "> 
            <div className="leftHeader text-4xl flex flex-1 gap-4 pl-5">
                <button type="button" aria-label="Open menu" aria-haspopup="dialog" aria-expanded={isMenuToggling} aria-controls="account-menu" onClick={()=>toggleMenu(!isMenuToggling)} className="h-10 menuBTN cursor-pointer w-10 flex logotxt items-center justify-center text-3xl border-skin-ptext/30 border rounded-full"><MenuIcon className="text-skin-text"/></button>
                <GradientSVG id={"winHeader"} />
                <CodeBlockI style={{fill: "url(#winHeader)"}}/>
                {projectId || creatingProject ? <nav className="pj-window-path flex items-center gap-2 text-[15px] text-skin-text" aria-label="Project navigation">
                    {projectId && <><Link to="/Explore">Explore</Link> › </>}
                    <Link to="/Explore?type=project">Projects</Link> › <span>{creatingProject ? "Create Project" : projectCaption?.split("\n")[0] || "Project"}</span>
                </nav> : <span className="text-skin-ptext text-[15px] flex items-center">{pathName}</span>}
            </div>
            
            <div className="rightHeader flex justify-end flex-1 text-skin-text ">
                <form action="" className="flex relative items-center justify-start gap-1 p-2  border-skin-ptext/30">
                    <SearchEl inputClass="p-1 pl-8 border-2 placeholder:text-skin-ptext/50 transition-all duration-1000 rounded-sm border-skin-ptext/30
                    w-64" iconClass={`absolute left-2.5 top-2 text-2xl
                `}/>
                   
                    <Link to="/Settings?tab=privacy" aria-label="Chat privacy" className=" cursor-pointer miniMenuDiv m-2 text-2xl border-2 border-skin-ptext/30 rounded-lg flex items-center justify-center">
                        <GhotIcon className="m-1 border-r pr-1 border-skin-ptext/30"/>
                        <TringleIcon className='text-[18px] mb-1 p-0.5'/>
                    </Link>
                </form>

                <div className="secminiMenuDiv text-2xl flex items-center flex-row gap-[1vw] ">
                    <div ref={postToggleRef} className="createPost flex items-center justify-center ml-1.5 border-2 border-skin-ptext/30 rounded-lg
                    cursor-pointer ">
                        <Link className="flex items-center" to={`/Create/new_post`} state={{background:location}} ><PlusCircle className="border-r m-1 font-bold pr-1 border-skin-ptext/30" /></Link>
                        <div onClick={()=>setMiniOp(prev=>({
                            ...prev,
                            isPost:true,
                        }))}><TringleIcon className='text-[18px] mb-1 p-0.5'/></div>

                        <div className={`absolute miniToggleMenu h-15 w-18 bg-black/80  rounded-md ${toggleMiniOp.isPost ? "translate-y-7 opacity-100" : "translate-y-0 opacity-0 pointer-events-none"}`}>
                            <ul>
                                <li><Link className="flex items-center" to={`/Create/new_post`} state={{background:location}} ><CommitIcon/> Post</Link></li>
                                <li><Link className="flex items-center" to="/projects/new" onClick={() => setMiniOp(prev => ({ ...prev, isPost: false }))}><CodeBlock /> Project</Link></li>
                            </ul>
                        </div>
                    </div>

                    <div className="userThings flex gap-[1vw]">
                        <Link to="/Settings" aria-label="Settings" title="Settings"><CogIcon className="border svgOnWH border-skin-ptext/30 rounded-lg"/></Link>
                        <ReportIcon title="Report an issue" className={`border svgOnWH border-skin-ptext/30 rounded-lg`}></ReportIcon>

                        <NotificationBellIcon onClick={()=>toggleMiniTab("noti")} title="Notification" className={`border svgOnWH border-skin-ptext/30 rounded-lg`}></NotificationBellIcon>
                        <div title={userData.username || "Loading"} className="h-9 w-9 overflow-hidden cursor-pointer border rounded-full flex items-center justify-center relative">
                            <img onDoubleClick={()=>handleLogoutGlobal()} className="h-full" src={userData.avatar ? avatarSrc(userData.avatar) : "https://i.postimg.cc/7ZTJzX5X/icon.png"} alt="" />
                        </div>
                    </div>
                </div>
            </div>
            
        </div>
        </>
    )
}