import "server-only";

import { headers } from "next/headers";

// Origem pública do site (ex.: https://uau.estudyou.com), usada em links de e-mail e no cartão de
// compartilhamento. Em produção, defina SITE_URL — lida em **tempo de execução**, então trocar de
// domínio não exige build novo. Sem ela, usa o host da requisição.
//
// Aqui havia também `NEXT_PUBLIC_SITE_URL`, e ela fazia um estrago silencioso: variável de build,
// existia durante o `next build` (onde SITE_URL não existe), ganhava desta conta e, por não tocar
// em `headers()`, deixava a landing ser **prerenderizada**. Resultado em 01/12: o cartão de
// compartilhamento no ar apontava para o domínio sslip morto e a Black Friday continuou em cartaz
// depois de acabar, porque a data tinha sido lida uma vez, no build. Sem ela, o build cai no
// `headers()` e a landing passa a ser montada a cada visita.
export async function origemDoSite(): Promise<string> {
  const configurada = process.env.SITE_URL?.replace(/\/+$/, "");
  if (configurada) return configurada;

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocolo = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${protocolo}://${host}`;
}

// "uaufoods.com.br" para exibir antes do /{slug}.
export async function dominioDoSite(): Promise<string> {
  return (await origemDoSite()).replace(/^https?:\/\//, "");
}
