import { maxLevel } from "../../Controllers/src/services/audience.js";
// Queries using these conditions alias posts as p and users as u.
export const publishedPost = "p.status IN ('published','publiced')";
export const publicExplorePost = publishedPost + " AND u.acStatus = 1";

export const visiblePost = () => publishedPost + " AND p.safety_level <= " + maxLevel();
export const visiblePublicPost = () => visiblePost() + " AND u.acStatus = 1";

export function isPostId(value) {
    return typeof value === "string" &&
        /^(?:[\w-]{21}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i.test(value);
}
