"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DadosReativacao, GrupoOpcao, RelReativacao, hojeISO } from "@/lib/relacionamento";

const cls = "h-9 w-full rounded-md border bg-background px-2.5 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Campo({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={"block space-y-1 text-xs font-medium text-muted-foreground " + (className ?? "")}>
      {label}
      {children}
    </label>
  );
}

function Escolha({ valor, onChange, opcoes, vazio = "Selecione…" }: { valor: string; onChange: (v: string) => void; opcoes: string[]; vazio?: string }) {
  const lista = valor && !opcoes.includes(valor) ? [valor, ...opcoes] : opcoes;
  return (
    <select className={cls} value={valor} onChange={(e) => onChange(e.target.value)}>
      <option value="">{vazio}</option>
      {lista.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/** Menu com sugestões, mas aceita nome novo (que entra nos menus sozinho). */
function Sugestao({ valor, onChange, opcoes, id }: { valor: string; onChange: (v: string) => void; opcoes: string[]; id: string }) {
  return (
    <>
      <input className={cls} list={id} value={valor} onChange={(e) => onChange(e.target.value.toUpperCase())} placeholder="Escolha ou digite…" />
      <datalist id={id}>
        {opcoes.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

/** Máscara de dinheiro: digita só números e o 1.234,56 se forma sozinho. */
function mascaraMoeda(texto: string) {
  const d = texto.replace(/\D/g, "").replace(/^0+/, "");
  if (!d) return "";
  const c = d.padStart(3, "0");
  const inteiro = c.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return inteiro + "," + c.slice(-2);
}
const doNumero = (n: unknown) => (n == null || n === "" ? "" : mascaraMoeda(Number(n).toFixed(2)));
const paraNumero = (t: string) => (t === "" ? null : Number(t.replace(/\./g, "").replace(",", ".")));

const vazio = (): Record<string, string> => ({
  associado: "", placa: "", dt_adesao: "", ultimo_boleto: "", data_reativacao: hojeISO(), venc: "", mensalidade: "", promocional: "",
  data_pgto: "", vistoria: "", manutencao: "", acompanhamento: "", consultor: "", novo_consultor: "", categoria: "", situacao_atual: "",
  situacao_sistema: "", script_usado: "", reativou: "1", dificuldade: "", observacoes: "",
});

function deLinha(r: RelReativacao): Record<string, string> {
  const o = vazio();
  for (const k of Object.keys(o)) {
    const v = (r as unknown as Record<string, unknown>)[k];
    o[k] = v == null ? "" : String(v);
  }
  // linha sem data de reativação: usa a data de referência (não joga para hoje ao editar)
  if (!o.data_reativacao) o.data_reativacao = r.data_ref;
  o.mensalidade = doNumero(r.mensalidade);
  o.promocional = doNumero(r.promocional);
  return o;
}

export function FormReativacao({
  inicial,
  opcoesDo,
  onSalvar,
  onCancelar,
  euAcompanho,
  travarAcompanhamento,
}: {
  inicial?: RelReativacao;
  opcoesDo: (g: GrupoOpcao) => string[];
  onSalvar: (d: DadosReativacao, id?: string) => Promise<string | null>;
  onCancelar?: () => void;
  /** Nome do colaborador logado (sugestão de acompanhamento). */
  euAcompanho?: string;
  /** Colaborador comum não troca o nome do acompanhamento. */
  travarAcompanhamento?: boolean;
}) {
  const [f, setF] = useState<Record<string, string>>(() => {
    if (inicial) return deLinha(inicial);
    const v = vazio();
    if (euAcompanho) v.acompanhamento = euAcompanho;
    return v;
  });
  const [salvando, setSalvando] = useState(false);
  const set = (k: string) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const txt = (k: string) => f[k].trim() || null;
  const numero = (k: string) => paraNumero(f[k]);
  const data = (k: string) => f[k] || null;

  // promocional costuma ser igual à mensalidade: sugere enquanto não foi mexido
  function mudaMensalidade(v: string) {
    setF((p) => ({ ...p, mensalidade: v, promocional: p.promocional === "" || p.promocional === p.mensalidade ? v : p.promocional }));
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!f.associado.trim()) return toast.error("Informe o nome do associado.");
    if (!f.data_reativacao) return toast.error("Informe a data da reativação.");
    setSalvando(true);
    const erro = await onSalvar(
      {
        associado: f.associado,
        placa: txt("placa"),
        dt_adesao: data("dt_adesao"),
        ultimo_boleto: data("ultimo_boleto"),
        data_reativacao: data("data_reativacao"),
        venc: f.venc ? Number(f.venc) : null,
        mensalidade: numero("mensalidade"),
        promocional: numero("promocional"),
        data_pgto: data("data_pgto"),
        vistoria: txt("vistoria"),
        manutencao: txt("manutencao"),
        acompanhamento: txt("acompanhamento"),
        consultor: txt("consultor"),
        novo_consultor: txt("novo_consultor"),
        categoria: txt("categoria"),
        situacao_atual: txt("situacao_atual"),
        situacao_sistema: txt("situacao_sistema"),
        script_usado: txt("script_usado"),
        reativou: f.reativou ? Number(f.reativou) : null,
        dificuldade: txt("dificuldade"),
        observacoes: txt("observacoes"),
      },
      inicial?.id
    );
    setSalvando(false);
    if (erro) return toast.error(erro);
    toast.success(inicial ? "Reativação atualizada." : "Reativação registrada.");
    if (inicial) onCancelar?.();
    else setF({ ...vazio(), acompanhamento: f.acompanhamento, data_reativacao: f.data_reativacao });
  }

  return (
    <form onSubmit={enviar} className="space-y-5">
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Associado</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo label="Nome do associado *" className="lg:col-span-2">
            <input className={cls} value={f.associado} onChange={(e) => set("associado")(e.target.value.toUpperCase())} autoFocus />
          </Campo>
          <Campo label="Placa">
            <input className={cls} value={f.placa} maxLength={8} onChange={(e) => set("placa")(e.target.value.toUpperCase())} />
          </Campo>
          <Campo label="Categoria">
            <Escolha valor={f.categoria} onChange={set("categoria")} opcoes={opcoesDo("categoria")} />
          </Campo>
          <Campo label="Data de adesão">
            <input type="date" className={cls} value={f.dt_adesao} onChange={(e) => set("dt_adesao")(e.target.value)} />
          </Campo>
          <Campo label="Último boleto">
            <input type="date" className={cls} value={f.ultimo_boleto} onChange={(e) => set("ultimo_boleto")(e.target.value)} />
          </Campo>
          <Campo label="Situação no sistema">
            <Escolha valor={f.situacao_sistema} onChange={set("situacao_sistema")} opcoes={opcoesDo("situacao_sistema")} />
          </Campo>
          <Campo label="Situação atual">
            <Escolha valor={f.situacao_atual} onChange={set("situacao_atual")} opcoes={opcoesDo("situacao_atual")} />
          </Campo>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Reativação e valores</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo label="Data da reativação *">
            <input type="date" className={cls} value={f.data_reativacao} onChange={(e) => set("data_reativacao")(e.target.value)} />
          </Campo>
          <Campo label="Vencimento (dia)">
            <Escolha valor={f.venc} onChange={set("venc")} opcoes={["5", "10", "15", "20", "25"]} />
          </Campo>
          <Campo label="Mensalidade (R$)">
            <input inputMode="decimal" className={cls} value={f.mensalidade} onChange={(e) => mudaMensalidade(mascaraMoeda(e.target.value))} placeholder="0,00" />
          </Campo>
          <Campo label="Promocional (R$)">
            <input inputMode="decimal" className={cls} value={f.promocional} onChange={(e) => set("promocional")(mascaraMoeda(e.target.value))} placeholder="0,00" />
          </Campo>
          <Campo label="Data do pagamento">
            <input type="date" className={cls} value={f.data_pgto} onChange={(e) => set("data_pgto")(e.target.value)} />
          </Campo>
          <Campo label="Vistoria">
            <Escolha valor={f.vistoria} onChange={set("vistoria")} opcoes={opcoesDo("vistoria")} />
          </Campo>
          <Campo label="Manutenção">
            <Escolha valor={f.manutencao} onChange={set("manutencao")} opcoes={opcoesDo("manutencao")} />
          </Campo>
          <Campo label="Quantas vezes reativou">
            <Escolha valor={f.reativou} onChange={set("reativou")} opcoes={["1", "2", "3", "4", "5", "6", "7", "8"]} vazio="—" />
          </Campo>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Quem atendeu</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo label={travarAcompanhamento ? "Acompanhamento (você)" : "Acompanhamento (colaborador)"}>
            {travarAcompanhamento ? (
              <input className={cls + " cursor-not-allowed bg-muted/50"} value={f.acompanhamento} readOnly />
            ) : (
            <Sugestao id="dl-acomp" valor={f.acompanhamento} onChange={set("acompanhamento")} opcoes={opcoesDo("acompanhamento")} />
            )}
          </Campo>
          <Campo label="Consultor (anterior)">
            <Sugestao id="dl-cons" valor={f.consultor} onChange={set("consultor")} opcoes={opcoesDo("consultor")} />
          </Campo>
          <Campo label="Novo consultor">
            <Sugestao id="dl-novo" valor={f.novo_consultor} onChange={set("novo_consultor")} opcoes={opcoesDo("consultor")} />
          </Campo>
          <Campo label="Script usado">
            <Sugestao id="dl-script" valor={f.script_usado} onChange={set("script_usado")} opcoes={opcoesDo("script")} />
          </Campo>
          <Campo label="Dificuldade">
            <Escolha valor={f.dificuldade} onChange={set("dificuldade")} opcoes={opcoesDo("dificuldade")} />
          </Campo>
          <Campo label="Observações" className="sm:col-span-2 lg:col-span-3">
            <input className={cls} value={f.observacoes} onChange={(e) => set("observacoes")(e.target.value)} />
          </Campo>
        </div>
      </section>

      <div className="flex justify-end gap-2">
        {onCancelar && (
          <Button type="button" variant="outline" onClick={onCancelar}>
            <X className="mr-1 h-4 w-4" /> Cancelar
          </Button>
        )}
        <Button type="submit" disabled={salvando}>
          <Save className="mr-1 h-4 w-4" /> {inicial ? "Salvar alterações" : "Registrar reativação"}
        </Button>
      </div>
    </form>
  );
}

export function ModalSimples({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onMouseDown={onFechar}>
      <div className="my-8 w-full max-w-4xl rounded-xl border bg-card p-5 shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <button onClick={onFechar} className="text-muted-foreground hover:text-foreground" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
