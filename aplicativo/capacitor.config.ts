import type { CapacitorConfig } from "@capacitor/cli";

// App da equipe: uma casca nativa em volta do painel que já existe.
//
// Por que `server.url` e não um site empacotado: o painel é Next.js com Server Components e Server
// Actions — não existe versão estática dele. A própria documentação do Capacitor diz que
// `server.url` não é para produção, e o risco real não é a tela, é a **ponte** (`window.Capacitor`),
// que pode sumir depois de uma navegação para fora. Por isso o que não pode falhar — o aviso —
// não passa pela ponte: o lado nativo registra no FCM e entrega o token pela WebView
// (`MainActivity.kt`), e a página manda ao servidor com o próprio cookie de sessão.
//
// `/inicio` é a porta certa: é a rota que decide para onde a pessoa vai (painel, mesas, cozinha,
// seletor de restaurante ou login). Abrir em `/` cairia na landing da plataforma, que não é do
// restaurante.
const config: CapacitorConfig = {
  appId: "com.estudyou.uau.equipe",
  // Nome embaixo do ícone. É a marca da plataforma, de propósito: o app é ferramenta de trabalho
  // da equipe e o cliente final nunca o vê (decisão do dono em 01/12).
  appName: "uau foods",
  // Só existe porque o Capacitor exige uma pasta web; o `server.url` assume antes de ela ser usada.
  webDir: "www",

  server: {
    url: "https://uau.estudyou.com/inicio",
    // Nunca http: o painel tem sessão e o agente de impressão também exige https.
    cleartext: false,
    // O que continua dentro do app. Qualquer outro endereço (WhatsApp da ajuda, "Meu site")
    // abre no navegador do celular, que é o certo.
    allowNavigation: ["uau.estudyou.com"],
  },

  android: {
    // Como o site sabe que está dentro do app: `src/lib/app-nativo.ts` lê este sufixo e esconde o
    // caminho do navegador (o aviso de "adicionar à tela de início" e o liga/desliga do Web Push),
    // para o mesmo celular não ficar inscrito nos dois caminhos e vibrar duas vezes.
    appendUserAgent: "uau-app/1.0 android",
    // Conteúdo misto nunca: tudo vem do site, por https.
    allowMixedContent: false,
    // `webContentsDebuggingEnabled` fica de fora de propósito: o padrão do Capacitor é ligá-la no
    // APK de depuração e desligá-la no de release, que é exatamente o que se quer. Escrever
    // `false` aqui desligava também no de depuração e tirava o `chrome://inspect`, que é como se
    // enxerga a tela do celular no computador.
    // Cor atrás da WebView enquanto a primeira tela não pinta: o marrom da marca, não branco
    // estourado na mão de quem está num salão escuro.
    backgroundColor: "#2b1a12",
  },

  plugins: {
    // O Capacitor registra sozinho um tratador de barras do sistema (`SystemBars`). O problema é
    // que ele muda de estratégia conforme o aparelho: com WebView 140+ **e** `viewport-fit=cover`
    // na página — que é o nosso caso — ele para de recuar e entrega os insets para o CSS, contando
    // com o `env(safe-area-inset-bottom)`. Quando isso não funciona (foi o que aconteceu no
    // celular da empresa: a barra de abas ficou atrás dos três botões), não há o que ajustar: o
    // comportamento depende da versão da WebView de cada celular.
    //
    // Desligado, quem recua é `MainActivity.recuarDasBarrasDoSistema()`, igual em qualquer
    // aparelho. Um app de restaurante vai parar em celular velho e novo, e previsível vale mais
    // aqui do que bonito.
    SystemBars: {
      insetsHandling: "disable",
    },
  },
};

export default config;
