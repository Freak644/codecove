import { AsyncLocalStorage } from "node:async_hooks";
import { articleText } from "../../../../shared/articles.js";
import { moderateContent, MAX_COMMENT_LENGTH } from "./moderateContent.js";

// Request-local only. No verified adult flag means the stricter policy, including old sessions.
const audience = new AsyncLocalStorage();
export function withAudience(claims, next) {
    return audience.run(claims.adult === true ? 1 : 0, next);
}

export function maxLevel() {
    return audience.getStore() ?? 0;
}

// 0 for general audiences, 1 for adults, 2 for prohibited legacy content.
// Scan at write time so feeds never need to retrieve bodies to enforce the policy.
export function safetyLevel(...fields) {
    let level = 0;
    for (const field of fields) {
        if (!field) continue;
        for (let i = 0; i < field.length; i += MAX_COMMENT_LENGTH - 100) {
            const part = field.slice(i, i + MAX_COMMENT_LENGTH);
            const { matches, prohibited } = moderateContent(part, 4, true);
            if (prohibited) return 2;
            if (
                matches.some((hit) =>
                    ["abuse", "harassment", "violence", "profanity", "hate", "scam"].includes(hit.category),
                )
            )
                level = 1;
            if (i + MAX_COMMENT_LENGTH >= field.length) break;
        }
    }
    return level;
}

export function postLevel(caption, article, readme) {
    const blocks = article?.blocks || [];
    return safetyLevel(
        caption,
        article?.title,
        article?.description,
        articleText(blocks),
        ...blocks.map((block) => block.alt),
        readme,
    );
}

export function eventLevel({ title, description, schedule }) {
    return safetyLevel(title, description, ...schedule.map((item) => item.label));
}

export const policyMessage = "This text doesn’t meet EchoNexy’s content safety rules.";
