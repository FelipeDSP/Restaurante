// O painel está rodando dentro do app nativo da equipe?
//
// O app é uma WebView carregando o próprio site, então o HTML é o mesmo. O que o denuncia é um
// sufixo que o lado nativo acrescenta ao User-Agent: `uau-app/<versão> <sistema>`.
//
// Por que o User-Agent e não a ponte do Capacitor (`window.Capacitor`): a ponte é do navegador e
// pode sumir depois de uma navegação para fora, e esta pergunta é feita **no servidor**, na hora de
// desenhar a página. Pelo cabeçalho a resposta chega junto com a requisição, sempre.
//
// Serve para o site não oferecer o caminho do navegador a quem já tem o app: sem "adicione à tela
// de início", sem Web Push (senão o mesmo celular receberia o aviso duas vezes, por dois caminhos).

export type AppNativo = { versao: string; sistema: "android" | "ios" | "desconhecido" };

const PADRAO = /uau-app\/(\d+(?:\.\d+)*)(?:\s+(android|ios))?/i;

export function lerAppNativo(userAgent: string | null | undefined): AppNativo | null {
  if (!userAgent) return null;
  const encontrado = PADRAO.exec(userAgent);
  if (!encontrado) return null;
  const sistema = encontrado[2]?.toLowerCase();
  return {
    versao: encontrado[1],
    sistema: sistema === "android" || sistema === "ios" ? sistema : "desconhecido",
  };
}

export function ehAppNativo(userAgent: string | null | undefined): boolean {
  return lerAppNativo(userAgent) !== null;
}
