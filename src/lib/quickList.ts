import type { Prisma } from "@prisma/client";
import { agentChoiceData } from "@/lib/agents";

export interface QuickListInput {
  copyFromListId?: string | null;
  aiAgent?: string;
}

/**
 * Crea la lista di una nuova ricerca. Se si indica una lista modello se ne copiano consegna, campi
 * e filtri. Il secret del webhook passa cifrato da riga a riga, senza arrivare mai al browser.
 */
export async function createQuickList(tx: Prisma.TransactionClient, name: string, input: QuickListInput) {
  const source = input.copyFromListId
    ? await tx.list.findUnique({ where: { id: input.copyFromListId }, include: { attributes: true } })
    : null;

  return tx.list.create({
    data: {
      name,
      visibleFields: source?.visibleFields ?? ["website_status", "rating", "review_count"],
      cardFields: ["total", "newCount", "failedCount"],
      deliveryRules: source?.deliveryRules ?? undefined,
      excludeChainsThreshold: source?.excludeChainsThreshold,
      outboundWebhookUrl: source?.outboundWebhookUrl,
      outboundWebhookSecretEncrypted: source?.outboundWebhookSecretEncrypted,
      outboundFields: source?.outboundFields ?? undefined,
      ...agentChoiceData(input.aiAgent ?? "none"),
      attributes: {
        create: (source?.attributes ?? []).map((a) => ({
          name: a.name,
          key: a.key,
          type: a.type,
          options: a.options ?? undefined,
          position: a.position,
        })),
      },
    },
  });
}
