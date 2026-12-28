import { useLocation } from "react-router-dom";
import ErrorBoundary from "./ErrorBoundary";
import { useState, useEffect, lazy, Suspense } from "react";

const LoginEL = lazy(()=> import("../Page/Auth/baseFIle"))
const MenuEL = lazy(()=> import("../GlobalComponent/menu"));

const Header = lazy(()=> import("../GlobalComponent/header"));
import LoaderEL from "../assets/animations/loadingBar";
const CropperEL = lazy(() => import("./cropperEL"));
const WindowHerder = lazy(()=> import("../GlobalComponent/windowHeader"))
const AbsoluteMenu = lazy(()=> import("../GlobalComponent/absoluteMenu"))

const AnimateRoute = lazy(() => import('./Routes/AnimateRoute'));
const NoAnimRoutes = lazy(() => import('./Routes/noAnimationRoute'));

import { Loader } from "../lib/loader";
import { mngCrop, useThemeStore } from "../lib/toggleTheme";
import { UnivuUserInfo } from "../lib/basicUserinfo";

import socket from "../utils/socket";

// 🔥 new hooks
import useViewportFix from "../hooks/viewPort";
import useSocketManager from "../hooks/useSocket";
import useAuthCheck from "../hooks/useAuthCheck";
import { handleLogoutGlobal } from "../hooks/useLogout";
import useRouteCheck from "../hooks/useRouteCheck";

import '../assets/style/paseTwo.css';
import '../assets/style/trdStyle.css';
import '../assets/style/4thStyle.css';

import { HeaderSkeleton, WindowHeaderSkeleton } from "../GlobalComponent/skel/windowSkeL";
import MenuSkeleton from "../GlobalComponent/menuSkel";
import LoginSkeleton from "../Page/Auth/loginSkel";
import HomeSkeleton from "../Page/DashboardLayout/skeletonForHome";

export default function MyApp() {
  useViewportFix();

  const { toggleTheme } = useThemeStore();
  const currentTheme = localStorage.getItem("theme") || "dark-white";

  const { isLogin, isAuth, unavailable, notice, retryAuth } = useAuthCheck(toggleTheme, currentTheme);

  const { isTrue, toggleLoader } = Loader();

  const location = useLocation();
  const isChecking = useRouteCheck(location.pathname, toggleLoader);

  const uID = UnivuUserInfo((stat) => stat.userInfo?.user_id);
  useSocketManager(socket, uID);

  const { fileURL, cropLoading, setURL } = mngCrop();

  const [windowHeader, setHeader] = useState(true);

  useEffect(() => {
    if (window.innerWidth > 1023) setHeader(true);
    else setHeader(false);
  }, []);

  return (
    <>
      {(isTrue || cropLoading) && <LoaderEL />}
      {isLogin && isAuth && !unavailable && !isChecking && (
        <div className="grid min-h-dvh place-items-center text-skin-text" role="status">
          Checking your session…
        </div>
      )}

      {windowHeader && !isLogin && !isChecking && <Suspense fallback={<WindowHeaderSkeleton/>}>
          <WindowHerder/>
        </Suspense>}
      {!isLogin && !isChecking && <Suspense fallback={<HeaderSkeleton/>}>
            <Header/>
        </Suspense>}
      {!isLogin && !isChecking && <Suspense fallback={<MenuSkeleton/>}>
            <MenuEL />
        </Suspense>}

      {fileURL && (
        <Suspense fallback={
          <div className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/80 backdrop-blur-md">
            <span role="status" className="miniLoader"><span className="sr-only">Loading cropper…</span></span>
            <button type="button" className="text-skin-text" onClick={() => setURL(null)}>Cancel</button>
          </div>
        }>
          <CropperEL key={fileURL} prevImg={fileURL} />
        </Suspense>
      )}

      {!isLogin && !isChecking && <Suspense fallback={null}>
        <AbsoluteMenu />
      </Suspense>}

      {notice && !isChecking && (
        <div className={unavailable ? "grid min-h-dvh place-items-center text-skin-text" : "fixed inset-x-0 bottom-2 z-50 text-center text-skin-text"} role="status">
          <span className="rounded-lg bg-black/80 p-3">{notice}
            <button type="button" className="ml-3 underline" onClick={retryAuth}>Retry</button>
            {unavailable && <button type="button" className="ml-3 underline" onClick={handleLogoutGlobal}>Log out</button>}
          </span>
        </div>
      )}

      {isLogin && !isAuth && !isChecking && (
            <div className="loginContainer flex items-center content-center h-screen w-screen">
                <Suspense fallback={<LoginSkeleton/>}>
                    <LoginEL />
                </Suspense>
            </div>
        )}

      {(!isLogin || isChecking) && (
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<HomeSkeleton/>}>
              {isChecking ? <NoAnimRoutes /> : <AnimateRoute location={location} />}
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
