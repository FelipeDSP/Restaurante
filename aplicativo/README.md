# App da equipe (Android)

O painel do restaurante como app de verdade. Fica **fora do build do Next** (ignorado no
`tsconfig`, no `eslint` e no Docker), igual ao `agente/`.

Plano, fases e o porquê de cada decisão: **`docs/app-nativo.md`**.

## O que ele é, e o que não é

É uma casca nativa em volta do painel que já existe: a WebView carrega
`https://uau.estudyou.com/inicio` (`capacitor.config.ts`). Não há uma segunda interface para
manter — a tela é a mesma do navegador.

O que ele acrescenta é o que o navegador não dá, e é por isso que ele existe:

| | Navegador (PWA) | Aqui |
|---|---|---|
| Vibração | nunca no iPhone | sim |
| Som do aviso | o do sistema, no volume do sistema | o toque da casa, no volume de **toque** |
| Instalar | três toques escondidos no menu do Safari | instalação normal |
| Tela acesa no serviço | não existe no Safari | sim |

## O aviso não passa pela ponte

A regra que manda neste projeto: **nada do aviso depende de `window.Capacitor`.** A ponte do
Capacitor pode sumir depois que a pessoa navega para fora (o painel tem links que saem — "Meu
site", a ajuda no WhatsApp), e o aviso é justamente o que não pode falhar.

O caminho é este, e cada passo funciona sem o anterior estar perfeito:

```
app abre
 └─ MainActivity pede o token ao FCM                (Java, sem ponte)
     └─ escreve em localStorage['uau-app:token-fcm'] (evaluateJavascript)
         └─ <RegistrarAparelho> lê e faz POST /api/avisos/aparelho
             └─ servidor liga o token ao membro logado — pelo **cookie da página**
```

O cookie é quem diz de quem é o aparelho. O nativo não saberia: o token é do celular, e quem
está logado nele muda (troca de turno, celular emprestado).

O site reconhece o app pelo sufixo `uau-app/1.0 android` no User-Agent (`src/lib/app-nativo.ts`) e
esconde o caminho do navegador — senão o mesmo celular ficaria inscrito nos dois caminhos e
vibraria duas vezes.

## Arquivos que importam

| | |
|---|---|
| `capacitor.config.ts` | endereço do site, sufixo do User-Agent, cor de fundo |
| `android/app/src/main/java/.../MainActivity.java` | token do FCM, tela acesa, permissão, abrir a tela do aviso |
| `android/app/src/main/java/.../Avisos.java` | o canal de notificação (som, vibração) e a trava de endereço |
| `android/app/src/main/java/.../ServicoDeAvisos.java` | recebe o aviso e monta a notificação |
| `android/app/src/main/res/raw/aviso.mp3` | o mesmo toque de `public/sons/aviso.mp3` |
| `android/app/google-services.json` | projeto `uau-foods`. Não é segredo: viaja dentro do APK |

**O som e a vibração ficam no canal, não na notificação.** No Android isso é decidido quando o
canal é criado e **não muda depois**: para mexer em qualquer um dos dois é preciso um canal com id
novo, senão nada acontece no celular de quem já instalou.

## Montar o APK

Não é feito nesta máquina: o Gradle precisa de **JDK 21** e do **SDK do Android**. Quem monta é a
CI (`.github/workflows/aplicativo.yml`), que roda a cada push em `aplicativo/**` e deixa o APK
como artefato do workflow (*Actions* → a execução → *Artifacts*).

Para montar sem mexer em código: *Actions* → **Aplicativo** → *Run workflow*.

Com JDK 21 e o SDK instalados, localmente seria:

```bash
npm ci
npx cap sync android     # copia a pasta web e gera os arquivos que o .gitignore mantém fora
cd android && ./gradlew assembleDebug
```

## O que ainda falta

- **Assinatura de release.** Hoje o APK é de depuração: instala e roda, mas é assinado com a chave
  de depuração do Android. Para distribuir de verdade falta um keystore nos segredos do
  repositório — e ele não pode ser perdido, porque é ele que permite **atualizar** o app depois.
- **Distribuição pelo site**, em `/downloads/app/`, no mesmo volume e no mesmo molde do app de
  impressão.
- **iPhone** (`npx cap add ios`), que só existe pela App Store e precisa da conta Apple.
