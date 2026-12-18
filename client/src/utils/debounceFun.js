// Typing and search wait for the last change.
export const debouncerGlob = (func, delay = 300) => {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => func(...args), delay);
    };
};

// Buttons respond immediately. Debounce the unlock so subsequent clicks extend
// the quiet period without scheduling a second request or retaining a React event.
const cooldowns = new Map();
const pending = new Set();

export async function runAction(key, action, delay) {
    const reset = cooldowns.get(key);
    if (reset) {
        reset();
        return;
    }
    const unlock = debouncerGlob(() => cooldowns.delete(key), delay);
    cooldowns.set(key, unlock);
    unlock();

    if (pending.has(key)) return;
    pending.add(key);
    try {
        return await action();
    } finally {
        pending.delete(key);
    }
}

export function debounceClick(key, handler, delay) {
    return (...args) => runAction(key, () => handler(...args), delay);
}

export function debounceSubmit(key, handler, delay) {
    return event => {
        // Prevent navigation even for a suppressed Enter press or double click.
        event.preventDefault();
        return runAction(key, () => handler(event), delay);
    };
}
