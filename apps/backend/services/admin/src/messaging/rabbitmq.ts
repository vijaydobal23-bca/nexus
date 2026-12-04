import amqplib, { Channel, ChannelModel } from "amqplib";
import config from "../config/config.js";
import { AdminEventMessage, AdminTaskMessage } from "../types/admin.types.js";

export const NEXUS_EXCHANGE = "nexus.events";
export const ADMIN_AUDIT_QUEUE = "admin.audit";
export const ADMIN_TASKS_QUEUE = "admin.tasks";

let connection: ChannelModel | null = null;
let channel: Channel | null = null;

export async function connectRabbitMQ(): Promise<Channel | null> {
  if (channel) return channel;

  try {
    connection = await amqplib.connect(config.RABBITMQ_URL);
    channel = await connection.createChannel();

    await channel.assertExchange(NEXUS_EXCHANGE, "topic", { durable: true });
    await channel.assertQueue(ADMIN_AUDIT_QUEUE, { durable: true });
    await channel.bindQueue(ADMIN_AUDIT_QUEUE, NEXUS_EXCHANGE, "#");
    await channel.assertQueue(ADMIN_TASKS_QUEUE, { durable: true });

    connection.on("close", () => {
      connection = null;
      channel = null;
    });
    connection.on("error", () => {
      connection = null;
      channel = null;
    });

    console.log("RabbitMQ connected");
    return channel;
  } catch (error: any) {
    console.warn(`RabbitMQ connection failed (async events disabled): ${error?.message || error}`);
    connection = null;
    channel = null;
    return null;
  }
}

export function getRabbitChannel(): Channel | null {
  return channel;
}

export async function publishAdminEvent(
  routingKey: string,
  message: AdminEventMessage
): Promise<boolean> {
  const ch = channel ?? (await connectRabbitMQ());
  if (!ch) return false;

  return ch.publish(
    NEXUS_EXCHANGE,
    routingKey,
    Buffer.from(JSON.stringify(message)),
    { persistent: true, contentType: "application/json" }
  );
}

export async function enqueueAdminTask(task: AdminTaskMessage): Promise<boolean> {
  const ch = channel ?? (await connectRabbitMQ());
  if (!ch) return false;

  return ch.sendToQueue(
    ADMIN_TASKS_QUEUE,
    Buffer.from(JSON.stringify(task)),
    { persistent: true, contentType: "application/json" }
  );
}

export async function closeRabbitMQ(): Promise<void> {
  try {
    await channel?.close();
    await connection?.close();
  } finally {
    channel = null;
    connection = null;
  }
}
