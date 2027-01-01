import express from "express";
import { exchange } from "./client.js";
import { snapshot } from "./snapshot.js";
import { verificationActivity, verificationStatus } from "./verification.js";
export function makeSafety(database, redis, guards) {
    const safety = express.Router();

    safety.post(
        [
            "/submit",
            "/appeal",
            "/evidence",
            "/notices",
            "/status",
            "/badges",
            "/verification",
        ],
        ...guards,
        express.json({ limit: "16kb", inflate: false }),
        async (req, res) => {
            res.set("Cache-Control", "private, no-store");
            const uid = req.authData.user_id,
                scope = req.authData.limited ? "appeal" : "full";
            const path = req.path.toLowerCase().replace(/\/$/, "");
            const send = (path, body) =>
                exchange(path, body, uid, scope, req.userIp);
            try {
                let body = req.body;
                if (!body || Array.isArray(body) || typeof body !== "object")
                    return res.sendStatus(400);
                if (path === "/verification") {
                    if (scope !== "full") return res.sendStatus(403);
                    if (Object.keys(body).length) return res.sendStatus(400);
                    const check = await verificationStatus(database, uid);
                    if (!check)
                        return res
                            .status(403)
                            .json({ err: "Profile unavailable." });
                    const { pending } = await send("/verification", {});
                    return res.json({ ...check, pending });
                }
                if (path === "/submit") {
                    if (scope !== "full") return res.sendStatus(403);
                    let review;
                    if (body.kind === "verification") {
                        if (body.target !== undefined && body.target !== uid)
                            return res
                                .status(403)
                                .json({
                                    err: "Request verification for your own account.",
                                });
                        if (
                            typeof body.details !== "string" ||
                            !body.details.trim() ||
                            body.details.length > 500
                        )
                            return res
                                .status(400)
                                .json({
                                    err: "Enter a reason of up to 500 characters.",
                                });
                        const check = await verificationStatus(database, uid);
                        if (!check?.eligible)
                            return res.status(403).json({
                                err: check?.verified
                                    ? "Your account is already verified."
                                    : "Verification requires an eligible account, 1,000 followers and two-factor authentication.",
                            });
                        body = { ...body, target: uid };
                        review = {
                            followers: check.followers,
                            twoFactor: check.twoFactor,
                            ...(await verificationActivity(database, uid)),
                        };
                    }
                    const { kind, target } = body;
                    if (
                        typeof target !== "string" ||
                        !/^[a-zA-Z0-9_.:-]{1,96}$/.test(target)
                    )
                        return res.sendStatus(400);
                    const item =
                        kind === "group"
                            ? JSON.parse(
                                  await redis.get(
                                      "public-group:" +
                                          req.authData.session_id +
                                          ":" +
                                          target,
                                  ),
                              )
                            : await snapshot(database, kind, target, uid);
                    if (
                        !item ||
                        (kind === "group" &&
                            JSON.parse(
                                await redis.get("group-revision:" + target),
                            )?.revision !== item.revision)
                    ) {
                        return res.sendStatus(404);
                    }
                    body = {
                        form: { ...body, kind: item.kind },
                        snapshot: review ? { ...item, review } : item,
                    };
                }
                if (path === "/badges") {
                    if (
                        scope !== "full" ||
                        !Array.isArray(body.names) ||
                        body.names.length > 50 ||
                        !body.names.every(
                            (n) => typeof n === "string" && n.length <= 50,
                        )
                    )
                        return res.sendStatus(400);
                    if (!body.names.length) return res.json([]);
                    const [users] = await database.query(
                        `SELECT username,user_id,EXISTS(SELECT 1 FROM roles r WHERE r.user_id=users.user_id AND role_name='verified') verified FROM users WHERE username IN (?) AND acStatus=1
                            ${process.env.SAFETY_SOCKET ? "AND NOT EXISTS (SELECT 1 FROM account_effects e WHERE e.target=users.user_id AND e.effect='hide' AND e.scope='profile' AND e.active=1)" : ""}`,
                        [body.names],
                    );
                    const badges =
                        process.env.SAFETY_SOCKET && users.length
                            ? await send("/badge-list", {
                                  ids: users.map((u) => u.user_id),
                              })
                            : {};
                    return res.json(
                        users.map((u) => ({
                            username: u.username,
                            verified: !!u.verified,
                            ...badges[u.user_id],
                        })),
                    );
                }
                res.json(await send(path, body));
            } catch (error) {
                const status = [400, 403, 404, 409, 429].includes(error.status)
                    ? error.status
                    : 503;
                res.status(status).json({
                    err:
                        status === 409
                            ? "This action is already complete or the deadline has passed."
                            : "Unable to process this request.",
                });
            }
        },
    );
    return safety;
}
