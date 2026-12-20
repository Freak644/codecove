import { isSignupEmail } from "../../../server/shared/signupEmail.js";
import { create } from "zustand";

const storageKey = "echonexy:pending-signup:v1";
const draftLifetime = 15 * 60 * 1000;
const empty = { fname: "", Tusername: "", email: "", pending: null, emailStatus: false };

function saveDraft(draft) {
    try {
        if (draft) sessionStorage.setItem(storageKey, JSON.stringify(draft));
        else sessionStorage.removeItem(storageKey);
    } catch {
        // A browser that disables storage can still finish signup without reloading.
    }
}

function restoreDraft() {
    try {
        const draft = JSON.parse(sessionStorage.getItem(storageKey));
        if (!draft) return null;
        const { name, username, email, startedAt, resendAt, expiresAt } = draft;
        const age = Date.now() - startedAt;
        if (typeof name === "string" && name.trim() && name.length <= 50 &&
            typeof username === "string" && username.length >= 6 && username.length <= 50 &&
            isSignupEmail(email) &&
            [startedAt, resendAt, expiresAt].every(Number.isSafeInteger) &&
            age >= 0 && age < draftLifetime && resendAt >= startedAt && expiresAt >= startedAt &&
            Math.max(resendAt, expiresAt) <= startedAt + draftLifetime) {
            return { name, username, email, startedAt, resendAt, expiresAt };
        }
    } catch {
        // Ignore unavailable storage or corrupted data.
    }
    saveDraft(null);
    return null;
}

function pendingState(draft) {
    return { fname: draft.name, Tusername: draft.username, email: draft.email, pending: draft, emailStatus: false };
}

const restored = restoreDraft();
const verifyZu = create((set, get) => ({
    ...(restored ? pendingState(restored) : empty),

    // Only remember the form after the server accepts a send. A draft cannot
    // verify an address. The server keeps the code and proof bound to its session.
    codeSent({ name, username, email }, { expiresIn = 300, resendAfter = 120 }) {
        const startedAt = Date.now();
        const draft = { name, username, email, startedAt,
            expiresAt: startedAt + expiresIn * 1000, resendAt: startedAt + resendAfter * 1000 };
        saveDraft(draft);
        set(pendingState(draft));
    },
    delayResend(seconds) {
        const { pending } = get();
        if (!pending || !Number.isFinite(seconds) || seconds <= 0) return;
        const draft = { ...pending, resendAt: Date.now() + seconds * 1000 };
        saveDraft(draft);
        set({ pending: draft });
    },
    editSignup() {
        saveDraft(null);
        set({ pending: null, emailStatus: false });
    },
    emailVerified() {
        saveDraft(null);
        set({ pending: null, emailStatus: true });
    },
    resetSignup() {
        saveDraft(null);
        set(empty);
    },
}));

export default verifyZu;
