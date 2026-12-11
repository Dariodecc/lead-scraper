import { db } from "@/lib/db";

/**
 * Trasforma i prompt salvati dentro le liste in agenti riusabili: un agente per ogni coppia
 * distinta (prompt, visione). Idempotente: dopo il primo giro nessuna lista ha più un prompt senza agente.
 */
export async function importListPrompts() {
  await db.$transaction(
    async (tx) => {
      const lists = await tx.list.findMany({
        where: { aiAgentId: null, aiPromptMd: { not: null } },
        orderBy: { createdAt: "desc" },
      });
      const created = new Map<string, string>();
      for (const list of lists) {
        const promptMd = list.aiPromptMd?.trim();
        if (!promptMd) continue;
        const key = JSON.stringify([promptMd, list.aiVisionEnabled]);
        let agentId = created.get(key);
        if (!agentId) {
          const agent = await tx.aiAgent.create({
            data: { name: `Agente ${list.name}`, promptMd, visionEnabled: list.aiVisionEnabled },
          });
          agentId = agent.id;
          created.set(key, agentId);
        }
        await tx.list.update({ where: { id: list.id }, data: { aiAgentId: agentId, aiPromptMd: null } });
      }
    },
    { isolationLevel: "Serializable" },
  );
}

/** Valore del select "Agente": "none" = nessuna analisi, "default" = istruzioni standard, altrimenti id. */
export function agentChoiceData(choice: string) {
  return {
    aiAnalysisEnabled: choice !== "none",
    aiAgentId: choice === "none" || choice === "default" ? null : choice,
    aiPromptMd: null,
    aiVisionEnabled: false,
  };
}
