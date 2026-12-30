import ReadyImage from "../components/loading/ReadyImage";
import { useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, Compass, House, Plus, UserRound } from "lucide-react";
import { avatarSrc } from "../utils/avatar";
import { useNotifications } from "../Page/Notification/notifications";
import DockOutline from "./dockOutline";

export default function MiniMenu({ avatar, username }) {
    const location = useLocation();
    const navigation = useRef(null);
    const [failedPhoto, setFailedPhoto] = useState(null);
    const photo = avatarSrc(avatar);
    const unread = useNotifications(state => state.unread > 0);

    const items = [
        { label: "Home", to: "/", icon: <House /> },
        { label: "Explore", to: "/Explore", icon: <Compass /> },
        {
            label: "Commit",
            to: "/Create/new_post",
            icon: <Plus className="dock-plus" />,
            state: { background: location },
            "aria-label": "Commit, create post",
            "aria-haspopup": "dialog",
        },
        {
            label: "Alerts",
            to: "/Notifications",
            icon: <span className="dock-bell">
                <Bell />
                {unread && <span className="dock-unread" />}
            </span>,
            "aria-label": unread ? "Unread Alerts" : "Alerts",
        },
        {
            label: "Profile",
            to: username ? "/Lab/" + encodeURIComponent(username) : null,
            icon: <span className="dock-photo">
                {photo && photo !== failedPhoto
                    ? <ReadyImage src={photo} alt="" onError={() => setFailedPhoto(photo)} />
                    : <UserRound />}
            </span>,
        },
    ];
    const path = /^\/Lab\/?$/i.test(location.pathname) && username
        ? "/Lab/" + encodeURIComponent(username) : location.pathname;
    const activeIndex = items.findIndex(item => item.to === path);

    return (
        <>
            <nav ref={navigation} aria-label="Main navigation" className="dock-links text-skin-text">
                {items.map(({ label, icon, to, ...props }, index) => (
                    <Link key={label} to={to ?? location.pathname} {...props}
                        aria-current={index === activeIndex ? "page" : undefined}>
                        <span className="dock-icon" aria-hidden="true">{icon}</span>
                        <span className="dock-label">{label}</span>
                    </Link>
                ))}
            </nav>
            <DockOutline navigation={navigation} activeIndex={activeIndex} />
        </>
    );
}
