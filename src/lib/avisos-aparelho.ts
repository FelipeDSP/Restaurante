// Estado dos avisos no celular (Web Push) **deste aparelho**, e o liga/desliga.
// Só roda no navegador: usa navigator, window e localStorage.
//
// Mora aqui, e não dentro da tela de Notificações, porque duas telas precisam da mesma resposta:
// o cartão de "Meu perfil" (onde a pessoa escolhe) e o aviso no topo do painel (que avisa quem
// nem sabe que está sem aviso). Duas cópias da detecção acabariam discordando uma da outra.

export type EstadoPush =
  | "carregando"
  // Navegador que não recebe aviso com o app fechado, e não há o que fazer.
  | "sem-suporte"
  // iPhone com iOS anterior ao 16.4: não existe Web Push nenhum, instalado ou não. Nada a oferecer.
  | "iphone-antigo"
  // iPhone que receberia, mas está aberto no Safari: o Safari só entrega push para app na tela de início.
  | "instalar-no-iphone"
  | "desligado"
  | "ligado"
  | "bloqueado";

const CHAVE_LOCAL = "avisos-equipe:endpoint";

// Token do FCM que o app nativo escreve aqui (MainActivity.java). A ponte do Capacitor não entra
// nisso de propósito: ela pode sumir depois de uma navegação para fora, e o aviso é o que não pode
// depender da parte frágil. O nativo escreve; a página lê e registra com o próprio cookie.
export const CHAVE_TOKEN_APP = "uau-app:token-fcm";
// O nativo dispara este evento ao escrever, para a página não precisar de um recarregamento.
export const EVENTO_TOKEN_APP = "uau-app:token";
// O que já foi registrado neste aparelho, para não repetir o POST (e o aviso de teste) a cada tela.
const CHAVE_TOKEN_REGISTRADO = "uau-app:token-registrado";

export function lerEndpointLocal(): string | null {
  try {
    return localStorage.getItem(CHAVE_LOCAL);
  } catch {
    return null;
  }
}

export function lerTokenDoApp(): string | null {
  try {
    return localStorage.getItem(CHAVE_TOKEN_APP);
  } catch {
    return null;
  }
}

/**
 * Manda o token do aparelho para o servidor. Só repete o envio quando o token muda (reinstalação,
 * limpeza de dados, rotação do Google) — senão cada abertura do app mandaria um aviso de teste.
 */
export type ResultadoRegistro = { ok: boolean; status: number | null; erro?: string };

export async function registrarTokenDoApp(token: string): Promise<ResultadoRegistro> {
  let jaRegistrado: string | null = null;
  try {
    jaRegistrado = localStorage.getItem(CHAVE_TOKEN_REGISTRADO);
  } catch {
    // armazenamento bloqueado: registra de novo, sem o aviso de teste
  }
  const novo = jaRegistrado !== token;
  try {
    const resposta = await fetch("/api/avisos/aparelho", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Aviso de teste só quando é aparelho novo de verdade.
      body: JSON.stringify({ token, teste: novo }),
      // Explícito, e não pelo padrão: é o cookie da sessão que diz de quem é o aparelho, e um
      // envio sem ele vira 401 silencioso — que foi exatamente onde a investigação travou.
      credentials: "same-origin",
    });
    if (!resposta.ok) {
      const corpo = (await resposta.json().catch(() => null)) as { erro?: string } | null;
      return { ok: false, status: resposta.status, erro: corpo?.erro };
    }
    try {
      localStorage.setItem(CHAVE_TOKEN_REGISTRADO, token);
    } catch {
      // sem memória do que já foi registrado; no pior caso registra de novo
    }
    return { ok: true, status: resposta.status };
  } catch (erro) {
    return { ok: false, status: null, erro: erro instanceof Error ? erro.message : "falha de rede" };
  }
}

function gravarEndpointLocal(valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(CHAVE_LOCAL);
    else localStorage.setItem(CHAVE_LOCAL, valor);
  } catch {
    // modo anônimo/armazenamento bloqueado: só não lembra
  }
}

// Chave pública VAPID (base64url) -> bytes, como o PushManager pede.
function bytesDaChave(base64url: string) {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

// iPad novo se apresenta como Macintosh; o que o denuncia é ter toque.
function ehIOS() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

// Versão do iOS, para separar "instale na tela de início" de "este aparelho nunca vai receber".
// `null` quando não dá para saber — e aí vale a dúvida a favor de mandar instalar.
function versaoIOS(): { maior: number; menor: number } | null {
  const ua = navigator.userAgent;
  // iPhone/iPad: "CPU iPhone OS 17_5_1 like Mac OS X". iPad como Mac: cai no "Version/17.5".
  const m = /OS (\d+)[._](\d+)/.exec(ua) ?? /Version\/(\d+)\.(\d+)/.exec(ua);
  return m ? { maior: Number(m[1]), menor: Number(m[2]) } : null;
}

// Web Push no Safari existe a partir do iOS 16.4 (março de 2023) e só para app na tela de início.
// iPhone 7 e anteriores não alcançam o iOS 16: para eles não há caminho pela web.
function iosRecebePush(): boolean {
  const v = versaoIOS();
  if (!v) return true; // sem certeza, não acusa o aparelho de velho
  return v.maior > 16 || (v.maior === 16 && v.menor >= 4);
}

// O Safari só expõe Notification/PushManager dentro do app instalado, então não dá para
// distinguir "iOS velho" de "iOS novo numa aba" por feature detection: a versão é que diz.
const instalado = () => window.matchMedia("(display-mode: standalone)").matches || "standalone" in navigator;

export function estadoDoAparelho(): EstadoPush {
  const suporta = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (ehIOS() && !iosRecebePush()) return "iphone-antigo";
  if (!suporta) return ehIOS() ? "instalar-no-iphone" : "sem-suporte";
  if (ehIOS() && !instalado()) return "instalar-no-iphone";
  if (Notification.permission === "denied") return "bloqueado";
  return lerEndpointLocal() && Notification.permission === "granted" ? "ligado" : "desligado";
}

export type ResultadoPush = { estado: EstadoPush; erro?: string };

// Pede a permissão, inscreve o aparelho e guarda a inscrição no servidor (que manda um aviso de
// teste na hora). O estado devolvido é o que a tela deve passar a mostrar.
export async function ligarAvisos(chavePublica: string): Promise<ResultadoPush> {
  try {
    const permissao = await Notification.requestPermission();
    if (permissao !== "granted") return { estado: permissao === "denied" ? "bloqueado" : "desligado" };

    const registro = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const inscricao =
      (await registro.pushManager.getSubscription()) ??
      (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesDaChave(chavePublica) }));

    const resposta = await fetch("/api/avisos/equipe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(inscricao.toJSON()),
    });
    if (!resposta.ok) {
      const corpo = (await resposta.json().catch(() => null)) as { erro?: string } | null;
      return { estado: "desligado", erro: corpo?.erro ?? "Não foi possível ligar os avisos." };
    }
    gravarEndpointLocal(inscricao.endpoint);
    return { estado: "ligado" };
  } catch {
    return { estado: "desligado", erro: "Não foi possível ligar os avisos neste navegador." };
  }
}

export async function desligarAvisos(): Promise<ResultadoPush> {
  try {
    const registro = await navigator.serviceWorker.getRegistration();
    const inscricao = await registro?.pushManager.getSubscription();
    const endpoint = inscricao?.endpoint ?? lerEndpointLocal();
    if (inscricao) await inscricao.unsubscribe();
    if (endpoint) {
      await fetch("/api/avisos/equipe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      });
    }
    gravarEndpointLocal(null);
    return { estado: "desligado" };
  } catch {
    return { estado: "ligado", erro: "Não foi possível desligar. Tente de novo." };
  }
}
