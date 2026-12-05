/**
 * OpenTelemetry tracing bootstrap.
 *
 * Must run before express, http, mongodb or amqplib are loaded so their
 * instrumentation can patch them: each service imports its src/instrument.ts
 * as the FIRST import of server.ts, and that file calls startTelemetry().
 *
 * Disabled unless OTEL_EXPORTER_OTLP_ENDPOINT (or
 * OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) is set, or OTEL_SDK_DISABLED=false is
 * explicit. The collector and backends are set up in Phase I.
 */
import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { ExpressInstrumentation } from "@opentelemetry/instrumentation-express";
import { MongoDBInstrumentation } from "@opentelemetry/instrumentation-mongodb";
import { AmqplibInstrumentation } from "@opentelemetry/instrumentation-amqplib";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";

let sdk: NodeSDK | null = null;

export function telemetryEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.OTEL_SDK_DISABLED?.toLowerCase() === "true") return false;
  return Boolean(env.OTEL_EXPORTER_OTLP_ENDPOINT || env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT);
}

export function startTelemetry(serviceName: string): void {
  if (sdk || !telemetryEnabled()) return;

  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME || serviceName,
    }),
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      new HttpInstrumentation({
        // Probes and scrapes would otherwise dominate the traces.
        ignoreIncomingRequestHook: (req) => {
          const url = req.url ?? "";
          return url.startsWith("/health") || url === "/metrics";
        },
      }),
      new ExpressInstrumentation(),
      new MongoDBInstrumentation(),
      new AmqplibInstrumentation(),
    ],
  });
  sdk.start();
}

export async function shutdownTelemetry(): Promise<void> {
  if (!sdk) return;
  await sdk.shutdown().catch(() => undefined);
  sdk = null;
}
