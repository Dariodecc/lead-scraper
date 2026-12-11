"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowsClockwise, Pulse } from "@phosphor-icons/react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { LevelBadge, LOG_CATEGORY_LABEL } from "@/components/status-badges";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useDebounced } from "@/lib/useDebounced";

const RETRYABLE_CATEGORIES = new Set(["webhook_delivery", "ai_analysis"]);

interface LogRow {
  id: string;
  level: string;
  category: string;
  message: string;
  createdAt: string;
  placeId: string | null;
  costUsd: string | null;
  search: { title: string } | null;
  batchId: string | null;
  place: { businessName: string; listId: string } | null;
}

interface BatchSummary {
  total: number;
  ok: number;
  failed: number;
  other: number;
}

const NO_FILTERS = { q: "", level: "", category: "", listId: "", from: "", to: "", batchId: "" };

export default function LogsPage() {
  const toast = useToast();
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const confirm = useConfirm();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [lists, setLists] = useState<{ id: string; name: string; retryableCount: number }[]>([]);
  const [batch, setBatch] = useState<BatchSummary | null>(null);
  const [retrying, setRetrying] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const appliedFilters = useDebounced(filters, 300);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: "25" });
    for (const [key, value] of Object.entries(appliedFilters)) if (value) params.set(key, value);
    const res = await fetch(`/api/logs?${params.toString()}`);
    const data = await res.json();
    setLogs(data.logs ?? []);
    setBatch(data.batch ?? null);
    setTotalPages(data.totalPages ?? 1);
    setTotal(data.total ?? 0);
    setLoading(false);
  }, [appliedFilters, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch log al mount e al cambio filtri/pagina
    load();
  }, [load]);

  const loadLists = useCallback(async () => {
    const res = await fetch("/api/lists");
    setLists((await res.json()).lists ?? []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch liste al mount
    loadLists();
  }, [loadLists]);

  // Finché un'operazione di massa ha risultati in volo la pagina si aggiorna da sola.
  const batchPending = batch ? Math.max(0, batch.total - batch.ok - batch.failed - batch.other) : 0;
  useEffect(() => {
    if (!batchPending) return;
    const timer = setTimeout(load, 3000);
    return () => clearTimeout(timer);
  }, [batch, batchPending, load]);

  function changeFilter(key: keyof typeof NO_FILTERS, value: string) {
    setPage(1);
    setFilters((f) => ({ ...f, [key]: value }));
  }

  const failedCount = lists
    .filter((l) => !filters.listId || l.id === filters.listId)
    .reduce((sum, l) => sum + l.retryableCount, 0);

  async function retryAll() {
    const ok = await confirm({
      title: "Reinviare tutti i falliti?",
      description: filters.listId ? "Solo quelli della lista filtrata." : "Di tutte le liste con un webhook.",
      confirmLabel: "Reinvia",
    });
    if (!ok) return;
    const res = await fetch("/api/places/redeliver-bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listId: filters.listId || undefined }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.count) {
      toast({ title: "Niente da reinviare", description: data.error, tone: "danger" });
      return;
    }
    toast({ title: `${data.count} invii rimessi in coda`, tone: "success" });
    setPage(1);
    setFilters({ ...NO_FILTERS, batchId: data.batchId });
    loadLists();
  }

  async function retry(log: LogRow) {
    if (!log.placeId) return;
    setRetrying((r) => ({ ...r, [log.id]: true }));
    try {
      const res = await fetch(`/api/places/${log.placeId}/redeliver`, { method: "POST" });
      if (res.ok) {
        toast({ title: "Riprova accodata", description: "L'esito comparirà qui tra qualche secondo.", tone: "success" });
        setTimeout(load, 1500);
      } else {
        const data = await res.json().catch(() => ({}));
        toast({ title: "Riprova non riuscita", description: data.error, tone: "danger" });
      }
    } finally {
      setRetrying((r) => ({ ...r, [log.id]: false }));
    }
  }

  function toggleExpanded(id: string) {
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        title="Logs"
        description="Esecuzioni delle ricerche, chiamate a Google Places, analisi AI, consegne webhook ed errori di sistema."
      />

      <div className="rise mb-4 flex flex-wrap items-center gap-3" style={{ "--i": 1 } as React.CSSProperties}>
        <Input
          type="search"
          aria-label="Cerca nel messaggio o nel nome attività"
          placeholder="Messaggio o attività…"
          className="w-60"
          value={filters.q}
          onChange={(e) => changeFilter("q", e.target.value)}
        />
        <Select
          aria-label="Filtra per livello"
          className="w-40"
          value={filters.level}
          onChange={(e) => changeFilter("level", e.target.value)}
        >
          <option value="">Livello: tutti</option>
          <option value="info">Info</option>
          <option value="warning">Warning</option>
          <option value="error">Errore</option>
        </Select>
        <Select
          aria-label="Filtra per categoria"
          className="w-52"
          value={filters.category}
          onChange={(e) => changeFilter("category", e.target.value)}
        >
          <option value="">Categoria: tutte</option>
          {Object.entries(LOG_CATEGORY_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filtra per lista"
          className="w-48"
          value={filters.listId}
          onChange={(e) => changeFilter("listId", e.target.value)}
        >
          <option value="">Lista: tutte</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
        <Input
          type="date"
          aria-label="Dal giorno"
          className="w-40"
          value={filters.from}
          onChange={(e) => changeFilter("from", e.target.value)}
        />
        <Input
          type="date"
          aria-label="Al giorno"
          className="w-40"
          value={filters.to}
          onChange={(e) => changeFilter("to", e.target.value)}
        />
        {filtered && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFilters(NO_FILTERS);
              setPage(1);
            }}
          >
            Azzera filtri
          </Button>
        )}
        {failedCount > 0 && (
          <Button variant="outline" className="ml-auto" onClick={retryAll}>
            <ArrowsClockwise aria-hidden />
            Reinvia i falliti ({failedCount})
          </Button>
        )}
      </div>

      {filters.batchId && batch && (
        <div role="status" className="num mb-4 rounded-lg border border-border bg-card px-4 py-3 text-[13px] shadow-panel">
          Operazione di massa: {batch.total} totali · <span className="text-success-fg">{batch.ok} riusciti</span> ·{" "}
          <span className="text-destructive-fg">{batch.failed} falliti</span>
          {batch.other > 0 && ` · ${batch.other} saltati o da verificare`}
          {batchPending > 0 && ` · ${batchPending} in corso…`}
        </div>
      )}

      {loading ? (
        <div role="status" aria-label="Caricamento" className="grid gap-2 rounded-lg border border-border bg-card p-4 shadow-panel">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-input bg-card">
          <EmptyState
            icon={Pulse}
            title={filtered ? "Nessun log con questi filtri" : "Nessun log ancora"}
            description={
              filtered
                ? "Prova ad allargare i filtri."
                : "Comparirà qui alla prima esecuzione di una ricerca."
            }
          />
        </div>
      ) : (
        <div className="rise" style={{ "--i": 2 } as React.CSSProperties}>
          <Table minWidth={900}>
            <thead>
              <tr>
                <Th>Livello</Th>
                <Th>Categoria</Th>
                <Th>Messaggio</Th>
                <Th>Ricerca</Th>
                <Th className="text-right">Costo</Th>
                <Th>Data</Th>
                <Th>
                  <span className="sr-only">Azione</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => {
                const open = expanded.has(log.id);
                const canRetry = RETRYABLE_CATEGORIES.has(log.category) && log.level === "error" && log.placeId;
                return (
                  <Tr key={log.id} className="align-top">
                    <Td>
                      <LevelBadge level={log.level} />
                    </Td>
                    <Td className="whitespace-nowrap text-muted-foreground">{LOG_CATEGORY_LABEL[log.category] ?? log.category}</Td>
                    <Td className="max-w-[420px]">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => toggleExpanded(log.id)}
                        title={open ? "Comprimi" : "Mostra il messaggio intero"}
                        className={cn(
                          "block w-full break-words rounded-sm text-left font-mono text-xs leading-relaxed text-foreground/85 transition-colors hover:text-foreground",
                          !open && "line-clamp-2",
                        )}
                      >
                        {log.message}
                      </button>
                      {log.place && (
                        <Link
                          href={`/liste/${log.place.listId}/${log.placeId}`}
                          className="mt-1 block truncate text-xs text-muted-foreground hover:text-brand"
                        >
                          {log.place.businessName}
                        </Link>
                      )}
                      {log.batchId && !filters.batchId && (
                        <button
                          type="button"
                          className="mt-1 text-xs font-medium text-brand"
                          onClick={() => changeFilter("batchId", log.batchId!)}
                        >
                          Operazione di massa
                        </button>
                      )}
                    </Td>
                    <Td className="max-w-[180px] truncate text-muted-foreground" title={log.search?.title}>
                      {log.search?.title ?? "—"}
                    </Td>
                    <Td className="num text-right text-muted-foreground">
                      {log.costUsd != null ? `$${Number(log.costUsd).toFixed(4)}` : "—"}
                    </Td>
                    <Td className="num whitespace-nowrap text-xs text-muted-soft">{formatDateTime(log.createdAt)}</Td>
                    <Td>
                      {canRetry && (
                        <Button size="sm" variant="outline" loading={retrying[log.id]} onClick={() => retry(log)}>
                          {!retrying[log.id] && <ArrowsClockwise aria-hidden />}
                          Riprova
                        </Button>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination page={page} totalPages={totalPages} total={total} noun="log totali" onPage={setPage} />
        </div>
      )}
    </>
  );
}
