import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { codeWindow } from "../../lib/emailCode";

const fresh = { phase:"idle", code:"", issue:null, result:null, resendAt:0, retryAt:0, expiresAt:0 };
const outcome = result => !result ? "verifying" : result.issue ? "verificationFailed" : "verificationSuccess";

function reduce(state, event) {
    switch (event.type) {
        case "reset": return fresh;
        case "send": return { ...state, phase:event.resend ? "resending" : "sending", issue:null };
        case "sent": return { ...fresh, ...event.times, phase:event.resend ? "enteringOTP" : "foldingEnvelope" };
        case "sendFailed": return { ...state, phase:event.resend ? "enteringOTP" : "idle",
            issue:event.issue, resendAt:Math.max(state.resendAt, event.issue.retryAt) };
        case "type": return { ...state, phase:"enteringOTP", code:event.code, issue:event.issue };
        case "verify": return { ...state, phase:"morphingToLoader", code:event.code, issue:null, result:null };
        case "result": return { ...state, result:event.result,
            phase:state.phase === "verifying" ? outcome(event.result) : state.phase };
        case "finished": {
            if (event.phase !== state.phase) return state;
            switch (state.phase) {
                case "foldingEnvelope": return { ...state, phase:"revealingOTP" };
                case "revealingOTP": return { ...state, phase:"enteringOTP" };
                case "morphingToLoader": return { ...state, phase:outcome(state.result) };
                case "verificationFailed": {
                    const { issue } = state.result;
                    return { ...state, issue, phase:issue.kind === "invalid" ? "restoringOTP" : "enteringOTP",
                        expiresAt:issue.kind === "expired" ? event.now : state.expiresAt,
                        retryAt:issue.retryAt, result:null };
                }
                case "restoringOTP": return { ...state, phase:"enteringOTP", code:"" };
                case "verificationSuccess": return { ...state, phase:"completed", code:"" };
            }
        }
    }
    return state;
}

function problem(error) {
    const message = error instanceof TypeError ? "Connection interrupted. Please try again." :
        error.message === "Invalid OTP" ? "That code isn’t right. Please try again." : error.message;
    return { kind:error.kind || "request", message, retryAt:error.retryAfter ? Date.now()+error.retryAfter*1000 : 0 };
}

export default function useEmailVerification(props) {
    const { onSuccess, returnFocus } = props;
    const [state, dispatch] = useReducer(reduce, null, () => props.codeAlreadySent
        ? { ...fresh, ...props.timing, phase:"revealingOTP" } : fresh);
    const [now, setNow] = useState(Date.now);
    const { phase, resendAt, retryAt, expiresAt } = state;
    const pending = useRef(null);
    const completed = useRef(false);
    const editable = phase === "enteringOTP" || phase === "restoringOTP";
    const remaining = deadline => Math.max(0, Math.ceil((deadline - now)/1000));
    const expired = Boolean(expiresAt && now >= expiresAt);
    const waiting = Math.max(resendAt, retryAt, expiresAt) > now;

    useEffect(() => {
        if (!waiting) return;
        const tick = () => setNow(Date.now());
        const timer = setInterval(tick, 1000);
        document.addEventListener("visibilitychange", tick);
        window.addEventListener("pageshow", tick);
        return () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", tick);
            window.removeEventListener("pageshow", tick);
        };
    }, [waiting]);

    const abort = useCallback(() => {
        pending.current?.abort();
        pending.current = null;
    }, []);
    useEffect(() => abort, [abort]);
    useEffect(() => {
        if (phase !== "completed" || completed.current) return;
        completed.current = true;
        onSuccess?.(state.result.value);
    }, [phase, onSuccess, state.result]);

    const returning = useRef(false);
    useEffect(() => {
        if (phase === "idle" && returning.current) {
            returning.current = false;
            returnFocus?.current?.focus();
        }
    }, [phase, returnFocus]);
    function reset(callback) {
        returning.current = true;
        abort();
        dispatch({ type:"reset" });
        callback?.();
    }
    async function send(event) {
        event?.preventDefault();
        const resend = phase !== "idle";
        if (pending.current || (resend && !editable) || Date.now() < resendAt) return;
        const controller = pending.current = new AbortController();
        const { signal } = controller;
        dispatch({type:"send", resend});
        try {
            const handler = resend ? props.onResend || props.onSend : props.onSend;
            const result = await handler(signal, event?.currentTarget);
            if (signal.aborted) return;
            if (!result) return dispatch({type:"reset"});
            const times = result.expiresAt ? result : codeWindow(result);
            setNow(Date.now());
            dispatch({type:"sent", times:{resendAt:times.resendAt, expiresAt:times.expiresAt}, resend});
        } catch (error) {
            if (signal.aborted) return;
            const issue = problem(error);
            if (resend && error.retryAfter) props.onCooldown?.(error.retryAfter);
            setNow(Date.now());
            dispatch({type:"sendFailed", resend, issue});
        } finally {
            if (pending.current === controller) pending.current = null;
        }
    }
    async function verify(code) {
        if (!editable || pending.current || !/^\d{6}$/.test(code) || Date.now() < retryAt ||
            (expiresAt && Date.now() >= expiresAt)) return;
        const controller = pending.current = new AbortController();
        dispatch({type:"verify", code});
        try {
            const value = await props.onVerify(code, controller.signal);
            if (!controller.signal.aborted) {
                if (!value) throw new Error("Verification could not be confirmed.");
                dispatch({type:"result", result:{value}});
            }
        } catch (error) {
            if (!controller.signal.aborted) dispatch({type:"result", result:{issue:problem(error)}});
        } finally {
            if (pending.current === controller) pending.current = null;
        }
    }
    function type(code) {
        if (!editable || pending.current) return;
        dispatch({type:"type", code, issue:Date.now() < retryAt ? state.issue : null});
        if (props.autoVerify !== false && code.length === 6) void verify(code);
    }
    const finish = useCallback(phase => {
        const now = Date.now();
        setNow(now);
        dispatch({type:"finished",phase,now});
    }, []);
    return { ...state, editable, expired, type, send, verify, finish, reset,
        resendIn:remaining(resendAt), retryIn:remaining(retryAt) };
}
