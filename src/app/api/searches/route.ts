import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { computeNextRunAt } from "@/lib/scheduling";
import { placeTypeLabel } from "@/lib/placeTypes";
import { createQuickList } from "@/lib/quickList";
import { enqueueSearchRun } from "@/lib/queue";
import { webhookUrlError } from "@/lib/webhookTarget";

export async function GET() {
  const searches = await db.search.findMany({
    orderBy: { createdAt: "desc" },
    include: { list: { select: { name: true } }, runs: { orderBy: { startedAt: "desc" }, take: 1 } },
  });
  return NextResponse.json({ searches });
}

export async function POST(req: Request) {
  const body = await req.json();

  const required = ["title", "areaPlaceId", "areaLabel", "areaLat", "areaLng", "categoryPlaceType", "frequency"];
  for (const field of required) {
    if (body[field] == null) {
      return NextResponse.json({ error: `${field} richiesto` }, { status: 400 });
    }
  }

  const webhook = body.newList?.webhook;
  if (webhook) {
    const error = await webhookUrlError(String(webhook.url ?? ""));
    if (error) return NextResponse.json({ error }, { status: 400 });
  }

  const frequency = body.frequency as "once" | "weekly" | "monthly";
  const time = body.scheduleTime ?? "07:00";
  let nextRunAt: Date | null = null;
  try {
    nextRunAt = computeNextRunAt({
      frequency,
      dayOfWeek: body.scheduleDayOfWeek,
      dayOfMonth: body.scheduleDayOfMonth,
      time,
    });
  } catch {
    // once, o campi giorno mancanti per weekly/monthly — resta null, verrà validato all'attivazione.
  }

  // Creazione rapida: ricerca e lista nascono insieme (o nessuna delle due).
  const search = await db.$transaction(async (tx) => {
    const listId = body.newList
      ? (await createQuickList(tx, body.title, body.newList)).id
      : body.listId || null;
    return tx.search.create({
    data: {
      title: body.title,
      areaPlaceId: body.areaPlaceId,
      areaLabel: body.areaLabel,
      areaLat: body.areaLat,
      areaLng: body.areaLng,
      areaRadiusM: body.areaRadiusM ?? 15000,
      categoryPlaceType: body.categoryPlaceType,
      categoryLabel: body.categoryLabel ?? placeTypeLabel(body.categoryPlaceType),
      frequency,
      scheduleDayOfWeek: body.scheduleDayOfWeek ?? null,
      scheduleDayOfMonth: body.scheduleDayOfMonth ?? null,
      scheduleTime: time,
      nextRunAt,
      listId,
      status: body.run && listId ? "active" : "draft",
    },
  });
  });

  // Le ricorrenti partono alla loro ora; "run" lancia comunque subito la prima scansione.
  if (body.run && search.listId) {
    const run = await db.searchRun.create({ data: { searchId: search.id, isTest: false, status: "running" } });
    await enqueueSearchRun(run.id);
  }

  return NextResponse.json({ search }, { status: 201 });
}
