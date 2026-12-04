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
  readonly ADMIN_MONGO_URI: string;
  readonly ACCESS_TOKEN_SECRET_KEY: string;
  readonly AUTH_SERVICE_URL: string;
  readonly ACCOUNT_SERVICE_URL: string;
  readonly TRANSACTION_SERVICE_URL: string;
  readonly RABBITMQ_URL: string;
}

const config: Config = {
  PORT: Number(process.env.PORT) || 3005,
  ADMIN_MONGO_URI: process.env.ADMIN_MONGO_URI!,
  ACCESS_TOKEN_SECRET_KEY: process.env.ACCESS_TOKEN_SECRET_KEY!,
  AUTH_SERVICE_URL: process.env.AUTH_SERVICE_URL || "http://localhost:3001",
  ACCOUNT_SERVICE_URL: process.env.ACCOUNT_SERVICE_URL || "http://localhost:3002",
  TRANSACTION_SERVICE_URL: process.env.TRANSACTION_SERVICE_URL || "http://localhost:3003",
  RABBITMQ_URL:
    process.env.RABBIT_URL || process.env.RABBITMQ_URL || "amqp://localhost:5672",
};

export default config;
