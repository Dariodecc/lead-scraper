import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const data: { name?: string; promptMd?: string; visionEnabled?: boolean } = {};
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
  if (typeof body.promptMd === "string") data.promptMd = body.promptMd.trim();
  if (typeof body.visionEnabled === "boolean") data.visionEnabled = body.visionEnabled;
  const agent = await db.aiAgent.update({ where: { id }, data });
  return NextResponse.json({ agent });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Eliminare un agente in uso cambierebbe in silenzio l'analisi di quelle liste.
  const used = await db.list.count({ where: { aiAgentId: id } });
  if (used > 0) {
    return NextResponse.json({ error: `Agente assegnato a ${used} liste: cambialo lì prima di eliminarlo.` }, { status: 409 });
  }
  await db.aiAgent.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
