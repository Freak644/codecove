import { Component } from "react";
import { Link } from "react-router-dom";

// Keep the navigation mounted if a lazy page import or render fails.
export default class ErrorBoundary extends Component {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch() {
        document.getElementById("mainAppLoader")?.remove();
    }

    componentDidUpdate(previous) {
        if (this.state.failed && previous.resetKey !== this.props.resetKey) {
            this.setState({ failed: false });
        }
    }

    render() {
        if (!this.state.failed) return this.props.children;
        const { resetKey } = this.props;
        return (
            <main className={this.props.inline ? "grid h-full w-full place-items-center" : resetKey ? "routeContainer" : "grid min-h-dvh place-items-center"}>
                <section role="alert" className="max-w-md p-6 text-center text-skin-text">
                    <h2 className="text-lg font-semibold">
                        {resetKey?.toLowerCase() === "/chat"
                            ? "Chat couldn’t load"
                            : "This page couldn’t load"}
                    </h2>
                    <p className="my-3">Check your connection and try loading the page again.</p>
                    {this.props.onRetry && <button type="button" className="mr-5 underline" onClick={this.props.onRetry}>Retry</button>}
                    <button type="button" className="underline" onClick={() => window.location.reload()}>
                        Reload page
                    </button>
                    {resetKey && resetKey !== "/" && (
                        <Link className="ml-4 underline" to="/">
                            Go home
                        </Link>
                    )}
                </section>
            </main>
        );
    }
}
