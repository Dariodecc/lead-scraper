import { equal } from "node:assert/strict";
import { test } from "node:test";
import { cleanSiteNote, correctSiteVerdict } from "../src/aiAnalysis";

test("sito assente: frase fissa, senza passare dall'AI", () => {
  equal(cleanSiteNote("qualunque cosa", "assente"), "cercandovi online non abbiamo trovato un vostro sito");
  equal(cleanSiteNote(null, "assente"), "cercandovi online non abbiamo trovato un vostro sito");
});

test("frase valida mantenuta, spazi normalizzati", () => {
  equal(cleanSiteNote("  Il vostro sito non usa   HTTPS. ", "datato"), "Il vostro sito non usa HTTPS.");
});

test("null, vuoto, giudizi, punteggi e frasi troppo lunghe vengono scartati", () => {
  equal(cleanSiteNote(null, "datato"), null);
  equal(cleanSiteNote("", "base"), null);
  equal(cleanSiteNote("null", "base"), null);
  equal(cleanSiteNote("Il vostro sito è molto vecchio", "datato"), null);
  equal(cleanSiteNote("Lead con punteggio alto", "datato"), null);
  equal(cleanSiteNote("a".repeat(201), "datato"), null);
});

const check = (extra: object) => ({
  status: "outdated" as const, pageText: null, companyNames: [], httpStatus: null, isHttps: null,
  finalUrl: null, redirectedToDifferentDomain: null, screenshotBase64: null, ...extra,
});

test("sito proprio che non si apre: non è assente", () => {
  for (const failure of [{ loadFailed: true }, { httpStatus: 503 }, { httpStatus: 404 }]) {
    const verdict = correctSiteVerdict("https://hellofiori.it", check(failure), "assente", "cercandovi online non abbiamo trovato un vostro sito");
    equal(verdict.statoSito, "datato");
    equal(verdict.osservazioneSito, "quando lo abbiamo controllato, il vostro sito non si apriva");
  }
});

test("blocco anti-bot o browser non avviato: nessuna affermazione sul sito", () => {
  for (const failure of [{ httpStatus: 403 }, {}]) {
    const verdict = correctSiteVerdict("https://hellofiori.it", check(failure), "assente", "x");
    equal(verdict.statoSito, "datato");
    equal(verdict.osservazioneSito, null);
  }
});

test("senza sito o con sola pagina social resta assente", () => {
  for (const url of [null, "https://www.facebook.com/fiori"]) {
    equal(correctSiteVerdict(url, null, "assente", "frase").statoSito, "assente");
  }
});
