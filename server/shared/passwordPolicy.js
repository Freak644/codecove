// New credentials only. Existing passwords must remain usable for authentication.
export const minPasswordLength = 8;
export const maxPasswordLength = 128;
export const passwordLengthHint = `${minPasswordLength}–${maxPasswordLength} chars`;

export function passwordError(value) {
    if (typeof value !== "string" || !value.trim() || /[\p{Cc}\p{Cs}]/u.test(value))
        return "Enter a password without control characters.";
    const length = Array.from(value.normalize("NFC")).length;
    if (length < minPasswordLength || length > maxPasswordLength)
        return `Use ${minPasswordLength} to ${maxPasswordLength} characters. Spaces are allowed.`;
    return null;
}

export function passwordProgress(value) {
    if (!value) return 0;
    if (passwordError(value)) return 1;
    return Array.from(value.normalize("NFC")).length >= 20 ? 3 : 2;
}
