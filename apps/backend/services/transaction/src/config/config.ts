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
}

const config: Config = {
  PORT: Number(process.env.PORT) || 3003,
  TRANSACTION_MONGO_URI: process.env.TRANSACTION_MONGO_URI!,
  ACCESS_TOKEN_SECRET_KEY: process.env.ACCESS_TOKEN_SECRET_KEY!,
};

export default config;
