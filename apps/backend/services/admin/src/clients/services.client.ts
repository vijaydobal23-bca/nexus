import axios, { AxiosInstance, isAxiosError } from "axios";
import { Response } from "express";
import { correlationHeaders } from "@nexus/common";
import config from "../config/config.js";
import { logger } from "../platform.js";

function createServiceClient(name: string, baseURL: string): AxiosInstance {
  const client = axios.create({
    baseURL,
    timeout: 10000,
    headers: {
      "Content-Type": "application/json",
    },
  });

  // Propagate the current request's (or message's) correlation id downstream.
  client.interceptors.request.use((request) => {
    for (const [key, value] of Object.entries(correlationHeaders())) {
      request.headers.set(key, value);
    }
    return request;
  });

  client.interceptors.response.use(undefined, (error) => {
    if (isAxiosError(error) && !error.response) {
      logger.warn({ upstream: name, code: error.code, path: error.config?.url }, "Upstream service unreachable");
    } else if (isAxiosError(error) && error.response && error.response.status >= 500) {
      logger.warn({ upstream: name, status: error.response.status, path: error.config?.url }, "Upstream service error");
    }
    return Promise.reject(error);
  });

  return client;
}

export const authClient = createServiceClient("auth", config.AUTH_SERVICE_URL);
export const accountClient = createServiceClient("account", config.ACCOUNT_SERVICE_URL);
export const transactionClient = createServiceClient("transaction", config.TRANSACTION_SERVICE_URL);

export function forwardAuthHeaders(accessToken?: string): Record<string, string> {
  if (!accessToken) return {};
  return {
    Authorization: `Bearer ${accessToken}`,
    Cookie: `accessToken=${accessToken}`,
  };
}

export function handleUpstreamError(error: unknown, res: Response, fallbackMessage: string) {
  if (isAxiosError(error)) {
    if (error.response) {
      return res.status(error.response.status).json(error.response.data);
    }
    return res.status(503).json({
      message: `${fallbackMessage}: upstream service unavailable`,
    });
  }
  logger.error({ err: error }, fallbackMessage);
  return res.status(500).json({ message: fallbackMessage });
}
