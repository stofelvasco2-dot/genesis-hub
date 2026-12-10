"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { PushOnboardingBanner } from "./push-onboarding-banner";
import { ThemeToggle } from "./theme-toggle";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/lib/sidebar-context";
import { useStore } from "@/lib/store";
import { ferramentaDoCaminho } from "@/lib/ferramentas";
import { LOGO_URL } from "@/lib/branding";

const Carregando = () => (
  <div className="flex flex-1 items-center justify-center py-24">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-blue-600" />
  </div>
);

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { isSidebarOpen, setIsSidebarOpen, isMobile } = useSidebar();
  const { currentUser, temAcesso, acessosLoaded, isAdminMaster, signOut } = useStore();
  const pathname = usePathname();
  const router = useRouter();

  const ferramenta = ferramentaDoCaminho(pathname);
  const naAreaAcessos = pathname === "/acessos" || pathname.startsWith("/acessos/");
  const naPlataforma = pathname === "/" || naAreaAcessos;

  // Sem acesso à ferramenta (ou à tela de acessos sem ser master): volta para a tela inicial.
  const bloqueado =
    !acessosLoaded || (ferramenta ? !temAcesso(ferramenta) : false) || (naAreaAcessos && !isAdminMaster);
  useEffect(() => {
    if (acessosLoaded && bloqueado && pathname !== "/") router.replace("/");
  }, [acessosLoaded, bloqueado, pathname, router]);

  // Telas da plataforma (escolha de ferramenta, acessos): sem menu lateral.
  if (naPlataforma) {
    return (
      <div className="flex min-h-screen w-full flex-col bg-slate-50 font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 sm:px-8">
          <Link href="/" className="flex items-center gap-3">
            <img src={LOGO_URL} alt="Genesis Hub" className="h-8 object-contain" />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            {currentUser && <span className="hidden text-sm font-medium sm:inline">{currentUser.name}</span>}
            <button onClick={signOut} title="Sair" className="text-slate-500 transition-colors hover:text-red-500">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>
        <main className="flex flex-1 flex-col">{bloqueado && naAreaAcessos ? <Carregando /> : children}</main>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Mobile Overlay */}
      {isMobile && isSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 transition-opacity"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={cn(
        "fixed lg:static inset-y-0 left-0 z-50 transition-all duration-300 ease-in-out shrink-0",
        isSidebarOpen ? "translate-x-0 w-64" : "-translate-x-full lg:translate-x-0 lg:w-16 w-64"
      )}>
        <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} isMobile={isMobile} />
      </div>

      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        <Header
          toggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          isSidebarOpen={isSidebarOpen}
          isMobile={isMobile}
          ferramenta={ferramenta}
        />
        {ferramenta === "marketing" && <PushOnboardingBanner />}
        <main className="flex-1 flex flex-col overflow-auto">
          {bloqueado ? <Carregando /> : children}
        </main>
      </div>
    </div>
  );
}
