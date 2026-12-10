"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, Link2, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { Ferramenta } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type AcessoRow = { user_id: string; ferramenta: Ferramenta; nivel: string };
type Convite = {
  id: string;
  nome: string;
  email: string | null;
  ferramentas: Ferramenta[];
  created_at: string;
};

const selectCls =
  "h-8 rounded-md border border-input bg-background px-2 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Chave({ ligado, onChange, disabled }: { ligado: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        ligado ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-700"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all",
          ligado ? "left-[22px]" : "left-0.5"
        )}
      />
    </button>
  );
}

export default function AcessosPage() {
  const { users, currentUser, roles, refreshTasks } = useStore();
  const [acessos, setAcessos] = useState<AcessoRow[]>([]);
  const [convites, setConvites] = useState<Convite[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  // convite novo
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [fMarketing, setFMarketing] = useState(true);
  const [fComercial, setFComercial] = useState(false);
  const [nivelMkt, setNivelMkt] = useState("Colaborador");
  const [nivelCom, setNivelCom] = useState("Colaborador");
  const [fRel, setFRel] = useState(false);
  const [nivelRel, setNivelRel] = useState("Colaborador");
  const [link, setLink] = useState("");
  const [copiado, setCopiado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const [a, c] = await Promise.all([
      supabase.from("acessos").select("user_id, ferramenta, nivel"),
      supabase.from("convites").select("id, nome, email, ferramentas, created_at").is("usado_em", null).order("created_at", { ascending: false }),
    ]);
    if (a.error || c.error) {
      setErro("Rode o arquivo supabase_plataforma.sql no SQL Editor do Supabase para habilitar os acessos.");
      return;
    }
    setErro(null);
    setAcessos((a.data as AcessoRow[]) || []);
    setConvites((c.data as Convite[]) || []);
  }, []);

  useEffect(() => {
    carregar(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [carregar]);

  const acessoDe = (uid: string, f: Ferramenta) => acessos.find((a) => a.user_id === uid && a.ferramenta === f);

  async function alternar(uid: string, f: Ferramenta) {
    if (!supabase) return;
    const atual = acessoDe(uid, f);
    const { error } = atual
      ? await supabase.from("acessos").delete().eq("user_id", uid).eq("ferramenta", f)
      : await supabase.from("acessos").insert([{ user_id: uid, ferramenta: f, nivel: "Colaborador" }]);
    if (error) return toast.error(error.message);
    await carregar();
  }

  async function mudarNivel(uid: string, f: Ferramenta, nivel: string) {
    if (!supabase) return;
    const { error } = await supabase.from("acessos").update({ nivel }).eq("user_id", uid).eq("ferramenta", f);
    if (error) return toast.error(error.message);
    await carregar();
  }

  async function alternarMaster(uid: string, atual: boolean) {
    if (!supabase) return;
    const msg = atual
      ? "Tirar o poder de admin master desta pessoa?"
      : "Tornar esta pessoa ADMIN MASTER? Ela poderá controlar todos os acessos de todas as ferramentas.";
    if (!window.confirm(msg)) return;
    const { error } = await supabase.from("users").update({ admin_master: !atual }).eq("id", uid);
    if (error) return toast.error(error.message);
    await refreshTasks();
    toast.success(atual ? "Admin master removido." : "Nova pessoa é admin master.");
  }

  async function convidar(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!nome.trim()) return toast.error("Informe o nome.");
    const ferramentas: Ferramenta[] = [];
    if (fMarketing) ferramentas.push("marketing");
    if (fComercial) ferramentas.push("comercial");
    if (fRel) ferramentas.push("relacionamento");
    if (ferramentas.length === 0) return toast.error("Escolha pelo menos uma ferramenta.");
    const { data, error } = await supabase
      .from("convites")
      .insert([{
        nome: nome.trim(),
        email: email.trim().toLowerCase() || null,
        ferramentas,
        nivel_marketing: nivelMkt,
        nivel_comercial: nivelCom,
        nivel_relacionamento: nivelRel,
        created_by: currentUser?.id ?? null,
      }])
      .select("id")
      .single();
    if (error || !data) return toast.error(error?.message || "Erro ao criar o convite.");
    setLink(`${window.location.origin}/invite?c=${data.id}`);
    setCopiado(null);
    setNome("");
    setEmail("");
    toast.success("Convite criado. Copie o link e envie para a pessoa.");
    await carregar();
  }

  async function copiar(texto: string, chave: string) {
    await navigator.clipboard.writeText(texto);
    setCopiado(chave);
    toast.success("Link copiado!");
    setTimeout(() => setCopiado(null), 2000);
  }

  async function apagarConvite(id: string) {
    if (!supabase) return;
    if (!window.confirm("Cancelar este convite? O link deixa de funcionar.")) return;
    const { error } = await supabase.from("convites").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await carregar();
  }

  const nomesFerr = (fs: string[]) => fs.map((f) => (f === "comercial" ? "Comercial" : f === "relacionamento" ? "Relacionamento" : "Marketing")).join(" + ");

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-6 py-8">
      <div className="space-y-2">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Ferramentas
        </Link>
        <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <ShieldCheck className="h-7 w-7 text-blue-600" /> Acessos
        </h1>
        <p className="text-muted-foreground">
          Controle quem entra em cada ferramenta do Genesis Hub. Só o admin master vê esta tela.
        </p>
      </div>

      {erro && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400">
          {erro}
        </div>
      )}

      {/* Convidar */}
      <form onSubmit={convidar} className="space-y-4 rounded-lg border bg-card p-5">
        <div className="font-semibold">Convidar pessoa nova</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>E-mail (opcional, trava o convite para esse e-mail)</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-md border p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={fMarketing} onChange={(e) => setFMarketing(e.target.checked)} /> Marketing Hub
            </label>
            {fMarketing && (
              <select className={cn(selectCls, "w-full")} value={nivelMkt} onChange={(e) => setNivelMkt(e.target.value)}>
                {(roles.length ? roles : ["Admin", "Gestor", "Colaborador"]).map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            )}
          </div>
          <div className="space-y-2 rounded-md border p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={fComercial} onChange={(e) => setFComercial(e.target.checked)} /> Comercial Hub
            </label>
            {fComercial && (
              <select className={cn(selectCls, "w-full")} value={nivelCom} onChange={(e) => setNivelCom(e.target.value)}>
                <option>Colaborador</option>
                <option>Gestor</option>
              </select>
            )}
          </div>
        </div>
        <div className="space-y-2 rounded-md border p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={fRel} onChange={(e) => setFRel(e.target.checked)} /> Relacionamento Hub
          </label>
          {fRel && (
            <select className={cn(selectCls, "w-full")} value={nivelRel} onChange={(e) => setNivelRel(e.target.value)}>
              <option>Colaborador</option>
              <option>Gestor</option>
            </select>
          )}
        </div>
        <Button type="submit">
          <Link2 className="mr-1 h-4 w-4" /> Gerar link de convite
        </Button>
        {link && (
          <div className="flex gap-2">
            <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="text-xs" />
            <Button type="button" variant="outline" onClick={() => copiar(link, "novo")}>
              {copiado === "novo" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        )}
      </form>

      {/* Pessoas */}
      <section className="space-y-2">
        <h2 className="font-semibold">Pessoas e ferramentas</h2>
        <div className="rounded-md border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pessoa</TableHead>
                <TableHead className="text-center">Marketing Hub</TableHead>
                <TableHead className="text-center">Comercial Hub</TableHead>
                <TableHead className="text-center">Relacionamento Hub</TableHead>
                <TableHead className="text-center">Admin master</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => {
                const master = !!u.admin_master;
                const eu = u.id === currentUser?.id;
                const mkt = acessoDe(u.id, "marketing");
                const com = acessoDe(u.id, "comercial");
                const rel = acessoDe(u.id, "relacionamento");
                return (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="font-medium">
                        {u.name} {eu && <span className="text-xs text-muted-foreground">(você)</span>}
                      </div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-center gap-1">
                        <Chave ligado={master || !!mkt} disabled={master} onChange={() => alternar(u.id, "marketing")} />
                        {(master || mkt) && <span className="text-[11px] text-muted-foreground">{u.role}</span>}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-center gap-1">
                        <Chave ligado={master || !!com} disabled={master} onChange={() => alternar(u.id, "comercial")} />
                        {com && !master && (
                          <select className={selectCls} value={com.nivel} onChange={(e) => mudarNivel(u.id, "comercial", e.target.value)}>
                            <option>Colaborador</option>
                            <option>Gestor</option>
                          </select>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-center gap-1">
                        <Chave ligado={master || !!rel} disabled={master} onChange={() => alternar(u.id, "relacionamento")} />
                        {rel && !master && (
                          <select className={selectCls} value={rel.nivel} onChange={(e) => mudarNivel(u.id, "relacionamento", e.target.value)}>
                            <option>Colaborador</option>
                            <option>Gestor</option>
                          </select>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-center">
                        <Chave ligado={master} disabled={eu} onChange={() => alternarMaster(u.id, master)} />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">
          No Marketing Hub, o cargo (Admin, Gestor, Colaborador) continua sendo definido nas Configurações do próprio Marketing.
          Admin master tem acesso a tudo e não pode ser desligado aqui.
        </p>
      </section>

      {/* Convites pendentes */}
      <section className="space-y-2">
        <h2 className="font-semibold">Convites pendentes</h2>
        <ul className="divide-y rounded-md border bg-card">
          {convites.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <div className="min-w-40 flex-1">
                <div className="font-medium">{c.nome}</div>
                <div className="text-xs text-muted-foreground">{c.email ?? "qualquer e-mail"}</div>
              </div>
              <Badge variant="outline">{nomesFerr(c.ferramentas)}</Badge>
              <Button size="sm" variant="outline" onClick={() => copiar(`${window.location.origin}/invite?c=${c.id}`, c.id)}>
                {copiado === c.id ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />} Copiar link
              </Button>
              <Button size="icon" variant="ghost" title="Cancelar convite" onClick={() => apagarConvite(c.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
          {convites.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">Nenhum convite pendente.</li>}
        </ul>
      </section>
    </div>
  );
}
