import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { authResult } from "../../../lib/authResponse.js";
import { toggleMini } from "../../../lib/tabToggle";
import verifyZu from "../../../lib/verifyZu";
import { debounceClick, debounceSubmit } from "../../../utils/debounceFun.js";

const blankCode = () => Array(6).fill("");

export default function VerifyEl() {
    const { pending, codeSent, editSignup, emailVerified, delayResend } = verifyZu();
    const { toggleMiniTab } = toggleMini();
    const [otp, setOtp] = useState(blankCode);
    const [busy, setBusy] = useState(false);
    const [now, setNow] = useState(Date.now);
    const inputs = useRef([]);

    useEffect(() => {
        inputs.current[0]?.focus();
    }, []);

    // Mobile browsers suspend timers in the background. Recalculate from the
    // original deadlines immediately on return, including back/forward restore.
    useEffect(() => {
        const update = () => setNow(Date.now());
        const timer = setInterval(update, 1000);
        document.addEventListener("visibilitychange", update);
        window.addEventListener("pageshow", update);
        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", update);
            window.removeEventListener("pageshow", update);
        };
    }, []);

    if (!pending) return null;
    const { username, email, resendAt, expiresAt } = pending;
    const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));
    const expired = now >= expiresAt;

    async function resend() {
        if (busy || Date.now() < resendAt) return;
        setBusy(true);
        try {
            const response = await fetch("/myServer/email/sendVerifyEmail", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username, email }),
            });
            const result = await authResult(response);
            if (!response.ok || !result.pass) {
                delayResend(Number(response.headers.get("Retry-After") || result.retryAfter));
                return toast.error(result.err || "Could not send the code.");
            }
            codeSent(pending, result);
            setNow(Date.now());
            setOtp(blankCode());
            inputs.current[0]?.focus();
            toast.success("New verification code sent");
        } catch {
            toast.error("Could not send the code. Please try again.");
        } finally {
            setBusy(false);
        }
    }

    function enterDigits(value, index) {
        const digits = value.replace(/\D/g, "").slice(0, otp.length);
        const start = digits.length === otp.length ? 0 : index;
        const next = [...otp];
        if (!digits) next[index] = "";
        for (let i = 0; i < digits.length && start + i < next.length; i++) {
            next[start + i] = digits[i];
        }
        setOtp(next);
        inputs.current[Math.min(start + digits.length, next.length - 1)]?.focus();
    }

    async function verify() {
        const inOTP = otp.join("");
        if (busy || inOTP.length !== 6 || expired) return;
        setBusy(true);
        try {
            const response = await fetch("/myServer/email/verifyEmail", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username, email, inOTP }),
            });
            const result = await authResult(response);
            if (!response.ok || !result.pass) return toast.info(result.err || "Could not verify the code.");
            emailVerified();
            toggleMiniTab("pass");
            toast.success(result.pass);
        } catch {
            toast.error("Could not verify the code. Please try again.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="underTaker my-scroll">
            <div className="verifyDiv flex items-center justify-center h-full w-full max-w-[96vw]">
                <div className="formDiv">
                    <form onSubmit={debounceSubmit("auth:verifyEmail", verify, 500)}>
                        <div className="txtDiv relative top-10 flex items-center flex-col p-2 gap-2">
                            <img className="h-25" src="./Logo/LOGO.webp" alt="" />
                            <p className="font-light text-skin-text" role="status">
                                {expired ? "This code expired. Resend for a new one." : "Enter the code sent to"}
                            </p>
                            <span className="text-[12px] text-skin-ptext break-all">{email}</span>
                            <button className="text-btn" onClick={editSignup} disabled={busy} type="button">Change</button>
                        </div>
                        <div className="otp-container flex justify-center gap-2 my-10 text-skin-text">
                            {otp.map((value, index) => (
                                <input key={index} value={value} inputMode="numeric" type="text"
                                    aria-label={`Code digit ${index + 1}`}
                                    autoComplete={index === 0 ? "one-time-code" : "off"}
                                    ref={element => { inputs.current[index] = element; }}
                                    onChange={event => enterDigits(event.target.value, index)}
                                    onFocus={event => event.target.select()}
                                    onKeyDown={event => {
                                        if (event.key === "Backspace" && !value) inputs.current[index - 1]?.focus();
                                    }}
                                    disabled={expired} readOnly={busy}
                                    className="otp-box h-8 w-8 text-center text-[12px] font-medium border-2 border-skin-ptext text-skin-login rounded-lg" />
                            ))}
                        </div>
                        <div className="inputDiv">
                            <button disabled={busy || resendIn > 0} onClick={debounceClick("auth:resend", resend, 500)}
                                type="button" className="text-btn w-auto! disabled:opacity-70">
                                {resendIn > 0 ? "Resend in " + resendIn : "Resend"}
                            </button>
                            <button type="submit" className="btn" disabled={busy || expired || otp.includes("")}>
                                {busy ? <div className="miniLoader" /> : "Verify"}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
