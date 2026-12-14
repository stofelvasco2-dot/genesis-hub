"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";

export type RelReativacao = {
  id: string;
  mes_ref: string;
  data_ref: string;
  associado: string;
  placa: string | null;
  dt_adesao: string | null;
  ultimo_boleto: string | null;
  data_reativacao: string | null;
  venc: number | null;
  mensalidade: number | null;
  promocional: number | null;
  data_pgto: string | null;
  vistoria: string | null;
  manutencao: string | null;
  acompanhamento: string | null;
  consultor: string | null;
  novo_consultor: string | null;
  categoria: string | null;
  situacao_atual: string | null;
  situacao_sistema: string | null;
  script_usado: string | null;
  reativou: number | null;
  dificuldade: string | null;
  observacoes: string | null;
  created_at: string;
};

export type RelOpcao = { id: string; grupo: string; valor: string; ordem: number; ativo: boolean };

export type GrupoOpcao =
  | "vistoria"
  | "manutencao"
  | "categoria"
  | "situacao_atual"
  | "situacao_sistema"
  | "script"
  | "dificuldade"
  | "consultor"
  | "acompanhamento";

export const GRUPOS: { id: GrupoOpcao; titulo: string; ajuda: string }[] = [
  { id: "acompanhamento", titulo: "Colaboradores", ajuda: "Equipe interna que registra e acompanha as reativações (não coloque consultores aqui)." },
  { id: "consultor", titulo: "Consultores", ajuda: "Consultores de vendas. Usado em Consultor e Novo consultor." },
  { id: "script", titulo: "Scripts usados", ajuda: "Como o contato foi feito." },
  { id: "categoria", titulo: "Categorias", ajuda: "Tipo de veículo." },
  { id: "vistoria", titulo: "Vistoria", ajuda: "Situação da vistoria." },
  { id: "manutencao", titulo: "Manutenção", ajuda: "Situação da manutenção." },
  { id: "situacao_atual", titulo: "Situação atual", ajuda: "Como o associado está agora." },
  { id: "situacao_sistema", titulo: "Situação no sistema", ajuda: "Situação antes da reativação." },
  { id: "dificuldade", titulo: "Dificuldade", ajuda: "Quão difícil foi reativar." },
];

/** Coluna da tabela que usa cada grupo (usado ao renomear uma opção). */
export const COLUNAS_DO_GRUPO: Record<GrupoOpcao, (keyof RelReativacao)[]> = {
  vistoria: ["vistoria"],
  manutencao: ["manutencao"],
  categoria: ["categoria"],
  situacao_atual: ["situacao_atual"],
  situacao_sistema: ["situacao_sistema"],
  script: ["script_usado"],
  dificuldade: ["dificuldade"],
  consultor: ["consultor", "novo_consultor"],
  acompanhamento: ["acompanhamento"],
};

export const NOMES_MES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const brlCurto = (n: number) =>
  n >= 1000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl(n);

export function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Nome/valor padronizado: maiúsculo, sem espaços repetidos. */
export const padronizar = (v: string) => v.replace(/\s+/g, " ").trim().toUpperCase();

/** Para comparar nomes ignorando acento, maiúscula e espaço repetido. */
export const semAcento = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

export type DadosReativacao = Partial<Omit<RelReativacao, "id" | "created_at" | "mes_ref" | "data_ref">> & {
  associado: string;
};

export function useRelacionamento(userId?: string) {
  const [reativacoes, setReativacoes] = useState<RelReativacao[]>([]);
  const [opcoes, setOpcoes] = useState<RelOpcao[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase) {
      setErro("Supabase não configurado.");
      setLoading(false);
      return;
    }
    // O Supabase devolve no máximo 1000 linhas por consulta: busca em páginas.
    const todas: RelReativacao[] = [];
    let falha: string | null = null;
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase
        .from("rel_reativacoes")
        .select("*")
        .order("data_ref", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id") // desempate: sem isso a paginação pode repetir ou pular linhas
        .range(de, de + 999);
      if (error) {
        falha =
          error.code === "42P01" || error.message.includes("does not exist")
            ? "As tabelas do Relacionamento Hub ainda não existem. Rode o arquivo supabase_relacionamento.sql no SQL Editor do Supabase."
            : error.message;
        break;
      }
      todas.push(...((data as RelReativacao[]) || []));
      if (!data || data.length < 1000) break;
    }
    const op = await supabase.from("rel_opcoes").select("*").order("grupo").order("ordem").order("valor");
    if (falha) setErro(falha);
    else {
      setErro(null);
      setReativacoes(todas);
      setOpcoes(op.error ? [] : ((op.data as RelOpcao[]) || []));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [refresh]);

  const opcoesDo = useCallback(
    (g: GrupoOpcao, incluirInativas = false) =>
      opcoes.filter((o) => o.grupo === g && (incluirInativas || o.ativo)).map((o) => o.valor),
    [opcoes]
  );

  /** Valores novos digitados em campos "criáveis" entram sozinhos nos menus. */
  async function registrarOpcoes(dados: DadosReativacao) {
    if (!supabase) return;
    const novos: { grupo: GrupoOpcao; valor: string }[] = [];
    const checa = (g: GrupoOpcao, v?: string | null) => {
      if (v && !opcoes.some((o) => o.grupo === g && o.valor === v)) novos.push({ grupo: g, valor: v });
    };
    checa("consultor", dados.consultor);
    checa("consultor", dados.novo_consultor);
    checa("script", dados.script_usado);
    const unicos = Array.from(new Map(novos.map((n) => [n.grupo + "|" + n.valor, n])).values());
    if (unicos.length) await supabase.from("rel_opcoes").upsert(unicos, { onConflict: "grupo,valor", ignoreDuplicates: true });
  }

  async function salvar(dados: DadosReativacao, id?: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const associado = padronizar(dados.associado);
    if (!associado) return "Informe o nome do associado.";
    const dataRef = dados.data_reativacao || hojeISO();
    const limpo: DadosReativacao = {
      ...dados,
      associado,
      placa: dados.placa ? dados.placa.replace(/[^A-Za-z0-9]/g, "").toUpperCase() : null,
      acompanhamento: dados.acompanhamento ? padronizar(dados.acompanhamento) : null,
      consultor: dados.consultor ? padronizar(dados.consultor) : null,
      novo_consultor: dados.novo_consultor ? padronizar(dados.novo_consultor) : null,
      script_usado: dados.script_usado ? padronizar(dados.script_usado) : null,
    };
    const linha = { ...limpo, data_ref: dataRef, mes_ref: dataRef.slice(0, 7) + "-01" };
    await registrarOpcoes(limpo);
    const { error } = id
      ? await supabase.from("rel_reativacoes").update(linha).eq("id", id)
      : await supabase.from("rel_reativacoes").insert([{ ...linha, created_by: userId || null }]);
    if (error) return error.message;
    await refresh();
    return null;
  }

  async function excluir(id: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const { error, count } = await supabase.from("rel_reativacoes").delete({ count: "exact" }).eq("id", id);
    if (error) return error.message;
    if (!count) return "Só Gestor ou Admin master pode excluir.";
    await refresh();
    return null;
  }

  // ---- menus de opções ----
  async function adicionarOpcao(grupo: GrupoOpcao, valor: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const v = padronizar(valor);
    if (!v) return "Digite o nome da opção.";
    if (opcoes.some((o) => o.grupo === grupo && o.valor === v)) return "Essa opção já existe.";
    const { error } = await supabase.from("rel_opcoes").insert([{ grupo, valor: v }]);
    if (error) return error.message;
    await refresh();
    return null;
  }

  async function renomearOpcao(o: RelOpcao, novo: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const v = padronizar(novo);
    if (!v) return "Digite o novo nome.";
    if (v === o.valor) return null;
    if (opcoes.some((x) => x.grupo === o.grupo && x.valor === v)) return "Já existe uma opção com esse nome.";
    const { error } = await supabase.from("rel_opcoes").update({ valor: v }).eq("id", o.id);
    if (error) return error.message;
    // mantém o histórico coerente: troca o nome também nas reativações já cadastradas
    for (const col of COLUNAS_DO_GRUPO[o.grupo as GrupoOpcao] ?? []) {
      await supabase.from("rel_reativacoes").update({ [col]: v }).eq(col, o.valor);
    }
    await refresh();
    return null;
  }

  async function alternarOpcao(o: RelOpcao): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const { error } = await supabase.from("rel_opcoes").update({ ativo: !o.ativo }).eq("id", o.id);
    if (error) return error.message;
    await refresh();
    return null;
  }

  async function excluirOpcao(o: RelOpcao): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const emUso = (COLUNAS_DO_GRUPO[o.grupo as GrupoOpcao] ?? []).some((c) =>
      reativacoes.some((r) => r[c] === o.valor)
    );
    if (emUso) return "Essa opção já foi usada em reativações. Desative em vez de excluir.";
    const { error } = await supabase.from("rel_opcoes").delete().eq("id", o.id);
    if (error) return error.message;
    await refresh();
    return null;
  }

  return { reativacoes, opcoes, opcoesDo, loading, erro, refresh, salvar, excluir, adicionarOpcao, renomearOpcao, alternarOpcao, excluirOpcao };
}

/* ------------------------- Cálculos do dashboard ------------------------- */

export type CampoPessoa = "novo_consultor" | "acompanhamento" | "consultor";

export const CAMPO_PESSOA_LABEL: Record<CampoPessoa, string> = {
  novo_consultor: "Novo consultor",
  acompanhamento: "Colaborador (acompanhamento)",
  consultor: "Consultor anterior",
};

/**
 * Reativação "própria" da colaboradora: ela é o acompanhamento E o novo consultor.
 * Quando só acompanha o associado de outro consultor, não conta para ela.
 */
export const ehPropria = (r: RelReativacao) =>
  !!r.acompanhamento && !!r.novo_consultor && semAcento(r.acompanhamento) === semAcento(r.novo_consultor);

/** Quantas reativações a linha representa (coluna REATIVOU; vazio conta como 0, igual à soma da planilha). */
export const qtdReat = (r: RelReativacao) => Math.max(r.reativou ?? 0, 0);

export type Agrupado = { nome: string; qtd: number; linhas: number; valor: number };

export function agrupar(lista: RelReativacao[], campo: keyof RelReativacao, vazio = "Sem informação"): Agrupado[] {
  const m = new Map<string, Agrupado>();
  for (const r of lista) {
    const k = (r[campo] as string | null) || vazio;
    const a = m.get(k) ?? { nome: k, qtd: 0, linhas: 0, valor: 0 };
    a.qtd += qtdReat(r);
    a.linhas += 1;
    a.valor += r.promocional ?? 0;
    m.set(k, a);
  }
  return Array.from(m.values()).sort((a, b) => b.qtd - a.qtd || b.valor - a.valor);
}

export function resumoDe(lista: RelReativacao[]) {
  const linhas = lista.length;
  const qtd = lista.reduce((t, r) => t + qtdReat(r), 0);
  const valor = lista.reduce((t, r) => t + (r.promocional ?? 0), 0);
  // desconto só onde o valor promocional foi preenchido (zero costuma ser "não preenchido")
  const comMens = lista.filter((r) => r.mensalidade != null && r.promocional != null && r.promocional > 0);
  const desconto = comMens.length ? comMens.reduce((t, r) => t + ((r.mensalidade ?? 0) - (r.promocional ?? 0)), 0) / comMens.length : 0;
  const pagos = lista.filter((r) => !!r.data_pgto).length;
  const facil = lista.filter((r) => r.dificuldade === "FÁCIL").length;
  return {
    qtd,
    linhas,
    valor,
    ticket: linhas ? valor / linhas : 0,
    desconto,
    pctPago: linhas ? (pagos / linhas) * 100 : 0,
    pctFacil: linhas ? (facil / linhas) * 100 : 0,
    multiplas: lista.filter((r) => (r.reativou ?? 0) > 1).length,
  };
}

/** Período anterior com a mesma duração (para comparar). */
export function periodoAnterior(de: string, ate: string) {
  const d1 = new Date(de + "T00:00:00");
  const d2 = new Date(ate + "T00:00:00");
  const dias = Math.round((d2.getTime() - d1.getTime()) / 86400000) + 1;
  const fim = new Date(d1.getTime() - 86400000);
  const ini = new Date(fim.getTime() - (dias - 1) * 86400000);
  const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { de: f(ini), ate: f(fim) };
}

export function useMeses(reativacoes: RelReativacao[]) {
  return useMemo(() => Array.from(new Set(reativacoes.map((r) => r.mes_ref.slice(0, 7)))).sort().reverse(), [reativacoes]);
}
