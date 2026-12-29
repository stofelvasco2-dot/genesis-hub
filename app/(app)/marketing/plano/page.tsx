"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  CAMPOS_CURTOS,
  CAMPOS_LONGOS,
  Conteudo,
  ETAPAS_PADRAO,
  FRENTES,
  STATUS_PADRAO,
  concluido,
  etapasDe,
  importarPlano,
  naFrente,
  perfisDe,
  usePlano,
} from "@/lib/plano";

const selectCls =
  "h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const iso = (m: number, d: number) => `2027-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const br = (s: string) => s.split("-").reverse().join("/");

const DOCS_TITULOS: [string, string][] = [
  ["ano", "Ano estratégico"],
  ["semanas", "Foco de cada semana"],
  ["metas", "Metas"],
  ["auditoria", "Auditoria dos Reels"],
];

export default function PlanoPage() {
  const { currentUser } = useStore();
  const plano = usePlano();
  const gestor = currentUser?.role === "Admin" || currentUser?.role === "Gestor";

  const hoje = new Date();
  const [aba, setAba] = useState<"calendario" | "lista" | "estrategia">("calendario");
  const [frente, setFrente] = useState("oficial");
  const [mes, setMes] = useState(hoje.getFullYear() === 2027 ? hoje.getMonth() + 1 : 1);
  const [dia, setDia] = useState(hoje.getFullYear() === 2027 ? hoje.getDate() : 1);
  const [quadro, setQuadro] = useState("");
  const [pessoa, setPessoa] = useState("");
  const [editando, setEditando] = useState<{ c: Conteudo; novo: boolean } | null>(null);
  const [importando, setImportando] = useState(false);

  const doMes = useMemo(
    () =>
      plano.conteudos
        .filter((c) => c.data.startsWith(iso(mes, 1).slice(0, 7)) && naFrente(c, frente))
        .sort((a, b) => a.data.localeCompare(b.data) || String(a.dados.horario).localeCompare(String(b.dados.horario))),
    [plano.conteudos, mes, frente]
  );
  const filtrados = doMes.filter((c) => (!quadro || c.dados.pilar === quadro) && (!pessoa || c.dados.responsavel === pessoa));
  const opcoes = (campo: string) =>
    [...new Set(doMes.map((c) => c.dados[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const diasNoMes = new Date(Date.UTC(2027, mes, 0)).getUTCDate();
  const vazios = (new Date(Date.UTC(2027, mes - 1, 1)).getUTCDay() + 6) % 7;
  const diaSel = Math.min(dia, diasNoMes);
  const datas = (plano.docs.datas ?? []) as { mes: number; dia: number; evento: string }[];
  const eventosDe = (d: number) => datas.filter((e) => +e.mes === mes && +e.dia === d);
  const semana = ((plano.docs.assuntos ?? []) as Record<string, string>[]).find(
    (s) => s.inicio <= iso(mes, diaSel) && iso(mes, diaSel) <= s.fim
  );

  const mudarMes = (p: number) => {
    setMes((m) => Math.min(12, Math.max(1, m + p)));
    setDia(1);
  };

  const novo = () =>
    setEditando({
      novo: true,
      c: {
        id: "N" + Date.now().toString(36),
        view: frente,
        data: iso(mes, diaSel),
        feitos: [],
        dados: {
          horario: "18:00",
          status: "Sugestão",
          collab: "Não",
          perfis: FRENTES.find((f) => f.id === frente)!.perfil,
          etapas: ETAPAS_PADRAO,
        },
      },
    });

  async function apagar(c: Conteudo) {
    if (!window.confirm(`Apagar "${c.dados.tema ?? "conteúdo"}" de ${br(c.data)}? Não dá para desfazer.`)) return;
    const erro = await plano.apagar(c.id);
    if (erro) return toast.error(erro);
    toast.success("Conteúdo apagado.");
  }

  async function importar(files: FileList | null) {
    if (!files?.length) return;
    setImportando(true);
    try {
      toast.success(await importarPlano(Array.from(files)));
      await plano.refresh();
    } catch (e) {
      toast.error("Falha na importação: " + (e as Error).message);
    }
    setImportando(false);
  }

  const cartao = (c: Conteudo) => {
    const etapas = etapasDe(c);
    const feitas = etapas.filter((e) => c.feitos.includes(e)).length;
    return (
      <div key={c.id} className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold">{c.dados.horario}</span>
              {c.dados.pilar && <span className="rounded-full border px-2 py-0.5">{c.dados.pilar}</span>}
              <span className="rounded-full border px-2 py-0.5">{c.dados.status || "Sugestão"}</span>
              <span>{c.dados.formato}</span>
            </div>
            <h3 className="mt-1 font-semibold">{c.dados.tema || "Sem título"}</h3>
            <p className="text-xs text-muted-foreground">
              {c.dados.responsavel || "Sem responsável"}
              {perfisDe(c).length ? ` · ${perfisDe(c).join(", ")}` : ""}
            </p>
          </div>
          <div className="flex gap-1">
            <Button size="sm" variant="outline" onClick={() => setEditando({ c, novo: false })}>
              <Pencil className="h-4 w-4" /> Editar
            </Button>
            {gestor && (
              <Button size="sm" variant="ghost" className="text-red-600" onClick={() => apagar(c)}>
                <Trash2 className="h-4 w-4" /> Apagar
              </Button>
            )}
          </div>
        </div>
        <details>
          <summary className="cursor-pointer text-sm text-primary">
            Ver detalhes {etapas.length ? `· etapas ${feitas}/${etapas.length}` : ""}
          </summary>
          <div className="mt-2 space-y-2 text-sm">
            {[...CAMPOS_LONGOS, ...CAMPOS_CURTOS]
              .filter(([k]) => k !== "etapas" && k !== "link" && c.dados[k])
              .map(([k, rotulo]) => (
                <div key={k}>
                  <span className="font-medium">{rotulo}: </span>
                  <span className="whitespace-pre-wrap break-words text-muted-foreground">{c.dados[k]}</span>
                </div>
              ))}
            {/^https?:\/\//.test(c.dados.link ?? "") && (
              <a className="text-primary underline" href={c.dados.link} target="_blank" rel="noreferrer">
                Abrir link
              </a>
            )}
            {etapas.map((e) => (
              <label key={e} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={c.feitos.includes(e)}
                  onChange={async (ev) => {
                    const erro = await plano.marcarEtapa(c, e, ev.target.checked);
                    if (erro) toast.error(erro);
                  }}
                />
                {e}
              </label>
            ))}
          </div>
        </details>
      </div>
    );
  };

  if (plano.loading) return <p className="text-sm text-muted-foreground">Carregando plano...</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Plano 2027</h2>
          <p className="text-muted-foreground">Calendário de conteúdo do marketing.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {gestor && (
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm">
              <Upload className="h-4 w-4" /> {importando ? "Importando..." : "Importar"}
              <input
                type="file"
                multiple
                accept=".json,.jsonl,.txt"
                className="hidden"
                disabled={importando}
                onChange={(e) => {
                  importar(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          )}
          <Button onClick={novo}>
            <Plus className="h-4 w-4" /> Novo conteúdo
          </Button>
        </div>
      </div>

      {plano.erro && <p className="rounded-md border border-red-500/40 p-3 text-sm text-red-500">{plano.erro}</p>}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["calendario", "Calendário"],
            ["lista", "Lista do mês"],
            ["estrategia", "Estratégia e metas"],
          ] as const
        ).map(([id, nome]) => (
          <Button key={id} size="sm" variant={aba === id ? "default" : "outline"} onClick={() => setAba(id)}>
            {nome}
          </Button>
        ))}
      </div>

      {aba !== "estrategia" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="icon" variant="outline" onClick={() => mudarMes(-1)} aria-label="Mês anterior">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="w-36 text-center font-semibold">{MESES[mes - 1]} 2027</span>
            <Button size="icon" variant="outline" onClick={() => mudarMes(1)} aria-label="Próximo mês">
              <ChevronRight className="h-4 w-4" />
            </Button>
            <select className={selectCls} value={frente} onChange={(e) => setFrente(e.target.value)}>
              {FRENTES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
            <select className={selectCls} value={quadro} onChange={(e) => setQuadro(e.target.value)}>
              <option value="">Todos os quadros</option>
              {opcoes("pilar").map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select className={selectCls} value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
              <option value="">Toda a equipe</option>
              {opcoes("responsavel").map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
        </>
      )}

      {aba === "calendario" && (
        <>
          <div className="grid grid-cols-7 gap-1">
            {SEMANA.map((s) => (
              <div key={s} className="text-center text-xs font-semibold text-muted-foreground">
                {s}
              </div>
            ))}
            {Array.from({ length: vazios }, (_, i) => (
              <div key={"v" + i} />
            ))}
            {Array.from({ length: diasNoMes }, (_, i) => i + 1).map((d) => {
              const itens = filtrados.filter((c) => c.data === iso(mes, d));
              const evs = eventosDe(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDia(d)}
                  className={cn(
                    "flex min-h-20 min-w-0 flex-col gap-0.5 rounded-lg border p-1.5 text-left hover:bg-muted/50",
                    d === diaSel && "border-primary bg-primary/5"
                  )}
                >
                  <span className="text-xs font-bold">{d}</span>
                  {evs.map((e) => (
                    <span key={e.evento} className="truncate text-[10px] font-medium text-amber-600 dark:text-amber-400">
                      {e.evento}
                    </span>
                  ))}
                  {itens.slice(0, 3).map((c) => (
                    <span key={c.id} className={cn("truncate text-[11px]", concluido(c) && "text-emerald-500 line-through")}>
                      {c.dados.tema}
                    </span>
                  ))}
                  {itens.length > 3 && <span className="text-[10px] text-muted-foreground">+{itens.length - 3}</span>}
                </button>
              );
            })}
          </div>
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">{br(iso(mes, diaSel))}</h3>
            {semana && (
              <div className="rounded-xl border bg-muted/30 p-3 text-sm">
                <div className="text-xs text-muted-foreground">Assunto da semana, {semana.periodo}</div>
                <div className="font-semibold">{semana.assunto}</div>
                <p>
                  {semana.objetivo}. História: {semana.caso}. Palavra no Direct: {semana.palavra}.
                </p>
              </div>
            )}
            {filtrados.filter((c) => c.data === iso(mes, diaSel)).map(cartao)}
            {!filtrados.some((c) => c.data === iso(mes, diaSel)) && (
              <p className="text-sm text-muted-foreground">Nenhum conteúdo neste dia.</p>
            )}
          </div>
        </>
      )}

      {aba === "lista" && (
        <div className="space-y-3">
          {filtrados.map((c) => (
            <div key={c.id} className="space-y-1">
              <div className="text-xs font-semibold text-muted-foreground">{br(c.data)}</div>
              {cartao(c)}
            </div>
          ))}
          {!filtrados.length && <p className="text-sm text-muted-foreground">Nenhum conteúdo neste mês.</p>}
        </div>
      )}

      {aba === "estrategia" && (
        <div className="space-y-6">
          {DOCS_TITULOS.map(([nome, titulo]) => {
            const linhas = plano.docs[nome] ?? [];
            if (!linhas.length) return null;
            const colunas = Object.keys(linhas[0]).filter((k) => k !== "id");
            return (
              <div key={nome} className="space-y-2">
                <h3 className="text-lg font-semibold">{titulo}</h3>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40">
                      <tr>
                        {colunas.map((k) => (
                          <th key={k} className="px-3 py-2 text-left font-semibold capitalize">
                            {k}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {linhas.map((l, i) => (
                        <tr key={i} className="border-t align-top">
                          {colunas.map((k) => (
                            <td key={k} className="px-3 py-2">
                              {String(l[k] ?? "")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
          {!DOCS_TITULOS.some(([n]) => plano.docs[n]?.length) && (
            <p className="text-sm text-muted-foreground">Ainda não importado.</p>
          )}
        </div>
      )}

      {editando && (
        <Editor
          key={editando.c.id}
          inicial={editando.c}
          novo={editando.novo}
          onClose={() => setEditando(null)}
          onSave={plano.salvar}
        />
      )}
    </div>
  );
}

function Editor({
  inicial,
  novo,
  onClose,
  onSave,
}: {
  inicial: Conteudo;
  novo: boolean;
  onClose: () => void;
  onSave: (c: Conteudo) => Promise<string | null>;
}) {
  const [c, setC] = useState(inicial);
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: string) => setC((x) => ({ ...x, dados: { ...x.dados, [k]: v } }));
  const statusAtual = c.dados.status || "Sugestão";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!c.dados.tema?.trim()) return toast.error("Informe o tema.");
    if (!c.data) return toast.error("Informe a data.");
    setSaving(true);
    const erro = await onSave(c);
    setSaving(false);
    if (erro) return toast.error(erro);
    toast.success("Conteúdo salvo.");
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{novo ? "Novo conteúdo" : "Editar conteúdo"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1">
            <Label>Tema</Label>
            <Input value={c.dados.tema ?? ""} onChange={(e) => set("tema", e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label>Data</Label>
              <Input type="date" value={c.data} onChange={(e) => setC((x) => ({ ...x, data: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Frente</Label>
              <select className={selectCls + " w-full"} value={c.view} onChange={(e) => setC((x) => ({ ...x, view: e.target.value }))}>
                {FRENTES.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Status</Label>
              <select className={selectCls + " w-full"} value={statusAtual} onChange={(e) => set("status", e.target.value)}>
                {[...new Set([...STATUS_PADRAO, statusAtual])].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            {CAMPOS_CURTOS.map(([k, rotulo]) => (
              <div key={k} className="space-y-1">
                <Label>{rotulo}</Label>
                <Input value={c.dados[k] ?? ""} onChange={(e) => set(k, e.target.value)} />
              </div>
            ))}
          </div>
          {CAMPOS_LONGOS.map(([k, rotulo]) => (
            <div key={k} className="space-y-1">
              <Label>{rotulo}</Label>
              <Textarea rows={k === "roteiro" ? 6 : 2} value={c.dados[k] ?? ""} onChange={(e) => set(k, e.target.value)} />
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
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
