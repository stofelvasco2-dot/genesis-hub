"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { User } from "@/lib/types";
import {
  CATEGORIAS_ESTOQUE,
  EstItem,
  TipoItem,
  hojeISO,
  quantidadeComprometida,
  EstAlocacao,
  EstEvento,
  LinhaEvento,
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
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item?: EstItem | null;
  categorias: string[];
  onSave: (dados: Partial<EstItem> & { nome: string }, id?: string) => Promise<string | null>;
}) {
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState(CATEGORIAS_ESTOQUE[0]);
  const [tipo, setTipo] = useState<TipoItem>("duravel");
  const [qtd, setQtd] = useState("0");
  const [min, setMin] = useState("0");
  const [local, setLocal] = useState("");
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNome(item?.nome ?? "");
    setCategoria(item?.categoria ?? CATEGORIAS_ESTOQUE[0]);
    setTipo(item?.tipo ?? "duravel");
    setQtd(String(item?.quantidade_total ?? 0));
    setMin(String(item?.estoque_minimo ?? 0));
    setLocal(item?.local_armazenamento ?? "");
    setDesc(item?.descricao ?? "");
  }, [open, item]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return toast.error("Informe o nome do item.");
    if (!categoria.trim()) return toast.error("Informe a categoria.");
    setSaving(true);
    const err = await onSave(
      {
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
              <Label>Categoria</Label>
              <Input
                list="est-categorias"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                placeholder="Escolha ou digite uma nova"
              />
              <datalist id="est-categorias">
                {categorias.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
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

type LinhaForm = { key: number; item_id: string; quantidade: string; responsavel: string };

export function EventoFormModal({
  open,
  onOpenChange,
  itens,
  alocacoes,
  users,
  evento,
  itemInicial,
  onCriar,
  onAdicionar,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  itens: EstItem[];
  alocacoes: EstAlocacao[];
  users: User[];
  /** Se informado, apenas adiciona linhas a esse evento. */
  evento?: EstEvento | null;
  itemInicial?: string;
  onCriar: (
    ev: { nome: string; local_evento: string | null; data_inicio: string; data_fim: string; observacoes: string | null },
    linhas: LinhaEvento[]
  ) => Promise<string | null>;
  onAdicionar: (ev: EstEvento, linhas: LinhaEvento[]) => Promise<string | null>;
}) {
  const novaLinha = (item_id = ""): LinhaForm => ({ key: Date.now() + Math.random(), item_id, quantidade: "1", responsavel: "" });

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

  function livreDoItem(itemId: string) {
    const item = itens.find((i) => i.id === itemId);
    if (!item || !ini || !fim || fim < ini) return null;
    return item.quantidade_total - quantidadeComprometida(item, alocacoes, ini, fim);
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
      if (q <= 0) return toast.error("Quantidade inválida em um dos itens.");
      const nomeResp = l.responsavel.trim();
      if (!nomeResp) return toast.error("Informe o responsável de cada item.");
      // Se o nome bate com alguém do hub, vincula; senão fica só o nome digitado.
      const doHub = users.find((u) => u.name.trim().toLowerCase() === nomeResp.toLowerCase());
      out.push({
        item_id: l.item_id,
        quantidade: q,
        responsavel_id: doHub?.id ?? null,
        responsavel_nome: doHub?.name ?? nomeResp,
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
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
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

          <datalist id="est-responsaveis">
            {users
              .filter((u) => u.active !== false)
              .map((u) => (
                <option key={u.id} value={u.name} />
              ))}
          </datalist>
          <div className="space-y-2">
            <Label>Materiais do evento (responsável + item + quantidade)</Label>
            {linhas.map((l) => {
              const livre = l.item_id ? livreDoItem(l.item_id) : null;
              return (
                <div key={l.key} className="space-y-1">
                  <div className="grid grid-cols-[1fr_1fr_80px_auto] gap-2">
                    <Input
                      list="est-responsaveis"
                      value={l.responsavel}
                      onChange={(e) => setLinha(l.key, { responsavel: e.target.value })}
                      placeholder="Responsável (digite o nome)"
                    />
                    <select className={selectCls} value={l.item_id} onChange={(e) => setLinha(l.key, { item_id: e.target.value })}>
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
                      value={l.quantidade}
                      onChange={(e) => setLinha(l.key, { quantidade: e.target.value })}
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
  onSave: (item: EstItem, tipo: "entrada" | "perda" | "ajuste", qtd: number, motivo: string) => Promise<string | null>;
}) {
  const [tipo, setTipo] = useState<"entrada" | "perda" | "ajuste">("entrada");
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
                <option value="perda">Perda / dano</option>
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
