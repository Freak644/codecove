import { ArrowRight, Link2 } from "lucide-react";
export default function Home({ profile, next }) {
    return (
        <>
            <header>
                <h1>Link your account</h1>
                <p>You already have an EchoNexy account for {profile.email}.</p>
            </header>
            <div className="auth-summary">
                <Link2 />
                <strong>@{profile.username}</strong>
            </div>
            <p>
                Link {profile.provider} to sign in to this profile. Your projects, followers and previous
                sign-in method will stay with you. Continue only if you control both accounts.
            </p>
            <button type="button" className="btn auth-primary" onClick={next}>
                Continue
                <ArrowRight />
            </button>
        </>
    );
}
