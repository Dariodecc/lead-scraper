import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { runWebhookTest } from "@/lib/webhookTest";

/** Prova il webhook di una lista, con url e secret del form se presenti (così si prova prima di salvare). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const list = await db.list.findUnique({ where: { id } });
  if (!list) return NextResponse.json({ error: "Lista non trovata" }, { status: 404 });

  const url: string | null = body.url || list.outboundWebhookUrl;
  // Il secret salvato va solo all'URL salvato: per provarne un altro va riscritto nel form.
  const stored = list.outboundWebhookSecretEncrypted;
  const secret: string | null =
    body.secret || (stored && url === list.outboundWebhookUrl ? decryptSecret(stored) : null);

  const result = await runWebhookTest(url, secret, `lista "${list.name}"`, id);
  return NextResponse.json(result.body, { status: result.httpStatus });
}
