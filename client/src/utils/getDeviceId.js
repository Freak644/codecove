let browserId;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getDeviceId() {
    try {
        const saved = localStorage.getItem("device_id");
        if (saved && uuid.test(saved)) return saved;
        browserId ??= crypto.randomUUID();
        localStorage.setItem("device_id", browserId);
    } catch {
        // Storage may be disabled. The ID still lasts for this page.
        browserId ??= crypto.randomUUID();
    }
    return browserId;
}
