import { Router } from "express";
import multer from "multer";
import { coverLimit, eventId } from "../../../shared/events.js";
import { exchange } from "../Safety/client.js";
import { noBody, requireMultipart } from "../../Controllers/src/middleware/requestBody.js";
import { mediaCurrent, mediaRequest, mediaTag } from "../../Controllers/src/middleware/media.js";
import { cleanCover, EventError, validateEvent } from "./validation.js";
import { bookmark, currentHost, getEvent, listEvents, saveEvent } from "./store.js";

const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fields: 1, files: 1, parts: 3, fieldSize: 32768, fileSize: coverLimit },
}).single("cover");

function upload(req, res, next) {
    parse(req, res, (error) => {
        if (error && !(error instanceof multer.MulterError)) return next(new EventError("Invalid upload."));
        next(error);
    });
}

async function meetupStatus(req, lookup) {
    const uid = req.authData.user_id;
    try {
        const badges = await lookup("/badge-list", { ids: [uid] }, uid, "full", req.userIp);
        const staff = badges?.[uid]?.staff;
        if (staff === null) return "allowed";
        if (staff === "staff" || staff === "founder") return "staff";
    } catch {
        /* An unknown staff status must never authorize a meetup. */
    }
    return "unavailable";
}

export function makeEvents(db, { read, media, write, uploadBudget }, lookup = exchange) {
    const router = Router();
    router.param("id", (req, res, next, id) =>
        eventId.test(id) ? next() : res.status(400).json({ err: "Invalid event ID." }),
    );
    router.get("/host", read, async (req, res) => {
        const host = await currentHost(db, req.authData.user_id);
        res.json({ ...host, meetup: host.verified ? await meetupStatus(req, lookup) : "unverified" });
    });
    router.get("/", read, async (req, res) =>
        res.json(await listEvents(db, req.authData.user_id, req.query)),
    );
    router.get("/:id", read, async (req, res) =>
        res.json(await getEvent(db, req.authData.user_id, req.params.id)),
    );
    router.get("/:id/cover", mediaRequest, media, async (req, res) => {
        const { image, revision } = await getEvent(db, req.authData.user_id, req.params.id, true);
        if (!mediaCurrent(req, res, mediaTag("event", req.params.id, revision)))
            res.type("image/webp").send(image);
    });
    for (const method of ["put", "delete"]) {
        router[method]("/:id/bookmark", write, noBody, async (req, res) => {
            await bookmark(db, req.authData.user_id, req.params.id, method === "put");
            res.sendStatus(204);
        });
    }
    router.delete("/:id/draft", write, noBody, async (req, res) => {
        const [result] = await db.execute(
            "DELETE FROM events WHERE event_id=? AND host_id=? AND published=0",
            [req.params.id, req.authData.user_id],
        );
        res.sendStatus(result.affectedRows ? 204 : 404);
    });
    router.put(
        "/:id",
        uploadBudget,
        requireMultipart,
        async (req, res, next) => {
            const host = await currentHost(db, req.authData.user_id);
            if (!host.verified) throw new EventError("Only verified hosts can create events.", 403);
            next();
        },
        upload,
        async (req, res) => {
            let payload;
            try {
                if (typeof req.body.event !== "string") throw Error();
                payload = JSON.parse(req.body.event);
            } catch {
                throw new EventError("Invalid event data.");
            }
            const data = validateEvent(payload);
            const image = req.file && (await cleanCover(req.file.buffer));
            if (data.kind === "meetup") {
                const status = await meetupStatus(req, lookup);
                if (status === "staff") throw new EventError("Admins cannot host meetups.", 403);
                if (status !== "allowed")
                    throw new EventError("Unable to check meetup permissions. Please retry.", 503);
            }
            res.json(await saveEvent(db, req.authData.user_id, req.params.id, data, image));
        },
    );
    router.use((error, req, res, next) => {
        if (error instanceof EventError) return res.status(error.status).json({ err: error.message });
        next(error);
    });
    return router;
}
