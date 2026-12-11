"use client";

import { useEffect, useState } from "react";
import { Select } from "@/components/ui/field";

/** Scelta dell'agente: "none", "default" oppure l'id di un agente. Va dentro un <Field>. */
export function AgentSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    fetch("/api/agents")
      .then((r) => r.json())
      .then((d) => setAgents(d.agents ?? []))
      .catch(() => {});
  }, []);

  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="none">Nessuna analisi AI</option>
      <option value="default">Istruzioni standard</option>
      {agents.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </Select>
  );
}
