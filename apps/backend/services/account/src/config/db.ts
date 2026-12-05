import { connectMongo, disconnectMongo } from "@nexus/common";
import { logger } from "../platform.js";
import config from "./config.js";

/** DNS_SERVERS handling and connection options live in @nexus/common (connectMongo). */
export async function connectDb(): Promise<void> {
  await connectMongo({ uri: config.ACCOUNT_MONGO_URI, uriEnvName: "ACCOUNT_MONGO_URI", logger });
}

export { disconnectMongo as disconnectDb };
