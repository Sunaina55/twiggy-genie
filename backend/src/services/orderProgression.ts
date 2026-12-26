import type { OrderStatusHistoryEntry } from "../db/schema.js";

export const ORDER_PIPELINE = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export type PipelineStatus = (typeof ORDER_PIPELINE)[number];
export type OrderStatus = PipelineStatus | "CANCELLED";

export type StageScheduleSeconds = {
  ACCEPTED: number;
  PREPARING: number;
  OUT_FOR_DELIVERY: number;
  DELIVERED: number;
};

function parseStageSeconds(envName: string, fallback: number): number {
  const raw = process.env[envName];
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

export function getStageScheduleSeconds(): StageScheduleSeconds {
  const accepted = parseStageSeconds("ORDER_STAGE_ACCEPTED_SEC", 15);
  const preparing = Math.max(
    accepted,
    parseStageSeconds("ORDER_STAGE_PREPARING_SEC", 45)
  );
  const outForDelivery = Math.max(
    preparing,
    parseStageSeconds("ORDER_STAGE_OUT_FOR_DELIVERY_SEC", 120)
  );
  const delivered = Math.max(
    outForDelivery,
    parseStageSeconds("ORDER_STAGE_DELIVERED_SEC", 210)
  );

  return {
    ACCEPTED: accepted,
    PREPARING: preparing,
    OUT_FOR_DELIVERY: outForDelivery,
    DELIVERED: delivered,
  };
}

export function getNextStageInfo(
  order: { status: OrderStatus; createdAt: Date },
  schedule: StageScheduleSeconds = getStageScheduleSeconds()
): {
  nextStatus: PipelineStatus | null;
  nextStatusAt: string | null;
  stageScheduleSeconds: StageScheduleSeconds;
} {
  if (order.status === "CANCELLED" || order.status === "DELIVERED") {
    return {
      nextStatus: null,
      nextStatusAt: null,
      stageScheduleSeconds: schedule,
    };
  }

  const currentIndex = ORDER_PIPELINE.indexOf(order.status);
  const nextStatus =
    currentIndex < ORDER_PIPELINE.length - 1
      ? ORDER_PIPELINE[currentIndex + 1]
      : null;
  const nextStatusAt =
    nextStatus && nextStatus !== "PLACED"
      ? new Date(
          order.createdAt.getTime() + schedule[nextStatus] * 1000
        ).toISOString()
      : null;

  return {
    nextStatus,
    nextStatusAt,
    stageScheduleSeconds: schedule,
  };
}

export function computeProgressedOrderState(
  order: {
    status: OrderStatus;
    createdAt: Date;
    statusHistory: OrderStatusHistoryEntry[];
  },
  now: Date = new Date(),
  schedule: StageScheduleSeconds = getStageScheduleSeconds()
): {
  changed: boolean;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntry[];
  nextStatus: PipelineStatus | null;
  nextStatusAt: string | null;
  stageScheduleSeconds: StageScheduleSeconds;
} {
  if (order.status === "CANCELLED" || order.status === "DELIVERED") {
    return {
      changed: false,
      status: order.status,
      statusHistory: order.statusHistory,
      nextStatus: null,
      nextStatusAt: null,
      stageScheduleSeconds: schedule,
    };
  }

  const createdMs = order.createdAt.getTime();
  const nowMs = now.getTime();
  const elapsedSec = Math.max(0, (nowMs - createdMs) / 1000);

  let scheduledIndex = 0; // PLACED
  if (elapsedSec >= schedule.DELIVERED) {
    scheduledIndex = 4;
  } else if (elapsedSec >= schedule.OUT_FOR_DELIVERY) {
    scheduledIndex = 3;
  } else if (elapsedSec >= schedule.PREPARING) {
    scheduledIndex = 2;
  } else if (elapsedSec >= schedule.ACCEPTED) {
    scheduledIndex = 1;
  }

  const currentIndex = ORDER_PIPELINE.indexOf(order.status);
  let targetIndex = currentIndex;
  let updatedHistory = order.statusHistory;
  let changed = false;

  if (scheduledIndex > currentIndex) {
    changed = true;
    targetIndex = scheduledIndex;
    updatedHistory = [...order.statusHistory];
    for (let i = currentIndex + 1; i <= scheduledIndex; i++) {
      const stage = ORDER_PIPELINE[i] as Exclude<PipelineStatus, "PLACED">;
      const stageAtMs = Math.min(nowMs, createdMs + schedule[stage] * 1000);
      updatedHistory.push({
        status: stage,
        at: new Date(stageAtMs).toISOString(),
        note: "Automatically progressed",
      });
    }
  }

  const finalStatus = ORDER_PIPELINE[targetIndex];
  const nextStatus =
    targetIndex < ORDER_PIPELINE.length - 1
      ? ORDER_PIPELINE[targetIndex + 1]
      : null;
  const nextStatusAt =
    nextStatus && nextStatus !== "PLACED"
      ? new Date(createdMs + schedule[nextStatus] * 1000).toISOString()
      : null;

  return {
    changed,
    status: finalStatus,
    statusHistory: updatedHistory,
    nextStatus,
    nextStatusAt,
    stageScheduleSeconds: schedule,
  };
}
