import { equal } from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../src/proxy";

const env = process.env as Record<string, string | undefined>;
const basic = (value: string) => "Basic " + Buffer.from(value).toString("base64");
const call = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  proxy(new NextRequest(`https://scraper.test${path}`, { method, headers }));
const passed = (response: Response) => response.headers.get("x-middleware-next") === "1";

beforeEach(() => {
  env.NODE_ENV = "production";
  env.APP_USERNAME = "operatore";
  env.APP_PASSWORD = "fixture:pàss";
});

test("senza credenziali pagine e API rispondono 401", () => {
  for (const path of ["/", "/liste", "/api/lists", "/api/health", "/_next/static/chunk.js"]) {
    const response = call(path);
    equal(response.status, 401, path);
    equal(response.headers.get("www-authenticate")?.startsWith("Basic "), true, path);
  }
});

test("rifiuta credenziali errate", () => {
  for (const header of [basic("operatore:no"), basic("altro:fixture:pàss"), "Basic !!!", "Bearer fixture:pàss"]) {
    equal(call("/api/lists", { authorization: header }).status, 401, header);
  }
});

test("con le credenziali giuste la richiesta prosegue", () => {
  const authorization = basic("operatore:fixture:pàss");
  equal(passed(call("/api/lists", { authorization })), true);
  equal(passed(call("/api/lists", { authorization, "sec-fetch-site": "same-origin" }, "POST")), true);
});

test("la rotta CRM resta affidata al suo codice operatore", () => {
  equal(passed(call("/api/places/abc/crm", { authorization: "Bearer codice" }, "POST")), true);
  equal(call("/api/places/abc/crm/altro").status, 401);
  equal(call("/api/places/abc").status, 401);
});

test("blocca le scritture partite da un altro sito", () => {
  const authorization = basic("operatore:fixture:pàss");
  equal(call("/api/searches/1/run", { authorization, "sec-fetch-site": "cross-site" }, "POST").status, 403);
});

test("senza configurazione: chiusa in produzione, aperta in sviluppo", () => {
  delete env.APP_PASSWORD;
  equal(call("/api/lists").status, 503);
  env.NODE_ENV = "development";
  equal(passed(call("/api/lists")), true);
});
