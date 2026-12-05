import { Request, Response } from "express";
import { EmployeeDepositCompletedV1 } from "@nexus/common/events";
import {
  accountClient,
  forwardAuthHeaders,
  handleUpstreamError,
  transactionClient,
} from "../clients/services.client.js";
import { recordRequestEvent } from "../messaging/rabbitmq.js";

export const getPendingAccountRequests = async (req: Request, res: Response) => {
  try {
    const response = await accountClient.get("/api/account/admin/requests", {
      headers: forwardAuthHeaders(req.accessToken),
      params: req.query,
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch account requests");
  }
};

export const getCustomerAccount = async (req: Request, res: Response) => {
  try {
    const identifier = encodeURIComponent(String(req.params.identifier));
    const response = await accountClient.get(`/api/account/${identifier}`, {
      headers: forwardAuthHeaders(req.accessToken),
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch account");
  }
};

export const getCustomerBalance = async (req: Request, res: Response) => {
  try {
    const identifier = encodeURIComponent(String(req.params.identifier));
    const response = await accountClient.get(`/api/account/${identifier}/balance`, {
      headers: forwardAuthHeaders(req.accessToken),
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch account balance");
  }
};

export const depositCash = async (req: Request, res: Response) => {
  try {
    const response = await transactionClient.post("/api/transaction/deposit", req.body, {
      headers: forwardAuthHeaders(req.accessToken),
    });

    // The transaction service also emits transaction.completed for this deposit;
    // this event records the staff action itself in the audit trail.
    const toAccountId = response.data?.transaction?.toAccount ? String(response.data.transaction.toAccount) : undefined;
    const amount = Number(req.body?.amount);
    const eventQueued =
      Number.isFinite(amount) && amount > 0
        ? await recordRequestEvent(
            req,
            EmployeeDepositCompletedV1,
            {
              transactionReference: response.data?.transaction?.transactionId,
              toAccountId,
              amount,
              mode: "sync",
            },
            toAccountId
          )
        : false;

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to process cash deposit");
  }
};
