import mongoose from "mongoose";
import dns from "node:dns";
import config from "../config/config.js";

dns.setServers(["8.8.8.8", "8.8.4.4"]);

export async function connectDb(): Promise<void> {
  try {
    await mongoose.connect(config.AUTH_MONGO_URI);
    console.log("Database connected");
  } catch (error) {
    throw new Error("Database connection failed", { cause: error });
  }
}