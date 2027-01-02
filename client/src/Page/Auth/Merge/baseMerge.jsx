import { useEffect, useState } from "react";
import AccountPanel from "../AccountPanel";
import { useAccountForm } from "../useAccountForm";
import Home from "./homePage";
import SendLink from "./secondComp";
import Password from "./enterPassword";

export default function Merge() {
    const [step, set] = useState(
        new URLSearchParams(location.search).get("page") === "password" ? "password" : "review",
    );
    const [profile, load] = useState(null);
    const { error, run } = useAccountForm();
    useEffect(() => {
        run(async (request) => {
            const { pass } = await request("user/userFound");
            if (!pass) throw Error("Your account link has expired.");
            load(pass);
        });
    }, [run]);
    return (
        <AccountPanel stage="merge" step={step}>
            <div className="auth-form">
                {error ? (
                    <p role="alert">{error}</p>
                ) : !profile ? (
                    <p role="status">Checking account…</p>
                ) : step === "password" ? (
                    <Password profile={profile} />
                ) : step === "review" ? (
                    <Home profile={profile} next={() => set("email")} />
                ) : (
                    <SendLink profile={profile} />
                )}
                <a href="/" className="auth-link">
                    Back to login
                </a>
            </div>
        </AccountPanel>
    );
}
