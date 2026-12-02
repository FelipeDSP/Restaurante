# App nativo da equipe (plano)

> **Status:** plano, nada construído ainda. Decidido em 02/12/2026; este documento é o combinado.
> O que vale hoje no produto continua no `CLAUDE.md`; o porquê das decisões, em `docs/decisoes.md`.

O painel da equipe é um PWA. O dono quer um app de verdade, porque no iPhone o aviso "chega só de
algumas versões pra cima". Este documento diz o que o app resolve, **o que ele não resolve**, como
construir e em que ordem.

---

## 1. A correção que muda a justificativa

A primeira conta que fiz estava errada, e é melhor corrigir agora do que depois de três semanas de
trabalho. Os números:

| | Piso |
|---|---|
| Web Push no Safari (PWA, hoje) | **iOS 16.4** |
| App Capacitor 9 (o que se constrói hoje) | **iOS 16.0** |

E o teto de cada iPhone:

| Aparelho | iOS máximo | Recebe aviso hoje, pelo PWA? |
|---|---|---|
| iPhone 6s, SE (1ª), 7 | 15.8 | **Nunca** |
| iPhone 8, X | 16.7 | **Sim**, se atualizado e na tela de início |
| iPhone XR/XS e mais novos | 17, 18, 26… | **Sim**, se na tela de início |

Ou seja: **o app nativo moderno compra de 16.0 a 16.3 — uma fatia fina.** O iPhone 7 e mais velhos
não recebem pelo PWA *e também não instalam um app Capacitor 9*. Para alcançá-los seria preciso
Capacitor 7 (alvo iOS 14) ou app nativo escrito à mão com alvo antigo — âncora que não vale para
um aparelho de 2016.

**Então "o app abrange todos" não é verdade, e não é o motivo para fazê-lo.** O motivo verdadeiro é
a *qualidade* do aviso, que vale em todo iPhone que o app suporta:

- **Vibração.** O Safari nunca vibra. No app, vibra.
- **Som próprio e alto.** O Web Push toca o som do sistema, no volume do sistema. Numa churrasqueira
  ligada, isso não existe. O app toca o som da casa, e pode insistir.
- **Sem o pedágio da tela de início.** Hoje, quem não faz os três toques não recebe nada — e é
  disso que vem a maior parte da perda real, não da versão do iOS.
- **Notificação "sensível ao tempo"**, que atravessa o modo foco.
- **Tela acesa durante o serviço** (o Safari não tem Wake Lock).

E o que já está no `main` (02/12, `<AvisoCelular>`) ataca a maior parte da perda de hoje sem app
nenhum. Antes de começar a Fase 1, vale medir: **a maioria dos iPhones da equipe é 8 ou mais novo?**
Se for, metade do problema se resolve com "atualize o iOS e instale na tela de início" — grátis.

---

## 2. Decidido

- **Marca:** o app na loja leva a marca da **plataforma** ("uau foods"), como o "iFood para
  Parceiros". Fura de propósito a regra de white label do `CLAUDE.md`, e está autorizado: é
  ferramenta de trabalho da equipe, que o cliente final nunca vê. O site de delivery e o PWA do
  cliente seguem white label.
- **Um app só**, nunca um por restaurante (a pessoa entra e cai no restaurante dela, como hoje).
- **Capacitor envolvendo o app Next.js que já existe.** Não reescrever em React Native: duplicaria
  40 mil linhas para entregar o que o Capacitor entrega.
- **Mora neste repositório**, numa pasta fora do build do Next, igual ao `agente/`: ignorada no
  `tsconfig`, no `eslint` e no Docker.
- **Android primeiro, por APK no próprio site** — o mesmo caminho do app de impressão. **O iPhone
  só pela App Store**: TestFlight expira a cada 90 dias por build e não é canal de distribuição.

---

## 3. Arquitetura, e como não depender da parte frágil

O app é Next.js com Server Components e Server Actions: **não dá para empacotar estático**. A
WebView tem que carregar `https://uau.estudyou.com`, o que em Capacitor é `server.url` — e a
própria documentação do Capacitor diz que `server.url` **não é para produção**.

O risco concreto não é a tela: é a **ponte**. Em cima da ponte JS (`window.Capacitor`) é que o
código web chamaria o plugin de push. Com `server.url` definido desde o início a ponte é injetada,
mas há caso conhecido de ela **sumir** depois de uma navegação para fora (issue #8661) — e o painel
tem links que saem (o "Meu site", o WhatsApp da ajuda).

**Decisão: o aviso não passa pela ponte.** O lado nativo faz o registro e só *entrega* o resultado
para a página:

```
app abre
 └─ nativo pede permissão e registra no FCM        (código nativo, sem ponte)
     └─ nativo escreve o token na WebView           (evaluateJavascript -> localStorage)
         └─ a página lê e faz POST /api/avisos/aparelho  (cookie de sessão da própria página)
             └─ servidor guarda o token no membro logado
```

Nada aqui depende de `window.Capacitor` existir. Se a ponte cair, o aviso continua funcionando —
que é justamente o que não pode falhar. Plugins pela ponte ficam só para o que é dispensável
(impressão Bluetooth, leitor de QR), e cada um degrada sozinho.

O nativo também acrescenta um sufixo ao User-Agent (`uau-app/1.0 android`). Com isso o site sabe
que está dentro do app e **esconde o `<AvisoCelular>`** e as instruções de tela de início.

**Um canal de envio só: FCM.** O Firebase entrega para Android *e* para iPhone (sobe-se a chave
APNs no Firebase). Então o servidor ganha uma integração, não duas, e um tipo de token só.

### Banco

`membros_avisos` hoje guarda inscrição Web Push (`endpoint`, `p256dh`, `auth`). O nativo tem só um
token. Migração nova: tabela `membros_aparelhos` com `tipo` (`web` | `fcm`), `restaurante_id` not
null, índice começando por `restaurante_id`, RLS como todas as outras — as regras do `CLAUDE.md`
valem igual. `avisarMembro()` passa a varrer os dois tipos e a mandar por cada caminho.

---

## 4. O que só você pode criar (caminho crítico)

Eu não consigo abrir contas. Nada da Fase 1 anda sem estes:

| O quê | Custo | Para quê | Quando |
|---|---|---|---|
| ~~Projeto no Firebase~~ | grátis | ✅ **feito em 02/12** — ver abaixo | — |
| **Apple Developer Program** | US$ 99/ano | existir no iPhone, em qualquer forma. Inclui a chave APNs (.p8) que sobe no Firebase. | antes da Fase 3 |
| Google Play Console | US$ 25, uma vez | **só** se quiser na loja do Android. O APK não precisa. | opcional |

### Firebase, como ficou (02/12)

- Projeto **`uau-foods`**, plano Spark (gratuito, sem cartão).
- App Android **`com.estudyou.uau.equipe`** — o pacote é **permanente**: trocar depois de publicar
  cria um app novo na loja, com instalações separadas.
- Desligados de propósito, porque não servem ao push e cada um puxava mais um termo de serviço:
  Google Analytics, Gemini no console e o "Programa para desenvolvedores do Google".
- `google-services.json` baixado (não é segredo — viaja dentro do APK). Vai para
  `app/android/app/` quando a pasta existir.
- `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` e `FCM_PRIVATE_KEY` no Coolify, **só runtime, nunca
  buildtime** (credencial em argumento de build fica gravada nas camadas da imagem, que é
  pública no GHCR), e a chave com *Literal* ligado para preservar os `\n`.
- Testado de ponta a ponta antes de subir: JWT assinado → token de acesso do Google → chamada ao
  FCM aceita (recusando só um token de aparelho falso, como esperado).

## 5. Ferramentas (e o que falta na sua máquina)

Conferido em 02/12 no seu Windows:

| | Precisa | Você tem |
|---|---|---|
| Node | 24+ | **24.13 ✅** |
| JDK | **21** | **Java 8 ❌** |
| Android SDK / Studio | 2026.1.4+ | **ausente ❌** |
| Xcode (iOS) | 27+, só em macOS | **sem Mac ❌** |

**Proposta: não instalar nada disso.** Montar o app na CI, como você já faz com a imagem Docker — o
runner `ubuntu` do GitHub tem JDK e SDK do Android, e o `macos` tem Xcode. Isso também evita o
"na minha máquina funciona" e mantém o padrão que o projeto já usa.

E a distribuição do Android cai num caminho que **já existe**: o app de impressão é servido de um
volume por `src/app/downloads/impressao/[arquivo]/route.ts`, fora da imagem. O APK entra do mesmo
jeito, em `/downloads/app/`, com o painel mostrando "Baixar o app".

---

## 6. Fases

### Fase 0 — Parar de perder aviso no PWA ✅ feito (02/12, `9781ae8`)
`<AvisoCelular>` no topo do painel: botão que liga na hora, os três toques do "Adicionar à Tela de
Início" no iPhone que precisa, e silêncio no iPhone que nunca vai receber.
**Medir antes de seguir:** qual aparelho cada pessoa da equipe usa, e quantos são iPhone 7 ou mais
velho.

### Fase 1 — Android, por APK, sem loja

**Lado do servidor — feito** (02/12, `e109aeb`). Inerte até as variáveis do FCM existirem, então
já está em produção sem mudar nada para ninguém:

- ✅ `membros_avisos` com `tipo` (`web` | `fcm`) e `token`, restrição de coerência e token único no
  sistema (migração `20261202120000_avisos_app_nativo`, **já aplicada em produção**).
- ✅ `src/lib/avisos-fcm.ts`: JWT da conta de serviço, token de acesso em cache, envio com som,
  vibração, prioridade alta e `interruption-level: time-sensitive` no iPhone.
- ✅ `avisarMembro()` mandando pelos dois caminhos, cada linha pelo seu; inscrição morta (token
  `UNREGISTERED`) sai do banco sozinha, como já era com o Web Push.
- ✅ `POST/DELETE /api/avisos/aparelho`, autenticado pelo cookie da página.
- ✅ `src/lib/app-nativo.ts` + layout e perfil escondendo o caminho do navegador dentro do app.
- ✅ 7 testes novos em `supabase/tests/isolamento.sql` (519 no total, 0 falhas).

**A casca nativa — feita** (02/12, `8227162`), em `aplicativo/`:

- ✅ Capacitor 9 + Android, fora do build do Next (`tsconfig`, `eslint`, `.dockerignore`), igual ao
  `agente/`. A WebView carrega `/inicio` — a rota que já decide o destino da pessoa; abrir em `/`
  cairia na landing da plataforma.
- ✅ Sufixo `uau-app/1.0 android` no User-Agent, que o site já lê (`src/lib/app-nativo.ts`).
- ✅ `MainActivity.java`: token do FCM, entrega pela WebView (`evaluateJavascript`, **sem a
  ponte**), tela acesa, permissão do Android 13+ e abertura da tela certa no toque do aviso.
- ✅ `Avisos.java`: canal "chamados" com o toque da casa no **volume de toque** (o de mídia vive
  baixo numa cozinha), vibração em dois pulsos e importância alta.
- ✅ `ServicoDeAvisos.java`: monta a notificação na mão, para ela aparecer **também com o app
  aberto** — que é quando o garçom está com o celular na mão.
- ✅ `<RegistrarAparelho>` no layout do painel: lê o token e registra com o cookie da sessão.
- ✅ `.github/workflows/aplicativo.yml` monta o APK e o deixa como artefato.

**Escrito em Java, não Kotlin:** o template do Capacitor é Java, e acrescentar o plugin Kotlin
seria mais uma peça para quebrar num build que não dá para rodar aqui (sem JDK 21, sem SDK do
Android). **A CI é o compilador**: o ciclo é escrever, subir, e o workflow dizer se passa.

**Falta:**

1. **Assinatura de release.** Hoje o APK é de depuração — instala e roda, mas assinado com a chave
   de depuração do Android. Precisa de um keystore nos segredos do repositório, e ele **não pode
   ser perdido**: é o que permite atualizar o app depois.
2. **Distribuição em `/downloads/app/`**, no mesmo volume e molde do app de impressão, com o link
   no painel.
3. **iPhone** (`npx cap add ios`), que depende da conta Apple (Fase 3).

**Entrega:** garçom no Android instala pelo site e é chamado com som da casa e vibração, com o app
fechado. Sem Apple, sem revisão, sem loja.

### Fase 2 — Impressão Bluetooth do celular
A peça que justifica a diretriz 4.2 da Apple *e* que vale por si: imprimir ESC/POS direto do
celular, pela impressora Bluetooth. Hoje a impressão exige um **PC com Windows** ligado rodando o
`agente/`. Reaproveita `src/lib/impressao/escpos.ts` inteiro — o que muda é só o transporte.

**Entrega:** restaurante sem PC consegue imprimir. Some um item da instalação de cada cliente novo.

### Fase 3 — iPhone e App Store
Chave APNs no Firebase, build na CI em macOS, ficha na loja, submissão. A Fase 2 é o que sustenta
a conversa sobre 4.2. Reservar tempo para **pelo menos uma rodada de reprovação**.

### Fase 4 — Loja do Android (opcional)
Mesma ficha, US$ 25. Vale quando a instalação por APK começar a dar suporte.

---

## 7. Riscos, sem maquiagem

1. **Reprovação na 4.2.** É o risco real. Mitigado pela Fase 2 antes da submissão, não por texto
   bonito na ficha.
2. **`server.url` não é para produção.** Aceito consciente, com o aviso fora da ponte (§3). Se a
   Apple ou o Capacitor fecharem essa porta, o caminho B é empacotar um app pequeno de verdade só
   para as telas do garçom — e aí é React Native, com o custo que o §2 recusou.
3. **Dois caminhos de aviso ao mesmo tempo** (Web Push e FCM) enquanto a equipe migra: o mesmo
   celular pode acabar com os dois e receber em dobro. Resolver na Fase 1, pelo sufixo de
   User-Agent (dentro do app, o site nem oferece o Web Push).
4. **O app vira uma segunda coisa para manter.** Mitigado por ser WebView: a tela continua uma só.
   Mas atualização de loja tem prazo, e o `agente/` já mostra que app instalado envelhece no campo.

---

## 8. Fora do escopo

- **Modo offline** (continua fora, como no `CLAUDE.md`). WebView remota não funciona sem rede, igual
  ao PWA de hoje. Se for virar requisito, a conversa é outra: é a reescrita do §2.
- **App do cliente** (quem pede comida). O site continua PWA e white label — ali a marca do
  restaurante é o produto, e um app por restaurante na loja é insustentável.
- **Alcançar iPhone 7 e mais velhos** (§1). Para esses, a resposta é outro aparelho.

---

## 8. Diário de bordo da Fase 1

**02/12 — o APK compila.** Três tentativas na CI, cada uma pegando o que esta máquina não consegue
pegar:

1. `cap sync` falhou com *"Could not find installation of TypeScript"*. Aqui tinha passado porque
   o `npx` achava o TypeScript do projeto raiz; na CI, o `npm ci` dentro de `aplicativo/` só
   instala o que é dele. Virou devDependency do app, em vez de converter a configuração para JSON
   — o `.ts` guarda os comentários que explicam cada escolha.
2. O `gradlew` estava commitado `100644`. O Windows não grava o bit de execução, então foi pelo
   índice do git (`100755`). Corrigido junto com o anterior, antes de falhar.
3. `MainActivity.java:115: error: onResume() ... attempting to assign weaker access privileges`.
   `BridgeActivity` declara `onResume()` como `public` e estava escrito `protected`. Conferidos
   também `onCreate` e `onNewIntent` no fonte do Capacitor (`protected` lá, `protected` aqui).

Execução `#3` (`759b70b`): verde, artefato `uau-equipe-apk`, 5,4 MB.

**A lição para a Fase 3:** sem compilador local, cada erro custa um ciclo de CI de ~1,5 min. Vale
conferir as assinaturas no fonte do Capacitor (`aplicativo/node_modules/@capacitor/android/`) antes
de subir, que foi o que evitou um quarto ciclo.
