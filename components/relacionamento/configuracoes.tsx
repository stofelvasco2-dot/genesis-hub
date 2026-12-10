"use client";

import { useState } from "react";
import { Check, Eye, EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GRUPOS, GrupoOpcao, RelOpcao } from "@/lib/relacionamento";

type Acoes = {
  adicionarOpcao: (g: GrupoOpcao, v: string) => Promise<string | null>;
  renomearOpcao: (o: RelOpcao, v: string) => Promise<string | null>;
  alternarOpcao: (o: RelOpcao) => Promise<string | null>;
  excluirOpcao: (o: RelOpcao) => Promise<string | null>;
};

function Grupo({ id, titulo, ajuda, opcoes, acoes }: { id: GrupoOpcao; titulo: string; ajuda: string; opcoes: RelOpcao[]; acoes: Acoes }) {
  const [novo, setNovo] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [aberto, setAberto] = useState(false);
  const lista = opcoes.filter((o) => o.grupo === id);
  const mostrar = aberto ? lista : lista.slice(0, 8);
  const rodar = async (p: Promise<string | null>, ok?: string) => {
    const e = await p;
    if (e) toast.error(e);
    else if (ok) toast.success(ok);
    return !e;
  };

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="font-semibold">{titulo}</div>
      <div className="mb-3 text-xs text-muted-foreground">{ajuda} · {lista.length} opção(ões)</div>
      <form
        className="mb-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await rodar(acoes.adicionarOpcao(id, novo), "Opção adicionada.")) setNovo("");
        }}
      >
        <input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Nova opção…" className="h-9 flex-1 rounded-md border bg-background px-2 text-sm" />
        <Button type="submit" size="sm">
          <Plus className="mr-1 h-4 w-4" /> Adicionar
        </Button>
      </form>
      <ul className="divide-y rounded-md border">
        {mostrar.map((o) => (
          <li key={o.id} className="flex items-center gap-2 px-2.5 py-1.5 text-sm">
            {editId === o.id ? (
              <>
                <input value={texto} onChange={(e) => setTexto(e.target.value)} className="h-8 flex-1 rounded border bg-background px-2 text-sm" autoFocus />
                <Button size="icon" variant="ghost" onClick={async () => { if (await rodar(acoes.renomearOpcao(o, texto), "Renomeada.")) setEditId(null); }}>
                  <Check className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => setEditId(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <>
                <span className={"flex-1 " + (o.ativo ? "" : "text-muted-foreground line-through")}>{o.valor}</span>
                <Button size="icon" variant="ghost" title="Renomear (atualiza também as reativações já cadastradas)" onClick={() => { setEditId(o.id); setTexto(o.valor); }}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" title={o.ativo ? "Ocultar do menu" : "Mostrar no menu"} onClick={() => rodar(acoes.alternarOpcao(o))}>
                  {o.ativo ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </Button>
                <Button size="icon" variant="ghost" title="Excluir" onClick={() => { if (window.confirm(`Excluir a opção "${o.valor}"?`)) rodar(acoes.excluirOpcao(o), "Excluída."); }}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </>
            )}
          </li>
        ))}
        {lista.length === 0 && <li className="p-3 text-center text-sm text-muted-foreground">Nenhuma opção.</li>}
      </ul>
      {lista.length > 8 && (
        <button className="mt-2 text-xs font-medium text-blue-600" onClick={() => setAberto((a) => !a)}>
          {aberto ? "Mostrar menos" : `Ver todas (${lista.length})`}
        </button>
      )}
    </div>
  );
}

export function ConfiguracoesRelacionamento({ opcoes, acoes }: { opcoes: RelOpcao[]; acoes: Acoes }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Estes são os menus de opções do cadastro. Nomes novos digitados em Consultor, Colaboradora ou Script entram aqui sozinhos. Opções já usadas não podem ser excluídas, apenas ocultadas.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {GRUPOS.map((g) => (
          <Grupo key={g.id} {...g} opcoes={opcoes} acoes={acoes} />
        ))}
      </div>
    </div>
  );
}
