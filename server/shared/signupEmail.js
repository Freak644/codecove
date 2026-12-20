const domains = new Set(["gmail.com", "outlook.com", "yahoo.com", "duck.com"]);

export const signupEmailError = "Use a valid @gmail.com, @outlook.com, @yahoo.com or @duck.com address.";

export function isSignupEmail(email) {
    if (typeof email !== "string" || email.length > 100) return false;
    const match = /^([A-Za-z0-9][A-Za-z0-9._%+-]{0,63})@([A-Za-z.]+)$/.exec(email);
    if (!match) return false;
    const [, local, domain] = match;
    return !local.includes("..") && !local.endsWith(".") && domains.has(domain.toLowerCase());
}
