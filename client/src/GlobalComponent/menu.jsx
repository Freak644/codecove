import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { UnivuUserInfo } from "../lib/basicUserinfo";
import { toggleABMenu } from "../lib/toggleTheme";
import MiniMenu from "./miniNavigation";
import WindowsMenu from "./windowMenuNavi";
import MenuLayout from "./menuLayout";

export default function MenuEL() {
    const { pathname } = useLocation();
    const currentTab = pathname.split("/")[1] || "Home";
    const userInfo = UnivuUserInfo(state => state.userInfo);
    const toggleMenu = toggleABMenu(state => state.toggleMenu);

    useEffect(() => {
        toggleMenu(false);
    }, [pathname, toggleMenu]);

    return (
        <MenuLayout mobileContent={
            <MiniMenu avatar={userInfo?.avatar} username={userInfo?.username} crntTab={currentTab} />
        }>
            <WindowsMenu userInfo={userInfo} crntTab={currentTab} />
        </MenuLayout>
    );
}
