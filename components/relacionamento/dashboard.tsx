"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, BadgePercent, CalendarRange, CheckCircle2, Minus, Users, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CAMPO_PESSOA_LABEL,
  CampoPessoa,
  NOMES_MES,
  RelReativacao,
  agrupar,
  ehPropria,
  brl,
  brlCurto,
  hojeISO,
  periodoAnterior,
  qtdReat,
  resumoDe,
} from "@/lib/relacionamento";

const CORES = ["#2563eb", "#0ea5e9", "#14b8a6", "#8b5cf6", "#f59e0b", "#ef4444", "#64748b", "#ec4899"];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function presets() {
  const h = new Date();
  const y = h.getFullYear();
  const m = h.getMonth();
  const mais = (dias: number) => iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() + dias));
  const trimIni = Math.floor(m / 3) * 3;
  return [
    { id: "mes", nome: "Este mês", de: iso(new Date(y, m, 1)), ate: iso(new Date(y, m + 1, 0)) },
    { id: "mespassado", nome: "Mês passado", de: iso(new Date(y, m - 1, 1)), ate: iso(new Date(y, m, 0)) },
    { id: "30", nome: "Últimos 30 dias", de: mais(-29), ate: hojeISO() },
    { id: "tri", nome: "Trimestre", de: iso(new Date(y, trimIni, 1)), ate: iso(new Date(y, trimIni + 3, 0)) },
    { id: "ano", nome: "Este ano", de: `${y}-01-01`, ate: `${y}-12-31` },
    { id: "tudo", nome: "Tudo", de: "2000-01-01", ate: "2100-12-31" },
  ];
}

function Delta({ atual, antes }: { atual: number; antes: number }) {
  if (!antes) return <span className="text-xs text-muted-foreground">sem base anterior</span>;
  const p = ((atual - antes) / antes) * 100;
  const Icon = p > 0.5 ? ArrowUpRight : p < -0.5 ? ArrowDownRight : Minus;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", p > 0.5 ? "text-emerald-600" : p < -0.5 ? "text-red-500" : "text-muted-foreground")}>
      <Icon className="h-3.5 w-3.5" />
      {Math.abs(p).toFixed(0)}% vs. período anterior
    </span>
  );
}

function Kpi({ titulo, valor, icon: Icon, cor, rodape }: { titulo: string; valor: string; icon: typeof Users; cor: string; rodape: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{titulo}</span>
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg", cor)}>
          <Icon className="h-5 w-5" />
        </span>
      </div>
      <div className="mt-2 text-2xl font-bold tracking-tight">{valor}</div>
      <div className="mt-1">{rodape}</div>
    </div>
  );
}

function Painel({ titulo, sub, children, className }: { titulo: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl border bg-card p-4 shadow-sm", className)}>
      <div className="mb-3">
        <div className="font-semibold">{titulo}</div>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

function Rosca({ dados }: { dados: { nome: string; qtd: number }[] }) {
  const lista = dados.slice(0, 7);
  const total = dados.reduce((t, d) => t + d.qtd, 0);
  if (!total) return <div className="py-10 text-center text-sm text-muted-foreground">Sem dados no período.</div>;
  return (
    <div className="flex items-center gap-3">
      <div className="h-36 w-36 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={lista} dataKey="qtd" nameKey="nome" innerRadius={38} outerRadius={64} paddingAngle={2} stroke="none">
              {lista.map((_, i) => (
                <Cell key={i} fill={CORES[i % CORES.length]} />
              ))}
            </Pie>
            <Tooltip formatter={(v) => [`${v} (${(((v as number) / total) * 100).toFixed(0)}%)`, ""]} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="min-w-0 flex-1 space-y-1 text-xs">
        {lista.map((d, i) => (
          <li key={d.nome} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CORES[i % CORES.length] }} />
            <span className="truncate">{d.nome}</span>
            <span className="ml-auto font-medium tabular-nums">{((d.qtd / total) * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * colaboradores: nomes do menu "Colaboradores" (quem não está nele aparece como "OUTROS (CONSULTORES)").
 * somenteMeu: colaborador comum vê só os próprios números (o banco já filtra; aqui esconde o que compara pessoas).
 */
export function Dashboard({ reativacoes, colaboradores, somenteMeu }: { reativacoes: RelReativacao[]; colaboradores?: string[]; somenteMeu?: boolean }) {
  const lista = useMemo(presets, []);
  const [de, setDe] = useState(() => lista.find((p) => p.id === "mes")!.de);
  const [ate, setAte] = useState(() => lista.find((p) => p.id === "mes")!.ate);
  const [campo, setCampo] = useState<CampoPessoa>("novo_consultor");
  const [busca, setBusca] = useState("");

  // Contando por colaborador (ou na visão "meu desempenho"): só vale quando a pessoa é acompanhamento E novo consultor
  const soPropria = campo === "acompanhamento" || !!somenteMeu;
  const doPeriodo = useMemo(
    () => reativacoes.filter((r) => r.data_ref >= de && r.data_ref <= ate && (!soPropria || ehPropria(r))),
    [reativacoes, de, ate, soPropria]
  );
  const base = useMemo(() => {
    const b = busca.trim().toUpperCase();
    return b ? doPeriodo.filter((r) => ((r[campo] as string) || "").includes(b)) : doPeriodo;
  }, [doPeriodo, busca, campo]);
  const ant = useMemo(() => {
    const p = periodoAnterior(de, ate);
    return resumoDe(reativacoes.filter((r) => r.data_ref >= p.de && r.data_ref <= p.ate && (!soPropria || ehPropria(r))));
  }, [reativacoes, de, ate, soPropria]);

  const r = useMemo(() => resumoDe(base), [base]);
  const baseP = useMemo(
    () =>
      campo === "acompanhamento" && colaboradores?.length
        ? base.map((x) => (x.acompanhamento && !colaboradores.includes(x.acompanhamento) ? { ...x, acompanhamento: "OUTROS (CONSULTORES)" } : x))
        : base,
    [base, campo, colaboradores]
  );
  const ranking = useMemo(() => agrupar(baseP, campo), [baseP, campo]);

  // evolução: por dia se o período for curto, senão por mês
  const evolucao = useMemo(() => {
    const dias = (new Date(ate).getTime() - new Date(de).getTime()) / 86400000;
    const porDia = dias <= 62 && dias >= 0;
    const m = new Map<string, { chave: string; rotulo: string; qtd: number; valor: number }>();
    for (const x of base) {
      const chave = porDia ? x.data_ref : x.data_ref.slice(0, 7);
      const rotulo = porDia ? x.data_ref.slice(8, 10) + "/" + x.data_ref.slice(5, 7) : `${NOMES_MES[+x.data_ref.slice(5, 7) - 1]}/${x.data_ref.slice(2, 4)}`;
      const a = m.get(chave) ?? { chave, rotulo, qtd: 0, valor: 0 };
      a.qtd += qtdReat(x);
      a.valor += x.promocional ?? 0;
      m.set(chave, a);
    }
    return Array.from(m.values()).sort((a, b) => a.chave.localeCompare(b.chave));
  }, [base, de, ate]);

  // matriz "Resumo": pessoa x mês
  const matriz = useMemo(() => {
    const meses = Array.from(new Set(baseP.map((x) => x.data_ref.slice(0, 7)))).sort();
    const linhas = new Map<string, { nome: string; porMes: Record<string, { qtd: number; valor: number }>; qtd: number; valor: number }>();
    for (const x of baseP) {
      const nome = (x[campo] as string) || "Sem informação";
      const l = linhas.get(nome) ?? { nome, porMes: {}, qtd: 0, valor: 0 };
      const mk = x.data_ref.slice(0, 7);
      const c = (l.porMes[mk] ??= { qtd: 0, valor: 0 });
      c.qtd += qtdReat(x);
      c.valor += x.promocional ?? 0;
      l.qtd += qtdReat(x);
      l.valor += x.promocional ?? 0;
      linhas.set(nome, l);
    }
    return { meses, linhas: Array.from(linhas.values()).sort((a, b) => b.qtd - a.qtd) };
  }, [baseP, campo]);

  const topo = ranking.slice(0, 10).map((x) => ({ ...x, nome: x.nome.length > 18 ? x.nome.slice(0, 17) + "…" : x.nome }));
  const mostrarMeses = matriz.meses.length <= 12;

  return (
    <div className="space-y-5">
      {/* filtros */}
      <div className="rounded-xl border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap gap-1.5">
            {lista.map((p) => {
              const ativo = p.de === de && p.ate === ate;
              return (
                <button
                  key={p.id}
                  onClick={() => {
                    setDe(p.de);
                    setAte(p.ate);
                  }}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition",
                    ativo ? "border-blue-600 bg-blue-600 text-white" : "hover:border-blue-500/60 hover:bg-blue-500/5"
                  )}
                >
                  {p.nome}
                </button>
              );
            })}
          </div>
          <div className="flex items-end gap-2">
            <CalendarRange className="mb-2 h-4 w-4 text-muted-foreground" />
            <label className="text-xs text-muted-foreground">
              De
              <input type="date" value={de.startsWith("2000") ? "" : de} onChange={(e) => e.target.value && setDe(e.target.value)} className="mt-0.5 block h-9 rounded-md border bg-background px-2 text-sm" />
            </label>
            <label className="text-xs text-muted-foreground">
              Até
              <input type="date" value={ate.startsWith("2100") ? "" : ate} onChange={(e) => e.target.value && setAte(e.target.value)} className="mt-0.5 block h-9 rounded-md border bg-background px-2 text-sm" />
            </label>
          </div>
          {!somenteMeu && (
          <div className="ml-auto flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted-foreground">
              Contar por
              <select value={campo} onChange={(e) => setCampo(e.target.value as CampoPessoa)} className="mt-0.5 block h-9 rounded-md border bg-background px-2 text-sm">
                {(Object.keys(CAMPO_PESSOA_LABEL) as CampoPessoa[]).map((c) => (
                  <option key={c} value={c}>
                    {CAMPO_PESSOA_LABEL[c]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted-foreground">
              Filtrar pessoa
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome…" className="mt-0.5 block h-9 w-40 rounded-md border bg-background px-2 text-sm" />
            </label>
          </div>
          )}
        </div>
      </div>

      {soPropria && (
        <p className="rounded-md border border-blue-500/30 bg-blue-500/5 px-3 py-2 text-xs text-muted-foreground">
          Contando só as reativações próprias: aquelas em que a pessoa é o <b>acompanhamento e também o novo consultor</b>. Quando ela apenas acompanha o associado de outro consultor, não entra na conta.
        </p>
      )}

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo="Reativações (soma da coluna Reativou)" valor={String(r.qtd)} icon={Users} cor="bg-blue-600/10 text-blue-600" rodape={<span className="flex flex-col gap-0.5"><span className="text-xs text-muted-foreground">{r.linhas} linhas / associados no período</span>{!busca && <Delta atual={r.qtd} antes={ant.qtd} />}</span>} />
        <Kpi titulo="Valor promocional" valor={brl(r.valor)} icon={Wallet} cor="bg-emerald-600/10 text-emerald-600" rodape={busca ? <span className="text-xs text-muted-foreground">soma das mensalidades</span> : <Delta atual={r.valor} antes={ant.valor} />} />
        <Kpi titulo="Ticket médio" valor={brl(r.ticket)} icon={BadgePercent} cor="bg-violet-600/10 text-violet-600" rodape={<span className="text-xs text-muted-foreground">por linha (associado)</span>} />
        <Kpi titulo="Pagamento confirmado" valor={`${r.pctPago.toFixed(0)}%`} icon={CheckCircle2} cor="bg-teal-600/10 text-teal-600" rodape={<span className="text-xs text-muted-foreground">com data de pagamento</span>} />
      </div>

      {r.qtd === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center text-muted-foreground">Nenhuma reativação neste período.</div>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-3">
            <Painel titulo="Evolução" sub="Quantidade (barras) e valor promocional (linha)" className={somenteMeu ? "xl:col-span-3" : "xl:col-span-2"}>
              <div className="h-72">
                <ResponsiveContainer>
                  <ComposedChart data={evolucao} margin={{ left: -10, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,.25)" />
                    <XAxis dataKey="rotulo" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="q" tick={{ fontSize: 11 }} allowDecimals={false} />
                    <YAxis yAxisId="v" orientation="right" tick={{ fontSize: 11 }} tickFormatter={(v) => brlCurto(v as number)} width={70} />
                    <Tooltip formatter={(v, n) => (n === "Valor" ? brl(v as number) : v)} />
                    <Bar yAxisId="q" dataKey="qtd" name="Reativações" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="v" dataKey="valor" name="Valor" stroke="#14b8a6" strokeWidth={2} dot={{ r: 3 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Painel>
            {!somenteMeu && (
            <Painel titulo={`Ranking — ${CAMPO_PESSOA_LABEL[campo]}`} sub="Top 10 por quantidade">
              <div className="h-72">
                <ResponsiveContainer>
                  <BarChart data={topo} layout="vertical" margin={{ left: 0, right: 16 }}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="nome" width={110} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v, n) => (n === "valor" ? brl(v as number) : v)} />
                    <Bar dataKey="qtd" name="Reativações" fill="#2563eb" radius={[0, 4, 4, 0]} label={{ position: "right", fontSize: 11 }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Painel>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Painel titulo="Script usado">
              <Rosca dados={agrupar(base, "script_usado")} />
            </Painel>
            <Painel titulo="Categoria">
              <Rosca dados={agrupar(base, "categoria")} />
            </Painel>
            <Painel titulo="Dificuldade">
              <Rosca dados={agrupar(base, "dificuldade")} />
            </Painel>
            <Painel titulo="Manutenção" sub="Situação da manutenção do veículo">
              <Rosca dados={agrupar(base, "manutencao")} />
            </Painel>
          </div>

          <Painel titulo={`Resumo por ${CAMPO_PESSOA_LABEL[campo].toLowerCase()}`} sub="Soma de reativações (coluna Reativou) e valor promocional, mês a mês (o antigo RESUMO da planilha)">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="sticky left-0 bg-card py-2 pr-3 font-medium">{CAMPO_PESSOA_LABEL[campo]}</th>
                    {mostrarMeses &&
                      matriz.meses.map((m) => (
                        <th key={m} className="px-2 py-2 text-right font-medium">
                          {NOMES_MES[+m.slice(5, 7) - 1]}/{m.slice(2, 4)}
                        </th>
                      ))}
                    <th className="px-2 py-2 text-right font-medium">Total</th>
                    <th className="px-2 py-2 text-right font-medium">Valor promocional</th>
                  </tr>
                </thead>
                <tbody>
                  {matriz.linhas.map((l) => (
                    <tr key={l.nome} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="sticky left-0 whitespace-nowrap bg-card py-1.5 pr-3 font-medium">{l.nome}</td>
                      {mostrarMeses &&
                        matriz.meses.map((m) => (
                          <td key={m} className="px-2 py-1.5 text-right tabular-nums text-muted-foreground" title={l.porMes[m] ? brl(l.porMes[m].valor) : ""}>
                            {l.porMes[m]?.qtd ?? "–"}
                          </td>
                        ))}
                      <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{l.qtd}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{brl(l.valor)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 font-semibold">
                    <td className="sticky left-0 bg-card py-2 pr-3">Total</td>
                    {mostrarMeses &&
                      matriz.meses.map((m) => (
                        <td key={m} className="px-2 py-2 text-right tabular-nums">
                          {matriz.linhas.reduce((t, l) => t + (l.porMes[m]?.qtd ?? 0), 0)}
                        </td>
                      ))}
                    <td className="px-2 py-2 text-right tabular-nums">{r.qtd}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{brl(r.valor)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Painel>
        </>
      )}
    </div>
  );
}
