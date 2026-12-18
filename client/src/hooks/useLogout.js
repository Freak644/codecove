import { sessionFetch } from "../lib/session.js";
export const handleLogoutGlobal = async () => {
    const rqst = await sessionFetch("/myServer/user/Logout", { method: "POST" });
    const result = await rqst.json();
    if (result.pass) {
        location.reload();
    }
}