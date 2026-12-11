"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipToggle } from "@/components/ui/chip-toggle";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export interface WebhookValue {
  url: string;
  secret: string;
  outboundFields: string[];
}

/** URL, secret, invio di prova e campi del payload: gli stessi nella lista e nella nuova ricerca. */
export function WebhookFields({
  value,
  onChange,
  fields,
  testUrl,
  hasSecret,
}: {
  value: WebhookValue;
  onChange: (value: WebhookValue) => void;
  fields: { key: string; label: string }[];
  /** Endpoint di prova: quello della lista, se esiste già, riusa il secret salvato. */
  testUrl: string;
  hasSecret?: boolean;
}) {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const selected = value.outboundFields;

  async function test() {
    setTesting(true);
    setResult(null);
    try {
      const res = await fetch(testUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: value.url || undefined, secret: value.secret || undefined }),
      });
      const data = await res.json();
      setResult(
        data.error
          ? { ok: false, text: data.error }
          : {
              ok: data.ok,
              text: `${data.status ? `HTTP ${data.status}` : "Nessuna risposta"} in ${data.durationMs} ms ${data.response}`,
            },
      );
    } catch {
      setResult({ ok: false, text: "Test non riuscito: controlla la connessione." });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="grid gap-4">
      <Field label="URL del webhook">
        <Input
          type="text"
          placeholder="https://crm.tuodominio.com/api/webhooks/lead-scraper"
          className="font-mono text-[13px]"
          value={value.url}
          onChange={(e) => onChange({ ...value, url: e.target.value })}
        />
      </Field>
      <Field label="Shared secret" hint={hasSecret ? "Già impostato: lascia vuoto per non cambiarlo." : undefined}>
        <Input
          type="password"
          autoComplete="off"
          placeholder={hasSecret ? "••••••••" : "Shared secret"}
          value={value.secret}
          onChange={(e) => onChange({ ...value, secret: e.target.value })}
        />
      </Field>
      <div className="grid justify-items-start gap-2">
        <Button type="button" variant="outline" size="sm" loading={testing} disabled={!value.url} onClick={test}>
          Invia evento di prova
        </Button>
        {result && (
          <p role="status" className={cn("break-all text-xs", result.ok ? "text-success-fg" : "text-destructive-fg")}>
            {result.text}
          </p>
        )}
      </div>
      <div>
        <div className="text-[13px] font-medium">Campi da inviare nel payload</div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {selected.length === 0 ? "Nessuno selezionato: viene inviato il payload completo." : `${selected.length} selezionati.`}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {fields.map((f) => (
            <ChipToggle
              key={f.key}
              active={selected.includes(f.key)}
              onClick={() =>
                onChange({
                  ...value,
                  outboundFields: selected.includes(f.key) ? selected.filter((k) => k !== f.key) : [...selected, f.key],
                })
              }
            >
              {f.label}
            </ChipToggle>
          ))}
        </div>
      </div>
    </div>
  );
}
