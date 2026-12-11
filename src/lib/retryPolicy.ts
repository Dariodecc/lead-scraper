import type { Prisma } from "@prisma/client";

/**
 * Quali risultati rientrano nel "Reinvia tutti i falliti".
 * È una scelta di prodotto: per essere più prudente si può, per esempio, saltare chi ha già
 * esaurito molti tentativi con `deliveryAttempts: { lt: 15 }`.
 */
export const FAILED_DELIVERY_WHERE: Prisma.PlaceWhereInput = {
  previewOnly: false,
  // Senza webhook sulla lista non c'è dove spedire.
  list: { outboundWebhookUrl: { not: null } },
  OR: [{ deliveryStatus: "failed" }, { crmDelivery: { status: "failed" } }],
};
