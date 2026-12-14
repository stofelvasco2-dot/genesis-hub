"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

import {
  CATEGORIAS_ESTOQUE,
  EstItem,
  TipoItem,
  hojeISO,
  quantidadeComprometida,
  EstAlocacao,
  EstEvento,
  EstDefeito,
  EstUnidade,
  ModoCodigo,
  EstSolicitante,
  LinhaEvento,
  defeitoAtivo,
} from "@/lib/estoque";
import { Plus, Trash2 } from "lucide-react";

const selectCls =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/* ---------------- Item ---------------- */

export function ItemFormModal({
  open,
  onOpenChange,
  item,
  categorias,
  onGerenciarCategorias,
  onSave,
  unidades = [],
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item?: EstItem | null;
  /** Códigos já cadastrados (todos os itens); usa só os deste item. */
  unidades?: EstUnidade[];
  categorias: string[];
  onGerenciarCategorias: () => void;
  onSave: (dados: Partial<EstItem> & { nome: string; codigos?: string[] }, id?: string) => Promise<string | null>;
}) {
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState("");
  const [tipo, setTipo] = useState<TipoItem>("duravel");
  const [qtd, setQtd] = useState("0");
  const [min, setMin] = useState("0");
  const [local, setLocal] = useState("");
  const [desc, setDesc] = useState("");
  const [modo, setModo] = useState<ModoCodigo>("nenhum");
  const [codUnico, setCodUnico] = useState("");
  const [codLista, setCodLista] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setModo(item?.modo_codigo ?? "nenhum");
    setCodUnico(item?.codigo_unico ?? "");
    setCodLista(
      item ? unidades.filter((u) => u.item_id === item.id && !u.baixada).map((u) => u.codigo).join("\n") : ""
    );
    setNome(item?.nome ?? "");
    setCategoria(item?.categoria ?? categorias[0] ?? "Outros");
    setTipo(item?.tipo ?? "duravel");
    setQtd(String(item?.quantidade_total ?? 0));
    setMin(String(item?.estoque_minimo ?? 0));
    setLocal(item?.local_armazenamento ?? "");
    setDesc(item?.descricao ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item]);

  const codigosLista = Array.from(
    new Set(
      codLista
        .split(/[\n,;]+/)
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const qtdNum = Math.max(parseInt(qtd) || 0, 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return toast.error("Informe o nome do item.");
    if (!categoria.trim()) return toast.error("Informe a categoria.");
    const modoFinal: ModoCodigo = tipo === "consumivel" ? "nenhum" : modo;
    if (modoFinal === "unico" && !codUnico.trim()) return toast.error("Informe o código que está na etiqueta.");
    if (modoFinal === "individual") {
      if (codigosLista.length === 0) return toast.error("Digite os códigos das unidades (um por linha).");
      if (codigosLista.length > qtdNum)
        return toast.error(`Você digitou ${codigosLista.length} códigos, mas a quantidade é ${qtdNum}.`);
    }
    setSaving(true);
    const err = await onSave(
      {
        modo_codigo: modoFinal,
        codigo_unico: modoFinal === "unico" ? codUnico.trim().toUpperCase() : null,
        codigos: modoFinal === "individual" ? codigosLista : [],
        nome: nome.trim(),
        categoria: categoria.trim(),
        tipo,
        quantidade_total: Math.max(parseInt(qtd) || 0, 0),
        estoque_minimo: Math.max(parseInt(min) || 0, 0),
        local_armazenamento: local.trim() || null,
        descricao: desc.trim() || null,
      },
      item?.id
    );
    setSaving(false);
    if (err) return toast.error(err);
    toast.success(item ? "Item atualizado." : "Item cadastrado.");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? "Editar item" : "Novo item"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Tenda 3x3 azul" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Categoria</Label>
                <button type="button" className="text-xs text-primary hover:underline" onClick={onGerenciarCategorias}>
                  Gerenciar
                </button>
              </div>
              <select className={selectCls} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                {categorias.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <select className={selectCls} value={tipo} onChange={(e) => setTipo(e.target.value as TipoItem)}>
                <option value="duravel">Durável (volta do evento)</option>
                <option value="consumivel">Consumível (acaba)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Quantidade total</Label>
              <Input type="number" min={0} value={qtd} onChange={(e) => setQtd(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Estoque mínimo (alerta)</Label>
              <Input type="number" min={0} value={min} onChange={(e) => setMin(e.target.value)} />
            </div>
          </div>
          {tipo === "duravel" && (
            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <div className="space-y-1.5">
                <Label>Código na etiqueta</Label>
                <select className={selectCls} value={modo} onChange={(e) => setModo(e.target.value as ModoCodigo)}>
                  <option value="nenhum">Não tem código</option>
                  <option value="unico">Sim, o mesmo código em todas as unidades</option>
                  <option value="individual">Sim, cada unidade tem o seu código</option>
                </select>
              </div>
              {modo === "unico" && (
                <Input value={codUnico} onChange={(e) => setCodUnico(e.target.value)} placeholder="Código que está na etiqueta" />
              )}
              {modo === "individual" && (
                <div className="space-y-1">
                  <Textarea
                    value={codLista}
                    onChange={(e) => setCodLista(e.target.value)}
                    rows={4}
                    placeholder={"Um código por linha\nEx.:\nTD-001\nTD-002"}
                  />
                  <p className={`text-[11px] ${codigosLista.length > qtdNum ? "text-red-500" : "text-muted-foreground"}`}>
                    {codigosLista.length} de {qtdNum} un. com código. Unidades sem código continuam valendo (controle só por quantidade).
                  </p>
                </div>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Local de armazenamento</Label>
            <Input value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Ex.: Sala de eventos, prateleira 2" />
          </div>
          <div className="space-y-1.5">
            <Label>Descrição</Label>
            <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Evento (com várias linhas) ---------------- */

type LinhaForm = { key: number; item_id: string; quantidade: string; responsavel: string; setor: string; telefone: string; devolver_ate: string };

export function EventoFormModal({
  open,
  onOpenChange,
  itens,
  alocacoes,
  solicitantes,
  defeitos,
  saldos,
  evento,
  itemInicial,
  onCriar,
  onAdicionar,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  itens: EstItem[];
  alocacoes: EstAlocacao[];
  solicitantes: EstSolicitante[];
  defeitos: EstDefeito[];
  saldos: Map<string, number>;
  /** Se informado, apenas adiciona linhas a esse evento. */
  evento?: EstEvento | null;
  itemInicial?: string;
  onCriar: (
    ev: { nome: string; local_evento: string | null; data_inicio: string; data_fim: string; observacoes: string | null },
    linhas: LinhaEvento[]
  ) => Promise<string | null>;
  onAdicionar: (ev: EstEvento, linhas: LinhaEvento[]) => Promise<string | null>;
}) {
  const novaLinha = (item_id = ""): LinhaForm => ({ key: Date.now() + Math.random(), item_id, quantidade: "1", responsavel: "", setor: "", telefone: "", devolver_ate: "" });

  const [nome, setNome] = useState("");
  const [localEv, setLocalEv] = useState("");
  const [ini, setIni] = useState(hojeISO());
  const [fim, setFim] = useState(hojeISO());
  const [obs, setObs] = useState("");
  const [linhas, setLinhas] = useState<LinhaForm[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNome(evento?.nome ?? "");
    setLocalEv(evento?.local_evento ?? "");
    setIni(evento?.data_inicio ?? hojeISO());
    setFim(evento?.data_fim ?? hojeISO());
    setObs(evento?.observacoes ?? "");
    setLinhas([novaLinha(itemInicial || "")]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, evento, itemInicial]);

  const setLinha = (key: number, patch: Partial<LinhaForm>) =>
    setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  /** Teto do que ainda dá para pedir nesta linha: disponível no período menos o que as outras linhas do mesmo item já pedem. */
  function livreDoItem(itemId: string, linha?: LinhaForm) {
    const item = itens.find((i) => i.id === itemId);
    if (!item || !ini || !fim || fim < ini) return null;
    const prazo = linha?.devolver_ate || fim;
    const fimItem = prazo > fim ? prazo : fim;
    const base =
      item.quantidade_total - defeitoAtivo(item.id, defeitos) - quantidadeComprometida(item, alocacoes, ini, fimItem, undefined, saldos);
    const outras = linhas
      .filter((x) => x.key !== linha?.key && x.item_id === itemId)
      .reduce((t, x) => t + (parseInt(x.quantidade) || 0), 0);
    return base - outras;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!evento && !nome.trim()) return toast.error("Informe o nome do evento.");
    if (fim < ini) return toast.error("A data final não pode ser antes da inicial.");
    const validas = linhas.filter((l) => l.item_id);
    if (validas.length === 0) return toast.error("Adicione pelo menos um item.");
    const out: LinhaEvento[] = [];
    for (const l of validas) {
      const q = parseInt(l.quantidade) || 0;
      if (q <= 0) return toast.error("Quantidade inválida em um dos itens (ou item sem estoque disponível no período).");
      const teto = livreDoItem(l.item_id, l);
      if (teto !== null && q > Math.max(teto, 0)) return toast.error(`Só ${Math.max(teto, 0)} un. disponíveis para um dos itens.`);
      const nomeResp = l.responsavel.trim();
      if (!nomeResp) return toast.error("Informe o solicitante de cada item.");
      const devolverAte = l.devolver_ate || fim;
      if (devolverAte < ini) return toast.error("A data de devolução não pode ser antes do início do evento.");
      out.push({
        item_id: l.item_id,
        devolver_ate: devolverAte,
        quantidade: q,
        solicitante_nome: nomeResp,
        setor: l.setor.trim() || null,
        telefone: l.telefone.trim() || null,
      });
    }
    setSaving(true);
    const err = evento
      ? await onAdicionar(evento, out)
      : await onCriar(
          { nome: nome.trim(), local_evento: localEv.trim() || null, data_inicio: ini, data_fim: fim, observacoes: obs.trim() || null },
          out
        );
    setSaving(false);
    if (err) return toast.error(err);
    toast.success(evento ? "Itens adicionados ao evento." : "Evento cadastrado.");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{evento ? `Adicionar itens — ${evento.nome}` : "Novo evento"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {!evento && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Nome do evento</Label>
                  <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Feira do Produtor" />
                </div>
                <div className="space-y-1.5">
                  <Label>Local</Label>
                  <Input value={localEv} onChange={(e) => setLocalEv(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Início</Label>
                  <Input type="date" value={ini} onChange={(e) => setIni(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Fim</Label>
                  <Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
                </div>
              </div>
            </>
          )}

          <datalist id="est-solicitantes">
            {solicitantes.map((s) => (
              <option key={s.id} value={s.nome} label={s.setor ?? undefined} />
            ))}
          </datalist>
          <div className="space-y-2">
            <Label>Materiais do evento: solicitante, item, quantidade e devolver até</Label>
            {linhas.map((l) => {
              const livre = l.item_id ? livreDoItem(l.item_id, l) : null;
              return (
                <div key={l.key} className="space-y-1">
                  <div className="grid grid-cols-[1fr_1fr_72px_140px_auto] gap-2">
                    <Input
                      list="est-solicitantes"
                      value={l.responsavel}
                      onChange={(e) => setLinha(l.key, { responsavel: e.target.value })}
                      placeholder="Solicitante (busque ou digite o nome)"
                    />
                    <select
                      className={selectCls}
                      value={l.item_id}
                      onChange={(e) => {
                        const teto = livreDoItem(e.target.value, { ...l, item_id: e.target.value });
                        const atual = parseInt(l.quantidade) || 1;
                        setLinha(l.key, {
                          item_id: e.target.value,
                          quantidade: String(teto !== null && atual > Math.max(teto, 0) ? Math.max(teto, 0) : atual),
                        });
                      }}
                    >
                      <option value="">Item...</option>
                      {itens
                        .filter((i) => i.ativo)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.nome}
                          </option>
                        ))}
                    </select>
                    <Input
                      type="number"
                      min={1}
                      max={livre !== null ? Math.max(livre, 0) : undefined}
                      value={l.quantidade}
                      onChange={(e) => {
                        const teto = livre !== null ? Math.max(livre, 0) : Infinity;
                        const v = e.target.value;
                        if (v !== "" && (parseInt(v) || 0) > teto) {
                          toast.error(`Só ${teto} un. disponíveis nesse período.`);
                          setLinha(l.key, { quantidade: String(teto) });
                        } else setLinha(l.key, { quantidade: v });
                      }}
                    />
                    <Input
                      type="date"
                      title="Devolver até"
                      value={l.devolver_ate || fim}
                      min={ini}
                      onChange={(e) => setLinha(l.key, { devolver_ate: e.target.value })}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={linhas.length === 1}
                      onClick={() => setLinhas((ls) => ls.filter((x) => x.key !== l.key))}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                  {l.responsavel.trim() &&
                    (() => {
                      const norm = (t: string) =>
                        t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
                      const existe = solicitantes.some((s) => norm(s.nome) === norm(l.responsavel));
                      return existe ? null : (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-blue-600 dark:text-blue-400">
                          Novo solicitante &quot;{l.responsavel.trim()}&quot; será cadastrado:
                          <Input
                            className="h-7 max-w-44 text-xs"
                            placeholder="Setor"
                            value={l.setor}
                            onChange={(e) => setLinha(l.key, { setor: e.target.value })}
                          />
                          <Input
                            className="h-7 max-w-44 text-xs"
                            placeholder="Telefone / WhatsApp"
                            value={l.telefone}
                            onChange={(e) => setLinha(l.key, { telefone: e.target.value })}
                          />
                        </div>
                      );
                    })()}
                  {livre !== null && (
                    <p className={`text-xs ${(parseInt(l.quantidade) || 0) > livre ? "text-red-500 font-semibold" : "text-muted-foreground"}`}>
                      Disponível no período: {Math.max(livre, 0)} un.
                    </p>
                  )}
                </div>
              );
            })}
            <Button type="button" size="sm" variant="outline" onClick={() => setLinhas((ls) => [...ls, novaLinha()])}>
              <Plus className="w-4 h-4 mr-1" /> Adicionar outro item
            </Button>
          </div>

          {!evento && (
            <div className="space-y-1.5">
              <Label>Observações</Label>
              <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : evento ? "Adicionar" : "Cadastrar evento"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Movimentação manual ---------------- */

export function MovimentoModal({
  open,
  onOpenChange,
  item,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item: EstItem | null;
  onSave: (item: EstItem, tipo: "entrada" | "perda" | "ajuste" | "encontrado", qtd: number, motivo: string) => Promise<string | null>;
}) {
  const [tipo, setTipo] = useState<"entrada" | "perda" | "ajuste" | "encontrado">("entrada");
  const [qtd, setQtd] = useState("1");
  const [motivo, setMotivo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTipo("entrada");
      setQtd("1");
      setMotivo("");
    }
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    const q = parseInt(qtd);
    if (!q || (tipo !== "ajuste" && q <= 0)) return toast.error("Quantidade inválida.");
    setSaving(true);
    const err = await onSave(item, tipo, q, motivo.trim());
    setSaving(false);
    if (err) return toast.error(err);
    toast.success("Movimentação registrada.");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Movimentar estoque — {item?.nome}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <select className={selectCls} value={tipo} onChange={(e) => setTipo(e.target.value as any)}>
                <option value="entrada">Entrada (compra/reposição)</option>
                <option value="perda">Perda / extravio</option>
                <option value="encontrado">Encontrado (volta ao estoque)</option>
                <option value="ajuste">Ajuste (+/−)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Quantidade</Label>
              <Input type="number" value={qtd} onChange={(e) => setQtd(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: Compra de 50 canetas" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              Registrar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Gerenciar categorias ---------------- */

export function CategoriasModal({
  open,
  onOpenChange,
  categorias,
  contagem,
  onAdd,
  onRename,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  categorias: string[];
  contagem: Record<string, number>;
  onAdd: (nome: string) => Promise<string | null>;
  onRename: (antigo: string, novo: string) => Promise<string | null>;
  onDelete: (nome: string) => Promise<string | null>;
}) {
  const [novo, setNovo] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const [valor, setValor] = useState("");

  async function run(p: Promise<string | null>, ok: string) {
    const err = await p;
    if (err) toast.error(err);
    else toast.success(ok);
    return !err;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Categorias</DialogTitle>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(onAdd(novo), "Categoria criada.")) setNovo("");
          }}
        >
          <Input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Nova categoria (ex.: Balões)" />
          <Button type="submit">
            <Plus className="w-4 h-4 mr-1" /> Criar
          </Button>
        </form>
        <ul className="divide-y rounded-md border">
          {categorias.map((c) => (
            <li key={c} className="flex items-center gap-2 p-2 text-sm">
              {editando === c ? (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await run(onRename(c, valor), "Categoria renomeada.")) setEditando(null);
                  }}
                >
                  <Input autoFocus value={valor} onChange={(e) => setValor(e.target.value)} className="h-8" />
                  <Button type="submit" size="sm">
                    Salvar
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditando(null)}>
                    Cancelar
                  </Button>
                </form>
              ) : (
                <>
                  <span className="flex-1">{c}</span>
                  <span className="text-xs text-muted-foreground">{contagem[c] ?? 0} item(ns)</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditando(c);
                      setValor(c);
                    }}
                  >
                    Renomear
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Excluir"
                    onClick={() => window.confirm(`Excluir a categoria "${c}"?`) && run(onDelete(c), "Categoria excluída.")}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Devolução em etapas ---------------- */

type ResultadoCodigo = "ok" | "defeito" | "extraviado" | "pendente";

export function DevolucaoModal({
  open,
  onOpenChange,
  titulo,
  saldo,
  codigosPendentes = [],
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  titulo: string;
  /** Quanto ainda falta devolver. */
  saldo: number;
  /** Códigos desta retirada que ainda não voltaram. */
  codigosPendentes?: { id: string; codigo: string }[];
  onConfirm: (
    devolvida: number,
    defeito: number,
    extraviada: number,
    obs: string,
    porCodigo?: { unidade: string; resultado: "ok" | "defeito" | "extraviado" }[]
  ) => Promise<string | null>;
}) {
  const [ok, setOk] = useState("0");
  const [defeito, setDefeito] = useState("0");
  const [extraviada, setExtraviada] = useState("0");
  const [nota, setNota] = useState("");
  const [saving, setSaving] = useState(false);
  const [porCod, setPorCod] = useState<Record<string, ResultadoCodigo>>({});

  // unidades da retirada que não têm código (o resto do saldo)
  const semCodigo = Math.max(saldo - codigosPendentes.length, 0);

  useEffect(() => {
    if (open) {
      setOk(String(semCodigo));
      setDefeito("0");
      setExtraviada("0");
      setNota("");
      setPorCod(Object.fromEntries(codigosPendentes.map((c) => [c.id, "ok" as ResultadoCodigo])));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const n = (s: string) => Math.max(parseInt(s) || 0, 0);
  const contaCod = (r: ResultadoCodigo) => codigosPendentes.filter((c) => (porCod[c.id] ?? "pendente") === r).length;
  const totalOk = n(ok) + contaCod("ok");
  const totalDef = n(defeito) + contaCod("defeito");
  const totalExt = n(extraviada) + contaCod("extraviado");
  const total = totalOk + totalDef + totalExt;
  const restara = saldo - total;
  const problema = totalDef + totalExt > 0;

  async function confirmar() {
    if (total <= 0) return toast.error("Informe pelo menos uma unidade.");
    if (total > saldo) return toast.error(`Faltam só ${saldo} un. para devolver.`);
    if (problema && !nota.trim()) return toast.error("Descreva o que aconteceu com as unidades com defeito ou extraviadas.");
    setSaving(true);
    if (n(ok) + n(defeito) + n(extraviada) > semCodigo)
      return toast.error(`Sem código, só ${semCodigo} un. podem ser informadas por quantidade.`);
    const lista = codigosPendentes
      .filter((c) => (porCod[c.id] ?? "pendente") !== "pendente")
      .map((c) => ({ unidade: c.id, resultado: porCod[c.id] as "ok" | "defeito" | "extraviado" }));
    const err = await onConfirm(totalOk, totalDef, totalExt, nota.trim(), lista);
    setSaving(false);
    if (err) return toast.error(err);
    toast.success(restara > 0 ? `Devolução parcial registrada (faltam ${restara}).` : "Devolução registrada.");
    onOpenChange(false);
  }

  const campo = (label: string, v: string, set: (s: string) => void, hint?: string) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input type="number" min={0} max={saldo} value={v} onChange={(e) => set(e.target.value)} />
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar devolução</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {titulo} — faltam <strong>{saldo}</strong> un. para voltar.
        </p>
        {codigosPendentes.length > 0 && (
          <div className="space-y-1.5">
            <Label>O que aconteceu com cada código?</Label>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
              {codigosPendentes.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm">{c.codigo}</span>
                  <select
                    className={selectCls + " !w-44"}
                    value={porCod[c.id] ?? "pendente"}
                    onChange={(e) => setPorCod((s) => ({ ...s, [c.id]: e.target.value as ResultadoCodigo }))}
                  >
                    <option value="ok">Voltou OK</option>
                    <option value="defeito">Com defeito</option>
                    <option value="extraviado">Extraviado</option>
                    <option value="pendente">Ainda não voltou</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}
        {semCodigo > 0 && (
          <>
            {codigosPendentes.length > 0 && <p className="text-xs text-muted-foreground">Outras {semCodigo} un. sem código:</p>}
            <div className="grid grid-cols-3 gap-3">
              {campo("Voltaram OK", ok, setOk)}
              {campo("Com defeito", defeito, setDefeito, "Ficam em Defeitos")}
              {campo("Extraviadas", extraviada, setExtraviada, "Baixam do estoque")}
            </div>
          </>
        )}
        {restara > 0 && total > 0 && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Devolução parcial: {restara} un. continuam com o solicitante e a reserva segue aberta.
          </p>
        )}
        <div className="space-y-1.5">
          <Label>{problema ? "O que aconteceu? (obrigatório)" : "Observação (opcional)"}</Label>
          <Textarea
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            rows={3}
            placeholder={problema ? "Ex.: 2 balões estourados, tenda com a lona rasgada" : ""}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" disabled={saving || total <= 0} onClick={confirmar}>
            Confirmar devolução
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Retirada: marcar os códigos que saem ---------------- */

export function RetiradaModal({
  open,
  onOpenChange,
  titulo,
  quantidade,
  disponiveis,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  titulo: string;
  quantidade: number;
  /** Códigos que podem sair agora (no estoque, sem defeito). */
  disponiveis: { id: string; codigo: string }[];
  onConfirm: (unidades: string[]) => Promise<string | null>;
}) {
  const [sel, setSel] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const meta = Math.min(quantidade, disponiveis.length);

  useEffect(() => {
    if (open) setSel(disponiveis.slice(0, meta).map((d) => d.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function confirmar() {
    if (sel.length !== meta) return toast.error(`Marque ${meta} código(s) — o mesmo número de unidades que saem.`);
    setSaving(true);
    const err = await onConfirm(sel);
    setSaving(false);
    if (err) return toast.error(err);
    toast.success("Retirada registrada.");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar retirada</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {titulo} — marque os códigos das <strong>{quantidade}</strong> un. que estão saindo.
        </p>
        {disponiveis.length < quantidade && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            Só {disponiveis.length} códigos estão livres; as demais unidades saem sem código.
          </p>
        )}
        <div className="grid max-h-64 grid-cols-2 gap-1 overflow-y-auto rounded-md border p-2">
          {disponiveis.map((d) => (
            <label key={d.id} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={sel.includes(d.id)}
                onChange={(e) => setSel((s) => (e.target.checked ? [...s, d.id] : s.filter((x) => x !== d.id)))}
              />
              <span className="font-mono">{d.codigo}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {sel.length} de {meta} marcados
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" disabled={saving} onClick={confirmar}>
            Confirmar retirada
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Registrar defeito direto do catálogo ---------------- */

export function DefeitoModal({
  open,
  onOpenChange,
  item,
  onSave,
  codigosLivres = [],
  onSaveCodigo,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item: EstItem | null;
  onSave: (itemId: string, qtd: number, desc: string) => Promise<string | null>;
  /** Códigos deste item que estão no estoque (itens com código por unidade). */
  codigosLivres?: { id: string; codigo: string }[];
  onSaveCodigo?: (unidadeId: string, desc: string) => Promise<string | null>;
}) {
  const [qtd, setQtd] = useState("1");
  const [desc, setDesc] = useState("");
  const [codigo, setCodigo] = useState("");
  const [saving, setSaving] = useState(false);
  const porCodigo = item?.modo_codigo === "individual" && codigosLivres.length > 0 && !!onSaveCodigo;

  useEffect(() => {
    if (open) {
      setQtd("1");
      setDesc("");
      setCodigo("");
    }
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    const q = parseInt(qtd) || 0;
    if (!codigo && q <= 0) return toast.error("Quantidade inválida.");
    if (!desc.trim()) return toast.error("Descreva o defeito.");
    setSaving(true);
    const err = codigo && onSaveCodigo ? await onSaveCodigo(codigo, desc.trim()) : await onSave(item.id, q, desc.trim());
    setSaving(false);
    if (err) return toast.error(err);
    toast.success("Defeito registrado.");
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar defeito — {item?.nome}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {porCodigo && (
            <div className="space-y-1.5">
              <Label>Qual código?</Label>
              <select className={selectCls} value={codigo} onChange={(e) => setCodigo(e.target.value)}>
                <option value="">Sem código / por quantidade</option>
                {codigosLivres.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.codigo}
                  </option>
                ))}
              </select>
            </div>
          )}
          {!codigo && (
            <div className="space-y-1.5">
              <Label>Quantas unidades</Label>
              <Input type="number" min={1} value={qtd} onChange={(e) => setQtd(e.target.value)} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label>O que aconteceu?</Label>
            <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              Registrar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Decidir defeito (apto / descartar) ---------------- */

export function DecidirDefeitoModal({
  defeito,
  itemNome,
  podeDescartar,
  onClose,
  onDecidir,
}: {
  defeito: EstDefeito | null;
  itemNome: string;
  podeDescartar: boolean;
  onClose: () => void;
  onDecidir: (id: string, decisao: "apto" | "descartado", obs: string) => Promise<string | null>;
}) {
  const [obs, setObs] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => setObs(""), [defeito?.id]);

  async function decidir(d: "apto" | "descartado") {
    if (!defeito) return;
    if (!obs.trim()) return toast.error("Escreva uma observação sobre a decisão.");
    setSaving(true);
    const err = await onDecidir(defeito.id, d, obs.trim());
    setSaving(false);
    if (err) return toast.error(err);
    toast.success(d === "apto" ? "Item marcado como apto." : "Item descartado e baixado do estoque.");
    onClose();
  }

  return (
    <Dialog open={!!defeito} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Defeito — {itemNome}</DialogTitle>
        </DialogHeader>
        {defeito && (
          <p className="text-sm text-muted-foreground">
            {defeito.quantidade} un. · {defeito.descricao}
            {defeito.solicitante_nome ? ` · último solicitante: ${defeito.solicitante_nome}` : ""}
          </p>
        )}
        <div className="space-y-1.5">
          <Label>Observação da decisão (obrigatória)</Label>
          <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={3} placeholder="Ex.: consertado, testado e funcionando" />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          {podeDescartar && (
            <Button type="button" variant="destructive" disabled={saving} onClick={() => decidir("descartado")}>
              Descartar (baixa)
            </Button>
          )}
          <Button type="button" disabled={saving} onClick={() => decidir("apto")}>
            Marcar apto
          </Button>
        </div>
        {!podeDescartar && (
          <p className="text-[11px] text-muted-foreground">Só Gestor ou Admin master pode descartar.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Editar reserva ---------------- */

export function EditarAlocacaoModal({
  alocacao,
  solicitantes,
  onClose,
  onSave,
}: {
  alocacao: EstAlocacao | null;
  solicitantes: EstSolicitante[];
  onClose: () => void;
  onSave: (id: string, dados: Record<string, unknown>) => Promise<string | null>;
}) {
  const [qtd, setQtd] = useState("1");
  const [prazo, setPrazo] = useState("");
  const [solic, setSolic] = useState("");
  const [obs, setObs] = useState("");
  const [saving, setSaving] = useState(false);
  const retirada = alocacao?.status === "retirado";

  useEffect(() => {
    if (!alocacao) return;
    setQtd(String(alocacao.quantidade));
    setPrazo(alocacao.devolver_ate ?? alocacao.data_fim);
    setSolic(alocacao.responsavel_nome ?? "");
    setObs(alocacao.observacoes ?? "");
  }, [alocacao]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!alocacao) return;
    setSaving(true);
    const dados: Record<string, unknown> = { devolver_ate: prazo, observacoes: obs };
    if (!retirada) {
      dados.quantidade = parseInt(qtd) || 0;
      dados.solicitante_nome = solic;
    }
    const err = await onSave(alocacao.id, dados);
    setSaving(false);
    if (err) return toast.error(err);
    toast.success("Reserva atualizada.");
    onClose();
  }

  return (
    <Dialog open={!!alocacao} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar reserva</DialogTitle>
        </DialogHeader>
        {retirada && (
          <p className="text-xs text-muted-foreground">Já foi retirada: só dá para mudar o prazo e as observações.</p>
        )}
        <form onSubmit={submit} className="space-y-4">
          {!retirada && (
            <div className="grid grid-cols-[1fr_90px] gap-3">
              <div className="space-y-1.5">
                <Label>Solicitante</Label>
                <Input list="est-solic-edit" value={solic} onChange={(e) => setSolic(e.target.value)} />
                <datalist id="est-solic-edit">
                  {solicitantes.map((s) => (
                    <option key={s.id} value={s.nome} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <Label>Qtd</Label>
                <Input type="number" min={1} value={qtd} onChange={(e) => setQtd(e.target.value)} />
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Devolver até</Label>
            <Input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Observações</Label>
            <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              Salvar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Editar evento ---------------- */

export function EditarEventoModal({
  evento,
  onClose,
  onSave,
}: {
  evento: EstEvento | null;
  onClose: () => void;
  onSave: (id: string, dados: Record<string, unknown>) => Promise<string | null>;
}) {
  const [nome, setNome] = useState("");
  const [localEv, setLocalEv] = useState("");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [obs, setObs] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!evento) return;
    setNome(evento.nome);
    setLocalEv(evento.local_evento ?? "");
    setIni(evento.data_inicio);
    setFim(evento.data_fim);
    setObs(evento.observacoes ?? "");
  }, [evento]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!evento) return;
    if (!nome.trim()) return toast.error("Informe o nome do evento.");
    if (fim < ini) return toast.error("A data final não pode ser antes da inicial.");
    setSaving(true);
    const err = await onSave(evento.id, { nome, local_evento: localEv, data_inicio: ini, data_fim: fim, observacoes: obs });
    setSaving(false);
    if (err) return toast.error(err);
    toast.success("Evento atualizado.");
    onClose();
  }

  return (
    <Dialog open={!!evento} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar evento</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Nome</Label>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Local</Label>
              <Input value={localEv} onChange={(e) => setLocalEv(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Início</Label>
              <Input type="date" value={ini} onChange={(e) => setIni(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Fim</Label>
              <Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            As datas só mudam se nenhum item do evento foi retirado ainda. O sistema confere os conflitos de estoque.
          </p>
          <div className="space-y-1.5">
            <Label>Observações</Label>
            <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              Salvar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
