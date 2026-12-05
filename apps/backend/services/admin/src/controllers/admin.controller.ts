import { Request, Response } from "express";
import {
  AdminAccountApprovedV1,
  AdminAccountRejectedV1,
  AdminEmployeeCreatedV1,
  AdminEmployeeDeletedV1,
  AdminSystemAccountInitializedV1,
  AdminTaskApproveAccountV1,
  AdminTaskRejectAccountV1,
} from "@nexus/common/events";
import mongoose from "mongoose";
import {
  accountClient,
  authClient,
  forwardAuthHeaders,
  handleUpstreamError,
} from "../clients/services.client.js";
import { recordRequestEvent } from "../messaging/rabbitmq.js";
import {
  AppError,
  CacheTtl,
  afterCursor,
  cache,
  cursorPage,
  decodeCursor,
  parseLimit,
} from "@nexus/common";
import auditLogModel from "../model/auditLog.model.js";
import { UserRole } from "../types/admin.types.js";

export const createEmployee = async (req: Request, res: Response) => {
  try {
    const response = await authClient.post("/api/auth/admin/create-employee", req.body, {
      headers: forwardAuthHeaders(req.accessToken),
    });

    const employeeId = response.data?.user?.id;
    const eventQueued = await recordRequestEvent(
      req,
      AdminEmployeeCreatedV1,
      { employeeId, role: response.data?.user?.role, mode: "sync" },
      employeeId
    );

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to create employee");
  }
};

/**
 * Kept for API compatibility. Employee creation is no longer queued, because a
 * queued task would have to carry the new employee's plaintext password (and
 * previously the admin's bearer token) through the message broker. It now runs
 * synchronously; an activation-email flow (no admin-chosen password) replaces
 * it in a later phase.
 */
export const createEmployeeAsync = createEmployee;

export const getEmployees = async (req: Request, res: Response) => {
  try {
    const response = await authClient.get("/api/auth/admin/employees", {
      headers: forwardAuthHeaders(req.accessToken),
      params: req.query,
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch employees");
  }
};

export const getUsers = async (req: Request, res: Response) => {
  try {
    const response = await authClient.get("/api/auth/admin/users", {
      headers: forwardAuthHeaders(req.accessToken),
      params: req.query,
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch users");
  }
};

export const deleteEmployee = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const response = await authClient.delete(`/api/auth/admin/employees/${encodeURIComponent(id)}`, {
      headers: forwardAuthHeaders(req.accessToken),
    });

    const eventQueued = await recordRequestEvent(req, AdminEmployeeDeletedV1, { employeeId: id, mode: "sync" }, id);
    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to delete employee");
  }
};

export const initSystemAccount = async (req: Request, res: Response) => {
  try {
    const response = await accountClient.post("/api/account/admin/system-account", req.body, {
      headers: forwardAuthHeaders(req.accessToken),
    });

    const accountId = response.data?.account?._id ? String(response.data.account._id) : undefined;
    const eventQueued = await recordRequestEvent(
      req,
      AdminSystemAccountInitializedV1,
      { accountId, mode: "sync" },
      accountId
    );

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to initialize system account");
  }
};

export const getAccountRequests = async (req: Request, res: Response) => {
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

export const approveAccountRequest = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const response = await accountClient.patch(
      `/api/account/admin/requests/${encodeURIComponent(id)}/approve`,
      {},
      { headers: forwardAuthHeaders(req.accessToken) }
    );

    // The account number is deliberately not part of the event (it is personal data).
    const eventQueued = await recordRequestEvent(
      req,
      AdminAccountApprovedV1,
      { accountId: id, status: response.data?.account?.status, mode: "sync" },
      id
    );

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to approve account request");
  }
};

export const rejectAccountRequest = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const response = await accountClient.patch(
      `/api/account/admin/requests/${encodeURIComponent(id)}/reject`,
      req.body,
      { headers: forwardAuthHeaders(req.accessToken) }
    );

    const eventQueued = await recordRequestEvent(
      req,
      AdminAccountRejectedV1,
      {
        accountId: id,
        status: response.data?.account?.status,
        reason: response.data?.account?.rejectionReason,
        mode: "sync",
      },
      id
    );

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to reject account request");
  }
};

/**
 * Queues an approve/reject decision. The task carries only the account id,
 * the reason and the actor; it is stored in the outbox, so it is accepted
 * (202) even while the broker is briefly unavailable.
 */
export const decideAccountRequestAsync = async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const decision = String(req.body?.decision || "").toUpperCase();

  if (decision !== "APPROVE" && decision !== "REJECT") {
    return res.status(400).json({ message: "decision must be APPROVE or REJECT" });
  }
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid account request ID" });
  }

  const rawReason = req.body?.reason;
  const reason = typeof rawReason === "string" && rawReason.trim() ? rawReason.trim().slice(0, 500) : undefined;

  const queued =
    decision === "APPROVE"
      ? await recordRequestEvent(req, AdminTaskApproveAccountV1, { accountId: id }, id)
      : await recordRequestEvent(req, AdminTaskRejectAccountV1, { accountId: id, reason }, id);

  if (!queued) {
    return res.status(503).json({ message: "Unable to queue task, please retry" });
  }

  return res.status(202).json({
    message: `Account ${decision.toLowerCase()} queued for asynchronous processing`,
    queued: true,
  });
};

export const getAuditLogs = async (req: Request, res: Response) => {
  if (req.user?.role !== UserRole.MANAGER) {
    return res.status(403).json({ message: "Forbidden" });
  }

  try {
    const limit = parseLimit(req, 50, 100);
    const cursor = decodeCursor(req.query.cursor);
    const event = typeof req.query.event === "string" && req.query.event.trim() ? req.query.event.trim() : undefined;

    // Newest first by _id, cursor-paged. Short TTL instead of invalidation: audit
    // rows arrive asynchronously from the broker.
    const body = await cache.wrap(
      "audit_logs",
      `audit-logs:${event ?? "all"}:${limit}:${cursor ?? "first"}`,
      CacheTtl.auditLogs,
      async () => {
        const [rows, total] = await Promise.all([
          auditLogModel
            .find({ ...(event ? { event } : {}), ...afterCursor(cursor) })
            .select("-__v")
            .sort({ _id: -1 })
            .limit(limit + 1)
            .lean(),
          event ? auditLogModel.countDocuments({ event }) : auditLogModel.estimatedDocumentCount(),
        ]);
        const { items, pagination } = cursorPage(rows, limit);
        return { logs: items, pagination: { ...pagination, total } };
      }
    );
    return res.status(200).json(body);
  } catch (error) {
    if (error instanceof AppError && error.status === 400) {
      return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({ message: "Failed to fetch audit logs" });
  }
};

export const getAccountRequestStats = async (req: Request, res: Response) => {
  try {
    const response = await accountClient.get("/api/account/admin/requests/stats", {
      headers: forwardAuthHeaders(req.accessToken),
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch account request stats");
  }
};
