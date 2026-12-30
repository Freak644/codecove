let pending;

// Share the boot request with the login face, including Strict Mode remounts.
export function checkBrowser() {
    pending ??= fetch("/myServer/auth/twoFactor", {
        cache: "no-store", signal: AbortSignal.timeout(8000),
    }).then(async response => {
        if (!response.ok) throw new Error("Could not check this browser.");
        return (await response.json()).mode || null;
    });
    return pending;
}

export function releaseBrowserCheck(task) {
    if (task === pending) pending = undefined;
}
