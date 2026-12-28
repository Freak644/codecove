// Settings acknowledges a send without durations. These are the existing
// verification.seconds and destinations.registration defaults for that route.
export function codeWindow({ expiresIn = 300, resendAfter = 120 } = {}) {
    const startedAt = Date.now();
    return { startedAt, expiresAt: startedAt + expiresIn * 1000, resendAt: startedAt + resendAfter * 1000 };
}

export async function codeResponse(response) {
    const result = await response.json().catch(() => null);
    const data = result && typeof result === "object" ? result : {err:"No confirmation received. Please try again."};
    if (response.ok && !data.err && data.success !== false) return data;
    const message = data.err || data.message || "Could not complete this request.";
    const retry = response.headers.get("Retry-After") || data.retryAfter;
    const retryAfter = Number(retry) || Math.ceil((Date.parse(retry) - Date.now()) / 1000);
    const kind = response.status === 429 ? "limited" :
        /expired|request a verification code first/i.test(message) ? "expired" :
        /invalid OTP|fresh (verification )?code/i.test(message) ? "invalid" : "request";
    throw Object.assign(new Error(message), { kind, retryAfter: retryAfter > 0 ? retryAfter : 0 });
}
