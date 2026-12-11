import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const where: Prisma.LogWhereInput = {};

  const level = url.searchParams.get("level");
  if (level && level !== "all") where.level = level as Prisma.LogWhereInput["level"];

  const category = url.searchParams.get("category");
  if (category && category !== "all") where.category = category as Prisma.LogWhereInput["category"];

  const searchId = url.searchParams.get("searchId");
  if (searchId) where.searchId = searchId;

  const placeId = url.searchParams.get("placeId");
  if (placeId) where.placeId = placeId;

  const listId = url.searchParams.get("listId");
  if (listId) where.OR = [{ place: { listId } }, { search: { listId } }];

  const q = url.searchParams.get("q")?.trim();
  if (q) {
    where.AND = [
      {
        OR: [
          { message: { contains: q, mode: "insensitive" } },
          { place: { businessName: { contains: q, mode: "insensitive" } } },
        ],
      },
    ];
  }

  const batchId = url.searchParams.get("batchId");
  if (batchId && UUID.test(batchId)) where.batchId = batchId;

  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: new Date(from) } : {}),
      // "to" è un giorno intero, incluso.
      ...(to ? { lt: new Date(new Date(to).getTime() + 86_400_000) } : {}),
    };
  }

  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 25)));

  const [logs, total] = await Promise.all([
    db.log.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        search: { select: { title: true } },
        place: { select: { businessName: true, listId: true } },
      },
    }),
    db.log.count({ where }),
  ]);

  return NextResponse.json({
    logs,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    batch: where.batchId ? await batchSummary(where.batchId as string) : null,
  });
}

/** Avanzamento di un'operazione di massa: conta per risultato l'ultimo esito registrato. */
async function batchSummary(batchId: string) {
  const rows = await db.log.findMany({
    where: { batchId },
    orderBy: { createdAt: "asc" },
    select: { level: true, placeId: true, payload: true },
  });
  let total = 0;
  const outcome = new Map<string, "ok" | "failed" | "other">();
  for (const row of rows) {
    const payload = row.payload as { total?: number; summary?: boolean; final?: boolean } | null;
    if (payload?.summary) total = payload.total ?? 0;
    if (!row.placeId) continue;
    if (row.level === "error" && payload?.final === false) continue; // verrà ritentato
    outcome.set(row.placeId, row.level === "error" ? "failed" : row.level === "info" ? "ok" : "other");
  }
  const count = (kind: string) => [...outcome.values()].filter((v) => v === kind).length;
  return { total, ok: count("ok"), failed: count("failed"), other: count("other") };
}
