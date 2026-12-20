import { noBody } from "../middleware/requestBody.js";
import { Router } from "express";
import { commonStack } from "../middleware/common.js";
import { mediaRequest } from "../middleware/media.js";
import { projectRequest, requireProjectOwner, projectError } from "../middleware/projectRequest.js";
import { uploadProject, uploadRelease, uploadReplacement, uploadSources } from "../middleware/projectUpload.js";
import { userReadLimiter, userUploadLimiter, userWriteLimiter } from "../../rateLimits.js";
import { Auth } from "../../../API/Login/tokenChecker.js";
import { getProject, getThumbnail } from "../../../API/projects/getProject.js";
import { getFile } from "../../../API/projects/getFile.js";
import { downloadRelease, updateRelease } from "../../../API/projects/releases.js";
import { publishProject } from "../../../API/projects/publish.js";
import { addSources } from "../../../API/projects/addSources.js";
import { updateFile } from "../../../API/projects/updateFile.js";
import { forkProject } from "../../../API/projects/forkProject.js";

const readProject = Router();

readProject.get("/:id", ...commonStack, Auth, userReadLimiter, projectRequest, getProject);
const media = [...commonStack, mediaRequest, Auth, userReadLimiter, projectRequest];
readProject.get("/:id/thumbnail", ...media, getThumbnail);
readProject.get("/:id/file", ...media, getFile);
readProject.get("/:id/release", ...media, downloadRelease);
readProject.use(projectError);

const writeProject = Router();

writeProject.post(
    "/",
    ...commonStack,
    Auth,
    userUploadLimiter,
    projectRequest,
    uploadProject,
    publishProject
);
writeProject.post(
    "/:id/files",
    ...commonStack,
    Auth,
    userUploadLimiter,
    projectRequest,
    requireProjectOwner,
    uploadSources,
    addSources
);
writeProject.put(
    "/:id/release",
    ...commonStack,
    Auth,
    userUploadLimiter,
    projectRequest,
    requireProjectOwner,
    uploadRelease,
    updateRelease
);
writeProject.put(
    "/:id/file",
    ...commonStack,
    Auth,
    (req, res, next) => (req.is("multipart/form-data") ? userUploadLimiter : userWriteLimiter)(req, res, next),
    projectRequest,
    requireProjectOwner,
    uploadReplacement,
    updateFile
);
writeProject.post("/:id/fork", ...commonStack, Auth, userUploadLimiter, projectRequest, noBody, forkProject);
writeProject.use(projectError);

export { readProject, writeProject };
