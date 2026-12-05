import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

for (const envPath of [
  path.resolve(process.cwd(), ".env"),
  ...(typeof __dirname === "string"
    ? [path.resolve(__dirname, "../../.env"), path.resolve(__dirname, "../../../../.env")]
    : []),
]) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

interface Config {
  readonly PORT: number;
  readonly TRANSACTION_MONGO_URI: string;
  readonly ACCESS_TOKEN_SECRET_KEY: string;
  /** Optional: without it, events wait in the outbox until a broker is configured. */
  readonly RABBITMQ_URL?: string;
}

const config: Config = {
  PORT: Number(process.env.PORT) || 3003,
  TRANSACTION_MONGO_URI: process.env.TRANSACTION_MONGO_URI!,
  ACCESS_TOKEN_SECRET_KEY: process.env.ACCESS_TOKEN_SECRET_KEY!,
  RABBITMQ_URL: process.env.RABBITMQ_URL || process.env.RABBIT_URL || undefined,
};

export default config;
