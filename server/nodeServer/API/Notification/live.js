const channel = "notifications:changed";

export function publishChanges(redis, recipients) {
    return redis.publish(channel, JSON.stringify(recipients));
}

export async function subscribeChanges(io, redis) {
    const subscriber = redis.duplicate();
    subscriber.on("error", () => console.warn("Notification subscription interrupted"));
    await subscriber.connect();
    await subscriber.subscribe(channel, data => {
        let recipients;
        try { recipients = JSON.parse(data); } catch { return; }
        if (!Array.isArray(recipients) || recipients.length > 500) return;
        for (const uid of recipients) {
            if (typeof uid === "string") io.to("user_" + uid).emit("notificationsChanged");
        }
    });
    return subscriber;
}
