import mongoose from "mongoose";
import dns from "node:dns";
import config from "./config.js";

dns.setServers(["8.8.8.8", "8.8.4.4"]);

export async function connectDb(): Promise<void> {
  if (!config.ACCOUNT_MONGO_URI) {
    throw new Error("Database connection failed: ACCOUNT_MONGO_URI is not set");
  }

  try {
    await mongoose.connect(config.ACCOUNT_MONGO_URI);
    console.log("Account database connected");
  } catch (error) {
    throw new Error("Database connection failed", { cause: error });
  }
}
