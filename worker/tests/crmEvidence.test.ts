import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { evidenceFromPlace, parseAddress } from "../src/crmEvidence";

const place = {
  businessName: "  Studio   Rossi ", phone: "+39 080 1234567", placeId: "ChIJ-x",
  address: "Via Roma, 1, 70121 Bari BA, Italia", websiteUrl: null as string | null,
};

test("senza sito passa con i dati di Google", () => {
  const evidence = evidenceFromPlace(place);
  equal(evidence?.name, "Studio Rossi");
  equal(evidence?.website, undefined);
  equal(evidence?.city, "Bari");
});

test("il sito proprio è incluso, le pagine social no", () => {
  equal(evidenceFromPlace({ ...place, websiteUrl: "http://studiorossi.it/chi-siamo?x=1" })?.website, "http://studiorossi.it");
  for (const url of ["https://www.facebook.com/studiorossi", "https://instagram.com/studiorossi", "https://studio.business.site/"]) {
    equal(evidenceFromPlace({ ...place, websiteUrl: url })?.website, undefined, url);
  }
});

test("senza telefono resta da verificare", () => {
  equal(evidenceFromPlace({ ...place, phone: null }), undefined);
});

test("indirizzo italiano diviso in via, CAP e città", () => {
  deepEqual(parseAddress(place.address), { street: "Via Roma, 1", postcode: "70121", city: "Bari" });
  deepEqual(parseAddress("20121 Milano MI, Italia"), { street: undefined, postcode: "20121", city: "Milano" });
  deepEqual(parseAddress("Contrada senza CAP, Italia"), {});
});
