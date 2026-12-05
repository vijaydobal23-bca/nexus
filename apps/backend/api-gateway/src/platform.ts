import { createLogger } from "@nexus/common";

export const SERVICE_NAME = "api-gateway";

export const logger = createLogger({ service: SERVICE_NAME });
