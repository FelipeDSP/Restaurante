import { versaoMaisNova } from "@/lib/app-versao";

// O app da equipe pergunta aqui, ao abrir, se existe versão mais nova que a instalada
// (MainActivity.conferirAtualizacao). Rota pública de propósito: é informação de versão, não tem
// nada de ninguém, e o app consulta antes mesmo de haver sessão.
export async function GET() {
  const versao = await versaoMaisNova();
  if (!versao) {
    // 204: "não sei dizer agora". O app trata como "nada a fazer" e tenta na próxima abertura —
    // melhor do que um 500 que pareceria erro do aparelho.
    return new Response(null, { status: 204 });
  }
  return Response.json(versao, {
    headers: { "Cache-Control": "public, max-age=600" },
  });
}
