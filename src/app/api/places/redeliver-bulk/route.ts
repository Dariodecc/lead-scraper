import { NextResponse } from "next/server";
import { requeueDeliveries } from "@/lib/requeue";
import { FAILED_DELIVERY_WHERE } from "@/lib/retryPolicy";

/** Body: { placeIds?: string[], listId?: string }. Senza filtri reinvia tutti i falliti. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const placeIds = Array.isArray(body.placeIds) ? (body.placeIds as string[]) : null;
  const listId = typeof body.listId === "string" ? body.listId : null;

  // Una selezione esplicita si reinvia anche se non è fallita (es. già consegnata o esclusa).
  const where = placeIds
    ? { id: { in: placeIds }, previewOnly: false, list: { outboundWebhookUrl: { not: null } } }
    : { AND: [FAILED_DELIVERY_WHERE, listId ? { listId } : {}] };

  const result = await requeueDeliveries(where, placeIds ? "Reinvio selezionati" : "Reinvio dei falliti");
  return NextResponse.json(result, { status: 202 });
}
