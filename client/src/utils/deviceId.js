export const getDeviceId = () => {
    // Retrieve the existing browser identifier.
    let deviceId = localStorage.getItem("device_id");

    // Generate an identifier for a new browser.
    if (!deviceId) {
        deviceId = crypto.randomUUID();

        localStorage.setItem("device_id", deviceId);
    }

    return deviceId;
};
