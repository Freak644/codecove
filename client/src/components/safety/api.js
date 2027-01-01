import axios from "axios";

export async function safety(path, body = {}, signal) {
    const { data } = await axios.post("/myServer/safety/" + path, body, {
        signal,
        timeout: 10000,
    });
    return data;
}
export function report(kind, target) {
    window.dispatchEvent(
        new CustomEvent("open-report", { detail: { kind, target } }),
    );
}
