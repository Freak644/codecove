import { sessionFetch } from "../lib/session.js";
import { debounceClick } from "../utils/debounceFun.js";

export const handleLogoutGlobal = debounceClick("auth:logout", async () => {
    const rqst = await sessionFetch("/myServer/user/Logout", { method: "POST" });
    const result = await rqst.json();
    if (result.pass) {
        location.reload();
    }
});
