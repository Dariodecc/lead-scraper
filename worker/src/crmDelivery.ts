import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Prisma, type Place, type PrismaClient } from "@prisma/client";
import {
  normalizeName, placeRecordId, TwentyClient, TwentyError, verifiedCompany,
  type CompanyEvidence, type LeadDetails, type TwentyWebhook,
} from "./twenty";
import { evidenceFromPlace, parseAddress } from "./crmEvidence";
import { buildAttributes } from "./webhookPayload";
import { AI_SCORE_ATTR_KEY } from "./aiAnalysis";
import type { WebsiteCheckResult } from "./websiteCheck";

const MAX_ATTEMPTS = 5;
const POLL_MS = 5000;
const LEASE_MS = 180_000;
// Finché una ricerca sta ancora analizzando risultati della stessa lista, gli invii aspettano:
// così il gruppo intero parte dal punteggio più alto. Oltre questo limite si invia comunque.
const HOLD_MAX_MS = 30 * 60_000;
const CANDIDATES = 500;

export interface QueuedDelivery { placeId: string; dueAt: Date; score: number | null }

/** Il prossimo invio: punteggio AI più alto, a parità il più vecchio. Senza punteggio va in fondo. */
export function pickNextDelivery(queue: QueuedDelivery[]) {
  return [...queue].sort((a, b) =>
    (b.score ?? -1) - (a.score ?? -1) || a.dueAt.getTime() - b.dueAt.getTime())[0];
}

const scoreOf = (values: { value: unknown }[]) => {
  const n = Number(values[0]?.value);
  return values.length && Number.isFinite(n) ? n : null;
};

function config() {
  const { TWENTY_BASE_URL, TWENTY_API_KEY, TWENTY_SYNC_START_AT, TWENTY_WORKFLOW_URL, TWENTY_WORKFLOW_PASSWORD } = process.env;
  if (!TWENTY_SYNC_START_AT) return null;
  const startAt = new Date(TWENTY_SYNC_START_AT);
  if (!TWENTY_API_KEY || !TWENTY_BASE_URL || !TWENTY_WORKFLOW_URL || !TWENTY_WORKFLOW_PASSWORD
    || !Number.isFinite(startAt.getTime())) {
    throw new Error("Configurazione Twenty incompleta.");
  }
  const url = new URL(TWENTY_BASE_URL);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/") {
    throw new Error("TWENTY_BASE_URL deve identificare un origin HTTPS.");
  }
  const workflowUrl = new URL(TWENTY_WORKFLOW_URL);
  if (workflowUrl.origin !== url.origin || workflowUrl.username || workflowUrl.password
    || workflowUrl.search || workflowUrl.hash || !workflowUrl.pathname.startsWith("/webhooks/workflows/")) {
    throw new Error("TWENTY_WORKFLOW_URL deve identificare un webhook sullo stesso origin di Twenty.");
  }
  const webhook = { url: workflowUrl, password: TWENTY_WORKFLOW_PASSWORD };
  return { startAt, client: new TwentyClient(url, TWENTY_API_KEY), webhook };
}

const integration = (() => {
  try {
    return config();
  } catch {
    console.error("Configurazione Twenty non valida. Controlla API, credenziali webhook e data di partenza.");
    return null;
  }
})();

export function qualifiesForCrm(place: Pick<Place, "firstSeenAt" | "previewOnly">, startAt = integration?.startAt) {
  return !!startAt && !place.previewOnly && place.firstSeenAt >= startAt;
}

export function forwardsToCrm(destination: string | null, expected = integration?.webhook.url.href) {
  return !!expected && destination === expected;
}

function websiteEvidence(place: Place, checked: WebsiteCheckResult | null): CompanyEvidence | undefined {
  if (!checked?.finalUrl || checked.redirectedToDifferentDomain || !checked.httpStatus
    || checked.httpStatus < 200 || checked.httpStatus >= 300) return;

  const name = checked.companyNames.find((candidate) =>
    normalizeName(candidate) === normalizeName(place.businessName));
  if (!name?.trim()) return;

  const source = new URL(checked.finalUrl);
  if (source.protocol !== "https:" && source.protocol !== "http:") return;
  source.search = "";
  source.hash = "";
  return { name: name.trim().replace(/\s+/g, " "), sourceUrl: source.href, website: source.origin };
}

export async function registerCrmDelivery(db: PrismaClient, place: Place, checked: WebsiteCheckResult | null) {
  if (!qualifiesForCrm(place)) return;
  const verified = websiteEvidence(place, checked);
  // Il nome confermato dal sito ha la precedenza; indirizzo e città arrivano sempre da Google.
  const evidence = verified ? { ...parseAddress(place.address), ...verified } : evidenceFromPlace(place);
  await db.$transaction([
    db.crmDelivery.upsert({
      where: { placeId: place.id },
      update: {},
      create: {
        placeId: place.id,
        status: evidence ? "pending" : "review",
        evidence: evidence ? { ...evidence } : undefined,
        message: evidence ? null : "Manca il telefono: completa e conferma a mano.",
      },
    }),
    db.place.update({ where: { id: place.id }, data: { crmScreeningPending: false } }),
  ]);
}

const deliveryInclude = {
  place: { include: { list: { select: { outboundFields: true } } } },
} satisfies Prisma.CrmDeliveryInclude;

type Delivery = Prisma.CrmDeliveryGetPayload<{ include: typeof deliveryInclude }>;

export async function deliverCrmRecord(
  db: PrismaClient, delivery: Delivery, token: string, twenty: TwentyClient, webhook: TwentyWebhook,
) {
  const update = (data: Prisma.CrmDeliveryUpdateManyMutationInput) =>
    db.crmDelivery.updateMany({ where: { placeId: delivery.placeId, leaseToken: token }, data });

  try {
    const evidence = delivery.evidence as unknown as CompanyEvidence | null;
    if (!evidence) {
      await update({ status: "review", leaseToken: null, message: "Conferma il nome e la fonte dell’azienda." });
      return;
    }

    const googlePlaceId = delivery.place.placeId;
    const opportunityId = placeRecordId("opportunity", googlePlaceId);
    const existing = await twenty.opportunity(opportunityId);
    let companyId = existing?.companyId ?? delivery.companyId;
    const newCompanyId = placeRecordId("company", googlePlaceId);
    let createCompany = false;

    if (existing && !existing.companyId) {
      throw new TwentyError(422, "L’opportunità è già presente nel CRM ma è scollegata dall’azienda.");
    }

    if (!companyId) {
      let company = await twenty.company(newCompanyId);
      if (!company && !delivery.createCompany) {
        const candidates = await twenty.candidates(evidence);
        company = verifiedCompany(evidence, candidates);
        if (!company && candidates.length) {
          await update({
            status: "review",
            leaseToken: null,
            candidates: candidates.map((candidate) => ({
              id: candidate.id,
              name: candidate.name,
              website: candidate.domainName?.primaryLinkUrl ?? null,
              city: candidate.address?.addressCity ?? null,
              street: candidate.address?.addressStreet1 ?? null,
            })),
            message: "Verifica le aziende corrispondenti prima di proseguire.",
          });
          return;
        }
      }
      createCompany = !company;
      companyId = company?.id ?? newCompanyId;
    } else if (!existing && companyId === newCompanyId) {
      createCompany = !(await twenty.company(newCompanyId));
    }

    if (!existing) {
      const saved = await update({ companyId, dueAt: new Date(Date.now() + LEASE_MS) });
      if (!saved.count) return;
      const lead: LeadDetails = {
        googlePlaceId,
        phone: delivery.place.phone,
        attributes: await buildAttributes(db, delivery.place, (delivery.place.list.outboundFields as string[] | null) ?? null),
      };
      await twenty.triggerLeadWorkflow(webhook, evidence, companyId, opportunityId, createCompany, lead);
      let opportunity = await twenty.opportunity(opportunityId);
      for (let second = 0; !opportunity && second < 8; second++) {
        await delay(1000);
        opportunity = await twenty.opportunity(opportunityId);
      }
      if (!opportunity) throw new TwentyError(503, "Il workflow MDNT non ha ancora creato l’opportunità.");
      if (opportunity.companyId !== companyId) {
        throw new TwentyError(422, "L’opportunità è collegata a un’altra azienda nel CRM.");
      }
    }

    await update({
      status: "delivered",
      companyId,
      opportunityId,
      leaseToken: null,
      message: null,
      candidates: Prisma.DbNull,
    });
  } catch (error) {
    const retry = delivery.attempts < MAX_ATTEMPTS && (!(error instanceof TwentyError) || error.retryable);
    const message = error instanceof TwentyError ? error.message : "Connessione a Twenty interrotta o risposta inattesa.";
    await update({
      status: retry ? "pending" : "failed",
      dueAt: new Date(Date.now() + 30_000 * 2 ** (delivery.attempts - 1)),
      leaseToken: null,
      message,
    });
    console.warn(`Consegna CRM ${delivery.placeId}: ${message} Tentativo ${delivery.attempts}.`);
  }
}

// La consegna CRM non passa dalla coda webhook: senza questa riga il suo esito non comparirebbe nei Logs.
async function logCrmOutcome(db: PrismaClient, placeId: string) {
  const result = await db.crmDelivery.findUnique({ where: { placeId } });
  if (!result) return;
  const [level, message] =
    result.status === "delivered" ? (["info", "Consegna CRM riuscita"] as const)
    : result.status === "review" ? (["warning", `Consegna CRM da verificare: ${result.message ?? ""}`] as const)
    : (["error", `Consegna CRM fallita (tentativo ${result.attempts}): ${result.message ?? ""}`] as const);
  await db.log.create({
    data: {
      level, category: "webhook_delivery", message, placeId, batchId: result.batchId,
      payload: { attempts: result.attempts, final: result.status !== "pending" },
    },
  });
}

export function startCrmDeliveryWorker(db: PrismaClient) {
  const configured = integration;
  if (!configured) return async () => {};

  async function processNext(client: TwentyClient, webhook: TwentyWebhook) {
    const now = new Date();
    const screening = { crmScreeningPending: true, updatedAt: { gt: new Date(now.getTime() - HOLD_MAX_MS) } };
    const eligible = {
      status: { in: ["pending", "processing"] },
      dueAt: { lte: now },
      place: { list: { outboundWebhookUrl: webhook.url.href } },
      OR: [
        { place: { list: { places: { none: screening } } } },
        { dueAt: { lte: new Date(now.getTime() - HOLD_MAX_MS) } },
      ],
    } satisfies Prisma.CrmDeliveryWhereInput;
    const queue = await db.crmDelivery.findMany({
      where: eligible,
      orderBy: { dueAt: "asc" },
      take: CANDIDATES,
      select: {
        placeId: true,
        dueAt: true,
        place: { select: { customValues: { where: { listAttribute: { key: AI_SCORE_ATTR_KEY } }, select: { value: true } } } },
      },
    });
    const next = pickNextDelivery(queue.map((d) => ({ placeId: d.placeId, dueAt: d.dueAt, score: scoreOf(d.place.customValues) })));
    if (!next) return;

    const token = randomUUID();
    const claim = await db.crmDelivery.updateMany({
      where: { ...eligible, placeId: next.placeId },
      data: { status: "processing", attempts: { increment: 1 }, leaseToken: token, dueAt: new Date(Date.now() + LEASE_MS) },
    });
    if (!claim.count) return;
    const delivery = await db.crmDelivery.findUnique({
      where: { placeId: next.placeId },
      include: deliveryInclude,
    });
    if (delivery?.leaseToken !== token) return;
    await deliverCrmRecord(db, delivery, token, client, webhook);
    await logCrmOutcome(db, delivery.placeId);
  }

  let active: Promise<void> | undefined;
  const tick = () => {
    if (active) return;
    active = processNext(configured.client, configured.webhook).catch(() => console.error("Errore durante la lettura della coda CRM."))
      .finally(() => { active = undefined; });
  };
  const timer = setInterval(tick, POLL_MS);
  tick();
  console.log("Lead Scraper worker pronto — consegna CRM Twenty attiva");
  return async () => {
    clearInterval(timer);
    await active;
  };
}
