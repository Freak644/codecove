// Narrow notification scope only. No page interception, caching or push subscriptions.
self.addEventListener("notificationclick", event => {
    event.notification.close();
    event.waitUntil((async () => {
        const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        const inbox = pages.find(page => new URL(page.url).pathname.toLowerCase() === "/notifications");
        if (inbox) return inbox.focus();
        return self.clients.openWindow("/Notifications");
    })());
});
