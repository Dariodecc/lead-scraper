import { equal } from "node:assert/strict";
import { test } from "node:test";
import { cleanSiteNote } from "../src/aiAnalysis";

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
