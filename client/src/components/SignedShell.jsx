import { lazy, Suspense } from "react";
import Header from "../GlobalComponent/header";
import Menu from "../GlobalComponent/menu";
import AnimateRoute from "./Routes/AnimateRoute";
import ErrorBoundary from "./ErrorBoundary";
import { toggleABMenu } from "../lib/toggleTheme";
const AbsoluteMenu = lazy(() => import("../GlobalComponent/absoluteMenu"));

export default function SignedShell({ location }) {
    const open = toggleABMenu(state => state.isMenuToggling);
    return <>
        <Header/>
        <Menu/>
        {open && <Suspense fallback={null}><AbsoluteMenu/></Suspense>}
        <ErrorBoundary resetKey={location.pathname}>
            <AnimateRoute location={location}/>
        </ErrorBoundary>
    </>;
}
