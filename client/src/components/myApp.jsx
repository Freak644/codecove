import Reports from "./safety/Reports";
import {lazy as loadSettings} from "react";
import { useLocation } from "react-router-dom";
import { lazy, Suspense, useLayoutEffect } from "react";
import LoaderEL from "../assets/animations/loadingBar";
import { Loader } from "../lib/loader";
import { mngCrop, useThemeStore } from "../lib/toggleTheme";
import { UnivuUserInfo } from "../lib/basicUserinfo";
import socket from "../utils/socket";
import useViewportFix from "../hooks/viewPort";
import useSocketManager from "../hooks/useSocket";
import useAuthCheck from "../hooks/useAuthCheck";
import { handleLogoutGlobal } from "../hooks/useLogout";
import useRouteCheck from "../hooks/useRouteCheck";
import "../assets/style/paseTwo.css";
import "../assets/style/trdStyle.css";
import "../assets/style/4thStyle.css";
import "./loading/loading.css";

const Login = lazy(() => import("../Page/Auth/baseFIle"));
const Shell = lazy(() => import("./SignedShell"));
const PublicRoutes = lazy(() => import("./Routes/noAnimationRoute"));
const Cropper = lazy(() => import("./cropperEL"));

function SessionChange() {
    // During startup the original HTML loader still owns the screen.
    if (document.getElementById("mainAppLoader")) return null;
    return <div className="grid min-h-dvh w-full place-items-center bg-skin-bg text-skin-text"
        role="status" aria-busy="true" aria-label="Opening EchoNexy">
        <div className="grid justify-items-center gap-3">
            <img width="42" height="38" src="/Icon/icon-42x38.webp" alt=""/>
            <strong className="text-xl">EchoNexy</strong>
            <span aria-hidden="true" className="wait-shape"/>
        </div>
    </div>;
}

function Handoff() {
    useLayoutEffect(() => {
        document.getElementById("mainAppLoader")?.remove();
    }, []);
    return null;
}

export default function MyApp() {
    useViewportFix();
    const toggleTheme = useThemeStore(state => state.toggleTheme);
    const { status, notice, retryAuth } = useAuthCheck(toggleTheme, localStorage.getItem("theme") || "dark-white");
    const location = useLocation();
    const special = useRouteCheck(location.pathname);
    const userId = UnivuUserInfo(state => state.userInfo?.user_id);
    const limited = UnivuUserInfo(s=>s.userInfo?.limited);
    const allowed = status === "signedIn" && !!userId;
    useSocketManager(socket, allowed && !limited ? userId : null);
    const { fileURL, cropLoading, setURL } = mngCrop();
    const busy = Loader(state => state.isTrue);
    const unavailable = status === "unavailable";

    if (!special && status === "checking") return <SessionChange/>;
    return <>
        {allowed&&!limited&&<Reports/>}
        {(busy || cropLoading) && <LoaderEL/>}
        <Suspense fallback={<SessionChange/>}>
            {allowed&&limited?<RestrictedSettings limited/>:special ? <PublicRoutes/> : allowed ? <Shell key={userId} location={location}/> :
                status === "signedOut" && <div className="loginContainer flex items-center content-center h-screen w-screen">
                    <Login/>
                </div>}
            <Handoff/>
        </Suspense>
        {(allowed || status === "signedOut") && fileURL && <Suspense fallback={
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-skin-bg text-skin-text">
                <span role="status">Loading cropper…</span>
                <button type="button" className="ml-4" onClick={() => setURL(null)}>Cancel</button>
            </div>
        }><Cropper key={fileURL} prevImg={fileURL}/></Suspense>}
        {notice && !special && <div className={unavailable
            ? "grid min-h-dvh w-full place-items-center bg-skin-bg text-skin-text"
            : "fixed inset-x-0 bottom-4 z-50 text-center text-skin-text"} role="alert">
            <div className="rounded-xl bg-skin-bg p-4 shadow-xl">{notice}
                <button type="button" className="ml-3 underline" onClick={retryAuth}>Retry</button>
                {unavailable && userId && <button type="button" className="ml-3 underline" onClick={handleLogoutGlobal}>Log out</button>}
            </div>
        </div>}
    </>;
}

const RestrictedSettings=loadSettings(()=>import("../Page/Settings/Settings"));
