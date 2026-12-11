import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AI_FIELDS } from "../src/lib/aiFields";

test("i campi AI del web hanno le stesse key del worker", () => {
  const worker = readFileSync("worker/src/aiAnalysis.ts", "utf8");
  const keys = [...worker.matchAll(/_ATTR_KEY = "([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(AI_FIELDS.map((f) => f.key).sort(), keys.sort());
});
