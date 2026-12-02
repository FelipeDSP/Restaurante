import "server-only";

import { createSign } from "node:crypto";

// Envio de aviso para o aparelho com o **app nativo** instalado, pelo FCM (Firebase Cloud
// Messaging). Um canal só para os dois sistemas: o Firebase entrega no Android pelo próprio
// serviço e no iPhone pelo APNs (a chave APNs sobe no painel do Firebase). Assim o servidor tem
// uma integração, não duas, e um tipo de token só.
//
// Variáveis só em tempo de execução, como as VAPID: sem elas nada é enviado e o app simplesmente
// não oferece o aviso. Nunca entram no build.
//   FCM_PROJECT_ID    id do projeto no Firebase
//   FCM_CLIENT_EMAIL  e-mail da conta de serviço
//   FCM_PRIVATE_KEY   chave privada da conta de serviço (o "\n" literal é aceito)
//
// Não usamos o `firebase-admin`: para mandar uma notificação são 4 campos e um JWT assinado, e o
// pacote traria Firestore, Auth e Storage inteiros para dentro da imagem. O mesmo critério do
// `escpos.ts`, que fala com a impressora sem SDK.

export type AvisoNativo = {
  titulo: string;
  corpo: string;
  // Para onde o app vai quando a pessoa toca no aviso (caminho do painel).
  url: string;
  // Agrupa: o aviso novo do mesmo assunto substitui o anterior em vez de empilhar.
  tag: string;
};

export type ResultadoFcm =
  | { ok: true }
  | { ok: false; morto: true } // aparelho desinstalou ou o token expirou: apagar a linha
  | { ok: false; morto: false; motivo: string };

function credenciais() {
  const projeto = process.env.FCM_PROJECT_ID?.trim();
  const email = process.env.FCM_CLIENT_EMAIL?.trim();
  const chave = process.env.FCM_PRIVATE_KEY?.trim().replace(/\\n/g, "\n");
  if (!projeto || !email || !chave) return null;
  return { projeto, email, chave };
}

export function fcmConfigurado(): boolean {
  return credenciais() !== null;
}

const base64url = (valor: string | Buffer) =>
  (typeof valor === "string" ? Buffer.from(valor) : valor).toString("base64url");

// O token de acesso vale 1 h; guardamos em memória e renovamos com folga. Um container só (o
// deploy é um container), então não precisa de cache compartilhado.
let cache: { token: string; expiraEm: number } | null = null;

async function tokenDeAcesso(): Promise<string | null> {
  const c = credenciais();
  if (!c) return null;
  if (cache && cache.expiraEm > Date.now() + 60_000) return cache.token;

  const agora = Math.floor(Date.now() / 1000);
  const cabecalho = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corpo = base64url(
    JSON.stringify({
      iss: c.email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: agora,
      exp: agora + 3600,
    }),
  );
  let assinatura: string;
  try {
    const assinador = createSign("RSA-SHA256");
    assinador.update(`${cabecalho}.${corpo}`);
    assinatura = assinador.sign(c.chave, "base64url");
  } catch (erro) {
    console.error("[avisos-fcm] chave privada inválida", erro);
    return null;
  }

  try {
    const resposta = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: `${cabecalho}.${corpo}.${assinatura}`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!resposta.ok) {
      console.error("[avisos-fcm] token de acesso recusado", resposta.status, await resposta.text().catch(() => ""));
      return null;
    }
    const dados = (await resposta.json()) as { access_token?: string; expires_in?: number };
    if (!dados.access_token) return null;
    cache = { token: dados.access_token, expiraEm: Date.now() + (dados.expires_in ?? 3600) * 1000 };
    return cache.token;
  } catch (erro) {
    console.error("[avisos-fcm] falha ao pegar o token de acesso", erro);
    return null;
  }
}

// Erros que querem dizer "este aparelho não existe mais": a linha do banco pode ir embora.
// Qualquer outro (rede, cota, 500 do Google) é temporário e a linha fica.
function ehTokenMorto(status: number, corpo: string): boolean {
  if (status === 404) return true;
  if (status === 400 && /INVALID_ARGUMENT/.test(corpo) && /token/i.test(corpo)) return true;
  return /UNREGISTERED|NOT_FOUND/.test(corpo);
}

export async function enviarFcm(token: string, aviso: AvisoNativo): Promise<ResultadoFcm> {
  const c = credenciais();
  const acesso = await tokenDeAcesso();
  if (!c || !acesso) return { ok: false, morto: false, motivo: "FCM não configurado." };

  // O som é o mesmo arquivo que a equipe já conhece da tela (`/sons/aviso.mp3`), embutido no app
  // como `aviso`. É o ponto do app que o navegador não dá: som da casa, no volume do toque, e não
  // o "blim" do sistema no volume que o celular estiver.
  const corpo = {
    message: {
      token,
      notification: { title: aviso.titulo, body: aviso.corpo },
      // O app lê isto para abrir a tela certa sem depender da ponte do Capacitor.
      data: { url: aviso.url, tag: aviso.tag },
      android: {
        priority: "HIGH",
        // Vale pouco: chamado que chega meia hora depois só atrapalha (mesma régua do Web Push).
        ttl: "600s",
        notification: {
          sound: "aviso",
          channel_id: "chamados",
          tag: aviso.tag,
          default_vibrate_timings: false,
          vibrate_timings: ["0s", "0.4s", "0.2s", "0.4s"],
          notification_priority: "PRIORITY_MAX",
        },
      },
      apns: {
        headers: {
          "apns-priority": "10",
          "apns-expiration": String(Math.floor(Date.now() / 1000) + 600),
          "apns-collapse-id": aviso.tag.slice(0, 64),
        },
        payload: {
          aps: {
            sound: "aviso.caf",
            // Atravessa o modo foco: é trabalho, não propaganda. O iPhone só respeita isto com a
            // permissão de "notificação sensível ao tempo" declarada no app.
            "interruption-level": "time-sensitive",
          },
        },
      },
    },
  };

  try {
    const resposta = await fetch(`https://fcm.googleapis.com/v1/projects/${c.projeto}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${acesso}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(8000),
    });
    if (resposta.ok) return { ok: true };
    const texto = await resposta.text().catch(() => "");
    if (ehTokenMorto(resposta.status, texto)) return { ok: false, morto: true };
    return { ok: false, morto: false, motivo: `${resposta.status} ${texto.slice(0, 300)}` };
  } catch (erro) {
    return { ok: false, morto: false, motivo: erro instanceof Error ? erro.message : "falha de rede" };
  }
}
