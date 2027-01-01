import { Link, useSearchParams } from "react-router-dom";
import {
    ArrowLeft,
    Ghost,
    History,
    LockKeyhole,
    MonitorSmartphone,
    Palette,
    Search,
    ShieldCheck,
    Trophy,
    UserRound,
} from "lucide-react";
import { Lines, Row, Rows, Shape, Wait } from "./Shapes";
import "../../Page/Settings/settings.css";
import "../../Page/userProfile/profile.css";
import "../../Page/Achievements/achievements.css";
import "../../Page/ChatElemets/chat.css";
import "../../Page/ChatElemets/conversation.css";

export const settingsTabs = {
    profile: ["Profile", UserRound],
    security: ["Security", LockKeyhole],
    sessions: ["Sessions", MonitorSmartphone],
    activity: ["Your activity", History],
    privacy: ["Privacy", ShieldCheck],
    chat: ["Chat style", Palette],
};

export function SettingsBodyWait({ tab }) {
    if (tab !== "profile")
        return (
            <section className="cc-card">
                <h2>{settingsTabs[tab][0]}</h2>
                <Rows label={"Loading " + settingsTabs[tab][0]} />
            </section>
        );
    return (
        <Wait label="Loading profile settings">
            <div className="cc-banner">
                <div className="cc-identity w-full">
                    <div className="cc-face">
                        <Shape round h="100%" />
                    </div>
                    <Lines count={2} />
                </div>
            </div>
            <div className="cc-grid">
                <section className="cc-card">
                    <h2>Profile</h2>
                    {[1, 2, 3, 4].map((n) => (
                        <div className="grid gap-2 mt-5" key={n}>
                            <Shape w="26%" />
                            <Shape h={n === 3 ? "5rem" : "2.6rem"} />
                        </div>
                    ))}
                </section>
                <div className="grid gap-4 content-start">
                    <section className="cc-card">
                        <h2>Account</h2>
                        <Lines count={6} />
                    </section>
                    <section className="cc-card">
                        <h2>
                            <Ghost /> Ghost mode
                        </h2>
                        <Row />
                    </section>
                </div>
            </div>
        </Wait>
    );
}

export function SettingsWait() {
    const [params] = useSearchParams();
    const tab = Object.hasOwn(settingsTabs, params.get("tab")) ? params.get("tab") : "profile";
    return (
        <main className="cc-settings my-scroll-visible">
            <div className="cc-wrap">
                <div className="cc-top">
                    <h1>Settings</h1>
                </div>
                <nav className="my-scroll-x" aria-label="Settings">
                    {Object.entries(settingsTabs).map(([id, [title, Icon]]) => (
                        <Link key={id} to={"?tab=" + id} aria-current={tab === id ? "page" : undefined}>
                            <Icon />
                            {title}
                        </Link>
                    ))}
                </nav>
                <SettingsBodyWait tab={tab} />
            </div>
        </main>
    );
}

export function ProfilePanelsWait() {
    return (
        <>
            <div className="lab-row">
                <section className="lab-card lab-activity">
                    <h2>Contributions</h2>
                    <Shape className="wait-heat" h="8rem" />
                </section>
                <section className="lab-card lab-languages">
                    <h2>Top languages</h2>
                    <Lines />
                </section>
            </div>
            <div className="lab-row">
                <section className="lab-card lab-projects">
                    <h2>Pinned projects</h2>
                    <Lines count={5} />
                </section>
                <section className="lab-card lab-awards">
                    <h2>Achievements</h2>
                    <Shape h="6rem" />
                </section>
            </div>
            <div className="lab-row lab-posts">
                {["Articles", "Moments"].map((name) => (
                    <section className="lab-card lab-section" key={name}>
                        <h2>{name}</h2>
                        <Lines />
                    </section>
                ))}
            </div>
        </>
    );
}

export function ProfileBodyWait() {
    return (
        <Wait className="lab-content" label="Loading profile">
            <div className="lab-row">
                <section className="lab-card lab-identity">
                    <div className="lab-avatar">
                        <Shape h="100%" round />
                    </div>
                    <div className="lab-intro">
                        <Shape w="65%" h="2rem" />
                        <Lines />
                    </div>
                    <div className="lab-controls">
                        <Shape w="7rem" h="2.5rem" />
                    </div>
                </section>
                <div className="lab-counts">
                    {[1, 2].map((n) => (
                        <section key={n} className="lab-card">
                            <Shape w="45%" h="2rem" />
                            <Shape w="75%" />
                        </section>
                    ))}
                </div>
            </div>
            <ProfilePanelsWait />
        </Wait>
    );
}

export function ProfileWait() {
    return (
        <main className="lab-page my-scroll text-skin-text">
            <ProfileBodyWait />
        </main>
    );
}

export function AchievementWait() {
    return (
        <main className="ach-page my-scroll text-skin-text">
            <Wait className="ach-wrap" label="Loading achievements">
                <header className="ach-heading">
                    <span className="ach-trophy">
                        <Trophy size={26} />
                    </span>
                    <h1>Achievements</h1>
                    <div className="ach-total">
                        <Shape w="6rem" />
                    </div>
                </header>
                <section className="ach-stage">
                    <Shape round w="min(60%, 15rem)" className="aspect-square mx-auto" h="auto" />
                    <div className="ach-detail grid gap-4">
                        <Shape h="2rem" />
                        <Lines count={5} />
                    </div>
                </section>
                <div className="ach-label">Collection</div>
                <div className="ach-grid">
                    {Array.from({ length: 12 }, (_, i) => (
                        <Shape key={i} h="9rem" />
                    ))}
                </div>
            </Wait>
        </main>
    );
}

export const chatHint = "Choose a conversation or search for a user or group.";

export function ChatWait() {
    return (
        <main className="ch-shell text-skin-text">
            <div className="ch-layout ch-hide-info">
                <section className="ch-inbox ch-glass my-scroll-visible">
                    <div className="ch-inbox-top">
                        <h1>Messages</h1>
                        <Shape w="4rem" h="2rem" />
                    </div>
                    <div className="ch-search-line">
                        <div className="ch-search">
                            <Search /> Search conversations
                        </div>
                    </div>
                    <div className="ch-filters ch-folders">
                        {["General", "Primary", "Requests"].map((tab) => (
                            <button disabled key={tab}>
                                {tab}
                            </button>
                        ))}
                    </div>
                    <Rows label="Loading conversations" count={8} />
                </section>
                <section className="ch-row ch-glass">
                    <p className="ch-empty">{chatHint}</p>
                </section>
            </div>
        </main>
    );
}

export function ThreadWait({ onBack }) {
    return (
        <>
            <section className="ch-row ch-glass">
                <div className="ch-thread-head">
                    <button className="ch-back" aria-label="Back to conversations" onClick={onBack}>
                        <ArrowLeft />
                    </button>
                    <Shape w={44} h={44} round />
                    <Lines count={2} />
                </div>
                <Wait label="Opening conversation" className="wait-thread">
                    <Shape w="46%" h={42} />
                    <Shape w="35%" h={40} className="self-end" />
                    <Shape w="52%" h={58} />
                </Wait>
                <div className="p-3">
                    <Shape h={48} />
                </div>
            </section>
            <div className="ch-details-slot" aria-hidden="true">
                <div className="ch-details my-scroll-visible">
                    <Shape h="10rem" />
                    <div className="p-4">
                        <Row />
                        <br />
                        <Lines count={7} />
                    </div>
                </div>
            </div>
        </>
    );
}
