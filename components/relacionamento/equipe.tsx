"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Link2, Trash2, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";

type Acesso = { user_id: string; nivel: string };
type Convite = { id: string; nome: string; email: string | null; created_at: string };

const CARGOS = [
  { v: "Colaborador", ajuda: "Registra reativações e vê só os próprios números." },
  { v: "Admin", ajuda: "Vê tudo, convida pessoas, edita menus e exclui registros." },
];
const cls = "h-9 w-full rounded-md border bg-background px-2.5 text-sm";

export function EquipeRelacionamento() {
  const { users, currentUser } = useStore();
  const [acessos, setAcessos] = useState<Acesso[]>([]);
  const [convites, setConvites] = useState<Convite[]>([]);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [cargo, setCargo] = useState("Colaborador");
  const [link, setLink] = useState("");
  const [copiado, setCopiado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!supabase) return;
    const [a, c] = await Promise.all([
      supabase.from("acessos").select("user_id, nivel").eq("ferramenta", "relacionamento"),
      supabase
        .from("convites")
        .select("id, nome, email, created_at, ferramentas")
        .is("usado_em", null)
        .contains("ferramentas", ["relacionamento"])
        .order("created_at", { ascending: false }),
    ]);
    if (a.error || c.error) return toast.error("Rode o supabase_relacionamento_equipe.sql no Supabase para liberar esta tela.");
    setAcessos((a.data as Acesso[]) || []);
    setConvites((c.data as Convite[]) || []);
  }, []);

  useEffect(() => {
    carregar(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [carregar]);

  async function convidar(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!nome.trim()) return toast.error("Informe o nome completo.");
    const { data, error } = await supabase
      .from("convites")
      .insert([
        {
          nome: nome.trim().replace(/\s+/g, " ").toUpperCase(),
          email: email.trim().toLowerCase() || null,
          ferramentas: ["relacionamento"],
          nivel_marketing: "Colaborador",
          nivel_comercial: "Colaborador",
          nivel_relacionamento: cargo,
          created_by: currentUser?.id ?? null,
        },
      ])
      .select("id")
      .single();
    if (error || !data) return toast.error(error?.message || "Erro ao criar o convite.");
    setLink(`${window.location.origin}/invite?c=${data.id}`);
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

  async function mudarCargo(uid: string, nivel: string) {
    if (!supabase) return;
    const { error } = await supabase.from("acessos").update({ nivel }).eq("user_id", uid).eq("ferramenta", "relacionamento");
    if (error) return toast.error(error.message);
    await carregar();
  }

  async function remover(uid: string, nomePessoa: string) {
    if (!supabase) return;
    if (!window.confirm(`Tirar o acesso de ${nomePessoa} ao Relacionamento Hub? Os registros dela continuam salvos.`)) return;
    const { error } = await supabase.from("acessos").delete().eq("user_id", uid).eq("ferramenta", "relacionamento");
    if (error) return toast.error(error.message);
    await carregar();
  }

  async function cancelarConvite(id: string) {
    if (!supabase) return;
    if (!window.confirm("Cancelar este convite? O link deixa de funcionar.")) return;
    const { error } = await supabase.from("convites").delete().eq("id", id);
    if (error) return toast.error(error.message);
    await carregar();
  }

  const equipe = acessos
    .map((a) => ({ ...a, user: users.find((u) => u.id === a.user_id) }))
    .sort((x, y) => (x.user?.name ?? "").localeCompare(y.user?.name ?? ""));

  return (
    <div className="space-y-6">
      <form onSubmit={convidar} className="space-y-4 rounded-xl border bg-card p-5">
        <div className="font-semibold">Convidar pessoa</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Nome completo (igual ao usado nas planilhas)
            <input className={cls} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: CAROLINE GAMBOA" />
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            E-mail (opcional, trava o convite)
            <input type="email" className={cls} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">
            Cargo
            <select className={cls} value={cargo} onChange={(e) => setCargo(e.target.value)}>
              {CARGOS.map((c) => (
                <option key={c.v}>{c.v}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">{CARGOS.find((c) => c.v === cargo)?.ajuda} O nome precisa ser igual ao que aparece no Acompanhamento, porque é por ele que cada colaborador vê as suas reativações.</p>
        <Button type="submit">
          <Link2 className="mr-1 h-4 w-4" /> Gerar link de convite
        </Button>
        {link && (
          <div className="flex gap-2">
            <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className={cls + " text-xs"} />
            <Button type="button" variant="outline" onClick={() => copiar(link, "novo")}>
              {copiado === "novo" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        )}
      </form>

      <section className="space-y-2">
        <h3 className="font-semibold">Quem tem acesso</h3>
        <ul className="divide-y rounded-xl border bg-card">
          {equipe.map((p) => (
            <li key={p.user_id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <div className="min-w-48 flex-1">
                <div className="font-medium">
                  {p.user?.name ?? "Usuário"} {p.user_id === currentUser?.id && <span className="text-xs text-muted-foreground">(você)</span>}
                </div>
                <div className="text-xs text-muted-foreground">{p.user?.email}</div>
              </div>
              <select
                className="h-8 rounded-md border bg-background px-2 text-xs"
                value={p.nivel === "Gestor" ? "Admin" : p.nivel}
                disabled={p.user_id === currentUser?.id}
                onChange={(e) => mudarCargo(p.user_id, e.target.value)}
              >
                {CARGOS.map((c) => (
                  <option key={c.v}>{c.v}</option>
                ))}
              </select>
              <Button size="icon" variant="ghost" title="Tirar acesso" disabled={p.user_id === currentUser?.id} onClick={() => remover(p.user_id, p.user?.name ?? "esta pessoa")}>
                <UserMinus className="h-4 w-4" />
              </Button>
            </li>
          ))}
          {equipe.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">Ninguém com acesso ainda.</li>}
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold">Convites pendentes</h3>
        <ul className="divide-y rounded-xl border bg-card">
          {convites.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <div className="min-w-48 flex-1">
                <div className="font-medium">{c.nome}</div>
                <div className="text-xs text-muted-foreground">{c.email ?? "qualquer e-mail"}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => copiar(`${window.location.origin}/invite?c=${c.id}`, c.id)}>
                {copiado === c.id ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />} Copiar link
              </Button>
              <Button size="icon" variant="ghost" title="Cancelar convite" onClick={() => cancelarConvite(c.id)}>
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
