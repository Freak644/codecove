import { changePassword } from "./changePassword.js";

export function changePassSecure(req, res) {
    const { basePass, token } = req.body || {};
    return changePassword(req, res, "loginAlert", basePass, token);
}
