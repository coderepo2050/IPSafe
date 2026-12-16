/**
 * Loads .env as an import side effect. ES module imports run before the importing
 * file's own code, so calling dotenv.config() in index.ts was too late for modules
 * that read process.env while loading (config.ts, fileShare.ts, security.ts, buildInfo.ts).
 * Variables already set in the environment take precedence over .env.
 */
import dotenv from "dotenv";

dotenv.config();
