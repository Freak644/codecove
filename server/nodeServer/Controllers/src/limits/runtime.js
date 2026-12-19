import redis from "../config/redis.js";
import { database } from "../../myConnectionFile.js";
import { blockService } from "./blocks.js";
import { createEngine } from "./engine.js";

export const blocks = blockService(redis, database);
export const engine = createEngine(redis, blocks);
