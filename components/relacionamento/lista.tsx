"use client";

import { useMemo, useState } from "react";
import { Pencil, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DadosReativacao, GrupoOpcao, NOMES_MES, RelReativacao, brl, semAcento } from "@/lib/relacionamento";
import { FormReativacao, ModalSimples } from "./form";

const fmtData = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "–");
const sel = "h-9 rounded-md border bg-background px-2 text-sm";

export function ListaReativacoes({
  reativacoes,
  opcoesDo,
  salvar,
  excluir,
  podeExcluir,
  travarAcompanhamento,
  meuNome,
}: {
  reativacoes: RelReativacao[];
  opcoesDo: (g: GrupoOpcao) => string[];
  salvar: (d: DadosReativacao, id?: string) => Promise<string | null>;
  excluir: (id: string) => Promise<string | null>;
  podeExcluir: boolean;
  travarAcompanhamento?: boolean;
  /** Nome (padronizado) de quem está logada, para o filtro "Meus". */
  meuNome?: string;
}) {
  const [busca, setBusca] = useState("");
  const [mes, setMes] = useState("");
  const [colab, setColab] = useState("");
  const [soMeus, setSoMeus] = useState(false);
  const [limite, setLimite] = useState(100);
  const [editando, setEditando] = useState<RelReativacao | null>(null);

  const meses = useMemo(() => Array.from(new Set(reativacoes.map((r) => r.mes_ref.slice(0, 7)))).sort().reverse(), [reativacoes]);
  // só as colaboradoras cadastradas no menu "Colaboradores" (consultores não entram aqui)
  const colabs = useMemo(() => [...opcoesDo("acompanhamento")].sort(), [opcoesDo]);

  const filtradas = useMemo(() => {
    const b = semAcento(busca).replace(/[^A-Z0-9 ]/g, "");
    return reativacoes.filter(
      (r) =>
        (!mes || r.mes_ref.startsWith(mes)) &&
        (!colab || r.acompanhamento === colab) &&
        (!soMeus || (!!meuNome && !!r.acompanhamento && semAcento(r.acompanhamento) === semAcento(meuNome))) &&
        (!b || semAcento(r.associado).includes(b) || (r.placa ?? "").includes(b))
    );
  }, [reativacoes, busca, mes, colab, soMeus, meuNome]);

  async function apagar(r: RelReativacao) {
    if (!window.confirm(`Excluir a reativação de ${r.associado}?`)) return;
    const erro = await excluir(r.id);
    if (erro) toast.error(erro);
    else toast.success("Reativação excluída.");
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {meuNome && !travarAcompanhamento && (
          <div className="inline-flex overflow-hidden rounded-md border text-sm">
            {[{ v: false, n: "Todos" }, { v: true, n: "Meus" }].map((o) => (
              <button
                key={o.n}
                type="button"
                onClick={() => { setSoMeus(o.v); setLimite(100); }}
                className={"h-9 px-3 font-medium transition " + (soMeus === o.v ? "bg-blue-600 text-white" : "hover:bg-muted")}
              >
                {o.n}
              </button>
            ))}
          </div>
        )}
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <input value={busca} onChange={(e) => { setBusca(e.target.value); setLimite(100); }} placeholder="Buscar associado ou placa…" className="h-9 w-64 rounded-md border bg-background pl-8 pr-2 text-sm" />
        </div>
        <select className={sel} value={mes} onChange={(e) => { setMes(e.target.value); setLimite(100); }}>
          <option value="">Todos os meses</option>
          {meses.map((m) => (
            <option key={m} value={m}>
              {NOMES_MES[+m.slice(5, 7) - 1]}/{m.slice(0, 4)}
            </option>
          ))}
        </select>
        <select className={sel} value={colab} disabled={soMeus} onChange={(e) => { setColab(e.target.value); setLimite(100); }}>
          <option value="">Todos os colaboradores</option>
          {colabs.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <span className="ml-auto text-sm text-muted-foreground">{filtradas.length} registro(s)</span>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              {["Reativação", "Associado", "Placa", "Venc.", "Reativou", "Promocional", "Pgto", "Acompanhamento", "Novo consultor", "Script", "Dificuldade", ""].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtradas.slice(0, limite).map((r) => (
              <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30">
                <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">{fmtData(r.data_ref)}</td>
                <td className="max-w-56 truncate px-3 py-1.5 font-medium" title={r.associado}>{r.associado}</td>
                <td className="px-3 py-1.5 font-mono text-xs">{r.placa ?? "–"}</td>
                <td className="px-3 py-1.5 tabular-nums">{r.venc ?? "–"}</td>
                <td className="px-3 py-1.5 text-center font-semibold tabular-nums">{r.reativou ?? "–"}</td>
                <td className="whitespace-nowrap px-3 py-1.5 tabular-nums">{r.promocional != null ? brl(r.promocional) : "–"}</td>
                <td className="px-3 py-1.5">{r.data_pgto ? <Badge variant="outline" className="text-emerald-600">{fmtData(r.data_pgto)}</Badge> : "–"}</td>
                <td className="whitespace-nowrap px-3 py-1.5">{r.acompanhamento ?? "–"}</td>
                <td className="whitespace-nowrap px-3 py-1.5">{r.novo_consultor ?? "–"}</td>
                <td className="whitespace-nowrap px-3 py-1.5">{r.script_usado ?? "–"}</td>
                <td className="px-3 py-1.5">{r.dificuldade ?? "–"}</td>
                <td className="whitespace-nowrap px-3 py-1.5 text-right">
                  <Button size="icon" variant="ghost" title="Editar" onClick={() => setEditando(r)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {podeExcluir && (
                    <Button size="icon" variant="ghost" title="Excluir" onClick={() => apagar(r)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {filtradas.length === 0 && (
              <tr>
                <td colSpan={12} className="p-8 text-center text-muted-foreground">
                  Nenhuma reativação encontrada.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {filtradas.length > limite && (
        <div className="text-center">
          <Button variant="outline" onClick={() => setLimite((l) => l + 200)}>
            Mostrar mais ({filtradas.length - limite} restantes)
          </Button>
        </div>
      )}

      {editando && (
        <ModalSimples titulo={`Editar — ${editando.associado}`} onFechar={() => setEditando(null)}>
          <FormReativacao inicial={editando} opcoesDo={opcoesDo} onSalvar={salvar} onCancelar={() => setEditando(null)} travarAcompanhamento={travarAcompanhamento} />
        </ModalSimples>
      )}
    </div>
  );
}
