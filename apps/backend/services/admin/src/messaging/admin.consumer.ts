import { authClient, accountClient, forwardAuthHeaders } from "../clients/services.client.js";
import auditLogModel from "../model/auditLog.model.js";
import { AdminEventMessage, AdminTaskMessage } from "../types/admin.types.js";
import {
  ADMIN_AUDIT_QUEUE,
  ADMIN_TASKS_QUEUE,
  connectRabbitMQ,
  publishAdminEvent,
} from "./rabbitmq.js";

async function executeAdminTask(task: AdminTaskMessage): Promise<void> {
  const headers = forwardAuthHeaders(task.accessToken);

  if (task.taskType === "CREATE_EMPLOYEE") {
    const response = await authClient.post("/api/auth/admin/create-employee", task.payload, {
      headers,
    });
    await publishAdminEvent("admin.employee.created", {
      event: "admin.employee.created",
      actorId: task.actorId,
      actorRole: task.actorRole,
      targetId: response.data?.user?.id,
      payload: { email: task.payload.email, role: task.payload.role, mode: "async" },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (task.taskType === "APPROVE_ACCOUNT") {
    const accountId = String(task.payload.accountId);
    const response = await accountClient.patch(
      `/api/account/admin/requests/${accountId}/approve`,
      {},
      { headers }
    );
    await publishAdminEvent("admin.account.approved", {
      event: "admin.account.approved",
      actorId: task.actorId,
      actorRole: task.actorRole,
      targetId: accountId,
      payload: { status: response.data?.account?.status, mode: "async" },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (task.taskType === "REJECT_ACCOUNT") {
    const accountId = String(task.payload.accountId);
    const response = await accountClient.patch(
      `/api/account/admin/requests/${accountId}/reject`,
      { reason: task.payload.reason },
      { headers }
    );
    await publishAdminEvent("admin.account.rejected", {
      event: "admin.account.rejected",
      actorId: task.actorId,
      actorRole: task.actorRole,
      targetId: accountId,
      payload: { status: response.data?.account?.status, reason: task.payload.reason, mode: "async" },
      timestamp: new Date().toISOString(),
    });
  }
}

export async function startAdminConsumers(): Promise<void> {
  const ch = await connectRabbitMQ();
  if (!ch) return;

  await ch.consume(ADMIN_AUDIT_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const eventData = JSON.parse(msg.content.toString()) as AdminEventMessage;
      await auditLogModel.create({
        event: eventData.event,
        actorId: eventData.actorId,
        actorRole: eventData.actorRole,
        targetId: eventData.targetId,
        payload: eventData.payload,
        source: "rabbitmq",
      });
      ch.ack(msg);
    } catch (error) {
      console.error("Failed to persist audit log from RabbitMQ:", error);
      ch.nack(msg, false, false);
    }
  });

  await ch.consume(ADMIN_TASKS_QUEUE, async (msg) => {
    if (!msg) return;
    try {
      const task = JSON.parse(msg.content.toString()) as AdminTaskMessage;
      await executeAdminTask(task);
      ch.ack(msg);
    } catch (error) {
      console.error("Failed to process async admin task:", error);
      ch.nack(msg, false, false);
    }
  });
}
