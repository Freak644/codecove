export const pages = {
    BaseSuggestion: () => import("../../Page/Explore/suggestionWML/baseSuggestion"),
    CreatePostContainer: () => import("../../Page/Promulgation/mainCreateCom"),
    Network: () => import("../../Page/Network/Network"),
    Events: () => import("../../Page/Events/Events"),
    Articles: () => import("../../Page/Articles/Articles"),
    ArticleWriter: () => import("../../Page/Articles/Writer"),
    ArticleReader: () => import("../../Page/Articles/Reader"),
    CreateProjectPage: () => import("../../Page/Projects/CreateProjectPage"),
    ProjectPage: () => import("../../Page/Projects/ProjectPage"),
    HomePage: () => import("../../Page/DashboardLayout/HomePage"),
    ProfilePage: () => import("../../Page/userProfile/ProfilePage"),
    PostANDComment: () => import("../../Page/DashboardLayout/maximizeThings/noBGComment"),
    Settings: () => import("../../Page/Settings/Settings"),
    ChatPage: () => import("../../Page/ChatElemets/ChatPage"),
    BaseExplore: () => import("../../Page/Explore/baseExplore"),
    Notifications: () => import("../../Page/Notification/Components/notificationFeed"),
    NotFound: () => import("../../GlobalComponent/404NotFound"),
    MaximizeContainer: () => import("../../Page/DashboardLayout/maximizeThings/baseContainer"),
    Achievements: () => import("../../Page/Achievements/Achievements"),
};

const destinations = {
    "": "HomePage",
    explore: "BaseExplore",
    network: "Network",
    events: "Events",
    articles: "Articles",
    chat: "ChatPage",
    settings: "Settings",
    notifications: "Notifications",
    lab: "ProfilePage",
    achievements: "Achievements",
    project: "ProjectPage",
};

// Only warm the current destination, and only after session validation.
export function preloadDestination(pathname) {
    const [route, id] = pathname.toLowerCase().split("/").filter(Boolean);
    const slot =
        route === "articles" && id
            ? id === "new"
                ? "ArticleWriter"
                : "ArticleReader"
            : destinations[route || ""];
    const load = pages[slot];
    if (!load) return;
    const first = load();
    first.catch(() => {}); // The mounted page owns error and retry UI.
    pages[slot] = () => {
        pages[slot] = load;
        return first;
    };
}
