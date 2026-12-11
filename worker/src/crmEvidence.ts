import type { Place } from "@prisma/client";
import type { CompanyEvidence } from "./twenty";

// Pagine che non identificano l'azienda: il loro dominio è lo stesso per migliaia di attività e,
// usato come sito, farebbe sembrare aziende diverse la stessa nel CRM.
const SHARED_HOSTS = /(^|\.)(facebook|instagram|linktr\.ee|wa\.me|whatsapp|google|business\.site|paginegialle|miodottore|doctolib)(\.|$)/i;

export function ownWebsite(value: string | null) {
  if (!value || !URL.canParse(value)) return;
  const url = new URL(value);
  if ((url.protocol !== "https:" && url.protocol !== "http:") || SHARED_HOSTS.test(url.hostname)) return;
  return url.origin;
}

/** "Via Roma, 1, 70121 Bari BA, Italia" → via, CAP e città. Senza CAP non si indovina nulla. */
export function parseAddress(address: string | null) {
  const parts = (address ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const index = parts.findIndex((part) => /^\d{5}\s+\S/.test(part));
  if (index < 0) return {};
  const [, postcode, city] = /^(\d{5})\s+(.+?)(?:\s+[A-Z]{2})?$/.exec(parts[index])!;
  return { street: parts.slice(0, index).join(", ") || undefined, postcode, city };
}

/**
 * Dati per l'invio automatico quando il sito non conferma il nome (o non c'è): valgono quelli di
 * Google. Senza telefono il contatto non si può chiamare, quindi resta da verificare.
 */
export function evidenceFromPlace(
  place: Pick<Place, "businessName" | "phone" | "address" | "websiteUrl" | "placeId">,
): CompanyEvidence | undefined {
  const name = place.businessName.trim().replace(/\s+/g, " ");
  if (!place.phone?.trim() || !name) return;
  const website = ownWebsite(place.websiteUrl);
  return {
    name,
    sourceUrl: website ?? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(place.placeId)}`,
    website,
    ...parseAddress(place.address),
  };
}
