import { jsonBody, text, flag, identifier, optional, noBody } from "../middleware/requestBody.js";
import { Router } from "express";
import { commonStack } from "../middleware/common.js";
import { userReadLimiter, userUploadLimiter, userWriteLimiter } from "../../rateLimits.js";
import { Auth } from "../../../API/Login/tokenChecker.js";
import { withPostUpload } from "../middleware/diskMulter.js";
import { CreatePost } from "../../../API/Promulgation/createPost.js";
import { editPost } from "../../../API/usersPOSTAPIs/writeThings/editPost.js";
import { CommentPinned, miniToggleDy } from "../../../API/usersPOSTAPIs/writeThings/miniToggleAPIs.js";
import { likeComment, savePost } from "../../../API/usersPOSTAPIs/writeThings/likePost.js";
import { CommentAPI } from "../../../API/usersPOSTAPIs/writeThings/addComment.js";
import {
    ReportPost,
    DeleteCommentAPI,
    reportCommentAPI,
    DeletePost,
} from "../../../API/usersPOSTAPIs/writeThings/reportAndDelete.js";
import { GetPostForFeed, getPost } from "../../../API/usersPOSTAPIs/readThings/getPost.js";
import { articles } from "../../../API/usersPOSTAPIs/readThings/getPostFeed/articles.js";
import { getComment } from "../../../API/usersPOSTAPIs/readThings/getCrntPostComment.js";
import { Chartdata } from "../../../API/usersPOSTAPIs/readThings/getChartData.js";
import { GetPostForExport } from "../../../API/usersPOSTAPIs/readThings/getPostExplore.js";
import { postReaction } from "../../../API/usersPOSTAPIs/writeThings/postReaction.js";
import { AddTag } from "../../../API/usersPOSTAPIs/writeThings/addTag.js";
import { GetTags, RecentUsedTags } from "../../../API/usersPOSTAPIs/readThings/readTag.js";

import { explore, exploreTrends } from "../../../API/usersPOSTAPIs/readThings/explore.js";

import { recordView } from "../../../API/usersPOSTAPIs/writeThings/recordView.js";

const writePost = Router();
const postId = value => identifier(value) && (value.length === 21 || /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value));
const report = jsonBody({ post_id: postId, reason: optional(text), details: optional(text) });
const deletion = jsonBody({ post_id: postId });
const comment = jsonBody({ post_id: identifier, commentID: identifier });
const reaction = jsonBody({ post_id: identifier, active: optional(flag) });
const watch = jsonBody({ post_id: identifier, source: text, visible_ms: Number.isSafeInteger, watchReceipt: optional(text) });
const commentReaction = jsonBody({ post_id: identifier, commentID: identifier, active: optional(flag) });

// Authenticate and rate-limit before parsing or storing uploaded files.
writePost.post(
    "/CreatePost",
    ...commonStack,
    Auth,
    userUploadLimiter,
    withPostUpload(CreatePost)
);

writePost.patch("/editPost", ...commonStack, Auth, userWriteLimiter, jsonBody({
    post_id: postId, caption: optional(text), title: optional(text), summary: optional(text),
    article: optional(value => value !== null && typeof value === "object" && !Array.isArray(value)),
    revision: optional(value => Number.isSafeInteger(value) && value > 0),
}), editPost);
writePost.patch("/toggles", ...commonStack, Auth, userWriteLimiter, jsonBody({ post_id: identifier, setting: text }), miniToggleDy);
writePost.post(["/watch", "/view"], ...commonStack, Auth, userWriteLimiter, watch, recordView);
writePost.post("/addStar", ...commonStack, Auth, userWriteLimiter, reaction, postReaction("like"));
writePost.post("/addLikeComment", ...commonStack, Auth, userWriteLimiter, commentReaction, likeComment);
writePost.post("/savePost", ...commonStack, Auth, userWriteLimiter, jsonBody({ pst_id: identifier, active: optional(flag) }), savePost);
writePost.post("/addComment", ...commonStack, Auth, userWriteLimiter, jsonBody({ pID: identifier, text, requestId: optional(text) }), CommentAPI);
writePost.post("/reportComment", ...commonStack, Auth, userWriteLimiter, comment, reportCommentAPI);
writePost.post("/reportPost", ...commonStack, Auth, userWriteLimiter, report, ReportPost);
writePost.post("/addDislike", ...commonStack, Auth, userWriteLimiter, reaction, postReaction("dislike"));
writePost.delete("/deletePost", ...commonStack, Auth, userWriteLimiter, deletion, DeletePost);
writePost.delete("/deleteComment", ...commonStack, Auth, userWriteLimiter, comment, DeleteCommentAPI);
writePost.patch("/pinMe", ...commonStack, Auth, userWriteLimiter, noBody, CommentPinned);
writePost.post("/handleTag", ...commonStack, Auth, userWriteLimiter, jsonBody({ tagArray: Array.isArray }), AddTag);

const readPost = Router();
readPost.get("/articles", ...commonStack, Auth, userReadLimiter, articles);

readPost.get("/getPost", ...commonStack, Auth, userReadLimiter, GetPostForFeed);
readPost.get("/getComment", ...commonStack, Auth, userReadLimiter, getComment);
readPost.get("/getImage", ...commonStack, Auth, userReadLimiter, getPost);
readPost.get("/getCrntPost", ...commonStack, Auth, userReadLimiter, getPost);
readPost.get("/getChartData", ...commonStack, Auth, userReadLimiter, Chartdata);
readPost.get("/explore", ...commonStack, Auth, userReadLimiter, explore);
readPost.get("/explore/trends", ...commonStack, Auth, userReadLimiter, exploreTrends);
readPost.get("/getPostExp", ...commonStack, Auth, userReadLimiter, GetPostForExport);
readPost.post("/getTags",...commonStack, Auth, userReadLimiter, jsonBody({ tagName: text }), GetTags);
readPost.post("/getRecent_tag",...commonStack, Auth, userReadLimiter, noBody, RecentUsedTags);
readPost.get("/getRecent_tag",...commonStack, Auth, userReadLimiter, noBody, RecentUsedTags);
export { writePost, readPost };
