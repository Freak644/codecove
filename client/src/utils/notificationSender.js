// Permission belongs to the origin. Opt-in belongs to one account on this browser.
const key = uid => "echonexy.browserAlerts." + uid;
const scope = "/browser-notifications/";
const tag = "echonexy-activity";

export function browserPermission() {
    if (!window.isSecureContext || typeof window.Notification?.requestPermission !== "function" ||
        !navigator.serviceWorker || !window.ServiceWorkerRegistration?.prototype.showNotification)
        return "unsupported";
    return Notification.permission;
}

export function alertsEnabled(uid) {
    try {
        return Boolean(uid) && browserPermission() === "granted" && localStorage.getItem(key(uid)) === "on";
    } catch {
        return false;
    }
}

async function alertWorker() {
    const existing = await navigator.serviceWorker.getRegistration(scope);
    if (existing?.scope === new URL(scope, location.origin).href && existing.active) return existing;
    const registration = await navigator.serviceWorker.register("/notification-worker.js", { scope });
    // The notification-only worker never controls the app, so serviceWorker.ready
    // for the current page would wait forever.
    const worker = registration.installing || registration.waiting || registration.active;
    if (!worker) throw new Error("No worker");
    if (worker.state !== "activated") await new Promise((resolve, reject) => {
        function check() {
            if (worker.state !== "activated" && worker.state !== "redundant") return;
            worker.removeEventListener("statechange", check);
            worker.state === "activated" ? resolve() : reject(new Error("Worker unavailable"));
        }
        worker.addEventListener("statechange", check);
        check();
    });
    return registration;
}

export async function setBrowserAlerts(uid, enable) {
    if (!enable) {
        localStorage.removeItem(key(uid));
        void dismissAlerts();
        return;
    }
    // Called directly from the switch's click handler, never on page load.
    const permission = browserPermission() === "default"
        ? await Notification.requestPermission() : browserPermission();
    if (permission !== "granted") return;
    await alertWorker();
    localStorage.setItem(key(uid), "on");
}

export async function showActivity(uid) {
    if (!alertsEnabled(uid) || !document.hidden) return;
    try {
        const worker = await alertWorker();
        if (!alertsEnabled(uid) || !document.hidden) return;
        await worker.showNotification("EchoNexy", {
            body: "You have new activity. Open Notifications to view it.",
            icon: "/Logo/logo-80.webp", tag, renotify: false,
        });
    } catch {
        // Keep the in-app inbox usable if the browser revokes access mid-delivery.
    }
}

export async function dismissAlerts() {
    try {
        const worker = await navigator.serviceWorker.getRegistration(scope);
        if (worker?.scope !== new URL(scope, location.origin).href) return;
        const active = await worker.getNotifications({ tag });
        for (const alert of active) alert.close();
    } catch {
        // Browser storage or notifications may have been disabled.
    }
}
