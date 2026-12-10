import type { Ferramenta } from "./types";

export const FERRAMENTAS: {
  id: Ferramenta;
  nome: string;
  descricao: string;
  href: string;
  /** Rotas que pertencem a essa ferramenta. */
  prefixos: string[];
}[] = [
  {
    id: "marketing",
    nome: "Marketing Hub",
    descricao: "Demandas, kanban, tarefas e acompanhamento do time de marketing.",
    href: "/marketing",
    prefixos: ["/marketing", "/kanban", "/tasks", "/admin"],
  },
  {
    id: "comercial",
    nome: "Comercial Hub",
    descricao: "Estoque de materiais, eventos, responsáveis e devoluções.",
    href: "/comercial",
    prefixos: ["/comercial"],
  },
];

/** Descobre a qual ferramenta uma rota pertence (null = tela da plataforma). */
export function ferramentaDoCaminho(pathname: string): Ferramenta | null {
  for (const f of FERRAMENTAS) {
    if (f.prefixos.some((p) => pathname === p || pathname.startsWith(p + "/"))) return f.id;
  }
  return null;
}
