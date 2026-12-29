"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export const FRENTES = [
  { id: "oficial", nome: "Instagram Oficial", perfil: "Instagram Oficial" },
  { id: "stories", nome: "Stories", perfil: "Instagram Oficial" },
  { id: "alex", nome: "Perfil do Alex", perfil: "Perfil do Alex" },
  { id: "detone", nome: "Perfil do Detone", perfil: "Perfil do Detone" },
  { id: "tropa", nome: "Tropa da Gênesis", perfil: "Tropa da Gênesis" },
  { id: "anjo", nome: "Anjo da Gênesis", perfil: "Anjo da Gênesis" },
  { id: "unidades", nome: "Unidades", perfil: "Todas as unidades" },
] as const;

export const CAMPOS_CURTOS: [string, string][] = [
  ["horario", "Horário"],
  ["pilar", "Quadro"],
  ["formato", "Formato"],
  ["duracao", "Duração"],
  ["responsavel", "Responsável"],
  ["apoio", "Apoio"],
  ["acompanha", "Acompanha"],
  ["aprova", "Aprova"],
  ["perfis", "Perfis (separe com ·)"],
  ["collab", "Collab"],
  ["objetivo", "Objetivo"],
  ["funil", "Funil"],
  ["kpi", "Indicador"],
  ["prazo_roteiro", "Prazo do roteiro"],
  ["prazo_gravacao", "Prazo da gravação/arte"],
  ["prazo_edicao", "Prazo da edição"],
  ["prazo_aprovacao", "Prazo da aprovação"],
  ["prazo_agendamento", "Prazo do agendamento"],
  ["link", "Link"],
];

export const CAMPOS_LONGOS: [string, string][] = [
  ["gancho", "Gancho"],
  ["ideia", "Ideia"],
  ["roteiro", "Roteiro"],
  ["producao", "Produção"],
  ["cta", "Chamada (CTA)"],
  ["referencia", "Referência"],
  ["observacao", "Observação"],
  ["etapas", "Etapas (uma por linha)"],
];

export const STATUS_PADRAO = ["Sugestão", "Em produção", "Aprovado", "Agendado", "Publicado"];
export const ETAPAS_PADRAO =
  "Roteiro pronto\nAutorização de imagem\nGravado\nEditado\nAprovado\nAgendado\nPublicado\nMétricas de 7 dias anotadas";

export type Conteudo = {
  id: string;
  view: string;
  data: string;
  dados: Record<string, string>;
  feitos: string[];
};

export type Docs = Record<string, Record<string, unknown>[]>;

export const etapasDe = (c: Conteudo) =>
  String(c.dados.etapas ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

export const perfisDe = (c: Conteudo) => String(c.dados.perfis ?? "").split(" · ").filter(Boolean);

/** O conteúdo aparece nesta frente? (collab aparece também no perfil convidado) */
export function naFrente(c: Conteudo, view: string) {
  if (c.view === view) return true;
  if (c.view === "stories") return false;
  const l = perfisDe(c);
  if (view === "unidades") return l.some((x) => /^Regional|^Todas as unidades/.test(x));
  const f = FRENTES.find((x) => x.id === view);
  return !!f && view !== "stories" && l.includes(f.perfil);
}

export const concluido = (c: Conteudo) => {
  const e = etapasDe(c);
  return c.dados.status === "Publicado" || (e.length > 0 && e.every((x) => c.feitos.includes(x)));
};

/* ---------------- Importação dos arquivos exportados do artefato ---------------- */

type Bruto = Record<string, unknown>;

/** Aceita um JSON (lista) ou um arquivo com um documento {id,data} por linha. */
function lerLista(texto: string): Bruto[] {
  let lista: Bruto[];
  try {
    const j = JSON.parse(texto);
    lista = Array.isArray(j) ? j : (j.rows ?? j.data ?? [j]);
  } catch {
    lista = texto
      .split("\n")
      .filter((l) => l.includes("{"))
      .map((l) => JSON.parse(l.slice(l.indexOf("{"))));
  }
  return lista.map((d) => (d.data && typeof d.data === "object" ? { id: d.id, ...(d.data as Bruto) } : d));
}

const DOCS = ["datas", "assuntos", "semanas", "ano", "metas", "auditoria"];

export async function importarPlano(arquivos: File[]): Promise<string> {
  if (!supabase) throw new Error("Supabase não configurado.");
  const porNome: Record<string, Bruto[]> = {};
  for (const f of arquivos) {
    const nome = ["conteudos", "ajustes", "checks", ...DOCS].find((n) => f.name.toLowerCase().startsWith(n));
    if (!nome) throw new Error(`Não reconheci o arquivo "${f.name}".`);
    porNome[nome] = lerLista(await f.text());
  }

  for (const nome of DOCS) {
    if (!porNome[nome]) continue;
    const { error } = await supabase.from("mkt_plano_docs").upsert({ nome, dados: porNome[nome] });
    if (error) throw new Error(error.message);
  }

  // conteúdos = base + ajustes da equipe (removidos ficam de fora)
  const mapa = new Map<string, Bruto>();
  for (const c of porNome.conteudos ?? []) mapa.set(String(c.id), c);
  for (const a of porNome.ajustes ?? []) mapa.set(String(a.id), { ...mapa.get(String(a.id)), ...a });
  const feitos = new Map((porNome.checks ?? []).map((c) => [String(c.id), (c.feitos as string[]) ?? []]));

  const linhas = [...mapa.values()]
    .filter((c) => !c.removido && /^\d{4}-\d{2}-\d{2}/.test(String(c.data ?? "")))
    .map((c) => {
      const { id, view, data, removido, mes, dia, ...resto } = c;
      void removido;
      void mes;
      void dia;
      return {
        id: String(id),
        view: String(view || "oficial"),
        data: String(data).slice(0, 10),
        dados: resto,
        feitos: feitos.get(String(id)) ?? [],
      };
    });

  if (linhas.length) {
    // não sobrescreve o que já foi editado aqui dentro
    for (let i = 0; i < linhas.length; i += 200) {
      const { error } = await supabase
        .from("mkt_plano_conteudos")
        .upsert(linhas.slice(i, i + 200), { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
  }
  return `${linhas.length} conteúdos lidos; ${DOCS.filter((n) => porNome[n]).length} tabelas de apoio gravadas.`;
}

/* ---------------- Dados ---------------- */

export function usePlano() {
  const [conteudos, setConteudos] = useState<Conteudo[]>([]);
  const [docs, setDocs] = useState<Docs>({});
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase) {
      setErro("Supabase não configurado.");
      setLoading(false);
      return;
    }
    const todos: Conteudo[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase
        .from("mkt_plano_conteudos")
        .select("id, view, data, dados, feitos")
        .order("data")
        .order("id")
        .range(de, de + 999);
      if (error) {
        setErro(
          error.code === "42P01" || error.code === "PGRST205"
            ? "As tabelas do plano ainda não existem. Rode o arquivo supabase_marketing_plano.sql no SQL Editor do Supabase."
            : error.message
        );
        setLoading(false);
        return;
      }
      todos.push(...((data as Conteudo[]) ?? []));
      if (!data || data.length < 1000) break;
    }
    const d = await supabase.from("mkt_plano_docs").select("nome, dados");
    setDocs(Object.fromEntries((d.data ?? []).map((x) => [x.nome, x.dados])));
    setConteudos(todos);
    setErro(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function salvar(c: Conteudo): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const { error } = await supabase
      .from("mkt_plano_conteudos")
      .upsert({ id: c.id, view: c.view, data: c.data, dados: c.dados, feitos: c.feitos, updated_at: new Date().toISOString() });
    if (error) return error.message;
    await refresh();
    return null;
  }

  async function apagar(id: string): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const { data, error } = await supabase.from("mkt_plano_conteudos").delete().eq("id", id).select("id");
    if (error || !data?.length) return error?.message ?? "Sem permissão ou já apagado.";
    setConteudos((l) => l.filter((c) => c.id !== id));
    return null;
  }

  async function marcarEtapa(c: Conteudo, etapa: string, on: boolean): Promise<string | null> {
    if (!supabase) return "Supabase não configurado.";
    const feitos = on ? [...new Set([...c.feitos, etapa])] : c.feitos.filter((x) => x !== etapa);
    setConteudos((l) => l.map((x) => (x.id === c.id ? { ...x, feitos } : x)));
    const { error } = await supabase.from("mkt_plano_conteudos").update({ feitos }).eq("id", c.id);
    if (error) await refresh();
    return error?.message ?? null;
  }

  return { conteudos, docs, loading, erro, refresh, salvar, apagar, marcarEtapa };
}
