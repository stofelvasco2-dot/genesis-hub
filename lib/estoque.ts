"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export type TipoItem = "duravel" | "consumivel";
export type StatusAlocacao = "reservado" | "retirado" | "devolvido" | "problema" | "cancelado";
export type TipoMov = "entrada" | "saida" | "retirada" | "devolucao" | "ajuste" | "perda";

export type EstItem = {
  id: string;
  nome: string;
  categoria: string;
  tipo: TipoItem;
  quantidade_total: number;
  estoque_minimo: number;
  local_armazenamento: string | null;
  descricao: string | null;
  ativo: boolean;
  created_at: string;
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
  responsavel_id: string | null;
  responsavel_nome: string | null;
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
  responsavel_id: string | null;
  responsavel_nome: string | null;
  status: StatusAlocacao;
  observacoes: string | null;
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
  devolvido: "Devolvido",
  problema: "Devolvido c/ problema",
  cancelado: "Cancelado",
};

export const STATUS_COLOR: Record<StatusAlocacao, string> = {
  reservado: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30",
  retirado: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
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
  perda: "Perda / dano",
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

/** Quantidade comprometida do item dentro de um período. */
export function quantidadeComprometida(
  item: EstItem,
  alocacoes: EstAlocacao[],
  ini: string,
  fim: string,
  ignorarId?: string
) {
  return alocacoes
    .filter(
      (a) =>
        a.item_id === item.id &&
        a.id !== ignorarId &&
        ocupaEstoque(a, item) &&
        periodosSobrepoem(a.data_inicio, fimEfetivo(a), ini, fim)
    )
    .reduce((s, a) => s + a.quantidade, 0);
}

/** Disponível agora (hoje), considerando reservas/retiradas que cobrem a data atual ou estão atrasadas. */
export function disponivelHoje(item: EstItem, alocacoes: EstAlocacao[]) {
  const hoje = hojeISO();
  const usado = alocacoes
    .filter((a) => {
      if (a.item_id !== item.id || !ocupaEstoque(a, item)) return false;
      if (a.status === "retirado") return true; // está fora até devolver
      return periodosSobrepoem(a.data_inicio, fimEfetivo(a), hoje, hoje);
    })
    .reduce((s, a) => s + a.quantidade, 0);
  return Math.max(item.quantidade_total - usado, 0);
}

export function estaAtrasada(a: EstAlocacao) {
  return a.status === "retirado" && prazoDevolucao(a) < hojeISO();
}

export function useEstoque(userId?: string) {
  const [itens, setItens] = useState<EstItem[]>([]);
  const [alocacoes, setAlocacoes] = useState<EstAlocacao[]>([]);
  const [eventos, setEventos] = useState<EstEvento[]>([]);
  const [catsDb, setCatsDb] = useState<string[]>([]);
  const [responsaveis, setResponsaveis] = useState<EstResponsavel[]>([]);
  const [movs, setMovs] = useState<EstMov[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase) {
      setErro("Supabase não configurado.");
      setLoading(false);
      return;
    }
    const [i, a, m, ev, cat, resp] = await Promise.all([
      supabase.from("est_itens").select("*").order("nome"),
      supabase.from("est_alocacoes").select("*").order("data_inicio"),
      supabase.from("est_movimentacoes").select("*").order("created_at", { ascending: false }).limit(300),
      supabase.from("est_eventos").select("*").order("data_inicio"),
      supabase.from("est_categorias").select("nome").order("nome"),
      supabase.from("est_responsaveis").select("*").order("nome"),
    ]);
    const firstErr = i.error || a.error || m.error || ev.error;
    if (firstErr) {
      setErro(
        firstErr.message.includes("does not exist") || firstErr.code === "42P01"
          ? "As tabelas do estoque ainda não existem. Rode o arquivo supabase_estoque.sql no SQL Editor do Supabase."
          : firstErr.message
      );
    } else {
      setErro(null);
      setItens((i.data as EstItem[]) || []);
      setAlocacoes((a.data as EstAlocacao[]) || []);
      setMovs((m.data as EstMov[]) || []);
      setEventos((ev.data as EstEvento[]) || []);
      setResponsaveis(resp.error ? [] : ((resp.data as EstResponsavel[]) || []));
      // Se a tabela de categorias ainda não existir, cai nas categorias padrão.
      setCatsDb(cat.error ? [] : ((cat.data as { nome: string }[]) || []).map((c) => c.nome));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function logMov(
    item_id: string,
    tipo: TipoMov,
    quantidade: number,
    motivo?: string,
    alocacao_id?: string
  ) {
    await supabase!.from("est_movimentacoes").insert([
      { item_id, tipo, quantidade, motivo: motivo || null, alocacao_id: alocacao_id || null, user_id: userId || null },
    ]);
  }

  async function salvarItem(
    dados: Partial<EstItem> & { nome: string },
    id?: string
  ): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    if (id) {
      const antigo = itens.find((x) => x.id === id);
      const { error } = await supabase.from("est_itens").update(dados).eq("id", id);
      if (error) return error.message;
      if (antigo && dados.quantidade_total !== undefined && dados.quantidade_total !== antigo.quantidade_total) {
        await logMov(id, "ajuste", dados.quantidade_total - antigo.quantidade_total, "Edição do cadastro");
      }
    } else {
      const { data, error } = await supabase.from("est_itens").insert([dados]).select().single();
      if (error) return error.message;
      if (data && (dados.quantidade_total ?? 0) > 0) {
        await logMov(data.id, "entrada", dados.quantidade_total!, "Cadastro inicial");
      }
    }
    await refresh();
    return null;
  }

  async function excluirMovimentacao(id: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const { error } = await supabase.from("est_movimentacoes").delete().eq("id", id);
    if (error) return error.message;
    await refresh();
    return null;
  }

  async function excluirItem(id: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const { error } = await supabase.from("est_itens").delete().eq("id", id);
    if (error) return error.message;
    await refresh();
    return null;
  }

  /** Entrada, perda ou ajuste manual de quantidade. delta pode ser negativo. */
  async function movimentarEstoque(
    item: EstItem,
    tipo: "entrada" | "perda" | "ajuste",
    quantidade: number,
    motivo: string
  ): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const delta = tipo === "entrada" ? quantidade : tipo === "perda" ? -quantidade : quantidade;
    const novo = item.quantidade_total + delta;
    if (novo < 0) return "A quantidade total não pode ficar negativa.";
    const { error } = await supabase.from("est_itens").update({ quantidade_total: novo }).eq("id", item.id);
    if (error) return error.message;
    await logMov(item.id, tipo, delta, motivo);
    await refresh();
    return null;
  }

  /** Confere se todas as linhas cabem no estoque do período (somando linhas do mesmo item). */
  function validarLinhas(ini: string, fim: string, linhas: LinhaEvento[]): string | null {
    const porItem = new Map<string, { qtd: number; fim: string }>();
    for (const l of linhas) {
      const fimLinha = l.devolver_ate && l.devolver_ate > fim ? l.devolver_ate : fim;
      const atual = porItem.get(l.item_id);
      porItem.set(l.item_id, {
        qtd: (atual?.qtd || 0) + l.quantidade,
        fim: atual && atual.fim > fimLinha ? atual.fim : fimLinha,
      });
    }
    for (const [itemId, { qtd, fim: fimItem }] of porItem) {
      const item = itens.find((x) => x.id === itemId);
      if (!item) return "Item não encontrado.";
      const comprometido = quantidadeComprometida(item, alocacoes, ini, fimItem);
      const livre = item.quantidade_total - comprometido;
      if (qtd > livre) {
        return `Conflito: só ${Math.max(livre, 0)} un. de "${item.nome}" disponíveis nesse período (total ${item.quantidade_total}, já reservado ${comprometido}, você pediu ${qtd}).`;
      }
    }
    return null;
  }

  async function inserirLinhas(ev: EstEvento, linhas: LinhaEvento[]): Promise<string | null> {
    const { error } = await supabase!.from("est_alocacoes").insert(
      linhas.map((l) => ({
        ...l,
        evento_id: ev.id,
        evento: ev.nome,
        local_evento: ev.local_evento,
        data_inicio: ev.data_inicio,
        data_fim: ev.data_fim,
        created_by: userId || null,
      }))
    );
    return error ? error.message : null;
  }

  async function criarEvento(
    ev: { nome: string; local_evento: string | null; data_inicio: string; data_fim: string; observacoes: string | null },
    linhas: LinhaEvento[]
  ): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const conflito = validarLinhas(ev.data_inicio, ev.data_fim, linhas);
    if (conflito) return conflito;
    const { data, error } = await supabase
      .from("est_eventos")
      .insert([{ ...ev, created_by: userId || null }])
      .select()
      .single();
    if (error || !data) return error?.message || "Erro ao criar o evento.";
    if (linhas.length) {
      const err = await inserirLinhas(data as EstEvento, linhas);
      if (err) return err;
    }
    await refresh();
    return null;
  }

  async function adicionarLinhas(ev: EstEvento, linhas: LinhaEvento[]): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const conflito = validarLinhas(ev.data_inicio, ev.data_fim, linhas);
    if (conflito) return conflito;
    const err = await inserirLinhas(ev, linhas);
    if (err) return err;
    await refresh();
    return null;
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

  async function excluirEvento(id: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    // O histórico de retirada/devolução das linhas do evento some junto com ele.
    const ids = alocacoes.filter((a) => a.evento_id === id).map((a) => a.id);
    if (ids.length) await supabase.from("est_movimentacoes").delete().in("alocacao_id", ids);
    const { error } = await supabase.from("est_eventos").delete().eq("id", id);
    if (error) return error.message;
    await refresh();
    return null;
  }

  async function mudarStatus(a: EstAlocacao, novo: StatusAlocacao, nota?: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const item = itens.find((x) => x.id === a.item_id);
    if (!item) return "Item não encontrado.";

    if (novo === "retirado" && item.tipo === "consumivel") {
      // consumível: baixa o estoque na retirada
      if (item.quantidade_total < a.quantidade) return "Estoque insuficiente para essa retirada.";
      const { error: e1 } = await supabase
        .from("est_itens")
        .update({ quantidade_total: item.quantidade_total - a.quantidade })
        .eq("id", item.id);
      if (e1) return e1.message;
    }

    const { error } = await supabase
      .from("est_alocacoes")
      .update({ status: novo, ...(nota ? { observacoes: nota } : {}) })
      .eq("id", a.id);
    if (error) return error.message;

    const tipoMov: TipoMov | null =
      novo === "retirado" ? "retirada" : novo === "devolvido" || novo === "problema" ? "devolucao" : null;
    if (tipoMov) await logMov(a.item_id, tipoMov, a.quantidade, `${a.evento}${nota ? ` — ${nota}` : ""}`, a.id);

    await refresh();
    return null;
  }

  async function excluirAlocacao(id: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    await supabase.from("est_movimentacoes").delete().eq("alocacao_id", id);
    const { error } = await supabase.from("est_alocacoes").delete().eq("id", id);
    if (error) return error.message;
    await refresh();
    return null;
  }

  return {
    itens,
    alocacoes,
    eventos,
    responsaveis,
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
    excluirItem,
    excluirMovimentacao,
    movimentarEstoque,
    criarEvento,
    adicionarLinhas,
    excluirEvento,
    mudarStatus,
    excluirAlocacao,
  };
}
