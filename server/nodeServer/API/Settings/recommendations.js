import { database } from "../../Controllers/myConnectionFile.js";
import { activityAllowed } from "../../Controllers/src/services/interactions.js";

export async function recommendationStatus(req, res) {
    const { adult, user_id } = req.authData;
    const enabled = adult === true && (await activityAllowed(database, user_id));
    res.set("Cache-Control", "private, no-store").json({ eligible: adult === true, enabled });
}

export async function setRecommendations(req, res) {
    const { enabled } = req.body;
    const { adult, user_id } = req.authData;
    if (enabled && adult !== true) return res.status(403).json({ err: "Adult accounts only." });
    if (enabled) {
        const [result] = await database.execute(
            `INSERT INTO recommendation_preferences(user_id,enabled)
             SELECT user_id,1 FROM account_eligibility WHERE user_id=? AND age_band='adult'
             ON DUPLICATE KEY UPDATE enabled=1,changed_at=CURRENT_TIMESTAMP(3)`,
            [user_id],
        );
        if (!result.affectedRows) return res.status(403).json({ err: "Adult accounts only." });
    } else {
        await database.execute(
            "UPDATE recommendation_preferences SET enabled=0,changed_at=CURRENT_TIMESTAMP(3) WHERE user_id=?",
            [user_id],
        );
    }
    res.json({ eligible: adult === true, enabled });
}
