import { Request, Response } from "express";
import {
  accountClient,
  forwardAuthHeaders,
  handleUpstreamError,
  transactionClient,
} from "../clients/services.client.js";
import { publishAdminEvent } from "../messaging/rabbitmq.js";

export const getPendingAccountRequests = async (req: Request, res: Response) => {
  try {
    const response = await accountClient.get("/api/account/admin/requests", {
      headers: forwardAuthHeaders(req.rawAccessToken),
      params: req.query,
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch account requests");
  }
};

export const getCustomerAccount = async (req: Request, res: Response) => {
  try {
    const identifier = String(req.params.identifier);
    const response = await accountClient.get(`/api/account/${identifier}`, {
      headers: forwardAuthHeaders(req.rawAccessToken),
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch account");
  }
};

export const getCustomerBalance = async (req: Request, res: Response) => {
  try {
    const identifier = String(req.params.identifier);
    const response = await accountClient.get(`/api/account/${identifier}/balance`, {
      headers: forwardAuthHeaders(req.rawAccessToken),
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch account balance");
  }
};

export const depositCash = async (req: Request, res: Response) => {
  try {
    const response = await transactionClient.post("/api/transaction/deposit", req.body, {
      headers: forwardAuthHeaders(req.rawAccessToken),
    });

    const eventQueued = await publishAdminEvent("employee.deposit.completed", {
      event: "employee.deposit.completed",
      actorId: req.user!.id,
      actorRole: req.user!.role,
      targetId: response.data?.transaction?.toAccount,
      payload: {
        transactionId: response.data?.transaction?.transactionId,
        amount: req.body?.amount,
        mode: "sync",
      },
      timestamp: new Date().toISOString(),
    });

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to process cash deposit");
  }
};
