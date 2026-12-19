import { avatarLimiter } from "../../rateLimits.js";
import {Router} from 'express';
import { getAvatar } from '../../imgcontroller.js';


const imgRoutes = Router();

imgRoutes.get("/avatar/:id", avatarLimiter, getAvatar)

export {imgRoutes};