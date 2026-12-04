import axios, { AxiosInstance, isAxiosError } from "axios";
import { Response } from "express";
import config from "../config/config.js";

function createServiceClient(baseURL: string): AxiosInstance {
  return axios.create({
    baseURL,
    timeout: 10000,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

export const authClient = createServiceClient(config.AUTH_SERVICE_URL);
export const accountClient = createServiceClient(config.ACCOUNT_SERVICE_URL);
export const transactionClient = createServiceClient(config.TRANSACTION_SERVICE_URL);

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
  return res.status(500).json({ message: fallbackMessage });
}
