import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { usuarioDaRequisicao } from '@/lib/api-auth';

export async function POST(req: Request) {
  try {
    const quem = await usuarioDaRequisicao(req);
    if (!quem?.perfil?.admin_master) {
      return NextResponse.json({ error: 'Apenas o admin master pode convidar por aqui.' }, { status: 403 });
    }
    const { email, name, role, department } = await req.json();

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      return NextResponse.json({ error: 'Chaves do Supabase não configuradas no servidor.' }, { status: 500 });
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
      data: { name, role, department }
    });

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 });
    }

    const { error: dbError } = await supabaseAdmin
      .from('users')
      .upsert([{ id: authData.user.id, email, name, role, department }], { onConflict: 'id' });

    if (dbError) {
      console.error("Erro ao atualizar dados complementares do usuário: ", dbError.message);
    }

    return NextResponse.json({ success: true, user: authData.user });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}