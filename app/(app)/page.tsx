"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, HeartHandshake, Megaphone, ShieldCheck, Store } from "lucide-react";
import { useStore } from "@/lib/store";
import { FERRAMENTAS } from "@/lib/ferramentas";

const ICONES = { marketing: Megaphone, comercial: Store, relacionamento: HeartHandshake } as const;

export default function PlataformaHome() {
  const { currentUser, temAcesso, acessosLoaded, isAdminMaster } = useStore();
  const router = useRouter();

  const liberadas = FERRAMENTAS.filter((f) => temAcesso(f.id));

  // Quem só tem uma ferramenta e não é master entra direto nela.
  useEffect(() => {
    if (acessosLoaded && liberadas.length === 1 && !isAdminMaster) router.replace(liberadas[0].href);
  }, [acessosLoaded, liberadas.length, isAdminMaster]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!acessosLoaded) return null;

  const primeiroNome = currentUser?.name?.split(" ")[0] ?? "";

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-12 space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Olá{primeiroNome ? `, ${primeiroNome}` : ""}!</h1>
        <p className="mt-2 text-muted-foreground">Escolha a ferramenta que você quer usar.</p>
      </div>

      {liberadas.length === 0 && !isAdminMaster ? (
        <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">
          Você ainda não tem acesso a nenhuma ferramenta. Fale com o administrador do Genesis Hub.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {liberadas.map((f) => {
            const Icon = ICONES[f.id];
            return (
              <Link
                key={f.id}
                href={f.href}
                className="group rounded-xl border bg-card p-6 shadow-sm transition hover:border-blue-500/60 hover:shadow-md"
              >
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600">
                  <Icon className="h-6 w-6" />
                </div>
                <div className="text-lg font-semibold">{f.nome}</div>
                <p className="mt-1 text-sm text-muted-foreground">{f.descricao}</p>
                <div className="mt-4 flex items-center gap-1 text-sm font-medium text-blue-600">
                  Abrir <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </div>
              </Link>
            );
          })}
          {isAdminMaster && (
            <Link
              href="/acessos"
              className="group rounded-xl border border-dashed bg-card p-6 transition hover:border-blue-500/60"
            >
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-500/10 text-slate-500">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div className="text-lg font-semibold">Acessos</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Admin master: libere ou retire o acesso de cada pessoa às ferramentas e envie convites.
              </p>
              <div className="mt-4 flex items-center gap-1 text-sm font-medium text-blue-600">
                Gerenciar <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </div>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
