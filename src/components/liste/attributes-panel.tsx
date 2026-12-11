"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Trash, X } from "@phosphor-icons/react";
import { AgentSelect } from "@/components/agent-select";
import { Field, Select, inputClass, selectClass } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { ChipToggle } from "@/components/ui/chip-toggle";
import { WebhookFields } from "@/components/webhook-fields";
import { Tabs } from "@/components/ui/tabs";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { AI_FIELDS } from "@/lib/aiFields";
import { FIXED_PLACE_FIELDS } from "@/lib/placeFields";
import { cn } from "@/lib/utils";
import {
  DELIVERY_RULE_FIELDS,
  DELIVERY_RULE_OPERATORS,
  type DeliveryRuleCondition,
  type DeliveryRules,
} from "@/lib/deliveryRules";

const ATTR_TYPES = ["text", "number", "date", "boolean", "select"] as const;

export interface ListAttribute {
  id: string;
  name: string;
  key: string;
  type: string;
}

function emptyCondition(): DeliveryRuleCondition {
  return { field: DELIVERY_RULE_FIELDS[0].key, operator: "eq", value: "" };
}

type TabKey = "colonne" | "campi" | "ai" | "filtri" | "webhook";

function Block({
  title,
  description,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="border-b border-border py-6 first:pt-0 last:border-0 last:pb-0">
      <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
      {description && <p className="mt-1 max-w-[62ch] text-[13px] leading-relaxed text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function DeliveryFilterSection({
  tab,
  listId,
  initialRules,
  initialChainThreshold,
  initialAiAgent,
  initialWebhookUrl,
  initialHasWebhookSecret,
  initialOutboundFields,
  attributes,
  onChanged,
}: {
  tab: TabKey;
  listId: string;
  initialRules: DeliveryRules | null;
  initialChainThreshold: number | null;
  initialAiAgent: string;
  initialWebhookUrl: string | null;
  initialHasWebhookSecret: boolean;
  initialOutboundFields: string[] | null;
  attributes: ListAttribute[];
  onChanged: () => void;
}) {
  const toast = useToast();
  const [conditions, setConditions] = useState<DeliveryRuleCondition[]>(initialRules?.conditions ?? []);
  const [chainThreshold, setChainThreshold] = useState<string>(
    initialChainThreshold != null ? String(initialChainThreshold) : "",
  );
  const [aiAgent, setAiAgent] = useState(initialAiAgent);
  const [webhookUrl, setWebhookUrl] = useState(initialWebhookUrl ?? "");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [outboundFields, setOutboundFields] = useState<string[]>(initialOutboundFields ?? []);
  const [saving, setSaving] = useState(false);

  function updateCondition(i: number, patch: Partial<DeliveryRuleCondition>) {
    setConditions((cs) => cs.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch(`/api/lists/${listId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliveryRules: conditions.length > 0 ? { conditions } : null,
          excludeChainsThreshold: chainThreshold.trim() ? Number(chainThreshold) : null,
          aiAgent,
          outboundWebhookUrl: webhookUrl,
          outboundWebhookSecret: webhookSecret || undefined,
          outboundFields: outboundFields.length > 0 ? outboundFields : null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({ title: "Salvataggio non riuscito", description: data.error, tone: "danger" });
        return;
      }
      setWebhookSecret("");
      toast({ title: "Impostazioni salvate", tone: "success" });
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  const showSave = tab === "ai" || tab === "filtri" || tab === "webhook";

  return (
    <>
      <div hidden={tab !== "ai"}>
        <Block
          title="Analisi AI del lead"
          description="L'agente valuta ogni nuovo risultato, gli dà un punteggio e può escluderlo dall'invio. Se l'analisi fallisce, il risultato non viene inviato finché non lo rilanci."
        >
          <Field
            label="Agente"
            hint={
              <>
                Prompt e screenshot si configurano in{" "}
                <Link className="font-medium text-brand underline-offset-2 hover:underline" href="/ai-agent">
                  AI Agent
                </Link>
                . Richiede la chiave API OpenAI in Impostazioni.
              </>
            }
          >
            <AgentSelect value={aiAgent} onChange={setAiAgent} />
          </Field>
        </Block>
      </div>

      <div hidden={tab !== "filtri"}>
        <Block
          title="Esclusione automatica catene"
          description="Nessuna lista di brand da mantenere a mano: si basa su ciò che la lista osserva da sola."
        >
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <label htmlFor="chain-threshold">Se lo stesso nome compare già</label>
            <input
              id="chain-threshold"
              type="number"
              min={2}
              placeholder="es. 2"
              className={cn(inputClass, "num w-20")}
              value={chainThreshold}
              onChange={(e) => setChainThreshold(e.target.value)}
            />
            <span>o più volte in questa lista</span>
          </div>
          <details className="mt-3 rounded-md border border-border bg-muted/50 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
            <summary className="cursor-pointer text-[13px] font-medium text-foreground marker:text-muted-soft">
              Esempio
            </summary>
            <p className="mt-2">
              Con soglia 2: la ricerca trova un &ldquo;McDonald&apos;s&rdquo; → va bene, è il primo con quel nome, resta
              Nuovo. Più avanti (stessa lista, anche da un&apos;altra ricerca) ne trova un secondo → viene segnato
              Escluso, perché il sistema deduce da solo &ldquo;stesso nome due volte = probabile catena con più
              sedi&rdquo;. Vale solo da quando attivi la soglia: chi era già stato trovato prima non viene
              ricontrollato. Lascia vuoto per disattivare.
            </p>
          </details>
        </Block>

        <Block
          title="Filtro di invio (regole manuali)"
          description="Condizioni deterministiche e gratuite (nessuna chiamata AI), utili anche senza Analisi AI: es. «invia solo se rating ≥ 4». Un risultato che non passa resta salvato e visibile (stato Escluso), ma non viene inviato. Tutte le condizioni sono richieste insieme (E) e si applicano dopo l'eventuale esclusione AI/catene."
        >
          <div className="grid gap-2">
            {conditions.map((c, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[150px_190px_minmax(0,1fr)_auto]">
                <select
                  aria-label="Campo"
                  className={selectClass}
                  value={c.field}
                  onChange={(e) => updateCondition(i, { field: e.target.value })}
                >
                  {DELIVERY_RULE_FIELDS.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Operatore"
                  className={selectClass}
                  value={c.operator}
                  onChange={(e) => updateCondition(i, { operator: e.target.value as DeliveryRuleCondition["operator"] })}
                >
                  {DELIVERY_RULE_OPERATORS.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label="Valore"
                  placeholder="valore"
                  className={inputClass}
                  value={c.value}
                  onChange={(e) => updateCondition(i, { value: e.target.value })}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Rimuovi la condizione"
                  onClick={() => setConditions((cs) => cs.filter((_, idx) => idx !== i))}
                  className="hover:text-destructive-fg"
                >
                  <X weight="bold" />
                </Button>
              </div>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            className={conditions.length > 0 ? "mt-3" : undefined}
            onClick={() => setConditions((cs) => [...cs, emptyCondition()])}
          >
            <Plus weight="bold" aria-hidden />
            Aggiungi condizione
          </Button>
        </Block>
      </div>

      <div hidden={tab !== "webhook"}>
        <Block
          title="Webhook di questa lista"
          description="Si configura solo qui, per lista: nessun default globale né override per ricerca."
        >
          <WebhookFields
            value={{ url: webhookUrl, secret: webhookSecret, outboundFields }}
            onChange={(next) => {
              setWebhookUrl(next.url);
              setWebhookSecret(next.secret);
              setOutboundFields(next.outboundFields);
            }}
            fields={[
              ...FIXED_PLACE_FIELDS,
              ...attributes.map((a) => ({ key: a.key, label: a.name })),
              // Campi AI scelti in creazione: la lista li crea solo alla prima esecuzione.
              ...AI_FIELDS.filter((f) => outboundFields.includes(f.key) && !attributes.some((a) => a.key === f.key)),
            ]}
            testUrl={`/api/lists/${listId}/webhook-test`}
            hasSecret={initialHasWebhookSecret}
          />
        </Block>
      </div>

      {showSave && (
        <div className="sticky bottom-0 -mx-6 -mb-6 mt-auto flex items-center justify-between gap-3 border-t border-border bg-background/90 px-6 py-3.5 backdrop-blur">
          <p className="text-xs text-muted-foreground">Le modifiche di queste schede si applicano con «Salva».</p>
          <Button loading={saving} onClick={save}>
            Salva
          </Button>
        </div>
      )}
    </>
  );
}

export function AttributesPanel({
  listId,
  attributes,
  visibleFields,
  deliveryRules,
  excludeChainsThreshold,
  aiAgent,
  outboundWebhookUrl,
  hasOutboundWebhookSecret,
  outboundFields,
  onChanged,
}: {
  listId: string;
  attributes: ListAttribute[];
  visibleFields: string[];
  deliveryRules: DeliveryRules | null;
  excludeChainsThreshold: number | null;
  aiAgent: string;
  outboundWebhookUrl: string | null;
  hasOutboundWebhookSecret: boolean;
  outboundFields: string[] | null;
  onChanged: () => void;
}) {
  const confirm = useConfirm();
  const [tab, setTab] = useState<TabKey>("colonne");
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("text");

  const allFields = [
    ...FIXED_PLACE_FIELDS.map((f) => ({ key: f.key as string, label: f.label as string })),
    ...attributes.map((a) => ({ key: a.key, label: a.name })),
  ];

  async function addAttribute() {
    if (!name.trim()) return;
    await fetch(`/api/lists/${listId}/attributes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), type }),
    });
    setName("");
    setType("text");
    onChanged();
  }

  async function deleteAttribute(a: ListAttribute) {
    const ok = await confirm({
      title: `Eliminare il campo "${a.name}"?`,
      description: "I valori già salvati in questo campo andranno persi.",
      confirmLabel: "Elimina campo",
      tone: "danger",
    });
    if (!ok) return;
    await fetch(`/api/lists/${listId}/attributes/${a.id}`, { method: "DELETE" });
    onChanged();
  }

  async function toggleVisible(key: string) {
    const next = visibleFields.includes(key) ? visibleFields.filter((k) => k !== key) : [...visibleFields, key];
    await fetch(`/api/lists/${listId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visibleFields: next }),
    });
    onChanged();
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="sticky top-0 z-10 bg-background px-6 pt-2">
        <Tabs<TabKey>
          label="Sezioni di configurazione"
          value={tab}
          onChange={setTab}
          items={[
            { value: "colonne", label: "Colonne", hint: "auto" },
            { value: "campi", label: "Campi", hint: "auto" },
            { value: "ai", label: "Analisi AI" },
            { value: "filtri", label: "Filtri" },
            { value: "webhook", label: "Webhook" },
          ]}
        />
      </div>

      <div className="flex flex-1 flex-col px-6 pb-6 pt-6">
        <div hidden={tab !== "colonne"}>
          <Block
            title="Colonne mostrate in tabella"
            description="Scegli quali campi (fissi o personalizzati) compaiono come colonne nella tabella della lista. Si applica subito."
          >
            <div className="flex flex-wrap gap-2">
              {allFields.map((f) => (
                <ChipToggle key={f.key} active={visibleFields.includes(f.key)} onClick={() => toggleVisible(f.key)}>
                  {f.label}
                </ChipToggle>
              ))}
            </div>
          </Block>
        </div>

        <div hidden={tab !== "campi"}>
          <Block
            title="Campi personalizzati"
            description="Campi extra di questa lista, compilabili a mano o dall'analisi AI. Si applica subito."
          >
            {attributes.length === 0 ? (
              <p className="mb-4 text-[13px] text-muted-soft">Nessun campo personalizzato ancora.</p>
            ) : (
              <ul className="mb-4 grid gap-1.5">
                {attributes.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between rounded-md border border-border bg-card py-1.5 pl-3.5 pr-1.5"
                  >
                    <span className="min-w-0 truncate">
                      <span className="text-[13px] font-medium">{a.name}</span>
                      <span className="ml-2 font-mono text-xs text-muted-soft">{a.key}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{a.type}</span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Elimina il campo ${a.name}`}
                        onClick={() => deleteAttribute(a)}
                        className="hover:text-destructive-fg"
                      >
                        <Trash />
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Nome del nuovo campo"
                placeholder="Nome campo"
                className={cn(inputClass, "flex-1")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addAttribute()}
              />
              <Select aria-label="Tipo del campo" className="w-28" value={type} onChange={(e) => setType(e.target.value)}>
                {ATTR_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
              <Button variant="outline" onClick={addAttribute} disabled={!name.trim()}>
                <Plus weight="bold" aria-hidden />
                Aggiungi
              </Button>
            </div>
          </Block>
        </div>

        <DeliveryFilterSection
          tab={tab}
          listId={listId}
          initialRules={deliveryRules}
          initialChainThreshold={excludeChainsThreshold}
          initialAiAgent={aiAgent}
          initialWebhookUrl={outboundWebhookUrl}
          initialHasWebhookSecret={hasOutboundWebhookSecret}
          initialOutboundFields={outboundFields}
          attributes={attributes}
          onChanged={onChanged}
        />
      </div>
    </div>
  );
}
