"use client";

import { ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, MapPin, Package, User as UserIcon, Hash, StickyNote } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  EstAlocacao,
  EstDevolucao,
  EstEvento,
  EstItem,
  EstMov,
  MOV_LABEL,
  STATUS_COLOR,
  STATUS_LABEL,
  estaAtrasada,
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
  const historico = a ? movs.filter((m) => m.alocacao_id === a.id) : [];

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

              <section className="space-y-2">
                <h4 className="text-sm font-semibold">Histórico</h4>
                <ol className="relative ml-2 space-y-4 border-l pl-5">
                  <li className="relative">
                    <span className="absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full bg-primary" />
                    <div className="text-sm font-medium">Reserva criada</div>
                    <div className="text-xs text-muted-foreground">{fmtHora(a.created_at)}</div>
                  </li>
                  {[...historico].reverse().map((m) => (
                    <li key={m.id} className="relative">
                      <span className="absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full bg-muted-foreground" />
                      <div className="text-sm font-medium">
                        {MOV_LABEL[m.tipo]}{m.tipo === "edicao" ? "" : ` · ${m.quantidade > 0 && ["ajuste", "entrada", "encontrado"].includes(m.tipo) ? "+" : m.quantidade < 0 ? "−" : ""}${Math.abs(m.quantidade)} un.`}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {fmtHora(m.created_at)}
                        {m.user_id ? ` · ${users.find((u) => u.id === m.user_id)?.name ?? ""}` : ""}
                      </div>
                      {m.motivo && <div className="mt-0.5 text-sm text-muted-foreground">{m.motivo}</div>}
                    </li>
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

export function HistoricoItemModal({
  item,
  movs,
  users,
  filtroSolicitante,
  onClose,
}: {
  item: EstItem | null;
  movs: EstMov[];
  users: User[];
  /** Se informado, mostra só o que envolve esse solicitante. */
  filtroSolicitante?: string | null;
  onClose: () => void;
}) {
  const lista = item
    ? movs.filter((m) => m.item_id === item.id && (!filtroSolicitante || m.solicitante_nome === filtroSolicitante))
    : [];
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[88vh] overflow-y-auto">
        <DialogTitle className="text-xl font-bold">
          Histórico — {item?.nome}
          {filtroSolicitante ? <span className="text-muted-foreground font-normal"> · {filtroSolicitante}</span> : null}
        </DialogTitle>
        {item && (
          <p className="text-sm text-muted-foreground">
            {item.categoria} · total {item.quantidade_total} un.
          </p>
        )}
        <ol className="relative ml-2 space-y-4 border-l pl-5">
          {lista.map((m) => (
            <li key={m.id} className="relative">
              <span className="absolute -left-[26px] top-1 h-2.5 w-2.5 rounded-full bg-primary" />
              <div className="text-sm font-medium">
                {MOV_LABEL[m.tipo]}
                {m.tipo === "edicao" ? "" : ` · ${m.quantidade > 0 && ["ajuste", "entrada", "encontrado"].includes(m.tipo) ? "+" : m.quantidade < 0 ? "−" : ""}${Math.abs(m.quantidade)} un.`}
                {m.solicitante_nome ? <span className="text-muted-foreground font-normal"> · {m.solicitante_nome}</span> : null}
              </div>
              <div className="text-xs text-muted-foreground">
                {fmtHora(m.created_at)}
                {m.user_id ? ` · registrado por ${users.find((u) => u.id === m.user_id)?.name ?? ""}` : ""}
              </div>
              {m.motivo && <div className="mt-0.5 text-sm text-muted-foreground">{m.motivo}</div>}
            </li>
          ))}
          {lista.length === 0 && <li className="text-sm text-muted-foreground">Sem registros.</li>}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
