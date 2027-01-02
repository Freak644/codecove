// Only the eligibility band persists. No date of birth or exact age is needed.
export function ageBand(value) {
    if (typeof value !== "string" || !/^[1-9]\d{0,2}$/.test(value) || Number(value) > 120) return null;
    if (Number(value) < 16) return "ineligible";
    return Number(value) < 18 ? "teen" : "adult";
}
export const ageError = "Enter your age in whole years. You must be at least 16 to register.";
