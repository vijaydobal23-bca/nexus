import { Request, Response } from "express";
import {
  accountClient,
  authClient,
  forwardAuthHeaders,
  handleUpstreamError,
} from "../clients/services.client.js";
import { enqueueAdminTask, publishAdminEvent } from "../messaging/rabbitmq.js";
import auditLogModel from "../model/auditLog.model.js";
import { UserRole } from "../types/admin.types.js";

async function emitEvent(
  req: Request,
  event: string,
  targetId: string | undefined,
  payload: Record<string, unknown>
): Promise<boolean> {
  return publishAdminEvent(event, {
    event,
    actorId: req.user!.id,
    actorRole: req.user!.role,
    targetId,
    payload,
    timestamp: new Date().toISOString(),
  });
}

export const createEmployee = async (req: Request, res: Response) => {
  try {
    const response = await authClient.post("/api/auth/admin/create-employee", req.body, {
      headers: forwardAuthHeaders(req.rawAccessToken),
    });

    const eventQueued = await emitEvent(req, "admin.employee.created", response.data?.user?.id, {
      email: req.body?.email,
      role: response.data?.user?.role,
      mode: "sync",
    });

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to create employee");
  }
};

export const createEmployeeAsync = async (req: Request, res: Response) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password || !role) {
    return res.status(400).json({ message: "Name, email, password and role are required" });
  }

  const queued = await enqueueAdminTask({
    taskType: "CREATE_EMPLOYEE",
    actorId: req.user!.id,
    actorRole: req.user!.role,
    accessToken: req.rawAccessToken!,
    payload: { name, email, password, role },
    createdAt: new Date().toISOString(),
  });

  if (!queued) {
    return res.status(503).json({ message: "RabbitMQ unavailable to queue task" });
  }

  return res.status(202).json({
    message: "Employee creation queued for asynchronous processing",
    queued: true,
  });
};

export const getEmployees = async (req: Request, res: Response) => {
  try {
    const response = await authClient.get("/api/auth/admin/employees", {
      headers: forwardAuthHeaders(req.rawAccessToken),
    });
    return res.status(response.status).json(response.data);
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to fetch employees");
  }
};

export const getUsers = async (req: Request, res: Response) => {
  try {
    const response = await authClient.get("/api/auth/admin/users", {
      headers: forwardAuthHeaders(req.rawAccessToken),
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
    const response = await authClient.delete(`/api/auth/admin/employees/${id}`, {
      headers: forwardAuthHeaders(req.rawAccessToken),
    });

    const eventQueued = await emitEvent(req, "admin.employee.deleted", id, { mode: "sync" });
    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to delete employee");
  }
};

export const initSystemAccount = async (req: Request, res: Response) => {
  try {
    const response = await accountClient.post("/api/account/admin/system-account", req.body, {
      headers: forwardAuthHeaders(req.rawAccessToken),
    });

    const eventQueued = await emitEvent(
      req,
      "admin.system_account.initialized",
      response.data?.account?._id,
      { mode: "sync" }
    );

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to initialize system account");
  }
};

export const getAccountRequests = async (req: Request, res: Response) => {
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

export const approveAccountRequest = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const response = await accountClient.patch(
      `/api/account/admin/requests/${id}/approve`,
      {},
      { headers: forwardAuthHeaders(req.rawAccessToken) }
    );

    const eventQueued = await emitEvent(req, "admin.account.approved", id, {
      assignedAccountNumber: response.data?.account?.assignedAccountNumber,
      status: response.data?.account?.status,
      mode: "sync",
    });

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to approve account request");
  }
};

export const rejectAccountRequest = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const response = await accountClient.patch(
      `/api/account/admin/requests/${id}/reject`,
      req.body,
      { headers: forwardAuthHeaders(req.rawAccessToken) }
    );

    const eventQueued = await emitEvent(req, "admin.account.rejected", id, {
      status: response.data?.account?.status,
      reason: response.data?.account?.rejectionReason,
      mode: "sync",
    });

    return res.status(response.status).json({ ...response.data, eventQueued });
  } catch (error) {
    return handleUpstreamError(error, res, "Failed to reject account request");
  }
};

export const decideAccountRequestAsync = async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const decision = String(req.body?.decision || "").toUpperCase();

  if (decision !== "APPROVE" && decision !== "REJECT") {
    return res.status(400).json({ message: "decision must be APPROVE or REJECT" });
  }

  const queued = await enqueueAdminTask({
    taskType: decision === "APPROVE" ? "APPROVE_ACCOUNT" : "REJECT_ACCOUNT",
    actorId: req.user!.id,
    actorRole: req.user!.role,
    accessToken: req.rawAccessToken!,
    payload: { accountId: id, reason: req.body?.reason },
    createdAt: new Date().toISOString(),
  });

  if (!queued) {
    return res.status(503).json({ message: "RabbitMQ unavailable to queue task" });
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
    const logs = await auditLogModel.find().sort({ createdAt: -1 }).limit(100);
    return res.status(200).json({ logs });
  } catch {
    return res.status(500).json({ message: "Failed to fetch audit logs" });
  }
};
