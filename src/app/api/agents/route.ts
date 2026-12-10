import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { importListPrompts } from "@/lib/agents";

export async function GET() {
  await importListPrompts().catch((err) => console.error("Import dei prompt di lista fallito:", err));
  const agents = await db.aiAgent.findMany({
    orderBy: { name: "asc" },
    include: { lists: { select: { id: true, name: true } } },
  });
  return NextResponse.json({ agents });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return NextResponse.json({ error: "Dai un nome all'agente." }, { status: 400 });
  const agent = await db.aiAgent.create({
    data: { name, promptMd: String(body.promptMd ?? "").trim(), visionEnabled: !!body.visionEnabled },
  });
  return NextResponse.json({ agent }, { status: 201 });
}
