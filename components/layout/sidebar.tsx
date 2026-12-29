"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { LayoutDashboard, KanbanSquare, ListTodo, Settings, LogOut, Package, LayoutGrid, CalendarDays, History, ClipboardList, Table2, Users } from "lucide-react";
import { ferramentaDoCaminho } from "@/lib/ferramentas";
import { useStore } from "@/lib/store";
import { LOGO_URL } from "@/lib/branding";

const NAV_POR_FERRAMENTA = {
  marketing: [
    { name: "Dashboard", href: "/marketing", icon: LayoutDashboard },
    { name: "Plano 2027", href: "/marketing/plano", icon: CalendarDays },
    { name: "Kanban", href: "/kanban", icon: KanbanSquare },
    { name: "Todas as Tarefas", href: "/tasks", icon: ListTodo },
  ],
  comercial: [
    { name: "Visão geral", href: "/comercial", icon: LayoutDashboard, aba: "geral" },
    { name: "Agenda", href: "/comercial?aba=agenda", icon: CalendarDays, aba: "agenda" },
    { name: "Itens", href: "/comercial?aba=itens", icon: Package, aba: "itens" },
    { name: "Histórico", href: "/comercial?aba=historico", icon: History, aba: "historico" },
  ] as { name: string; href: string; icon: typeof Package; aba?: string }[],
  relacionamento: [
    { name: "Dashboard", href: "/relacionamento", icon: LayoutDashboard, aba: "geral" },
    { name: "Reativações", href: "/relacionamento?aba=lista", icon: Table2, aba: "lista" },
    { name: "Nova reativação", href: "/relacionamento?aba=nova", icon: ClipboardList, aba: "nova" },
  ] as { name: string; href: string; icon: typeof Package; aba?: string }[],
};

const ADMIN_ITEMS = [
  { name: "Configurações", href: "/admin/settings", icon: Settings },
];

export function Sidebar({ isOpen, setIsOpen, isMobile }: { isOpen: boolean; setIsOpen: (val: boolean) => void; isMobile: boolean }) {
  const pathname = usePathname();
  const { currentUser, signOut, acessos, isAdminMaster, nivelEm } = useStore();
  const abaAtual = useSearchParams().get("aba") ?? "geral";
  const ferramenta = ferramentaDoCaminho(pathname) ?? "marketing";
  const temVariasFerramentas = isAdminMaster || acessos.length > 1;

  const isAdminOrGestor = ferramenta === 'marketing' && (currentUser?.role === 'Admin' || currentUser?.role === 'Gestor');
  const navItems: { name: string; href: string; icon: typeof Package; aba?: string }[] = [...NAV_POR_FERRAMENTA[ferramenta]];
  if (ferramenta === "comercial" && (isAdminMaster || nivelEm("comercial") === "Gestor")) {
    navItems.push({ name: "Configurações", href: "/comercial?aba=config", icon: Settings, aba: "config" });
  }

  if (ferramenta === "relacionamento" && (isAdminMaster || nivelEm("relacionamento") === "Admin" || nivelEm("relacionamento") === "Gestor")) {
    navItems.push({ name: "Equipe e convites", href: "/relacionamento?aba=equipe", icon: Users, aba: "equipe" });
    navItems.push({ name: "Configurações", href: "/relacionamento?aba=config", icon: Settings, aba: "config" });
  }

  return (
    <aside className={cn(
      "bg-slate-900 flex flex-col border-r border-slate-800 h-full overflow-hidden transition-all duration-300",
      isOpen ? "w-64" : "w-16"
    )}>
      <div className={cn("p-4 border-b border-slate-800 flex items-center h-16", isOpen ? "justify-between" : "justify-center")}>
        <div className={cn("flex items-center gap-3", !isOpen && "hidden")}>
          <img src={LOGO_URL} alt="Genesis Hub" className="h-8 object-contain" />
        </div>
        {!isOpen && (
          <img src={LOGO_URL} alt="Genesis Hub" className="h-8 w-8 object-cover rounded-lg" />
        )}
      </div>

      <nav className="flex-1 py-4 flex flex-col gap-1 px-3 overflow-y-auto">
        {temVariasFerramentas && (
          <Link
            href="/"
            title="Ferramentas"
            className={cn(
              "mb-2 flex items-center rounded-md text-sm font-medium transition-colors h-10 text-slate-400 hover:bg-slate-800 hover:text-white border border-slate-800",
              isOpen ? "px-3 gap-3" : "justify-center"
            )}
          >
            <LayoutGrid className={cn("shrink-0", isOpen ? "w-5 h-5" : "w-6 h-6")} />
            {isOpen && <span className="truncate">Ferramentas</span>}
          </Link>
        )}
        {navItems.map((item) => {
          const isActive = item.aba !== undefined ? pathname === "/comercial" && abaAtual === item.aba : pathname === item.href;
          return (
            <Link
              key={item.name}
              href={item.href}
              title={item.name}
              className={cn(
                "flex items-center rounded-md text-sm font-medium transition-colors h-10",
                isOpen ? "px-3 gap-3" : "justify-center",
                isActive 
                  ? "bg-slate-800 text-white" 
                  : "text-slate-400 hover:bg-slate-800 hover:text-white"
              )}
            >
              <item.icon className={cn("shrink-0", isOpen ? "w-5 h-5" : "w-6 h-6", isActive ? "opacity-100" : "opacity-80")} />
              {isOpen && <span className="truncate">{item.name}</span>}
            </Link>
          );
        })}

        {isAdminOrGestor && (
          <>
            <div className={cn("mt-6 mb-2 px-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider", !isOpen && "hidden text-center")}>
              {isOpen ? "Gestão" : "..."}
            </div>
            {ADMIN_ITEMS.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  title={item.name}
                  className={cn(
                    "flex items-center rounded-md text-sm font-medium transition-colors h-10",
                    isOpen ? "px-3 gap-3" : "justify-center",
                    isActive 
                      ? "bg-slate-800 text-white" 
                      : "text-slate-400 hover:bg-slate-800 hover:text-white"
                  )}
                >
                  <item.icon className={cn("shrink-0", isOpen ? "w-5 h-5" : "w-6 h-6", isActive ? "opacity-100" : "opacity-80")} />
                  {isOpen && <span className="truncate">{item.name}</span>}
                </Link>
              );
            })}
          </>
        )}
      </nav>

      <div className="p-4 border-t border-slate-800 flex flex-col gap-4">
        {currentUser && (
          <div className={cn("flex items-center", isOpen ? "gap-3 justify-between" : "justify-center flex-col gap-2")}>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-xs border border-blue-500/40 shrink-0">
                {currentUser.name ? currentUser.name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : 'U'}
              </div>
              {isOpen && (
                <div className="flex flex-col truncate max-w-[120px]">
                  <span className="text-xs font-semibold text-white truncate">{currentUser.name}</span>
                  <span className="text-[10px] text-slate-500 uppercase truncate">{currentUser.role}</span>
                </div>
              )}
            </div>
            <button 
              onClick={signOut}
              title="Sair"
              className={cn("text-slate-500 hover:text-red-400 transition-colors", !isOpen && "mt-2")}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
