// Must be the first import of server.ts: tracing patches http, express,
// mongodb and amqplib as they load. A no-op unless OTEL_EXPORTER_OTLP_ENDPOINT is set.
import "./config/config.js";
import { startTelemetry } from "@nexus/common/otel";

startTelemetry("transaction-service");
