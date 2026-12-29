"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { useStore } from "@/lib/store";
import { DadosPlano, carregarPlano, gravarDoc, importarPlano, montarPagina } from "@/lib/plano";

type Host = {
  dados: DadosPlano;
  gravar: typeof gravarDoc;
  altura: (h: number) => void;
};

export default function PlanoPage() {
  const { currentUser } = useStore();
  const gestor = currentUser?.role === "Admin" || currentUser?.role === "Gestor";
  const frame = useRef<HTMLIFrameElement>(null);
  const [pagina, setPagina] = useState<string | null>(null);
  const [altura, setAltura] = useState(900);
  const [erro, setErro] = useState<string | null>(null);
  const [semConteudos, setSemConteudos] = useState(false);
  const [importando, setImportando] = useState(false);
  const [versao, setVersao] = useState(0);

  const abrir = useCallback(async () => {
    try {
      const dados = await carregarPlano();
      (window as unknown as { gcHost: Host }).gcHost = { dados, gravar: gravarDoc, altura: setAltura };
      setSemConteudos(!dados.conteudos.length);
      setPagina(montarPagina(document.documentElement.classList.contains("dark"), gestor));
      setVersao((v) => v + 1);
      setErro(null);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [gestor]);

  useEffect(() => {
    abrir();
  }, [abrir]);

  // acompanha o tema claro/escuro do sistema
  useEffect(() => {
    const obs = new MutationObserver(() => {
      frame.current?.contentDocument?.documentElement.classList.toggle("dark", document.documentElement.classList.contains("dark"));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  async function importar(files: File[]) {
    if (!files.length) return;
    setImportando(true);
    try {
      toast.success(await importarPlano(files));
      await abrir();
    } catch (e) {
      toast.error("Falha na importação: " + (e as Error).message);
    }
    setImportando(false);
  }

  return (
    <div className="space-y-3">
      {gestor && (
        <div className="flex justify-end">
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm">
            <Upload className="h-4 w-4" /> {importando ? "Importando..." : "Importar dados"}
            <input
              type="file"
              multiple
              accept=".json,.jsonl,.txt"
              className="hidden"
              disabled={importando}
              onChange={(e) => {
                importar(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </label>
        </div>
      )}
      {erro && <p className="rounded-md border border-red-500/40 p-3 text-sm text-red-500">{erro}</p>}
      {pagina && semConteudos && (
        <p className="rounded-md border border-amber-500/40 p-3 text-sm text-amber-600 dark:text-amber-400">
          O arquivo principal de conteúdos (conteudos.json) ainda não foi importado. Só aparecem as edições da equipe.
        </p>
      )}
      {!pagina && !erro && <p className="text-sm text-muted-foreground">Carregando plano...</p>}
      {pagina && (
        <iframe key={versao} ref={frame} title="Plano 2027" srcDoc={pagina} className="w-full border-0" style={{ height: altura }} />
      )}
    </div>
  );
}
