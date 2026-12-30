import { toast } from "react-toastify";
import { authResult } from "../lib/authResponse.js";
import { session, sessionFetch } from "../lib/session.js";
import { debounceClick } from "../utils/debounceFun.js";

export const handleLogoutGlobal = debounceClick("auth:logout", async () => {
    try {
        const response = await sessionFetch("/myServer/user/Logout", { method: "POST" });
        const result = await authResult(response);
        if (result.pass) {
            session.signedOut();
            location.reload();
        }
        else toast.error(result.err || "Could not log out.");
    } catch {
        toast.error("Logout unavailable. Please try again later.");
    }
});
