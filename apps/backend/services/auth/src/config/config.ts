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
  readonly AUTH_MONGO_URI: string;
  readonly AUTH_JWT_SECRET: string;
  readonly REFRESH_TOKEN_SECRET_KEY: string;
  readonly ACCESS_TOKEN_SECRET_KEY: string;
}

const config: Config = {
  AUTH_MONGO_URI: process.env.AUTH_MONGO_URI!,
  AUTH_JWT_SECRET: process.env.AUTH_JWT_SECRET!,
  REFRESH_TOKEN_SECRET_KEY: process.env.REFRESH_TOKEN_SECRET_KEY!,
  ACCESS_TOKEN_SECRET_KEY: process.env.ACCESS_TOKEN_SECRET_KEY!,
};

export default config;
