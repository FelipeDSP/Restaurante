import { URL_APK } from "@/lib/app-versao";

// Baixar o app da equipe: `uau.estudyou.com/downloads/app` no celular, toca, instala.
//
// É este o endereço que vai no painel e que se manda para um garçom novo — não um link do GitHub
// com zip no meio. O mesmo endereço serve para a atualização, que o app baixa sozinho.
export function GET() {
  return new Response(null, { status: 302, headers: { Location: URL_APK } });
}
