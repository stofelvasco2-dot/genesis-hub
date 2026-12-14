"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";

export type TipoItem = "duravel" | "consumivel";
export type StatusAlocacao = "reservado" | "retirado" | "entregue" | "devolvido" | "problema" | "cancelado";
export type TipoMov =
  | "entrada"
  | "saida"
  | "retirada"
  | "devolucao"
  | "ajuste"
  | "perda"
  | "defeito"
  | "extravio"
  | "encontrado"
  | "reparo"
  | "descarte"
  | "edicao";

export type ModoCodigo = "nenhum" | "unico" | "individual";

export type EstItem = {
  id: string;
  nome: string;
  modo_codigo?: ModoCodigo;
  codigo_unico?: string | null;
  categoria: string;
  tipo: TipoItem;
  quantidade_total: number;
  estoque_minimo: number;
  local_armazenamento: string | null;
  descricao: string | null;
  ativo: boolean;
  arquivado_em: string | null;
  created_at: string;
};

/** Uma unidade com código de etiqueta (só itens com modo "individual"). */
export type EstUnidade = {
  id: string;
  item_id: string;
  codigo: string;
  baixada: boolean;
  baixada_em: string | null;
  motivo_baixa: string | null;
  created_at: string;
};

/** Liga um código a uma retirada; resultado null = ainda não voltou. */
export type EstAlocUnidade = {
  alocacao_id: string;
  unidade_id: string;
  resultado: "ok" | "defeito" | "extraviado" | null;
  devolvida_em: string | null;
};

export type EstSolicitante = {
  id: string;
  nome: string;
  setor: string | null;
  telefone: string | null;
  created_at: string;
};

export type EstDevolucao = {
  id: string;
  alocacao_id: string;
  quantidade_devolvida: number;
  quantidade_defeito: number;
  quantidade_extraviada: number;
  obs: string | null;
  registrado_por: string | null;
  created_at: string;
  codigos?: { ok?: string[]; defeito?: string[]; extraviado?: string[] } | null;
};

export type EstDefeito = {
  id: string;
  unidade_id?: string | null;
  item_id: string;
  alocacao_id: string | null;
  solicitante_id: string | null;
  solicitante_nome: string | null;
  evento: string | null;
  quantidade: number;
  descricao: string;
  status: "em_defeito" | "apto" | "descartado";
  registrado_por: string | null;
  created_at: string;
  decidido_por: string | null;
  decidido_em: string | null;
  obs_decisao: string | null;
};

export type EstEvento = {
  id: string;
  nome: string;
  local_evento: string | null;
  data_inicio: string;
  data_fim: string;
  observacoes: string | null;
  created_at: string;
};

export type EstResponsavel = {
  id: string;
  nome: string;
  email: string | null;
  user_id: string | null;
  externo: boolean;
  created_at: string;
};

export type LinhaEvento = {
  item_id: string;
  devolver_ate: string | null;
  quantidade: number;
  solicitante_nome: string;
  setor?: string | null;
  telefone?: string | null;
};

export type EstAlocacao = {
  id: string;
  evento_id: string | null;
  item_id: string;
  evento: string;
  local_evento: string | null;
  data_inicio: string; // yyyy-MM-dd
  data_fim: string;
  quantidade: number;
  devolver_ate: string | null; // yyyy-MM-dd
  solicitante_id: string | null;
  responsavel_nome: string | null; // nome do solicitante
  status: StatusAlocacao;
  observacoes: string | null;
  retirado_em: string | null;
  retirado_por: string | null;
  created_at: string;
};

export type EstMov = {
  id: string;
  item_id: string;
  alocacao_id: string | null;
  tipo: TipoMov;
  quantidade: number;
  motivo: string | null;
  user_id: string | null;
  solicitante_id: string | null;
  solicitante_nome: string | null;
  detalhes: Record<string, unknown> | null;
  created_at: string;
};

export const CATEGORIAS_ESTOQUE = [
  "Banner / Lona",
  "Tenda / Estrutura",
  "Brinde",
  "Material impresso",
  "Equipamento",
  "Uniforme",
  "Mobiliário",
  "Outros",
];

export const STATUS_LABEL: Record<StatusAlocacao, string> = {
  reservado: "Reservado",
  retirado: "Retirado",
  entregue: "Entregue",
  devolvido: "Devolvido",
  problema: "Devolvido c/ problema",
  cancelado: "Cancelado",
};

export const STATUS_COLOR: Record<StatusAlocacao, string> = {
  reservado: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30",
  retirado: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  entregue: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  devolvido: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  problema: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30",
  cancelado: "bg-slate-500/15 text-slate-500 border-slate-500/30",
};

export const MOV_LABEL: Record<TipoMov, string> = {
  entrada: "Entrada",
  saida: "Saída",
  retirada: "Retirada p/ evento",
  devolucao: "Devolução",
  ajuste: "Ajuste",
  perda: "Perda",
  defeito: "Defeito",
  extravio: "Extravio",
  encontrado: "Encontrado",
  reparo: "Marcado como apto",
  descarte: "Descartado",
  edicao: "Alteração",
};

/** Hoje no formato yyyy-MM-dd (horário local). */
export function hojeISO() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Duas faixas de data (yyyy-MM-dd, inclusivas) se sobrepõem? */
export function periodosSobrepoem(aIni: string, aFim: string, bIni: string, bFim: string) {
  return aIni <= bFim && bIni <= aFim;
}

/**
 * Uma alocação "ocupa" o item quando:
 *  - durável: reservado ou retirado (ainda não voltou)
 *  - consumível: apenas reservado (ao retirar, o estoque já foi baixado)
 */
export function ocupaEstoque(a: EstAlocacao, item: EstItem) {
  if (item.tipo === "consumivel") return a.status === "reservado";
  return a.status === "reservado" || a.status === "retirado";
}

/** Item retirado e ainda não devolvido continua ocupado até voltar (mesmo após a data fim). */
/** Data limite combinada para devolução (padrão: fim do evento). */
export function prazoDevolucao(a: EstAlocacao) {
  return a.devolver_ate || a.data_fim;
}

export function fimEfetivo(a: EstAlocacao) {
  const fim = a.devolver_ate && a.devolver_ate > a.data_fim ? a.devolver_ate : a.data_fim;
  if (a.status !== "retirado") return fim;
  const hoje = hojeISO();
  return fim > hoje ? fim : hoje;
}

/** Quanto de cada reserva ainda não voltou (quantidade − devoluções em etapas). */
export function mapaSaldos(alocacoes: EstAlocacao[], devolucoes: EstDevolucao[]) {
  const dev = new Map<string, number>();
  for (const d of devolucoes) {
    dev.set(d.alocacao_id, (dev.get(d.alocacao_id) || 0) + d.quantidade_devolvida + d.quantidade_defeito + d.quantidade_extraviada);
  }
  const out = new Map<string, number>();
  for (const a of alocacoes) out.set(a.id, a.quantidade - (dev.get(a.id) || 0));
  return out;
}

/** Unidades em defeito (ainda indisponíveis) de um item. */
export function defeitoAtivo(itemId: string, defeitos: EstDefeito[]) {
  return defeitos.filter((d) => d.item_id === itemId && d.status === "em_defeito").reduce((s, d) => s + d.quantidade, 0);
}

/** Quantidade comprometida do item dentro de um período. */
export function quantidadeComprometida(
  item: EstItem,
  alocacoes: EstAlocacao[],
  ini: string,
  fim: string,
  ignorarId?: string,
  saldos?: Map<string, number>
) {
  return alocacoes
    .filter(
      (a) =>
        a.item_id === item.id &&
        a.id !== ignorarId &&
        ocupaEstoque(a, item) &&
        periodosSobrepoem(a.data_inicio, fimEfetivo(a), ini, fim)
    )
    .reduce((s, a) => s + (saldos?.get(a.id) ?? a.quantidade), 0);
}

/** Disponível agora (hoje): total − defeitos − reservas/retiradas em aberto que cobrem a data atual. */
export function disponivelHoje(
  item: EstItem,
  alocacoes: EstAlocacao[],
  saldos?: Map<string, number>,
  defeitos: EstDefeito[] = []
) {
  const hoje = hojeISO();
  const usado = alocacoes
    .filter((a) => {
      if (a.item_id !== item.id || !ocupaEstoque(a, item)) return false;
      if (a.status === "retirado") return true; // está fora até devolver
      return periodosSobrepoem(a.data_inicio, fimEfetivo(a), hoje, hoje);
    })
    .reduce((s, a) => s + (saldos?.get(a.id) ?? a.quantidade), 0);
  return Math.max(item.quantidade_total - defeitoAtivo(item.id, defeitos) - usado, 0);
}

export function estaAtrasada(a: EstAlocacao, saldos?: Map<string, number>) {
  return a.status === "retirado" && prazoDevolucao(a) < hojeISO() && (saldos?.get(a.id) ?? a.quantidade) > 0;
}

/** Dias de atraso (0 se não está atrasada). */
export function diasAtraso(a: EstAlocacao) {
  if (a.status !== "retirado") return 0;
  const prazo = new Date(prazoDevolucao(a) + "T00:00:00");
  const hoje = new Date(hojeISO() + "T00:00:00");
  return Math.max(Math.round((hoje.getTime() - prazo.getTime()) / 86400000), 0);
}

/* ---------------- Histórico agrupado (uma linha por operação) ---------------- */

export type ChipHist = { txt: string; tom: "ok" | "warn" | "bad" | "info" };
export type EntradaHist = {
  id: string;
  quando: string;
  kind: string;
  titulo: string;
  chips: ChipHist[];
  solicitante: string | null;
  evento: string | null;
  obs: string | null;
  por: string | null;
  itemId: string;
  /** Códigos de etiqueta envolvidos (para filtrar o histórico por código). */
  codigos: string[];
};

const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

/**
 * Junta tudo que aconteceu com os itens numa linha do tempo legível:
 * cada devolução vira UM registro com o resumo (voltaram OK / defeito / extraviado).
 */
export function montarHistorico(movs: EstMov[], devolucoes: EstDevolucao[], alocacoes: EstAlocacao[]): EntradaHist[] {
  const aloc = new Map(alocacoes.map((a) => [a.id, a]));
  const comEtapas = new Set(devolucoes.map((d) => d.alocacao_id));
  const out: EntradaHist[] = [];

  for (const d of devolucoes) {
    const a = aloc.get(d.alocacao_id);
    if (!a) continue;
    const chips: ChipHist[] = [];
    const cj = (l?: string[]) => (l && l.length ? ` (${l.join(", ")})` : "");
    if (d.quantidade_devolvida > 0) chips.push({ txt: plural(d.quantidade_devolvida, "voltou OK", "voltaram OK") + cj(d.codigos?.ok), tom: "ok" });
    if (d.quantidade_defeito > 0) chips.push({ txt: plural(d.quantidade_defeito, "com defeito", "com defeito") + cj(d.codigos?.defeito), tom: "bad" });
    if (d.quantidade_extraviada > 0) chips.push({ txt: plural(d.quantidade_extraviada, "extraviado", "extraviados") + cj(d.codigos?.extraviado), tom: "bad" });
    out.push({
      id: "d-" + d.id,
      quando: d.created_at,
      kind: "devolucao",
      titulo: "Devolução",
      chips,
      solicitante: a.responsavel_nome,
      evento: a.evento,
      obs: d.obs,
      por: d.registrado_por,
      itemId: a.item_id,
      codigos: [...(d.codigos?.ok ?? []), ...(d.codigos?.defeito ?? []), ...(d.codigos?.extraviado ?? [])],
    });
  }

  for (const m of movs) {
    // devoluções novas já aparecem agrupadas acima
    if (["devolucao", "defeito", "extravio"].includes(m.tipo) && m.alocacao_id && comEtapas.has(m.alocacao_id)) continue;
    const a = m.alocacao_id ? aloc.get(m.alocacao_id) : undefined;
    const chips: ChipHist[] = [];
    if (m.tipo !== "edicao") {
      const q = Math.abs(m.quantidade);
      const sinal = m.quantidade < 0 ? "−" : ["ajuste", "entrada", "encontrado"].includes(m.tipo) ? "+" : "";
      const tom: ChipHist["tom"] = ["defeito", "extravio", "perda", "descarte"].includes(m.tipo)
        ? "bad"
        : ["devolucao", "reparo", "encontrado", "entrada"].includes(m.tipo)
          ? "ok"
          : "info";
      chips.push({ txt: `${sinal}${q} un.`, tom });
    }
    const cods = ((m.detalhes as { codigos?: string[] } | null)?.codigos ?? []) as string[];
    const cu = (m.detalhes as { codigo_unico?: string | null } | null)?.codigo_unico;
    if (cods.length) chips.push({ txt: `Código${cods.length > 1 ? "s" : ""}: ${cods.join(", ")}`, tom: "info" });
    else if (cu) chips.push({ txt: `Código: ${cu}`, tom: "info" });
    out.push({
      id: "m-" + m.id,
      quando: m.created_at,
      kind: m.tipo,
      titulo: MOV_LABEL[m.tipo],
      chips,
      solicitante: m.solicitante_nome,
      evento: a?.evento ?? ((m.detalhes as { evento?: string } | null)?.evento ?? null),
      obs: m.tipo === "retirada" ? null : m.motivo,
      por: m.user_id,
      itemId: m.item_id,
      codigos: cods.length ? cods : cu ? [cu] : [],
    });
  }

  return out.sort((x, y) => y.quando.localeCompare(x.quando));
}

export function useEstoque(userId?: string) {
  const [itens, setItens] = useState<EstItem[]>([]);
  const [alocacoes, setAlocacoes] = useState<EstAlocacao[]>([]);
  const [eventos, setEventos] = useState<EstEvento[]>([]);
  const [catsDb, setCatsDb] = useState<string[]>([]);
  const [responsaveis, setResponsaveis] = useState<EstResponsavel[]>([]);
  const [solicitantes, setSolicitantes] = useState<EstSolicitante[]>([]);
  const [devolucoes, setDevolucoes] = useState<EstDevolucao[]>([]);
  const [defeitos, setDefeitos] = useState<EstDefeito[]>([]);
  const [unidades, setUnidades] = useState<EstUnidade[]>([]);
  const [alocUnidades, setAlocUnidades] = useState<EstAlocUnidade[]>([]);
  const [movs, setMovs] = useState<EstMov[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase) {
      setErro("Supabase não configurado.");
      setLoading(false);
      return;
    }
    const [i, a, m, ev, cat, resp, sol, dev, def, uni, au] = await Promise.all([
      supabase.from("est_itens").select("*").order("nome"),
      supabase.from("est_alocacoes").select("*").order("data_inicio"),
      supabase.from("est_movimentacoes").select("*").order("created_at", { ascending: false }).limit(1000),
      supabase.from("est_eventos").select("*").order("data_inicio"),
      supabase.from("est_categorias").select("nome").order("nome"),
      supabase.from("est_responsaveis").select("*").order("nome"),
      supabase.from("est_solicitantes").select("*").order("nome"),
      supabase.from("est_devolucoes").select("*").order("created_at"),
      supabase.from("est_defeitos").select("*").order("created_at", { ascending: false }),
      supabase.from("est_unidades").select("*").order("codigo"),
      supabase.from("est_aloc_unidades").select("*"),
    ]);
    const firstErr = i.error || a.error || m.error || ev.error;
    if (firstErr) {
      setErro(
        firstErr.message.includes("does not exist") || firstErr.code === "42P01"
          ? "As tabelas do estoque ainda não existem. Rode o arquivo supabase_estoque.sql no SQL Editor do Supabase."
          : firstErr.message
      );
    } else {
      // As tabelas da v2 podem não existir ainda: avisa, mas não derruba a tela.
      const v2Faltando = sol.error || dev.error || def.error;
      setErro(
        v2Faltando
          ? "Faltam as novas tabelas do Comercial Hub. Rode o arquivo supabase_comercial_v2.sql no SQL Editor do Supabase."
          : null
      );
      setItens((i.data as EstItem[]) || []);
      setAlocacoes((a.data as EstAlocacao[]) || []);
      setMovs((m.data as EstMov[]) || []);
      setEventos((ev.data as EstEvento[]) || []);
      setResponsaveis(resp.error ? [] : ((resp.data as EstResponsavel[]) || []));
      setSolicitantes(sol.error ? [] : ((sol.data as EstSolicitante[]) || []));
      setDevolucoes(dev.error ? [] : ((dev.data as EstDevolucao[]) || []));
      setDefeitos(def.error ? [] : ((def.data as EstDefeito[]) || []));
      // Tabelas de código (supabase_comercial_codigos.sql): se ainda não existem, tudo segue sem código.
      setUnidades(uni.error ? [] : ((uni.data as EstUnidade[]) || []));
      setAlocUnidades(au.error ? [] : ((au.data as EstAlocUnidade[]) || []));
      // Se a tabela de categorias ainda não existir, cai nas categorias padrão.
      setCatsDb(cat.error ? [] : ((cat.data as { nome: string }[]) || []).map((c) => c.nome));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const saldos = useMemo(() => mapaSaldos(alocacoes, devolucoes), [alocacoes, devolucoes]);

  /** Chama uma função do banco, atualiza a tela e devolve a mensagem de erro (ou null). */
  async function rpc(nome: string, args: Record<string, unknown>): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const { error } = await supabase.rpc(nome, args);
    if (error) return error.message;
    await refresh();
    return null;
  }

  async function salvarItem(
    dados: Partial<EstItem> & { nome: string; codigos?: string[] },
    id?: string
  ): Promise<string | null> {
    return rpc("est_salvar_item", { p_id: id ?? null, p_dados: dados });
  }

  /** Item com histórico é arquivado (some das listas, mantém o histórico). */
  const arquivarItem = (id: string, arquivar: boolean) => rpc("est_arquivar_item", { p_id: id, p_arquivar: arquivar });
  const excluirItemDefinitivo = (id: string) => rpc("est_excluir_item_definitivo", { p_id: id });

  /** Entrada, perda, encontrado ou ajuste manual (validado e travado no banco). */
  const movimentarEstoque = (item: EstItem, tipo: "entrada" | "perda" | "ajuste" | "encontrado", quantidade: number, motivo: string) =>
    rpc("est_movimentar", { p_item: item.id, p_tipo: tipo, p_qtd: quantidade, p_motivo: motivo });

  // ---- reservas (tudo validado e travado no banco) ----
  const criarEvento = (
    ev: { nome: string; local_evento: string | null; data_inicio: string; data_fim: string; observacoes: string | null },
    linhas: LinhaEvento[]
  ) => rpc("est_criar_evento", { p_evento: ev, p_linhas: linhas });

  const adicionarLinhas = (ev: EstEvento, linhas: LinhaEvento[]) =>
    rpc("est_adicionar_linhas", { p_evento_id: ev.id, p_linhas: linhas });

  const editarAlocacao = (id: string, dados: Record<string, unknown>) =>
    rpc("est_editar_alocacao", { p_id: id, p_dados: dados });

  const editarEvento = (id: string, dados: Record<string, unknown>) =>
    rpc("est_editar_evento", { p_id: id, p_dados: dados });

  const retirar = (a: EstAlocacao, unidades?: string[]) =>
    rpc("est_retirar", unidades && unidades.length ? { p_id: a.id, p_unidades: unidades } : { p_id: a.id });

  const devolver = (
    a: EstAlocacao,
    devolvida: number,
    defeito: number,
    extraviada: number,
    obs: string,
    porCodigo?: { unidade: string; resultado: "ok" | "defeito" | "extraviado" }[]
  ) =>
    rpc("est_devolver", {
      p_id: a.id,
      p_devolvida: devolvida,
      p_defeito: defeito,
      p_extraviada: extraviada,
      p_obs: obs,
      ...(porCodigo && porCodigo.length ? { p_unidades: porCodigo } : {}),
    });

  const cancelarReserva = (a: EstAlocacao) => rpc("est_cancelar", { p_id: a.id });

  const excluirAlocacao = (id: string) => rpc("est_excluir_alocacao", { p_id: id });
  const excluirEvento = (id: string) => rpc("est_excluir_evento", { p_id: id });

  // ---- defeitos ----
  const registrarDefeito = (itemId: string, qtd: number, descricao: string) =>
    rpc("est_registrar_defeito", { p_item: itemId, p_qtd: qtd, p_desc: descricao });
  const defeitoUnidade = (unidadeId: string, descricao: string) =>
    rpc("est_defeito_unidade", { p_unidade: unidadeId, p_desc: descricao });
  const baixarUnidade = (unidadeId: string, motivo: string) => rpc("est_baixar_unidade", { p_unidade: unidadeId, p_motivo: motivo });
  const decidirDefeito = (id: string, decisao: "apto" | "descartado", obs: string) =>
    rpc("est_decidir_defeito", { p_id: id, p_decisao: decisao, p_obs: obs });

  // ---- solicitantes ----
  async function salvarSolicitante(id: string, dados: { nome?: string; setor?: string | null; telefone?: string | null }) {
    const atual = solicitantes.find((x) => x.id === id);
    if (!atual) return "Solicitante não encontrado.";
    return rpc("est_renomear_solicitante", {
      p_id: id,
      p_nome: dados.nome ?? atual.nome,
      p_setor: dados.setor !== undefined ? dados.setor : atual.setor,
      p_tel: dados.telefone !== undefined ? dados.telefone : atual.telefone,
    });
  }

  /** Lista final de categorias: as cadastradas + as já usadas por itens (+ padrão se a tabela não existe). */
  const categorias = Array.from(
    new Set([...(catsDb.length ? catsDb : CATEGORIAS_ESTOQUE), ...itens.map((i) => i.categoria)])
  ).sort((a, b) => a.localeCompare(b));

  async function adicionarCategoria(nome: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const n = nome.trim();
    if (!n) return "Digite o nome da categoria.";
    if (categorias.some((c) => c.toLowerCase() === n.toLowerCase())) return "Essa categoria já existe.";
    const { error } = await supabase.from("est_categorias").insert([{ nome: n }]);
    if (error)
      return error.code === "42P01" || error.message.includes("does not exist")
        ? "Rode o supabase_estoque.sql atualizado no Supabase para habilitar as categorias."
        : error.message;
    await refresh();
    return null;
  }

  async function excluirCategoria(nome: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const emUso = itens.filter((i) => i.categoria === nome).length;
    if (emUso > 0) return `Não dá para excluir: ${emUso} item(ns) usam "${nome}". Mude a categoria deles antes.`;
    const { error } = await supabase.from("est_categorias").delete().eq("nome", nome);
    if (error) return error.message;
    await refresh();
    return null;
  }

  async function renomearCategoria(antigo: string, novo: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const n = novo.trim();
    if (!n) return "Digite o novo nome.";
    if (n === antigo) return null;
    if (categorias.some((c) => c.toLowerCase() === n.toLowerCase())) return "Já existe uma categoria com esse nome.";
    const { error: e1 } = await supabase.from("est_categorias").upsert([{ nome: n }]);
    if (e1) return e1.message;
    const { error: e2 } = await supabase.from("est_itens").update({ categoria: n }).eq("categoria", antigo);
    if (e2) return e2.message;
    await supabase.from("est_categorias").delete().eq("nome", antigo);
    await refresh();
    return null;
  }

  async function adicionarResponsavel(r: {
    nome: string;
    email: string | null;
    user_id: string | null;
    externo: boolean;
  }): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const nome = r.nome.trim();
    if (!nome) return "Informe o nome.";
    if (responsaveis.some((x) => (r.user_id && x.user_id === r.user_id) || x.nome.toLowerCase() === nome.toLowerCase()))
      return "Essa pessoa já é responsável do estoque.";
    const { error } = await supabase.from("est_responsaveis").insert([{ ...r, nome }]);
    if (error)
      return error.code === "42P01" || error.message.includes("does not exist")
        ? "Rode o supabase_estoque.sql atualizado no Supabase para habilitar os responsáveis."
        : error.message;
    await refresh();
    return null;
  }

  async function removerResponsavel(id: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const { error } = await supabase.from("est_responsaveis").delete().eq("id", id);
    if (error) return error.message;
    await refresh();
    return null;
  }

  return {
    itens,
    alocacoes,
    eventos,
    responsaveis,
    solicitantes,
    devolucoes,
    defeitos,
    unidades,
    alocUnidades,
    defeitoUnidade,
    baixarUnidade,
    saldos,
    adicionarResponsavel,
    removerResponsavel,
    categorias,
    adicionarCategoria,
    excluirCategoria,
    renomearCategoria,
    movs,
    loading,
    erro,
    refresh,
    salvarItem,
    arquivarItem,
    excluirItemDefinitivo,
    movimentarEstoque,
    criarEvento,
    adicionarLinhas,
    editarAlocacao,
    editarEvento,
    retirar,
    devolver,
    cancelarReserva,
    excluirEvento,
    excluirAlocacao,
    registrarDefeito,
    decidirDefeito,
    salvarSolicitante,
  };
}
