"use client";

import { useState } from "react";
import { Check, Copy, Link2, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EstResponsavel, EstSolicitante } from "@/lib/estoque";
import { supabase } from "@/lib/supabase";
import { User } from "@/lib/types";

const selectCls =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ConfiguracoesEstoque({
  users,
  userId,
  responsaveis,
  onAdd,
  onRemove,
  onCategorias,
  solicitantes,
  onSalvarSolicitante,
}: {
  users: User[];
  userId?: string;
  responsaveis: EstResponsavel[];
  onAdd: (r: { nome: string; email: string | null; user_id: string | null; externo: boolean }) => Promise<string | null>;
  onRemove: (id: string) => Promise<string | null>;
  onCategorias: () => void;
  solicitantes: EstSolicitante[];
  onSalvarSolicitante: (id: string, d: { nome?: string; setor?: string | null; telefone?: string | null }) => Promise<string | null>;
}) {
  const [hubId, setHubId] = useState("");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [link, setLink] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [busy, setBusy] = useState(false);

  const disponiveis = users.filter((u) => u.active !== false && !responsaveis.some((r) => r.user_id === u.id));

  function statusAcesso(r: EstResponsavel) {
    const u = users.find((x) => x.id === r.user_id) || users.find((x) => r.email && x.email?.toLowerCase() === r.email.toLowerCase());
    if (!r.externo) return <Badge variant="outline">Já tem acesso ao hub</Badge>;
    if (u) return <Badge variant="outline" className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">Acesso ao Comercial: ativo</Badge>;
    return <Badge variant="outline" className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30">Convite pendente</Badge>;
  }

  async function adicionarDoHub() {
    const u = users.find((x) => x.id === hubId);
    if (!u) return toast.error("Escolha uma pessoa.");
    setBusy(true);
    const err = await onAdd({ nome: u.name, email: u.email ?? null, user_id: u.id, externo: false });
    setBusy(false);
    if (err) return toast.error(err);
    setHubId("");
    toast.success(`${u.name} agora é responsável do estoque.`);
  }

  async function gerarConvite(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim() || !email.trim()) return toast.error("Informe nome e e-mail.");
    if (!supabase) return toast.error("Supabase não configurado.");
    setBusy(true);
    // O acesso nasce do convite guardado no banco (só Comercial Hub), não do link.
    const { data: convite, error: eConvite } = await supabase
      .from("convites")
      .insert([{
        nome: nome.trim(),
        email: email.trim().toLowerCase(),
        ferramentas: ["comercial"],
        nivel_comercial: "Colaborador",
        created_by: userId || null,
      }])
      .select("id")
      .single();
    if (eConvite || !convite) {
      setBusy(false);
      return toast.error(
        eConvite?.message.includes("does not exist")
          ? "Rode o supabase_plataforma.sql no Supabase para habilitar convites."
          : eConvite?.message || "Erro ao criar o convite."
      );
    }
    const err = await onAdd({ nome: nome.trim(), email: email.trim().toLowerCase(), user_id: null, externo: true });
    setBusy(false);
    if (err) return toast.error(err);
    setLink(`${window.location.origin}/invite?c=${convite.id}`);
    setCopiado(false);
    setNome("");
    setEmail("");
    toast.success("Pessoa cadastrada. Copie o link e envie para ela.");
  }

  function copiar() {
    navigator.clipboard.writeText(link);
    setCopiado(true);
    toast.success("Link copiado!");
    setTimeout(() => setCopiado(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Já é do hub */}
        <div className="rounded-lg border bg-card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <Users className="w-4 h-4" /> Já tem acesso ao hub
          </div>
          <p className="text-sm text-muted-foreground">
            Pessoa do marketing que já usa o hub. Ela passa a poder ser escolhida como responsável nas reservas.
          </p>
          <div className="flex gap-2">
            <select className={selectCls} value={hubId} onChange={(e) => setHubId(e.target.value)}>
              <option value="">Selecione...</option>
              {disponiveis.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <Button onClick={adicionarDoHub} disabled={busy}>
              Adicionar
            </Button>
          </div>
        </div>

        {/* Pessoa de fora */}
        <form onSubmit={gerarConvite} className="rounded-lg border bg-card p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <UserPlus className="w-4 h-4" /> Não é do marketing
          </div>
          <p className="text-sm text-muted-foreground">
            Cadastre a pessoa e envie o link. Ela só terá acesso ao Comercial Hub, sem ver nada do Marketing.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Nome</Label>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>E-mail</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          <Button type="submit" disabled={busy}>
            <Link2 className="w-4 h-4 mr-1" /> Cadastrar e gerar link
          </Button>
          {link && (
            <div className="flex gap-2 pt-1">
              <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="text-xs" />
              <Button type="button" variant="outline" onClick={copiar}>
                {copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </Button>
            </div>
          )}
        </form>
      </div>

      {/* Lista */}
      <section>
        <h3 className="font-semibold mb-2">Responsáveis do estoque</h3>
        <ul className="divide-y rounded-md border bg-card">
          {responsaveis.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <div className="flex-1 min-w-40">
                <div className="font-medium">{r.nome}</div>
                {r.email && <div className="text-xs text-muted-foreground">{r.email}</div>}
              </div>
              {statusAcesso(r)}
              <Button
                size="icon"
                variant="ghost"
                title="Remover da lista"
                onClick={async () => {
                  if (!window.confirm(`Remover ${r.nome} da lista de responsáveis? Se tiver conta de acesso, ela continua existindo.`)) return;
                  const err = await onRemove(r.id);
                  if (err) toast.error(err);
                  else toast.success("Removido.");
                }}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </li>
          ))}
          {responsaveis.length === 0 && (
            <li className="p-6 text-center text-sm text-muted-foreground">Nenhum responsável cadastrado ainda.</li>
          )}
        </ul>
      </section>

      <section className="rounded-lg border bg-card">
        <div className="p-5 border-b">
          <div className="font-semibold">Solicitantes</div>
          <p className="text-sm text-muted-foreground">
            Quem pede material pelo setor (sem login). São cadastrados sozinhos ao reservar. Complete setor e telefone para
            aparecerem nos avisos de atraso.
          </p>
        </div>
        <ul className="divide-y">
          {solicitantes.map((s) => (
            <li key={s.id} className="grid grid-cols-[1fr_1fr_1fr] gap-2 p-3 items-center">
              {(["nome", "setor", "telefone"] as const).map((campo) => (
                <Input
                  key={campo}
                  className="h-8"
                  placeholder={campo === "nome" ? "Nome" : campo === "setor" ? "Setor" : "Telefone"}
                  defaultValue={s[campo] ?? ""}
                  onBlur={async (e) => {
                    const v = e.target.value;
                    if (v === (s[campo] ?? "")) return;
                    const err = await onSalvarSolicitante(s.id, { [campo]: v });
                    if (err) {
                      toast.error(err);
                      e.target.value = s[campo] ?? "";
                    } else toast.success("Salvo.");
                  }}
                />
              ))}
            </li>
          ))}
          {solicitantes.length === 0 && (
            <li className="p-6 text-center text-sm text-muted-foreground">Nenhum solicitante ainda.</li>
          )}
        </ul>
      </section>

      <section className="rounded-lg border bg-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-semibold">Categorias dos itens</div>
          <p className="text-sm text-muted-foreground">Crie, renomeie ou exclua as categorias do estoque.</p>
        </div>
        <Button variant="outline" onClick={onCategorias}>
          Gerenciar categorias
        </Button>
      </section>
    </div>
  );
}
