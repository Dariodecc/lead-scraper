import { NextResponse } from "next/server";
import { runWebhookTest } from "@/lib/webhookTest";

/** Prova di un webhook non ancora salvato (nuova ricerca). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await runWebhookTest(body.url || null, body.secret || null, "nuova ricerca");
  return NextResponse.json(result.body, { status: result.httpStatus });
}
