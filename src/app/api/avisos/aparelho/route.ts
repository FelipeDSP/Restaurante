import { z } from "zod";

import { avisarTokenNovo, fcmConfigurado } from "@/lib/avisos-equipe";
import { obterContexto } from "@/lib/auth/dal";
import { createAdminClient } from "@/lib/supabase/admin";

// Ligar e desligar os avisos do **app nativo**. O app registra no FCM pelo lado nativo, escreve o
// token na WebView e a página chama esta rota — de propósito pela página, e não pela ponte do
// Capacitor: o `window.Capacitor` pode sumir depois que a pessoa navega para fora (o painel tem
// links que saem, como "Meu site" e a ajuda no WhatsApp), e o aviso é justamente o que não pode
// depender da parte frágil. Aqui o que autentica é o cookie de sessão da própria página.
//
// Irmã de /api/avisos/equipe, que faz o mesmo para o navegador (Web Push). Duas rotas porque a
// validação e o que se guarda são diferentes; o que elas compartilham é a tabela e a regra de que
// **o membro nunca vem do navegador**: sai da sessão, senão qualquer um inscreveria o aparelho no
// nome de outra pessoa e receberia os chamados dela.

// O token do FCM é opaco: só conferimos tamanho e formato grosseiro (sem espaço, sem salto de
// linha). Quem valida de verdade é o Firebase, na primeira tentativa de envio.
const corpoPost = z.object({
  token: z
    .string()
    .min(20)
    .max(4096)
    .regex(/^[A-Za-z0-9_:.~%-]+$/, "Token inválido."),
  // Falso quando o app religa sozinho um token que já existia: sem aviso de teste a cada abertura.
  teste: z.boolean().optional(),
});

// Celular e tablet, não infinitos. O aparelho que desinstalou some sozinho quando o FCM responde
// que o token morreu (`enviarFcm` devolve `morto` e a linha é apagada).
const MAXIMO_POR_PESSOA = 6;

async function membroDaSessao() {
  const { ativo } = await obterContexto();
  return ativo ? { membroId: ativo.membroId, restauranteId: ativo.restaurante.id } : null;
}

const resposta = (status: number, erro?: string) => (erro ? Response.json({ erro }, { status }) : new Response(null, { status }));

export async function POST(request: Request) {
  // Respostas separadas de propósito. Antes as três causas davam o mesmo 404, e quando o aviso não
  // chegava no celular não havia como saber se faltava chave no servidor ou sessão no aparelho —
  // custou uma tarde de investigação. Nenhuma delas conta segredo: dizem só se este servidor sabe
  // mandar aviso e se quem perguntou está logado.
  if (!fcmConfigurado() || !createAdminClient()) {
    return resposta(503, "Este servidor não está configurado para avisar pelo app.");
  }
  const membro = await membroDaSessao();
  const admin = createAdminClient();
  if (!membro || !admin) return resposta(401, "Entre na sua conta para receber avisos neste aparelho.");

  const dados = corpoPost.safeParse(await request.json().catch(() => null));
  if (!dados.success) return resposta(400, "Este aparelho não pode receber avisos.");

  // O mesmo aparelho pode ter sido de outra pessoa (celular emprestado, troca de turno) ou de
  // outro restaurante do mesmo dono: o token é único no sistema, então a inscrição **se move**
  // para quem está logado agora. Sem isto, o chamado de uma pessoa chegaria no bolso da outra.
  await admin
    .from("membros_avisos")
    .delete()
    .eq("token", dados.data.token)
    .neq("membro_id", membro.membroId);

  const { count } = await admin
    .from("membros_avisos")
    .select("id", { count: "exact", head: true })
    .eq("membro_id", membro.membroId);
  if ((count ?? 0) >= MAXIMO_POR_PESSOA) {
    // Já é dono deste token? Então não é aparelho novo, é o de sempre religando: segue.
    const { count: meu } = await admin
      .from("membros_avisos")
      .select("id", { count: "exact", head: true })
      .eq("membro_id", membro.membroId)
      .eq("token", dados.data.token);
    if (!meu) return resposta(409, "Você já tem avisos ligados em muitos aparelhos.");
  }

  const { error } = await admin.from("membros_avisos").upsert(
    {
      restaurante_id: membro.restauranteId,
      membro_id: membro.membroId,
      tipo: "fcm",
      token: dados.data.token,
      // Linha de app não tem endereço de Web Push; a restrição do banco confere.
      endpoint: null,
      p256dh: null,
      auth: null,
    },
    { onConflict: "token" },
  );
  if (error) return resposta(500, "Não foi possível ligar os avisos.");

  if (dados.data.teste !== false) {
    const chegou = await avisarTokenNovo(membro.membroId, dados.data.token);
    if (!chegou) return resposta(502, "O aparelho aceitou, mas o aviso de teste não chegou. Tente de novo.");
  }
  return resposta(204);
}

export async function DELETE(request: Request) {
  const membro = await membroDaSessao();
  const admin = createAdminClient();
  if (!membro || !admin) return resposta(404, "Avisos indisponíveis.");
  const dados = z.object({ token: z.string().max(4096) }).safeParse(await request.json().catch(() => null));
  if (!dados.success) return resposta(400, "Token inválido.");
  // Pelo membro da sessão: ninguém desliga o aviso do aparelho de outra pessoa.
  await admin.from("membros_avisos").delete().eq("membro_id", membro.membroId).eq("token", dados.data.token);
  return resposta(204);
}
