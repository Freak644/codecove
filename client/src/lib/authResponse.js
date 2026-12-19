// Existing forms expect "err". Proxy and abuse responses carry "message" instead.
export async function authResult(response) {
    const data = await response.json();
    if (!response.ok && !data.err) {
        const retry = Number(response.headers.get("retry-after") || data.retryAfter);
        const message = data.message || "Could not complete the request.";
        return { ...data, err: retry > 0 ? message + " Retry in " + retry + "s." : message };
    }
    return data;
}
