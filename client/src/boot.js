import { session } from "./lib/session";
import { checkBrowser } from "./lib/browserMode";
import { preloadDestination } from "./components/Routes/pages";

const special = /^\/(checkInfo|resetPassword|userfound|guardian|complete-signup)(\/|$)/i.test(location.pathname);
session.prime().then(user => {
    if (special) return;
    if (user) {
        preloadDestination(location.pathname);
        return import("./components/SignedShell.jsx");
    }
    checkBrowser().catch(() => {});
    return import("./Page/Auth/baseFIle.jsx");
}).catch(() => {}); // useAuthCheck presents validation failures.

// The HTML artwork remains mounted through the first destination commit.
import("./mainBuilder.jsx").catch(() => {
    const loader = document.getElementById("mainAppLoader");
    if (!loader) return;
    const retry = document.createElement("button");
    retry.textContent = "EchoNexy couldn’t load. Reload this page";
    retry.onclick = () => location.reload();
    loader.replaceChildren(retry);
});
