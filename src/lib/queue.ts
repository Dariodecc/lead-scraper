import { Queue } from "bullmq";
import IORedis from "ioredis";

// Lato web: solo produttore. I processor vivono nel worker (§2 — mai nel thread web).
const connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});

export const searchRunQueue = new Queue("search-run", { connection });
export const webhookDeliveryQueue = new Queue("webhook-delivery", { connection });

export interface SearchRunJobData {
  searchRunId: string;
}

export interface WebhookDeliveryJobData {
  placeId: string;
  batchId?: string;
}

export async function enqueueSearchRun(searchRunId: string) {
  await searchRunQueue.add("run", { searchRunId } satisfies SearchRunJobData);
}

const DELIVERY_OPTIONS = { attempts: 5, backoff: { type: "exponential", delay: 5000 } };

export async function enqueueWebhookDeliveries(placeIds: string[], batchId?: string) {
  await webhookDeliveryQueue.addBulk(
    placeIds.map((placeId) => ({
      name: "deliver",
      data: { placeId, batchId } satisfies WebhookDeliveryJobData,
      opts: DELIVERY_OPTIONS,
    })),
  );
}
