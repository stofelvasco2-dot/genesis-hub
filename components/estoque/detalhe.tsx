"use client";

import { ReactNode, useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, MapPin, Package, User as UserIcon, Hash, StickyNote } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  EstAlocacao,
  EntradaHist,
  ChipHist,
  EstDefeito,
  EstDevolucao,
  EstUnidade,
  EstAlocUnidade,
  EstEvento,
  EstItem,
  EstMov,
  MOV_LABEL,
  STATUS_COLOR,
  STATUS_LABEL,
  estaAtrasada,
  montarHistorico,
  prazoDevolucao,
} from "@/lib/estoque";
import { User } from "@/lib/types";
import { cn } from "@/lib/utils";

const fmtData = (d: string) => format(parseISO(d), "dd/MM/yyyy", { locale: ptBR });
const fmtHora = (d: string) => format(parseISO(d), "dd/MM/yyyy HH:mm", { locale: ptBR });

function Campo({ icon: Icon, label, children }: { icon: any; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
      <Icon className="w-4 h-4 mt-0.5 text-muted-foreground shrink-0" />
      <div className="min-w-0">
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="text-sm font-medium break-words">{children}</div>
      </div>
    </div>
  );
}

export function DetalheAlocacao({
  alocacao,
  item,
  evento,
  outrasLinhas,
  itensById,
  movs,
  devolucoes,
  saldo,
  users,
  acoes,
  onClose,
  onSelect,
}: {
  alocacao: EstAlocacao | null;
  item?: EstItem;
  evento?: EstEvento;
  outrasLinhas: EstAlocacao[];
  itensById: Map<string, EstItem>;
  movs: EstMov[];
  devolucoes: EstDevolucao[];
  saldo: number;
  users: User[];
  acoes: ReactNode;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const a = alocacao;
  const atrasada = a ? estaAtrasada(a, new Map([[a.id, saldo]])) : false;
  const etapas = a ? devolucoes.filter((d) => d.alocacao_id === a.id) : [];
  const linhaDoTempo = a
    ? montarHistorico(movs.filter((m) => m.alocacao_id === a.id), etapas, [a]).sort((x, y) => x.quando.localeCompare(y.quando))
    : [];

  return (
    <Dialog open={!!a} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn(
          "left-auto right-0 top-0 h-full max-h-none w-full max-w-xl translate-x-0 translate-y-0 rounded-none rounded-l-2xl p-0",
          "flex flex-col gap-0 data-open:slide-in-from-right-10 data-open:zoom-in-100 data-closed:zoom-out-100"
        )}
      >
        {a && (
          <>
            {/* Cabeçalho */}
            <div className="border-b p-6 pr-14 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className={STATUS_COLOR[a.status]}>
                  {atrasada ? "Atrasado" : STATUS_LABEL[a.status]}
                </Badge>
                {item && (
                  <Badge variant="outline">{item.tipo === "duravel" ? "Durável" : "Consumível"}</Badge>
                )}
              </div>
              <DialogTitle className="text-2xl font-bold leading-tight">
                {item?.nome ?? "Item removido"} <span className="text-muted-foreground font-normal">× {a.quantidade}</span>
              </DialogTitle>
              <p className="text-sm text-muted-foreground">
                Evento <span className="font-medium text-foreground">{a.evento}</span>
              </p>
            </div>

            {/* Corpo */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {atrasada && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400">
                  Devolução atrasada: o prazo era {fmtData(prazoDevolucao(a))} e ainda faltam {saldo} un. voltar.
                </div>
              )}

              <section className="space-y-2">
                <h4 className="text-sm font-semibold">Resumo</h4>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Campo icon={CalendarDays} label="Período">
                    {a.data_inicio === a.data_fim ? fmtData(a.data_inicio) : `${fmtData(a.data_inicio)} → ${fmtData(a.data_fim)}`}
                  </Campo>
                  <Campo icon={CalendarDays} label="Devolver até">
                    {fmtData(prazoDevolucao(a))}
                  </Campo>
                  <Campo icon={UserIcon} label="Solicitante">
                    {a.responsavel_nome ?? "—"}
                  </Campo>
                  <Campo icon={MapPin} label="Local do evento">
                    {a.local_evento || evento?.local_evento || "—"}
                  </Campo>
                  <Campo icon={Hash} label="Quantidade">
                    {a.quantidade} un.
                    {a.status === "retirado" || etapas.length > 0 ? ` · já voltaram ${a.quantidade - saldo} · faltam ${saldo}` : ""}
                  </Campo>
                  {a.retirado_em && (
                    <Campo icon={CalendarDays} label="Retirado em">
                      {fmtHora(a.retirado_em)}
                      {a.retirado_por ? ` · ${users.find((u) => u.id === a.retirado_por)?.name ?? ""}` : ""}
                    </Campo>
                  )}
                  <Campo icon={Package} label="Item">
                    {item ? `${item.categoria}${item.local_armazenamento ? ` · ${item.local_armazenamento}` : ""}` : "—"}
                  </Campo>
                  <Campo icon={Package} label="Estoque total do item">
                    {item ? `${item.quantidade_total} un.` : "—"}
                  </Campo>
                </div>
                {(a.observacoes || evento?.observacoes) && (
                  <Campo icon={StickyNote} label="Observações">
                    {a.observacoes}
                    {a.observacoes && evento?.observacoes ? " · " : ""}
                    {evento?.observacoes}
                  </Campo>
                )}
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold">Ações</h4>
                <div className="flex flex-wrap gap-2 justify-start [&>div]:justify-start">{acoes}</div>
              </section>

              {outrasLinhas.length > 0 && (
                <section className="space-y-2">
                  <h4 className="text-sm font-semibold">Outros itens deste evento</h4>
                  <ul className="divide-y rounded-lg border">
                    {outrasLinhas.map((o) => (
                      <li key={o.id}>
                        <button
                          type="button"
                          onClick={() => onSelect(o.id)}
                          className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm hover:bg-muted/50"
                        >
                          <span>
                            {itensById.get(o.item_id)?.nome ?? "—"} × {o.quantidade}
                            <span className="text-muted-foreground"> · {o.responsavel_nome ?? "—"}</span>
                          </span>
                          <Badge variant="outline" className={STATUS_COLOR[o.status]}>
                            {STATUS_LABEL[o.status]}
                          </Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="space-y-3">
                <h4 className="text-sm font-semibold">Histórico</h4>
                {a.quantidade > 0 && (a.status !== "reservado" && a.status !== "cancelado") && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { l: "Retiradas", v: a.quantidade, c: "" },
                      { l: "Voltaram OK", v: etapas.reduce((t, d) => t + d.quantidade_devolvida, 0), c: "text-emerald-500" },
                      { l: "Com defeito / extraviadas", v: `${etapas.reduce((t, d) => t + d.quantidade_defeito, 0)} / ${etapas.reduce((t, d) => t + d.quantidade_extraviada, 0)}`, c: etapas.some((d) => d.quantidade_defeito + d.quantidade_extraviada > 0) ? "text-red-500" : "" },
                      { l: "Ainda faltam", v: a.status === "retirado" ? saldo : 0, c: a.status === "retirado" && saldo > 0 ? "text-amber-500" : "" },
                    ].map((c) => (
                      <div key={c.l} className="rounded-lg border bg-muted/30 p-3">
                        <div className="text-[11px] leading-tight text-muted-foreground">{c.l}</div>
                        <div className={cn("mt-1 text-lg font-bold", c.c)}>{c.v}</div>
                      </div>
                    ))}
                  </div>
                )}
                <ol className="relative ml-2 space-y-5 border-l pl-5">
                  <li className="relative">
                    <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                    <div className="text-sm font-semibold">Reserva criada</div>
                    <div className="text-xs text-muted-foreground">
                      {fmtHora(a.created_at)} · {a.quantidade} un. para {a.responsavel_nome ?? "—"}
                    </div>
                  </li>
                  {linhaDoTempo.map((e) => (
                    <LinhaHistorico key={e.id} e={e} users={users} />
                  ))}
                </ol>
              </section>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Histórico completo de um item (popup grande) ---------------- */

const TOM: Record<ChipHist["tom"], string> = {
  ok: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  warn: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  bad: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30",
  info: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30",
};
const COR_PONTO: Record<string, string> = {
  devolucao: "bg-emerald-500",
  retirada: "bg-amber-500",
  defeito: "bg-red-500",
  extravio: "bg-red-500",
  descarte: "bg-red-500",
  perda: "bg-red-500",
  reparo: "bg-emerald-500",
  encontrado: "bg-emerald-500",
  entrada: "bg-blue-500",
};

export function LinhaHistorico({ e, users, itemNome }: { e: EntradaHist; users: User[]; itemNome?: string }) {
  return (
    <li className="relative">
      <span className={cn("absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full", COR_PONTO[e.kind] ?? "bg-muted-foreground")} />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-semibold">{e.titulo}</span>
        {itemNome && <span className="text-sm text-muted-foreground">· {itemNome}</span>}
        {e.chips.map((c, i) => (
          <span key={i} className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", TOM[c.tom])}>
            {c.txt}
          </span>
        ))}
      </div>
      <div className="text-xs text-muted-foreground">
        {fmtHora(e.quando)}
        {e.solicitante ? ` · Solicitante: ${e.solicitante}` : ""}
        {e.evento ? ` · Evento: ${e.evento}` : ""}
      </div>
      {e.obs && <div className="mt-1 rounded-md bg-muted/40 px-2.5 py-1.5 text-sm">{e.obs}</div>}
      {e.por && <div className="mt-0.5 text-[11px] text-muted-foreground">Registrado por {users.find((u) => u.id === e.por)?.name ?? "—"}</div>}
    </li>
  );
}

export function HistoricoItemModal({
  item,
  movs,
  devolucoes,
  alocacoes,
  defeitos,
  saldos,
  unidades = [],
  alocUnidades = [],
  users,
  filtroSolicitante,
  onClose,
}: {
  item: EstItem | null;
  movs: EstMov[];
  devolucoes: EstDevolucao[];
  alocacoes: EstAlocacao[];
  defeitos: EstDefeito[];
  saldos: Map<string, number>;
  unidades?: EstUnidade[];
  alocUnidades?: EstAlocUnidade[];
  users: User[];
  /** Se informado, mostra só o que envolve esse solicitante. */
  filtroSolicitante?: string | null;
  onClose: () => void;
}) {
  const [codigoSel, setCodigoSel] = useState("");
  useEffect(() => setCodigoSel(""), [item?.id]);
  const alocsItem = item ? alocacoes.filter((a) => a.item_id === item.id) : [];
  const unidItem = item ? unidades.filter((u) => u.item_id === item.id) : [];
  /** Onde cada código está agora. */
  const situacaoCodigo = (u: EstUnidade): string => {
    if (u.baixada) return u.motivo_baixa ?? "Baixado";
    if (defeitos.some((d) => d.unidade_id === u.id && d.status === "em_defeito")) return "Em defeito";
    const fora = alocUnidades.find(
      (au) => au.unidade_id === u.id && au.resultado === null && alocsItem.find((a) => a.id === au.alocacao_id)?.status === "retirado"
    );
    if (fora) {
      const a = alocsItem.find((x) => x.id === fora.alocacao_id);
      return `Retirado${a ? ` — ${a.responsavel_nome ?? "?"} (${a.evento})` : ""}`;
    }
    return "No estoque";
  };
  const idsItem = new Set(alocsItem.map((a) => a.id));
  const devItem = devolucoes.filter((d) => idsItem.has(d.alocacao_id));
  const lista = item
    ? montarHistorico(
        movs.filter((m) => m.item_id === item.id),
        devItem,
        alocsItem
      )
        .filter((e) => !filtroSolicitante || e.solicitante === filtroSolicitante)
        .filter((e) => !codigoSel || e.codigos.includes(codigoSel))
    : [];

  const comSolicitantes = alocsItem.filter((a) => a.status === "retirado").reduce((t, a) => t + (saldos.get(a.id) ?? 0), 0);
  const voltaramOk = devItem.reduce((t, d) => t + d.quantidade_devolvida, 0);
  const extraviadas = devItem.reduce((t, d) => t + d.quantidade_extraviada, 0);
  const emDefeito = defeitos.filter((d) => item && d.item_id === item.id && d.status === "em_defeito").reduce((t, d) => t + d.quantidade, 0);
  const defeitosTotal = defeitos.filter((d) => item && d.item_id === item.id).reduce((t, d) => t + d.quantidade, 0);

  const cards = [
    { l: "Total no estoque", v: item?.quantidade_total ?? 0, c: "" },
    { l: "Com solicitantes agora", v: comSolicitantes, c: comSolicitantes ? "text-amber-500" : "" },
    { l: "Já voltaram OK", v: voltaramOk, c: "text-emerald-500" },
    { l: "Defeitos (total / abertos)", v: `${defeitosTotal} / ${emDefeito}`, c: defeitosTotal ? "text-red-500" : "" },
    { l: "Extraviados", v: extraviadas, c: extraviadas ? "text-red-500" : "" },
  ];

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[88vh] overflow-y-auto">
        <DialogTitle className="text-xl font-bold">
          Histórico — {item?.nome}
          {filtroSolicitante ? <span className="text-muted-foreground font-normal"> · {filtroSolicitante}</span> : null}
        </DialogTitle>
        {item && (
          <p className="text-sm text-muted-foreground">
            {item.categoria}
            {item.local_armazenamento ? ` · ${item.local_armazenamento}` : ""}
          </p>
        )}
        {!filtroSolicitante && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {cards.map((c) => (
              <div key={c.l} className="rounded-lg border bg-muted/30 p-3">
                <div className="text-[11px] leading-tight text-muted-foreground">{c.l}</div>
                <div className={cn("mt-1 text-xl font-bold", c.c)}>{c.v}</div>
              </div>
            ))}
          </div>
        )}
        {item?.modo_codigo === "unico" && item.codigo_unico && (
          <p className="text-sm">
            Código na etiqueta (igual em todas as unidades): <span className="font-mono font-semibold">{item.codigo_unico}</span>
          </p>
        )}
        {unidItem.length > 0 && (
          <div className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">Filtrar por código</span>
              <select
                className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                value={codigoSel}
                onChange={(e) => setCodigoSel(e.target.value)}
              >
                <option value="">Todos os códigos</option>
                {unidItem.map((u) => (
                  <option key={u.id} value={u.codigo}>
                    {u.codigo}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-2">
              {unidItem.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setCodigoSel(u.codigo === codigoSel ? "" : u.codigo)}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded border px-2 py-1 text-left text-xs hover:bg-muted/50",
                    u.codigo === codigoSel && "border-primary bg-primary/5"
                  )}
                >
                  <span className="font-mono font-semibold">{u.codigo}</span>
                  <span className="truncate text-muted-foreground">{situacaoCodigo(u)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <ol className="relative ml-2 space-y-5 border-l pl-5">
          {lista.map((e) => (
            <LinhaHistorico key={e.id} e={e} users={users} />
          ))}
          {lista.length === 0 && <li className="text-sm text-muted-foreground">Sem registros.</li>}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
