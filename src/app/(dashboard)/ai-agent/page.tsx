"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Robot, Trash } from "@phosphor-icons/react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Textarea } from "@/components/ui/field";
import { PageSkeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";

interface Agent {
  id: string;
  name: string;
  promptMd: string;
  visionEnabled: boolean;
  lists: { id: string; name: string }[];
}

type Draft = { id: string | null; name: string; promptMd: string; visionEnabled: boolean };

export default function AiAgentPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/agents");
    const data = await res.json();
    setAgents(data.agents ?? []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch dati iniziali al mount
    load();
  }, [load]);

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch(draft.id ? `/api/agents/${draft.id}` : "/api/agents", {
        method: draft.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast({ title: "Salvataggio non riuscito", description: data.error, tone: "danger" });
        return;
      }
      toast({ title: "Agente salvato", tone: "success" });
      setDraft(null);
      load();
    } finally {
      setSaving(false);
    }
  }

  async function remove(agent: Agent) {
    const ok = await confirm({
      title: `Eliminare l'agente "${agent.name}"?`,
      description: "Il prompt andrà perso.",
      confirmLabel: "Elimina",
      tone: "danger",
    });
    if (!ok) return;
    const res = await fetch(`/api/agents/${agent.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast({ title: "Eliminazione non riuscita", description: data.error, tone: "danger" });
      return;
    }
    toast({ title: "Agente eliminato", tone: "success" });
    load();
  }

  const newButton = (
    <Button onClick={() => setDraft({ id: null, name: "", promptMd: "", visionEnabled: false })}>
      <Plus weight="bold" aria-hidden />
      Nuovo agente
    </Button>
  );

  return (
    <>
      <PageHeader
        title="AI Agent"
        description="Il prompt si scrive qui una volta sola; nelle liste e nelle nuove ricerche scegli quale agente usare."
        actions={newButton}
      />

      {!agents ? (
        <PageSkeleton rows={4} />
      ) : agents.length === 0 ? (
        <div className="rounded-lg border border-dashed border-input bg-card">
          <EmptyState
            icon={Robot}
            title="Nessun agente"
            description="Senza agenti puoi comunque usare le istruzioni standard. Creane uno per dare criteri tuoi."
            action={newButton}
          />
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((a) => (
            <li key={a.id} className="flex flex-col rounded-lg border border-border bg-card p-5 shadow-panel">
              <div className="truncate text-[15px] font-semibold tracking-tight">{a.name}</div>
              <p className="mt-2 line-clamp-4 min-h-20 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                {a.promptMd || "Istruzioni di valutazione standard."}
              </p>
              <p className="mt-3 text-xs text-muted-soft">
                {a.visionEnabled && "Con screenshot · "}
                {a.lists.length === 0
                  ? "Non assegnato"
                  : a.lists.map((l, i) => (
                      <span key={l.id}>
                        {i > 0 && ", "}
                        <Link href={`/liste?list=${l.id}`} className="hover:text-brand">
                          {l.name}
                        </Link>
                      </span>
                    ))}
              </p>
              <div className="mt-auto flex justify-between pt-4">
                <Button variant="outline" size="sm" onClick={() => setDraft(a)}>
                  Modifica
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Elimina ${a.name}`} onClick={() => remove(a)}>
                  <Trash />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Drawer
        open={!!draft}
        onClose={() => setDraft(null)}
        width={720}
        title={draft?.id ? "Modifica agente" : "Nuovo agente"}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDraft(null)}>
              Annulla
            </Button>
            <Button loading={saving} onClick={save}>
              Salva
            </Button>
          </div>
        }
      >
        {draft && (
          <div className="grid gap-5 p-6">
            <Field label="Nome">
              <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field
              label="Prompt (Markdown)"
              optional
              hint="Sostituisce le istruzioni standard: chiedi una risposta JSON con almeno punteggio (0-100), escludi_da_pipeline e descrizione. I dati dell'attività vengono allegati in automatico. Vuoto = istruzioni standard."
            >
              <Textarea
                rows={20}
                className="font-mono text-xs"
                value={draft.promptMd}
                onChange={(e) => setDraft({ ...draft, promptMd: e.target.value })}
              />
            </Field>
            <Switch
              checked={draft.visionEnabled}
              onChange={(visionEnabled) => setDraft({ ...draft, visionEnabled })}
              label="Analizza anche uno screenshot del sito"
              description="L'AI vede il design del sito. Costa di più per ogni lead con sito."
            />
          </div>
        )}
      </Drawer>
    </>
  );
}
