import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

/**
 * Loads .env files for local development. Real environments (Docker, Kubernetes)
 * pass variables directly; existing variables are never overridden.
 * Searched: the working directory, then each given directory.
 */
export function loadEnvFiles(...directories: string[]): void {
  const candidates = [process.cwd(), ...directories].map((dir) => path.resolve(dir, ".env"));
  for (const envPath of new Set(candidates)) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, quiet: true });
    }
  }
}

export function envNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`Environment variable ${name} must be a number`);
  }
  return value;
}

export function envBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  return raw === "1" || raw === "true" || raw === "yes";
}
