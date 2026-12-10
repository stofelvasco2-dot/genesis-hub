import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { LOGO_URL } from "@/lib/branding";

// Rotina diária (Vercel Cron, 08:00 de Brasília): avisa os usuários do Comercial Hub
// sobre material retirado cujo prazo de devolução já passou. Repete todo dia enquanto
// houver atraso. Protegida por CRON_SECRET (a Vercel envia "Authorization: Bearer ...").
export const dynamic = "force-dynamic";

type Atraso = {
  alocacao_id: string;
  item_nome: string;
  saldo: number;
  solicitante_nome: string | null;
  setor: string | null;
  telefone: string | null;
  evento: string;
  prazo: string;
  dias: number;
};

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ skipped: "Supabase não configurado." });
  const admin = createClient(url, key);

  const { data: atrasos, error } = await admin.rpc("est_atrasos");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const lista = (atrasos as Atraso[]) || [];
  if (lista.length === 0) return NextResponse.json({ avisados: 0 });

  // Quem recebe: admin masters + quem tem acesso ao Comercial.
  const [{ data: acessos }, { data: masters }] = await Promise.all([
    admin.from("acessos").select("user_id").eq("ferramenta", "comercial"),
    admin.from("users").select("id").eq("admin_master", true),
  ]);
  const destinatarios = Array.from(
    new Set([...(acessos || []).map((a: any) => a.user_id), ...(masters || []).map((m: any) => m.id)])
  );
  if (destinatarios.length === 0) return NextResponse.json({ avisados: 0, destinatarios: 0 });

  const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10); // data em Brasília

  // Evita repetir no mesmo dia (reexecução manual do cron).
  const { data: jaAvisadas } = await admin
    .from("est_avisos_log")
    .select("alocacao_id")
    .eq("data", hoje)
    .in("alocacao_id", lista.map((l) => l.alocacao_id));
  const feitas = new Set((jaAvisadas || []).map((x: any) => x.alocacao_id));
  const novas = lista.filter((l) => !feitas.has(l.alocacao_id));
  if (novas.length === 0) return NextResponse.json({ avisados: 0 });

  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  const pushOk = !!(vapidPublic && vapidPrivate);
  if (pushOk) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contato@genesishub.com", vapidPublic!, vapidPrivate!);
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://genesis-hub1.vercel.app";
  const link = "/comercial?aba=geral";

  let enviados = 0;
  for (const a of novas) {
    const quem = [a.solicitante_nome, a.setor].filter(Boolean).join(" · ") || "solicitante não informado";
    const contato = a.telefone ? ` (${a.telefone})` : "";
    const title = `Devolução atrasada: ${a.item_nome} × ${a.saldo}`;
    const message = `${quem}${contato} — evento "${a.evento}", prazo ${a.prazo.split("-").reverse().join("/")} (${a.dias} dia${a.dias === 1 ? "" : "s"} de atraso).`;

    const { error: insErr } = await admin
      .from("notifications")
      .insert(destinatarios.map((uid) => ({ user_id: uid, title, message, type: "other", link })));
    if (insErr) {
      console.error("Falha ao gravar aviso de atraso:", insErr.message);
      continue; // não marca como avisada: tenta de novo na próxima rodada
    }
    await admin.from("est_avisos_log").insert([{ alocacao_id: a.alocacao_id, data: hoje }]);
    enviados++;

    if (pushOk) {
      const { data: subs } = await admin
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth")
        .in("user_id", destinatarios);
      const payload = JSON.stringify({ title, message, url: `${appUrl}${link}`, icon: LOGO_URL });
      for (const sub of subs || []) {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
        } catch (err: any) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await admin.from("push_subscriptions").delete().eq("id", sub.id);
          }
        }
      }
    }
  }
  return NextResponse.json({ avisados: enviados, destinatarios: destinatarios.length });
}
