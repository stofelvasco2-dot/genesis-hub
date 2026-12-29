"use client";

import { supabase } from "./supabase";
import { PAGINA_HTML, PAGINA_JS } from "./plano-pagina";

/*
 * Tudo fica em mkt_plano_docs (nome, dados), do mesmo jeito que no artefato:
 *   conteudos / datas / assuntos / semanas / ano / metas / auditoria  -> arquivos base
 *   ajuste:<id>  -> edição, conteúdo novo ou remoção feita pela equipe
 *   check:<id>   -> etapas marcadas
 */

type Obj = Record<string, unknown>;

const BASES = ["conteudos", "datas", "assuntos", "semanas", "ano", "metas", "auditoria"];

export type DadosPlano = Record<string, Obj[]>;

export async function carregarPlano(): Promise<DadosPlano> {
  if (!supabase) throw new Error("Supabase não configurado.");
  const out: DadosPlano = { ajustes: [], checks: [] };
  for (const b of BASES) out[b] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("mkt_plano_docs")
      .select("nome, dados")
      .order("nome")
      .range(de, de + 999);
    if (error)
      throw new Error(
        error.code === "42P01" || error.code === "PGRST205"
          ? "As tabelas do plano ainda não existem. Rode o arquivo supabase_marketing_plano.sql no Supabase."
          : error.message
      );
    for (const { nome, dados } of data ?? []) {
      const [tipo, ...resto] = String(nome).split(":");
      const id = resto.join(":");
      if (tipo === "ajuste") out.ajustes.push({ ...(dados as Obj), id });
      else if (tipo === "check") out.checks.push({ ...(dados as Obj), id });
      else out[tipo] = dados as Obj[];
    }
    if (!data || data.length < 1000) return out;
  }
}

export async function gravarDoc(nome: string, dados: Obj | null) {
  if (!supabase) throw new Error("Supabase não configurado.");
  const q = dados
    ? supabase.from("mkt_plano_docs").upsert({ nome, dados, updated_at: new Date().toISOString() }).select("nome")
    : supabase.from("mkt_plano_docs").delete().eq("nome", nome).select("nome");
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  if (dados && !data?.length) throw new Error("Sem permissão.");
}

/* ---------------- Importação dos arquivos exportados do artefato ---------------- */

/** Aceita um JSON (lista) ou um arquivo com um documento {id,data} por linha. */
function lerLista(texto: string): Obj[] {
  let lista: Obj[];
  try {
    const j = JSON.parse(texto);
    lista = Array.isArray(j) ? j : (j.rows ?? j.data ?? [j]);
  } catch {
    lista = texto
      .split("\n")
      .filter((l) => l.includes("{"))
      .map((l) => JSON.parse(l.slice(l.indexOf("{"))));
  }
  return lista.map((d) => (d.data && typeof d.data === "object" ? { id: d.id, ...(d.data as Obj) } : d));
}

export async function importarPlano(arquivos: File[]): Promise<string> {
  if (!supabase) throw new Error("Supabase não configurado.");
  const feito: string[] = [];
  const partes: [string, Obj[]][] = [];
  for (const f of arquivos) {
    const arquivo = f.name.toLowerCase();
    if (arquivo.startsWith("plano2027")) {
      // arquivo único com tudo: {conteudos, datas, ..., ajustes, checks}
      partes.push(...(Object.entries(JSON.parse(await f.text())) as [string, Obj[]][]));
      continue;
    }
    const nome = [...BASES, "ajustes", "checks"].find((n) => arquivo.startsWith(n));
    if (!nome) throw new Error(`Não reconheci o arquivo "${f.name}".`);
    partes.push([nome, lerLista(await f.text())]);
  }
  for (const [nome, lista] of partes) {
    if (![...BASES, "ajustes", "checks"].includes(nome) || !lista.length) continue;

    if (nome === "ajustes" || nome === "checks") {
      const prefixo = nome === "ajustes" ? "ajuste:" : "check:";
      const linhas = lista.map(({ id, ...dados }) => ({ nome: prefixo + String(id), dados }));
      // não sobrescreve o que já foi editado aqui dentro
      for (let i = 0; i < linhas.length; i += 200) {
        const { error } = await supabase
          .from("mkt_plano_docs")
          .upsert(linhas.slice(i, i + 200), { onConflict: "nome", ignoreDuplicates: true });
        if (error) throw new Error(error.message);
      }
    } else {
      await gravarDoc(nome, lista as unknown as Obj);
    }
    feito.push(`${nome} (${lista.length})`);
  }
  return "Importado: " + feito.join(", ");
}

/* ---------------- Página ---------------- */

// Faz no iframe o papel que o claude.ai fazia: entrega os dados e salva as alterações.
const PONTE = `
(function () {
  var host = window.parent.gcHost, dados = host.dados, calcs = {}, draws = {};
  var ler = function (id) {
    if (calcs[id]) return { status: 'ok', data: calcs[id].fn.apply(null, calcs[id].inputs.map(function (i) { return ler(i).data; })) };
    return { status: 'ok', data: dados[id] || [] };
  };
  var rodar = function (nome) {
    var d = draws[nome]; if (!d) return;
    document.querySelectorAll('[data-draw="' + nome + '"]').forEach(function (el) { el.classList.remove('dash-skeleton'); d(el); });
  };
  window.dash = {
    data: ler,
    calc: function (id, def) { calcs[id] = def; },
    draw: function (nome, fn) { if (fn) draws[nome] = fn; rodar(nome); }
  };
  window.d3 = { max: function (l, f) { return l.length ? Math.max.apply(null, l.map(function (x) { return +f(x); })) : undefined; } };
  var redesenhar = function () { Object.keys(draws).forEach(rodar); };
  var salvar = function (path, v) {
    var p = path.split('/'), tipo = p[2], id = p[3];
    return host.gravar((tipo === 'checks' ? 'check:' : 'ajuste:') + id, v).then(function () {
      var l = dados[tipo].filter(function (x) { return x.id !== id; });
      if (v) l.push(Object.assign({}, v, { id: id }));
      dados[tipo] = l; redesenhar();
    });
  };
  window.claude = { use: function () { return Promise.resolve({ doc: function (path) { return {
    set: function (v) { return salvar(path, v); },
    delete: function () { return salvar(path, null); }
  }; } }); } };
  var ro = new ResizeObserver(function () { host.altura(document.getElementById('dash-root').offsetHeight); });
  ro.observe(document.getElementById('dash-root'));
})();
`;

const TEMA = `
:root{--color-fg:#0f172a;--color-fg-muted:#64748b;--color-panel:#ffffff;--color-bg:#f8fafc;--color-border-line:#e2e8f0;--color-bad:#dc2626;--cds-chart-grid:#e2e8f0;
--cds-radius:8px;--cds-pad-md:12px;--cds-pad-lg:16px;--cds-pad-xl:28px;--cds-gap-sm:8px;--cds-gap-md:12px;--cds-gap-lg:20px;
--cds-font-size-caption:12.5px;--cds-font-size-body:14px;--cds-font-size-heading:16px;--cds-font-size-title:24px;--cds-font-weight-medium:600;
--cds-dur-slow:.2s;--cds-ease-out:ease-out;--font-anthropic-sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--font-anthropic-serif:ui-serif,Georgia,"Times New Roman",serif;color-scheme:light}
:root.dark{--color-fg:#e2e8f0;--color-fg-muted:#94a3b8;--color-panel:#0f172a;--color-bg:#111c33;--color-border-line:#26344d;--color-bad:#f87171;--cds-chart-grid:#26344d;color-scheme:dark}
html,body{margin:0;padding:0;background:transparent;overflow:hidden}
body{font-size:14px;line-height:1.5}
#dash-root{padding:2px 2px 16px}
.dash-select,.gc select{font:inherit;font-size:var(--cds-font-size-caption);color:var(--color-fg);background:var(--color-bg);border:1px solid var(--color-border-line);border-radius:999px;padding:5px 10px;max-width:100%}
.gc-ed-grid select{border-radius:8px}
`;

export function montarPagina(escuro: boolean, podeApagar: boolean) {
  return `<!doctype html><html lang="pt-BR"${escuro ? ' class="dark"' : ""}><head><meta charset="utf-8"><base target="_blank"><style>${TEMA}${
    podeApagar ? "" : ".gc-ed-remover{display:none}"
  }</style></head><body><div id="dash-root">${PAGINA_HTML}</div><script>${PONTE}</script><script>${PAGINA_JS}</script></body></html>`;
}
