import { finishLegacyLikes } from "./likeWorker.js";
import { startReactionWorker } from "./reactionWorker.js";
import './emailWorker.js'
import chalk from 'chalk'
await finishLegacyLikes();
await startReactionWorker();
console.log(chalk.bgBlack.yellow.bold("✅Succesfully start the workers"));