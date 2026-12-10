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
import { DetalheAlocacao } from "@/components/estoque/detalhe";
import { CategoriasModal, DevolucaoModal, EventoFormModal, ItemFormModal, MovimentoModal } from "@/components/estoque/forms";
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
  agenda: { titulo: "Agenda", sub: "Eventos, datas, responsáveis e o que cada um levou." },
  itens: { titulo: "Itens", sub: "Catálogo de materiais, quantidades e categorias." },
  historico: { titulo: "Histórico", sub: "Tudo que entrou, saiu e voltou do estoque." },
  config: { titulo: "Configurações", sub: "Responsáveis do estoque, convites e categorias." },
};

function EstoqueConteudo() {
  const { users, currentUser, isAdminMaster, nivelEm } = useStore();
  const est = useEstoque(currentUser?.id);
  // Admin master e Gestores do Comercial configuram responsáveis e convites.
  const podeConfigurar = isAdminMaster || nivelEm("comercial") === "Gestor";
  // Todos os usuários podem excluir itens, eventos e reservas.
  const podeGerir = true;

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

  const itemById = useMemo(() => new Map(est.itens.map((i) => [i.id, i])), [est.itens]);
  const hoje = hojeISO();

  const comQuem = est.alocacoes.filter((a) => a.status === "retirado");
  const atrasadas = comQuem.filter(estaAtrasada);
  const proximas = est.alocacoes
    .filter((a) => a.status === "reservado" && a.data_fim >= hoje)
    .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio));
  const estoqueBaixo = est.itens.filter(
    (i) => i.ativo && i.estoque_minimo > 0 && disponivelHoje(i, est.alocacoes) <= i.estoque_minimo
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
            <Button size="sm" variant="outline" onClick={() => acao(est.mudarStatus(a, "retirado"), "Retirada registrada.")}>
              Retirar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => acao(est.mudarStatus(a, "cancelado"), "Reserva cancelada.")}>
              Cancelar
            </Button>
          </>
        )}
        {a.status === "retirado" && item?.tipo === "duravel" && (
          <Button size="sm" variant="outline" onClick={() => setDevolver(a)}>
            Devolver
          </Button>
        )}
        {podeGerir && (
          <Button
            size="icon"
            variant="ghost"
            title="Excluir"
            onClick={() => window.confirm("Excluir esta alocação?") && acao(est.excluirAlocacao(a.id), "Alocação excluída.")}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        )}
      </div>
    );
  }

  function AlocacaoRow({ a, mostrarAcoes = true }: { a: EstAlocacao; mostrarAcoes?: boolean }) {
    const item = itemById.get(a.item_id);
    const atrasada = estaAtrasada(a);
    return (
      <TableRow
        onClick={() => setDetalheId(a.id)}
        className={`cursor-pointer hover:bg-muted/50 ${atrasada ? "bg-red-50/60 dark:bg-red-500/5" : ""}`}
      >
        <TableCell className="font-medium">
          {item?.nome ?? "—"} <span className="text-muted-foreground">× {a.quantidade}</span>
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
        <TableHead>Responsável</TableHead>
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { l: "Itens cadastrados", v: est.itens.filter((i) => i.ativo).length, c: "" },
              { l: "Com alguém agora", v: comQuem.length, c: "" },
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
                    {i.nome}: {disponivelHoje(i, est.alocacoes)} disponível (mínimo {i.estoque_minimo})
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
                        {podeGerir && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Excluir evento"
                            onClick={() =>
                              window.confirm(`Excluir o evento "${ev.nome}" e todas as reservas dele?`) &&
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
                  const disp = disponivelHoje(i, est.alocacoes);
                  const baixo = i.estoque_minimo > 0 && disp <= i.estoque_minimo;
                  return (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">{i.nome}</TableCell>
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
                          {podeGerir && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Excluir"
                              onClick={() =>
                                window.confirm(`Excluir "${i.nome}" e todo o histórico dele?`) &&
                                acao(est.excluirItem(i.id), "Item excluído.")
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
          responsaveis={est.responsaveis}
          onAdd={est.adicionarResponsavel}
          onRemove={est.removerResponsavel}
          onCategorias={() => setCatModal(true)}
        />
      )}

      {/* ---------------- HISTÓRICO ---------------- */}
      {aba === "historico" && (
        <div className="border rounded-md bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Movimento</TableHead>
                <TableHead className="text-center">Qtd</TableHead>
                <TableHead>Motivo</TableHead>
                <TableHead>Quem</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {est.movs.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap">
                    {format(parseISO(m.created_at), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                  </TableCell>
                  <TableCell>{itemById.get(m.item_id)?.nome ?? "(item removido)"}</TableCell>
                  <TableCell>{MOV_LABEL[m.tipo]}</TableCell>
                  <TableCell className="text-center">{m.quantidade}</TableCell>
                  <TableCell>{m.motivo ?? "—"}</TableCell>
                  <TableCell>{users.find((u) => u.id === m.user_id)?.name ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Apagar este registro do histórico"
                      onClick={() =>
                        window.confirm("Apagar este registro do histórico? A quantidade em estoque não muda.") &&
                        acao(est.excluirMovimentacao(m.id), "Registro apagado.")
                      }
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {est.movs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center h-24 text-muted-foreground">
                    Sem movimentações registradas.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <ItemFormModal
        open={itemModal.open}
        onOpenChange={(o) => setItemModal((s) => ({ ...s, open: o }))}
        item={itemModal.item}
        categorias={categorias}
        onGerenciarCategorias={() => setCatModal(true)}
        onSave={est.salvarItem}
      />
      <EventoFormModal
        open={eventoModal.open}
        onOpenChange={(o) => setEventoModal((x) => ({ ...x, open: o }))}
        itens={est.itens}
        alocacoes={est.alocacoes}
        users={users}
        responsaveis={est.responsaveis}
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
        onConfirm={(problema, nota) => est.mudarStatus(devolver!, problema ? "problema" : "devolvido", nota || undefined)}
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
