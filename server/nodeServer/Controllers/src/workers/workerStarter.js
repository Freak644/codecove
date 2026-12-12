import { finishLegacyLikes } from "./likeWorker.js";
import './emailWorker.js'
import chalk from 'chalk'
await finishLegacyLikes();
console.log(chalk.bgBlack.yellow.bold("✅Succesfully start the workers"));