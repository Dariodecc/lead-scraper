// Campi che l'analisi AI crea nella lista (stesse key di worker/src/aiAnalysis.ts). Servono per
// poterli scegliere nel payload prima che la lista esista.
export const AI_FIELDS = [
  { key: "analisi_ai", label: "Analisi" },
  { key: "punteggio_ai", label: "Punteggio contattabilità" },
  { key: "escludi_pipeline_ai", label: "Escludi da pipeline" },
  { key: "motivo_esclusione_ai", label: "Motivo esclusione" },
  { key: "motivo_pipeline_ai", label: "Motivo pipeline" },
  { key: "sito_online_dal_ai", label: "Sito online dal" },
  { key: "osservazione_sito_ai", label: "Osservazione sito" },
];
