// Must be the first import of server.ts: tracing patches http and express as
// they load. A no-op unless OTEL_EXPORTER_OTLP_ENDPOINT is set.
import { startTelemetry } from "@nexus/common/otel";

startTelemetry("api-gateway");
