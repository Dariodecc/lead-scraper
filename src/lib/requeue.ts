import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { enqueueWebhookDeliveries } from "@/lib/queue";

/**
 * Rimette in coda un insieme di risultati sotto un unico batchId, così nei Logs l'operazione si
 * segue come un blocco. Le consegne CRM vivono in una tabella a parte con il proprio worker:
 * si riarmano lì invece di passare dalla coda webhook.
 */
export async function requeueDeliveries(where: Prisma.PlaceWhereInput, label: string) {
  const places = await db.place.findMany({
    where,
    select: { id: true, crmDelivery: { select: { status: true } } },
  });
  if (places.length === 0) return { count: 0, batchId: null };

  const batchId = randomUUID();
  const crmIds = places.filter((p) => p.crmDelivery?.status === "failed").map((p) => p.id);
  const webhookIds = places.filter((p) => p.crmDelivery?.status !== "failed").map((p) => p.id);

  await db.log.create({
    data: {
      level: "info",
      category: "webhook_delivery",
      message: `${label}: ${places.length} risultati rimessi in coda`,
      batchId,
      payload: { total: places.length, crm: crmIds.length, webhook: webhookIds.length, summary: true },
    },
  });

  if (crmIds.length) {
    await db.crmDelivery.updateMany({
      where: { placeId: { in: crmIds } },
      data: { status: "pending", attempts: 0, dueAt: new Date(), leaseToken: null, message: null, batchId },
    });
  }
  if (webhookIds.length) {
    await db.place.updateMany({ where: { id: { in: webhookIds } }, data: { deliveryStatus: "pending" } });
    await enqueueWebhookDeliveries(webhookIds, batchId);
  }

  return { count: places.length, batchId };
}
