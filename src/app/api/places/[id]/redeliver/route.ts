import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requeueDeliveries } from "@/lib/requeue";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const place = await db.place.findUnique({ where: { id } });
  if (!place) return NextResponse.json({ error: "Risultato non trovato" }, { status: 404 });
  if (place.previewOnly) return NextResponse.json({ error: "Risultato di anteprima." }, { status: 409 });

  await requeueDeliveries({ id }, "Reinvio singolo");
  return NextResponse.json({ ok: true }, { status: 202 });
}
