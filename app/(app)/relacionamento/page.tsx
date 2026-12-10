"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { padronizar, useRelacionamento } from "@/lib/relacionamento";
import { Dashboard } from "@/components/relacionamento/dashboard";
import { FormReativacao } from "@/components/relacionamento/form";
import { ListaReativacoes } from "@/components/relacionamento/lista";
import { EquipeRelacionamento } from "@/components/relacionamento/equipe";
import { ConfiguracoesRelacionamento } from "@/components/relacionamento/configuracoes";

function Conteudo() {
  const { currentUser, isAdminMaster, nivelEm } = useStore();
  const aba = useSearchParams().get("aba") ?? "geral";
  const router = useRouter();
  const rel = useRelacionamento(currentUser?.id);
  const nivel = nivelEm("relacionamento");
  const gestor = isAdminMaster || nivel === "Admin" || nivel === "Gestor";

  if (rel.loading) {
    return (
      <div className="flex flex-1 items-center justify-center py-24">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />
      </div>
    );
  }

  const titulos: Record<string, string> = {
    geral: "Dashboard de reativações",
    lista: "Reativações cadastradas",
    nova: "Nova reativação",
    config: "Configurações",
    equipe: "Equipe e convites",
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">{aba === "geral" && !gestor ? "Meu desempenho" : titulos[aba] ?? titulos.geral}</h2>
        {aba === "geral" && <p className="text-sm text-muted-foreground">{gestor ? "Tudo é calculado a partir do que a equipe cadastra. Escolha o período e acompanhe." : "Aqui aparecem somente as suas reativações."}</p>}
      </div>

      {rel.erro ? (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400">{rel.erro}</div>
      ) : aba === "nova" ? (
        <div className="rounded-xl border bg-card p-5">
          <FormReativacao opcoesDo={(g) => rel.opcoesDo(g)} onSalvar={rel.salvar} euAcompanho={currentUser?.name ? padronizar(currentUser.name) : undefined} travarAcompanhamento={!gestor} />
        </div>
      ) : aba === "lista" ? (
        <ListaReativacoes reativacoes={rel.reativacoes} opcoesDo={(g) => rel.opcoesDo(g)} salvar={rel.salvar} excluir={rel.excluir} podeExcluir={gestor} travarAcompanhamento={!gestor} meuNome={currentUser?.name ? padronizar(currentUser.name) : undefined} />
      ) : aba === "equipe" ? (
        gestor ? (
          <EquipeRelacionamento />
        ) : (
          <div className="rounded-xl border p-8 text-center text-muted-foreground">Só administradores gerenciam a equipe.</div>
        )
      ) : aba === "config" ? (
        gestor ? (
          <ConfiguracoesRelacionamento opcoes={rel.opcoes} acoes={rel} />
        ) : (
          <div className="rounded-xl border p-8 text-center text-muted-foreground">Só administradores configuram os menus.</div>
        )
      ) : (
        <>
          <Dashboard reativacoes={rel.reativacoes} colaboradores={rel.opcoesDo("acompanhamento")} somenteMeu={!gestor} />
          {rel.reativacoes.length === 0 && (
            <button onClick={() => router.push("/relacionamento?aba=nova")} className="text-sm font-medium text-blue-600">
              Registrar a primeira reativação →
            </button>
          )}
        </>
      )}
    </div>
  );
}

export default function RelacionamentoPage() {
  return (
    <Suspense fallback={null}>
      <Conteudo />
    </Suspense>
  );
}
