import { Router } from "express";

export interface HealthCheck {
  name: string;
  /** Resolves when healthy; throws (or rejects) when not. */
  check: () => Promise<void> | void;
  /**
   * A failing critical check makes the service not ready, so Kubernetes stops
   * routing traffic to it. Non-critical checks (e.g. the broker, when the outbox
   * buffers events) are reported but do not affect readiness. Default: true.
   */
  critical?: boolean;
}

export interface HealthState {
  shuttingDown: boolean;
}

export const healthState: HealthState = { shuttingDown: false };

const CHECK_TIMEOUT_MS = 2000;

async function runCheck(check: HealthCheck) {
  const started = Date.now();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(check.check),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), CHECK_TIMEOUT_MS);
      }),
    ]);
    return { name: check.name, status: "up" as const, critical: check.critical !== false, latencyMs: Date.now() - started };
  } catch (error: any) {
    return {
      name: check.name,
      status: "down" as const,
      critical: check.critical !== false,
      latencyMs: Date.now() - started,
      error: error?.message ?? String(error),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * GET /health/live  - the process is running and the event loop responds. No
 *                     dependency checks: a database outage must not make
 *                     Kubernetes restart every pod.
 * GET /health/ready - dependencies are reachable and the service is not
 *                     shutting down; 503 otherwise.
 */
export function healthRouter(service: string, checks: HealthCheck[] = []): Router {
  const router = Router();

  router.get("/health/live", (_req, res) => {
    res.status(200).json({ status: "ok", service });
  });

  router.get("/health/ready", async (_req, res) => {
    if (healthState.shuttingDown) {
      return res.status(503).json({ status: "shutting_down", service, checks: [] });
    }
    const results = await Promise.all(checks.map(runCheck));
    const ready = results.every((result) => result.status === "up" || !result.critical);
    return res.status(ready ? 200 : 503).json({
      status: ready ? "ok" : "unavailable",
      service,
      checks: results,
    });
  });

  return router;
}
