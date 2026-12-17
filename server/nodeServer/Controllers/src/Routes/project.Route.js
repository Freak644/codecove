import { noBody } from "../middleware/requestBody.js";
import { Router } from "express";
import { commonStack } from "../middleware/common.js";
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

readProject.get("/:id", ...commonStack, Auth, projectRequest, userReadLimiter, getProject);
readProject.get("/:id/thumbnail", ...commonStack, Auth, projectRequest, userReadLimiter, getThumbnail);
readProject.get("/:id/file", ...commonStack, Auth, projectRequest, userReadLimiter, getFile);
readProject.get("/:id/release", ...commonStack, Auth, projectRequest, userReadLimiter, downloadRelease);
readProject.use(projectError);

const writeProject = Router();

writeProject.post(
    "/",
    ...commonStack,
    Auth,
    projectRequest,
    userWriteLimiter,
    userUploadLimiter,
    uploadProject,
    publishProject
);
writeProject.post(
    "/:id/files",
    ...commonStack,
    Auth,
    projectRequest,
    userWriteLimiter,
    userUploadLimiter,
    requireProjectOwner,
    uploadSources,
    addSources
);
writeProject.put(
    "/:id/release",
    ...commonStack,
    Auth,
    projectRequest,
    userWriteLimiter,
    userUploadLimiter,
    requireProjectOwner,
    uploadRelease,
    updateRelease
);
writeProject.put(
    "/:id/file",
    ...commonStack,
    Auth,
    projectRequest,
    userWriteLimiter,
    (req, res, next) => req.is("multipart/form-data") ? userUploadLimiter(req, res, next) : next(),
    requireProjectOwner,
    uploadReplacement,
    updateFile
);
writeProject.post("/:id/fork", ...commonStack, Auth, projectRequest, userWriteLimiter, userUploadLimiter, noBody, forkProject);
writeProject.use(projectError);

export { readProject, writeProject };
