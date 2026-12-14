"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  History,
  Package,
  Pencil,
  Plus,
  Trash2,
  ArrowLeftRight,
} from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import {
  EstAlocacao,
  EstEvento,
  EstItem,
  MOV_LABEL,
  STATUS_COLOR,
  STATUS_LABEL,
  disponivelHoje,
  estaAtrasada,
  hojeISO,
  useEstoque,
} from "@/lib/estoque";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfiguracoesEstoque } from "@/components/estoque/configuracoes";
import { HistoricoItemModal, LinhaHistorico } from "@/components/estoque/detalhe";
import { DetalheAlocacao } from "@/components/estoque/detalhe";
import {
  CategoriasModal,
  DecidirDefeitoModal,
  DefeitoModal,
  EditarAlocacaoModal,
  EditarEventoModal,
  DevolucaoModal,
  RetiradaModal,
  EventoFormModal,
  ItemFormModal,
  MovimentoModal,
} from "@/components/estoque/forms";
import { EstDefeito, montarHistorico } from "@/lib/estoque";
import { cn } from "@/lib/utils";

type Aba = "geral" | "agenda" | "itens" | "historico" | "config";

const ABAS: { id: Aba; label: string; icon: any }[] = [
  { id: "geral", label: "Visão geral", icon: Package },
  { id: "agenda", label: "Agenda", icon: CalendarDays },
  { id: "itens", label: "Itens", icon: Package },
  { id: "historico", label: "Histórico", icon: History },
  { id: "config", label: "Configurações", icon: Package },
];

const fmt = (d: string) => format(parseISO(d), "dd/MM/yyyy", { locale: ptBR });
const periodo = (a: EstAlocacao) =>
  a.data_inicio === a.data_fim ? fmt(a.data_inicio) : `${fmt(a.data_inicio)} → ${fmt(a.data_fim)}`;

export default function EstoquePage() {
  return (
    <Suspense fallback={null}>
      <EstoqueConteudo />
    </Suspense>
  );
}

const TITULOS: Record<Aba, { titulo: string; sub: string }> = {
  geral: { titulo: "Visão geral", sub: "Resumo do estoque, quem está com o quê agora e os próximos eventos." },
  agenda: { titulo: "Agenda", sub: "Eventos, datas, solicitantes e o que cada um levou." },
  itens: { titulo: "Itens", sub: "Catálogo de materiais, quantidades e categorias." },
  historico: { titulo: "Histórico", sub: "Tudo que entrou, saiu, voltou e deu defeito, por item ou por evento." },
  config: { titulo: "Configurações", sub: "Responsáveis do estoque, solicitantes, convites e categorias." },
};

function EstoqueConteudo() {
  const { users, currentUser, isAdminMaster, nivelEm } = useStore();
  const est = useEstoque(currentUser?.id);
  // Admin master e Gestores do Comercial configuram responsáveis e convites.
  const podeConfigurar = isAdminMaster || nivelEm("comercial") === "Gestor";
  // Todos os usuários podem excluir itens, eventos e reservas.
  const podeGerir = isAdminMaster || nivelEm("comercial") === "Gestor";

  // A aba vem do menu lateral (?aba=agenda, ?aba=itens...).
  const abaUrl = (useSearchParams().get("aba") as Aba | null) ?? "geral";
  const aba: Aba = abaUrl in TITULOS && (abaUrl !== "config" || podeConfigurar) ? abaUrl : "geral";
  const [busca, setBusca] = useState("");
  const [filtroCat, setFiltroCat] = useState("");
  const [catModal, setCatModal] = useState(false);
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [devolver, setDevolver] = useState<EstAlocacao | null>(null);
  const [itemModal, setItemModal] = useState<{ open: boolean; item: EstItem | null }>({ open: false, item: null });
  const [eventoModal, setEventoModal] = useState<{ open: boolean; evento?: EstEvento | null; itemId?: string }>({ open: false });
  const [movItem, setMovItem] = useState<EstItem | null>(null);
  const [mes, setMes] = useState(new Date());
  const [itensVista, setItensVista] = useState<"catalogo" | "defeitos">("catalogo");
  const [mostrarArquivados, setMostrarArquivados] = useState(false);
  const [editandoEv, setEditandoEv] = useState<EstEvento | null>(null);
  const [editando, setEditando] = useState<EstAlocacao | null>(null);
  const [defItem, setDefItem] = useState<EstItem | null>(null);
  const [retirando, setRetirando] = useState<EstAlocacao | null>(null);

  /** Códigos livres de um item (no estoque, sem defeito, sem baixa). */
  const codigosLivres = (itemId: string) =>
    est.unidades.filter(
      (u) =>
        u.item_id === itemId &&
        !u.baixada &&
        !est.alocUnidades.some(
          (au) => au.unidade_id === u.id && au.resultado === null && est.alocacoes.find((a) => a.id === au.alocacao_id)?.status === "retirado"
        ) &&
        !est.defeitos.some((d) => d.unidade_id === u.id && d.status === "em_defeito")
    );
  const codigosPendentes = (alocId: string) =>
    est.alocUnidades
      .filter((au) => au.alocacao_id === alocId && au.resultado === null)
      .map((au) => ({ id: au.unidade_id, codigo: est.unidades.find((u) => u.id === au.unidade_id)?.codigo ?? "?" }));
  const [decidir, setDecidir] = useState<EstDefeito | null>(null);
  const [histView, setHistView] = useState<"linha" | "item" | "evento">("linha");
  const [histBusca, setHistBusca] = useState("");
  const [histTipo, setHistTipo] = useState("");
  const [histItem, setHistItem] = useState<{ id: string; solic: string | null } | null>(null);

  const itemById = useMemo(() => new Map(est.itens.map((i) => [i.id, i])), [est.itens]);
  const hoje = hojeISO();

  const comQuem = est.alocacoes.filter((a) => a.status === "retirado");
  const atrasadas = comQuem.filter((a) => estaAtrasada(a, est.saldos));
  const emDefeito = est.defeitos.filter((d) => d.status === "em_defeito").reduce((t, d) => t + d.quantidade, 0);
  const entradasHist = useMemo(
    () => montarHistorico(est.movs, est.devolucoes, est.alocacoes),
    [est.movs, est.devolucoes, est.alocacoes]
  );
  const entradasFiltradas = entradasHist.filter(
    (e) =>
      (!histTipo || e.kind === histTipo) &&
      `${itemById.get(e.itemId)?.nome ?? ""} ${e.solicitante ?? ""} ${e.evento ?? ""} ${e.obs ?? ""}`
        .toLowerCase()
        .includes(histBusca.toLowerCase())
  );
  const movsFiltrados = est.movs.filter(
    (m) =>
      (!histTipo || m.tipo === histTipo) &&
      `${itemById.get(m.item_id)?.nome ?? ""} ${m.solicitante_nome ?? ""} ${m.motivo ?? ""}`
        .toLowerCase()
        .includes(histBusca.toLowerCase())
  );
  const proximas = est.alocacoes
    .filter((a) => a.status === "reservado" && a.data_fim >= hoje)
    .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio));
  const estoqueBaixo = est.itens.filter(
    (i) => i.ativo && i.estoque_minimo > 0 && disponivelHoje(i, est.alocacoes, est.saldos, est.defeitos) <= i.estoque_minimo
  );

  const categorias = est.categorias;
  const contagemCat = useMemo(() => {
    const m: Record<string, number> = {};
    est.itens.forEach((i) => (m[i.categoria] = (m[i.categoria] || 0) + 1));
    return m;
  }, [est.itens]);
  const categoriasEmUso = useMemo(
    () => Array.from(new Set(est.itens.map((i) => i.categoria))).sort((a, b) => a.localeCompare(b)),
    [est.itens]
  );

  const itensFiltrados = est.itens.filter(
    (i) =>
      (mostrarArquivados || i.ativo) &&
      (!filtroCat || i.categoria === filtroCat) &&
      `${i.nome} ${i.categoria} ${i.local_armazenamento ?? ""}`.toLowerCase().includes(busca.toLowerCase())
  );

  async function acao(p: Promise<string | null>, ok: string) {
    const err = await p;
    if (err) toast.error(err);
    else toast.success(ok);
  }

  function AcoesAlocacao({ a }: { a: EstAlocacao }) {
    const item = itemById.get(a.item_id);
    return (
      <div className="flex flex-wrap gap-1.5 justify-end">
        {a.status === "reservado" && (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                item?.modo_codigo === "individual" && item.tipo === "duravel" && codigosLivres(item.id).length > 0
                  ? setRetirando(a)
                  : acao(est.retirar(a), "Retirada registrada.")
              }
            >
              Retirar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => window.confirm("Cancelar esta reserva?") && acao(est.cancelarReserva(a), "Reserva cancelada.")}>
              Cancelar
            </Button>
          </>
        )}
        {a.status === "retirado" && item?.tipo === "duravel" && (
          <Button size="sm" variant="outline" onClick={() => setDevolver(a)}>
            Devolver
          </Button>
        )}
        {(a.status === "reservado" || a.status === "retirado") && (
          <Button size="sm" variant="ghost" onClick={() => setEditando(a)}>
            Editar
          </Button>
        )}
        {(podeGerir || a.status === "reservado" || a.status === "cancelado") && (
          <Button
            size="icon"
            variant="ghost"
            title="Excluir"
            aria-label="Excluir reserva"
            onClick={() => window.confirm("Excluir esta reserva e o histórico dela? Não dá para desfazer.") && acao(est.excluirAlocacao(a.id), "Reserva excluída.")}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        )}
      </div>
    );
  }

  function AlocacaoRow({ a, mostrarAcoes = true }: { a: EstAlocacao; mostrarAcoes?: boolean }) {
    const item = itemById.get(a.item_id);
    const atrasada = estaAtrasada(a, est.saldos);
    const saldoA = est.saldos.get(a.id) ?? a.quantidade;
    return (
      <TableRow
        onClick={() => setDetalheId(a.id)}
        className={`cursor-pointer hover:bg-muted/50 ${atrasada ? "bg-red-50/60 dark:bg-red-500/5" : ""}`}
      >
        <TableCell className="font-medium">
          {item?.nome ?? "—"} <span className="text-muted-foreground">× {a.quantidade}</span>
          {a.status === "retirado" && saldoA < a.quantidade && (
            <div className="text-xs text-amber-600 dark:text-amber-400">faltam {saldoA}</div>
          )}
        </TableCell>
        <TableCell>
          {a.evento}
          {a.local_evento && <div className="text-xs text-muted-foreground">{a.local_evento}</div>}
        </TableCell>
        <TableCell className="whitespace-nowrap">
          {periodo(a)}
          {a.devolver_ate && a.devolver_ate !== a.data_fim && (
            <div className="text-xs text-muted-foreground">Devolver até {fmt(a.devolver_ate)}</div>
          )}
        </TableCell>
        <TableCell>{a.responsavel_nome ?? "—"}</TableCell>
        <TableCell>
          <Badge variant="outline" className={STATUS_COLOR[a.status]}>
            {atrasada ? "Atrasado" : STATUS_LABEL[a.status]}
          </Badge>
        </TableCell>
        {mostrarAcoes && (
          <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
            <AcoesAlocacao a={a} />
          </TableCell>
        )}
      </TableRow>
    );
  }

  const cabecalhoAloc = (
    <TableHeader>
      <TableRow>
        <TableHead>Item</TableHead>
        <TableHead>Evento</TableHead>
        <TableHead>Período</TableHead>
        <TableHead>Solicitante</TableHead>
        <TableHead>Status</TableHead>
        <TableHead />
      </TableRow>
    </TableHeader>
  );

  /* ---------- Agenda (calendário mensal) ---------- */
  const dias = eachDayOfInterval({
    start: startOfWeek(startOfMonth(mes), { weekStartsOn: 0 }),
    end: endOfWeek(endOfMonth(mes), { weekStartsOn: 0 }),
  });
  const ativas = est.alocacoes.filter((a) => a.status !== "cancelado");

  return (
    <div className="space-y-6 p-4 sm:p-8 max-w-7xl w-full mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{TITULOS[aba].titulo}</h2>
          <p className="text-sm text-muted-foreground mt-1">{TITULOS[aba].sub}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setItemModal({ open: true, item: null })}>
            <Plus className="w-4 h-4 mr-1" /> Novo item
          </Button>
          <Button className="bg-blue-600 text-white hover:bg-blue-700" onClick={() => setEventoModal({ open: true })}>
            <CalendarDays className="w-4 h-4 mr-1" /> Novo evento
          </Button>
        </div>
      </div>

      {est.erro && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400">
          {est.erro}
        </div>
      )}

      {/* ---------------- VISÃO GERAL ---------------- */}
      {aba === "geral" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { l: "Itens cadastrados", v: est.itens.filter((i) => i.ativo).length, c: "" },
              { l: "Com alguém agora", v: comQuem.length, c: "" },
              { l: "Em defeito", v: emDefeito, c: emDefeito ? "text-red-500" : "" },
              { l: "Devolução atrasada", v: atrasadas.length, c: atrasadas.length ? "text-red-500" : "" },
              { l: "Estoque baixo", v: estoqueBaixo.length, c: estoqueBaixo.length ? "text-amber-500" : "" },
            ].map((k) => (
              <div key={k.l} className="rounded-lg border bg-card p-4">
                <div className="text-sm text-muted-foreground">{k.l}</div>
                <div className={cn("text-3xl font-bold mt-1", k.c)}>{k.v}</div>
              </div>
            ))}
          </div>

          {estoqueBaixo.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4">
              <div className="flex items-center gap-2 font-semibold text-amber-600 dark:text-amber-400 mb-2">
                <AlertTriangle className="w-4 h-4" /> Estoque baixo
              </div>
              <ul className="text-sm space-y-1">
                {estoqueBaixo.map((i) => (
                  <li key={i.id}>
                    {i.nome}: {disponivelHoje(i, est.alocacoes, est.saldos, est.defeitos)} disponível (mínimo {i.estoque_minimo})
                  </li>
                ))}
              </ul>
            </div>
          )}

          <section>
            <h3 className="font-semibold mb-2">Com quem está agora</h3>
            <div className="border rounded-md bg-card">
              <Table>
                {cabecalhoAloc}
                <TableBody>
                  {comQuem.map((a) => (
                    <AlocacaoRow key={a.id} a={a} />
                  ))}
                  {comQuem.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center h-20 text-muted-foreground">
                        Nenhum material retirado no momento.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </section>

          <section>
            <h3 className="font-semibold mb-2">Próximos eventos</h3>
            <div className="border rounded-md bg-card">
              <Table>
                {cabecalhoAloc}
                <TableBody>
                  {proximas.slice(0, 10).map((a) => (
                    <AlocacaoRow key={a.id} a={a} />
                  ))}
                  {proximas.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center h-20 text-muted-foreground">
                        Nenhuma reserva futura.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
        </div>
      )}

      {/* ---------------- AGENDA ---------------- */}
      {aba === "agenda" && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" onClick={() => setMes(addMonths(mes, -1))}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <div className="w-44 text-center font-semibold capitalize">{format(mes, "MMMM yyyy", { locale: ptBR })}</div>
            <Button size="icon" variant="outline" onClick={() => setMes(addMonths(mes, 1))}>
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMes(new Date())}>
              Hoje
            </Button>
          </div>

          <div className="grid grid-cols-7 border rounded-md overflow-hidden bg-card text-xs">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
              <div key={d} className="px-2 py-1.5 bg-muted font-medium text-center">
                {d}
              </div>
            ))}
            {dias.map((dia) => {
              const iso = format(dia, "yyyy-MM-dd");
              const doDia = ativas.filter((a) => a.data_inicio <= iso && a.data_fim >= iso);
              return (
                <div
                  key={iso}
                  className={cn(
                    "min-h-24 border-t border-l p-1 space-y-1",
                    !isSameMonth(dia, mes) && "bg-muted/40 text-muted-foreground",
                    iso === hoje && "bg-primary/5"
                  )}
                >
                  <div className={cn("text-[11px] font-medium", iso === hoje && "text-primary")}>{format(dia, "d")}</div>
                  {doDia.slice(0, 3).map((a) => (
                    <div
                      key={a.id}
                      title={`${itemById.get(a.item_id)?.nome} × ${a.quantidade} — ${a.evento} (${a.responsavel_nome})`}
                      onClick={() => setDetalheId(a.id)}
                      className={cn("cursor-pointer truncate rounded border px-1 py-0.5 text-[10px]", STATUS_COLOR[a.status])}
                    >
                      {itemById.get(a.item_id)?.nome} ×{a.quantidade} · {a.responsavel_nome?.split(" ")[0]}
                    </div>
                  ))}
                  {doDia.length > 3 && <div className="text-[10px] text-muted-foreground">+{doDia.length - 3} mais</div>}
                </div>
              );
            })}
          </div>

          <h3 className="font-semibold pt-2">Eventos</h3>
          <div className="space-y-3">
            {[...est.eventos]
              .sort((a, b) => b.data_inicio.localeCompare(a.data_inicio))
              .map((ev) => {
                const linhas = est.alocacoes.filter((a) => a.evento_id === ev.id);
                return (
                  <div key={ev.id} className="border rounded-md bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-b">
                      <div>
                        <div className="font-semibold">{ev.nome}</div>
                        <div className="text-xs text-muted-foreground">
                          {ev.data_inicio === ev.data_fim ? fmt(ev.data_inicio) : `${fmt(ev.data_inicio)} → ${fmt(ev.data_fim)}`}
                          {ev.local_evento ? ` · ${ev.local_evento}` : ""}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => setEventoModal({ open: true, evento: ev })}>
                          <Plus className="w-4 h-4 mr-1" /> Item
                        </Button>
                        <Button size="icon" variant="ghost" title="Editar evento" aria-label="Editar evento" onClick={() => setEditandoEv(ev)}>
                          <Pencil className="w-4 h-4" />
                        </Button>
                        {podeGerir && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Excluir evento"
                            onClick={() =>
                              window.confirm(`Excluir o evento "${ev.nome}", todas as reservas e o histórico dele? Não dá para desfazer.`) &&
                              acao(est.excluirEvento(ev.id), "Evento excluído.")
                            }
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <Table>
                      {cabecalhoAloc}
                      <TableBody>
                        {linhas.map((a) => (
                          <AlocacaoRow key={a.id} a={a} />
                        ))}
                        {linhas.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center h-16 text-muted-foreground">
                              Nenhum item neste evento.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                );
              })}
            {est.eventos.length === 0 && (
              <div className="border rounded-md bg-card p-6 text-center text-muted-foreground">
                Nenhum evento cadastrado ainda. Clique em &quot;Novo evento&quot;.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- ITENS ---------------- */}
      {aba === "itens" && (
        <div className="flex gap-2">
          <Button size="sm" variant={itensVista === "catalogo" ? "default" : "outline"} onClick={() => setItensVista("catalogo")}>
            Catálogo
          </Button>
          <Button size="sm" variant={itensVista === "defeitos" ? "default" : "outline"} onClick={() => setItensVista("defeitos")}>
            Defeitos{emDefeito > 0 ? ` (${emDefeito})` : ""}
          </Button>
        </div>
      )}

      {/* ---------------- DEFEITOS ---------------- */}
      {aba === "itens" && itensVista === "defeitos" && (
        <div className="border rounded-md bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-center">Qtd</TableHead>
                <TableHead>O que aconteceu</TableHead>
                <TableHead>Último solicitante</TableHead>
                <TableHead>Registrado</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {est.defeitos.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="font-medium">{itemById.get(d.item_id)?.nome ?? "—"}</TableCell>
                  <TableCell className="text-center">{d.quantidade}</TableCell>
                  <TableCell>
                    {d.descricao}
                    {d.obs_decisao && <div className="text-xs text-muted-foreground">Decisão: {d.obs_decisao}</div>}
                  </TableCell>
                  <TableCell>
                    {d.solicitante_nome ?? "—"}
                    {d.evento && <div className="text-xs text-muted-foreground">{d.evento}</div>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {format(parseISO(d.created_at), "dd/MM/yyyy", { locale: ptBR })}
                    <div className="text-xs text-muted-foreground">{users.find((u) => u.id === d.registrado_por)?.name ?? ""}</div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        d.status === "em_defeito"
                          ? "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30"
                          : d.status === "apto"
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                            : "bg-slate-500/15 text-slate-500 border-slate-500/30"
                      }
                    >
                      {d.status === "em_defeito" ? "Em defeito" : d.status === "apto" ? "Apto" : "Descartado"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {d.status === "em_defeito" && (
                      <Button size="sm" variant="outline" onClick={() => setDecidir(d)}>
                        Decidir
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {est.defeitos.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center h-24 text-muted-foreground">
                    Nenhum defeito registrado.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {aba === "itens" && itensVista === "catalogo" && (
        <div className="space-y-4">
          <Input
            placeholder="Buscar por nome, categoria ou local..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="max-w-sm"
          />
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant={filtroCat === "" ? "default" : "outline"} onClick={() => setFiltroCat("")}>
              Todas
            </Button>
            {categoriasEmUso.map((c) => (
              <Button key={c} size="sm" variant={filtroCat === c ? "default" : "outline"} onClick={() => setFiltroCat(c)}>
                {c}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setCatModal(true)}>
              Gerenciar categorias
            </Button>
            <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={mostrarArquivados} onChange={(e) => setMostrarArquivados(e.target.checked)} />
              Mostrar arquivados
            </label>
          </div>
          <div className="border rounded-md bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-center">Total</TableHead>
                  <TableHead className="text-center">Disponível hoje</TableHead>
                  <TableHead>Local</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {itensFiltrados.map((i) => {
                  const disp = disponivelHoje(i, est.alocacoes, est.saldos, est.defeitos);
                  const defI = est.defeitos.filter((d) => d.item_id === i.id && d.status === "em_defeito").reduce((t, d) => t + d.quantidade, 0);
                  const baixo = i.estoque_minimo > 0 && disp <= i.estoque_minimo;
                  return (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">
                        <button className="hover:underline text-left" onClick={() => setHistItem({ id: i.id, solic: null })}>
                          {i.nome}
                        </button>
                        {!i.ativo && <Badge variant="outline" className="ml-2">Arquivado</Badge>}
                        {defI > 0 && (
                          <Badge variant="outline" className="ml-2 bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30">
                            {defI} em defeito
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>{i.categoria}</TableCell>
                      <TableCell>{i.tipo === "duravel" ? "Durável" : "Consumível"}</TableCell>
                      <TableCell className="text-center">{i.quantidade_total}</TableCell>
                      <TableCell className={cn("text-center font-semibold", baixo && "text-amber-500")}>{disp}</TableCell>
                      <TableCell>{i.local_armazenamento ?? "—"}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="outline" onClick={() => setEventoModal({ open: true, itemId: i.id })}>
                            Reservar
                          </Button>
                          <Button size="icon" variant="ghost" title="Movimentar estoque" onClick={() => setMovItem(i)}>
                            <ArrowLeftRight className="w-4 h-4" />
                          </Button>
                          <Button size="icon" variant="ghost" title="Editar" onClick={() => setItemModal({ open: true, item: i })}>
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button size="sm" variant="outline" title="Ver o histórico completo do item" onClick={() => setHistItem({ id: i.id, solic: null })}>
                            Histórico
                          </Button>
                          <Button size="sm" variant="ghost" title="Registrar defeito" onClick={() => setDefItem(i)}>
                            Defeito
                          </Button>
                          {podeGerir && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title={i.ativo ? "Arquivar (mantém o histórico)" : "Desarquivar"}
                              onClick={() => acao(est.arquivarItem(i.id, i.ativo), i.ativo ? "Item arquivado." : "Item reativado.")}
                            >
                              {i.ativo ? "Arquivar" : "Reativar"}
                            </Button>
                          )}
                          {isAdminMaster && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Excluir definitivamente (só sem histórico)"
                              onClick={() =>
                                window.confirm(`Excluir "${i.nome}" definitivamente? Só funciona se não tiver histórico.`) &&
                                acao(est.excluirItemDefinitivo(i.id), "Item excluído.")
                              }
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {itensFiltrados.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center h-24 text-muted-foreground">
                      {est.loading ? "Carregando..." : "Nenhum item cadastrado."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ---------------- CONFIGURAÇÕES ---------------- */}
      {aba === "config" && podeConfigurar && (
        <ConfiguracoesEstoque
          users={users}
          userId={currentUser?.id}
          solicitantes={est.solicitantes}
          onSalvarSolicitante={est.salvarSolicitante}
          responsaveis={est.responsaveis}
          onAdd={est.adicionarResponsavel}
          onRemove={est.removerResponsavel}
          onCategorias={() => setCatModal(true)}
        />
      )}

      {/* ---------------- HISTÓRICO ---------------- */}
      {aba === "historico" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(["linha", "item", "evento"] as const).map((v) => (
              <Button key={v} size="sm" variant={histView === v ? "default" : "outline"} onClick={() => setHistView(v)}>
                {v === "linha" ? "Linha do tempo" : v === "item" ? "Por item" : "Por evento"}
              </Button>
            ))}
            <Input
              placeholder="Buscar item, solicitante, motivo..."
              value={histBusca}
              onChange={(e) => setHistBusca(e.target.value)}
              className="max-w-xs ml-auto"
            />
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={histTipo}
              onChange={(e) => setHistTipo(e.target.value)}
            >
              <option value="">Todos os tipos</option>
              <option value="devolucao">Devolução</option>
              {Object.entries(MOV_LABEL)
                .filter(([k]) => k !== "devolucao")
                .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {histView === "linha" && (
            <div className="rounded-md border bg-card p-5">
              <ol className="relative ml-2 space-y-5 border-l pl-5">
                {entradasFiltradas.map((e) => (
                  <LinhaHistorico key={e.id} e={e} users={users} itemNome={itemById.get(e.itemId)?.nome ?? "(item removido)"} />
                ))}
                {entradasFiltradas.length === 0 && <li className="text-sm text-muted-foreground">Sem movimentações registradas.</li>}
              </ol>
            </div>
          )}

          {histView === "item" && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {est.itens
                .filter((i) => movsFiltrados.some((m) => m.item_id === i.id))
                .map((i) => {
                  const lista = movsFiltrados.filter((m) => m.item_id === i.id);
                  const solics = Array.from(new Set(lista.map((m) => m.solicitante_nome).filter(Boolean))) as string[];
                  return (
                    <div key={i.id} className="rounded-lg border bg-card p-4 space-y-2">
                      <button className="text-left font-semibold hover:underline" onClick={() => setHistItem({ id: i.id, solic: null })}>
                        {i.nome}
                      </button>
                      <div className="text-xs text-muted-foreground">
                        {lista.length} registro(s) · último {format(parseISO(lista[0].created_at), "dd/MM/yyyy", { locale: ptBR })}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {solics.map((n) => (
                          <button
                            key={n}
                            onClick={() => setHistItem({ id: i.id, solic: n })}
                            className="rounded-full border px-2 py-0.5 text-xs hover:bg-muted"
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              {movsFiltrados.length === 0 && <p className="text-sm text-muted-foreground">Sem movimentações registradas.</p>}
            </div>
          )}

          {histView === "evento" && (
            <div className="space-y-3">
              {est.eventos
                .slice()
                .sort((a, b) => b.data_inicio.localeCompare(a.data_inicio))
                .map((ev) => {
                  const linhas = est.alocacoes.filter((a) => a.evento_id === ev.id);
                  if (!linhas.length) return null;
                  return (
                    <div key={ev.id} className="border rounded-md bg-card">
                      <div className="p-3 border-b">
                        <div className="font-semibold">{ev.nome}</div>
                        <div className="text-xs text-muted-foreground">
                          {ev.data_inicio === ev.data_fim ? fmt(ev.data_inicio) : `${fmt(ev.data_inicio)} → ${fmt(ev.data_fim)}`}
                        </div>
                      </div>
                      <Table>
                        {cabecalhoAloc}
                        <TableBody>
                          {linhas.map((a) => (
                            <AlocacaoRow key={a.id} a={a} mostrarAcoes={false} />
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      <ItemFormModal
        open={itemModal.open}
        onOpenChange={(o) => setItemModal((s) => ({ ...s, open: o }))}
        item={itemModal.item}
        categorias={categorias}
        onGerenciarCategorias={() => setCatModal(true)}
        unidades={est.unidades}
        onSave={est.salvarItem}
      />
      <EventoFormModal
        open={eventoModal.open}
        onOpenChange={(o) => setEventoModal((x) => ({ ...x, open: o }))}
        itens={est.itens}
        alocacoes={est.alocacoes}
        solicitantes={est.solicitantes}
        defeitos={est.defeitos}
        saldos={est.saldos}
        evento={eventoModal.evento}
        itemInicial={eventoModal.itemId}
        onCriar={est.criarEvento}
        onAdicionar={est.adicionarLinhas}
      />
      <CategoriasModal
        open={catModal}
        onOpenChange={setCatModal}
        categorias={categorias}
        contagem={contagemCat}
        onAdd={est.adicionarCategoria}
        onRename={est.renomearCategoria}
        onDelete={est.excluirCategoria}
      />
      <DetalheAlocacao
        alocacao={est.alocacoes.find((x) => x.id === detalheId) ?? null}
        item={itemById.get(est.alocacoes.find((x) => x.id === detalheId)?.item_id ?? "")}
        evento={est.eventos.find((e) => e.id === est.alocacoes.find((x) => x.id === detalheId)?.evento_id)}
        outrasLinhas={est.alocacoes.filter((x) => {
          const atual = est.alocacoes.find((y) => y.id === detalheId);
          return !!atual?.evento_id && x.evento_id === atual.evento_id && x.id !== atual.id;
        })}
        itensById={itemById}
        movs={est.movs}
        devolucoes={est.devolucoes}
        saldo={est.saldos.get(detalheId ?? "") ?? 0}
        users={users}
        acoes={(() => {
          const atual = est.alocacoes.find((y) => y.id === detalheId);
          return atual ? <AcoesAlocacao a={atual} /> : null;
        })()}
        onClose={() => setDetalheId(null)}
        onSelect={setDetalheId}
      />
      <DevolucaoModal
        open={!!devolver}
        onOpenChange={(o) => !o && setDevolver(null)}
        titulo={devolver ? `${itemById.get(devolver.item_id)?.nome ?? "Item"} × ${devolver.quantidade} — ${devolver.evento}` : ""}
        saldo={devolver ? (est.saldos.get(devolver.id) ?? devolver.quantidade) : 0}
        codigosPendentes={devolver ? codigosPendentes(devolver.id) : []}
        onConfirm={(ok, def, ext, nota, porCodigo) => est.devolver(devolver!, ok, def, ext, nota, porCodigo)}
      />
      <RetiradaModal
        open={!!retirando}
        onOpenChange={(o) => !o && setRetirando(null)}
        titulo={retirando ? `${itemById.get(retirando.item_id)?.nome ?? "Item"} × ${retirando.quantidade} — ${retirando.evento}` : ""}
        quantidade={retirando?.quantidade ?? 0}
        disponiveis={retirando ? codigosLivres(retirando.item_id).map((u) => ({ id: u.id, codigo: u.codigo })) : []}
        onConfirm={(ids) => est.retirar(retirando!, ids)}
      />
      <EditarEventoModal evento={editandoEv} onClose={() => setEditandoEv(null)} onSave={est.editarEvento} />
      <EditarAlocacaoModal alocacao={editando} solicitantes={est.solicitantes} onClose={() => setEditando(null)} onSave={est.editarAlocacao} />
      <DefeitoModal
        open={!!defItem}
        onOpenChange={(o) => !o && setDefItem(null)}
        item={defItem}
        onSave={est.registrarDefeito}
        codigosLivres={defItem ? codigosLivres(defItem.id).map((u) => ({ id: u.id, codigo: u.codigo })) : []}
        onSaveCodigo={est.defeitoUnidade}
      />
      <DecidirDefeitoModal
        defeito={decidir}
        itemNome={itemById.get(decidir?.item_id ?? "")?.nome ?? ""}
        podeDescartar={podeGerir}
        onClose={() => setDecidir(null)}
        onDecidir={est.decidirDefeito}
      />
      <HistoricoItemModal
        item={histItem ? (itemById.get(histItem.id) ?? null) : null}
        movs={est.movs}
        devolucoes={est.devolucoes}
        alocacoes={est.alocacoes}
        defeitos={est.defeitos}
        saldos={est.saldos}
        unidades={est.unidades}
        alocUnidades={est.alocUnidades}
        users={users}
        filtroSolicitante={histItem?.solic}
        onClose={() => setHistItem(null)}
      />
      <MovimentoModal
        open={!!movItem}
        onOpenChange={(o) => !o && setMovItem(null)}
        item={movItem}
        onSave={est.movimentarEstoque}
      />
    </div>
  );
}
