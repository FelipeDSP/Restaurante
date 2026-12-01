# Deploy (VPS Hostinger com Coolify)

O app roda como **um container Docker** (Next.js `standalone`), construído a partir do `Dockerfile` na raiz.
Banco, login, tempo real e imagens ficam no Supabase (não rodam na VPS).

## 1. Pré-requisitos

- Repositório no GitHub com este código.
- Um **domínio ou subdomínio** apontando para a VPS (registro `A` com o IP da VPS). O app do garçom (PWA) só instala com **HTTPS**, que o Coolify gera sozinho (Let's Encrypt).
- No Supabase, em *Project Settings → API Keys*: a URL do projeto, a chave **publicável** (`sb_publishable_...`) e a chave **secreta** (`sb_secret_...`).

## 1.1 Imagem montada no GitHub (recomendado para VPS pequena)

Compilar o Next.js na própria VPS (1 vCPU) trava o servidor. O workflow `.github/workflows/imagem.yml` monta a imagem no GitHub a cada push no `main` e publica em `ghcr.io/felipedsp/restaurante` (`:latest` e `:<commit>`).

- Variáveis do repositório (Settings → Secrets and variables → Actions → **Variables**): `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. O endereço do site **não** entra no build (ver `SITE_URL` abaixo).
- No Coolify, o app é do tipo **Docker Image** (`ghcr.io/felipedsp/restaurante`, tag `latest`), porta 3000, healthcheck `127.0.0.1:3000/api/saude` (com `localhost` falha: no Alpine resolve para IPv6), variável `SUPABASE_SECRET_KEY` e a pasta `/app/downloads`.
- Publicar: push no `main` → esperar o workflow "Imagem" terminar (~5 min) → **Deploy** no Coolify (só baixa a imagem, menos de 1 minuto).

As seções abaixo descrevem o modo antigo (Dockerfile compilado no Coolify), que serve para servidores maiores.

## 2. Criar o app no Coolify

1. *Projects → (seu projeto) → + New → Application → Public/Private Repository (GitHub)* e escolha o repositório, branch `main`.
2. **Build Pack: Dockerfile** (o arquivo já está na raiz).
3. **Ports Exposes:** `3000`.
4. **Domains:** `https://seu-dominio.com.br` (o Coolify emite o certificado).
5. **Health check:** caminho `/api/saude`, porta `3000` (o Dockerfile também tem `HEALTHCHECK`).

## 3. Variáveis de ambiente

Em *Environment Variables* do app:

| Variável | Valor | Build? | Runtime? |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | **sim** (marcar *Build Variable*) | sim |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | **sim** | sim |
| `SUPABASE_SECRET_KEY` | `sb_secret_...` | não | sim |
| `SITE_URL` | `https://seu-dominio.com.br` | não | sim |

- As `NEXT_PUBLIC_*` são embutidas no código do navegador **durante o build**: sem marcar como *Build Variable*, o site abre mas não conecta ao banco. Se mudar alguma delas, faça **redeploy** (rebuild).
- `SUPABASE_SECRET_KEY` nunca vai para o navegador; é usada só no servidor (cadastro de equipe, troca de senha e as rotas `/api/agente` do app de impressão). **Não** marque como build variable. Sem ela, a impressão automática não funciona.
- `SITE_URL` é a origem pública, usada no link de confirmação de e-mail do cadastro, no cartão de compartilhamento da landing e para redirecionar o endereço `*.sslip.io` do Coolify. Sem ela, o app usa o host da requisição. É **só de execução**: de propósito, para trocar de domínio sem build novo.

### Avisos no celular do cliente (opcional)
Gere as chaves uma vez, num terminal seu: `npx web-push generate-vapid-keys`. No Coolify (só runtime): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_ASSUNTO` (ex.: `mailto:suporte@seu-dominio.com.br`). Não troque as chaves depois: os avisos já ligados param de funcionar. Sem elas, o site não mostra o botão de avisos.

### Cobrança da assinatura pelo Asaas (opcional)
No Coolify (só runtime): `ASAAS_API_KEY` (chave da conta no Asaas: Integrações › Chave de API), `ASAAS_AMBIENTE` (`sandbox` para testar, `producao` para cobrar de verdade) e `ASAAS_WEBHOOK_TOKEN` (um texto longo e aleatório, inventado por você). No Asaas, em Integrações › Webhooks, crie um webhook com a URL `https://seu-dominio.com.br/api/asaas/webhook`, o mesmo token em "Token de autenticação", versão da API v3, fila sincronizada e os eventos de **cobranças** (pagamento criado, confirmado, recebido, vencido) e de **assinaturas** (removida/inativada). Sem a chave, a página de Assinatura mostra "Assinatura online em breve". A chave de sandbox não funciona no ambiente de produção (e vice-versa): ao trocar `ASAAS_AMBIENTE`, troque a chave junto.

### Anti-robô no login (Cloudflare Turnstile, opcional)
Na Cloudflare: Turnstile › Add widget (domínio do app, modo Managed). A chave do site (pública) vai em `TURNSTILE_SITE_KEY` no Coolify (só runtime) e redeploy; a chave secreta vai no Supabase em *Authentication › Attack Protection › Enable Captcha protection* (provedor Turnstile). Ligue o Captcha no Supabase **depois** que a variável estiver no ar: com o Captcha ligado e sem o widget, ninguém consegue entrar.

### E-mail da plataforma (obrigatório para o /admin)
O código de acesso do super admin sai por SMTP próprio. No Coolify (só runtime): `SMTP_HOST`, `SMTP_PORT` (465 = SSL), `SMTP_USER`, `SMTP_PASS` (marcar "Is Literal?") e `SMTP_FROM` (ex.: `uau foods <nao-responda@seu-dominio>`). Sem essas variáveis o `/admin` não abre em produção.

## 3.1 App de impressão (instalador e atualizações)

O painel (Impressoras) tem o link "Baixar o app de impressão", e o app instalado procura atualizações em `https://seu-dominio.com.br/downloads/impressao/latest.yml`. Os arquivos ficam **fora da imagem**, num volume, para publicar versão nova sem redeploy:

1. No Coolify: *Persistent Storage → + Add → Volume*, destino `/app/downloads`.
2. No seu computador (Windows), em `agente/`: suba `version` no `package.json` e rode `npm install` (primeira vez) e `npm run dist`.
3. Copie para o volume, na pasta `impressao/`, os arquivos de `agente/dist/`: `Impressao-Setup-<versão>.exe`, `Impressao-Setup-<versão>.exe.blockmap` e `latest.yml` (por último). Ex.: `scp agente/dist/{*.exe,*.blockmap,latest.yml} root@vps:/caminho/do/volume/impressao/` (o caminho real do volume aparece no Coolify; o usuário do container, uid 1001, precisa conseguir ler).
4. Confira `https://seu-dominio.com.br/downloads/impressao/instalador` (baixa o .exe). Os apps já instalados se atualizam sozinhos em até 6 h, ou ao reabrir, quando não estiverem imprimindo.

Opcional: `PASTA_DOWNLOADS` muda a pasta (padrão `/app/downloads`).

O instalador não tem assinatura de código (certificado custa caro): o Windows avisa "O Windows protegeu o computador" na primeira vez. Clique em *Mais informações → Executar assim mesmo*. Com um certificado no futuro, configure `win.signtoolOptions` no `agente/package.json`.

## 4. Supabase (uma vez)

- *Authentication → URL Configuration → Site URL*: `https://seu-dominio.com.br`.
- *Authentication → URL Configuration → Redirect URLs*: adicionar `https://seu-dominio.com.br/auth/confirmar**` (cadastro e "Esqueci minha senha" voltam por ali, com `?next=`).
- *Authentication → Emails → Templates*: colar os modelos de `supabase/templates/` (português, com a marca uau foods, links `token_hash` que funcionam em qualquer aparelho; assuntos em `supabase/templates/assuntos.json`): Confirm sign up = `confirmacao.html`, Reset password = `recuperacao.html`, Change email = `troca_email.html`, Magic link = `link_acesso.html`, Invite = `convite.html`, Reauthentication = `reautenticacao.html`.
- *Authentication → Emails → SMTP Settings*: usar o SMTP próprio (o padrão do Supabase quase não entrega). Remetente "uau foods" (os modelos levam a marca da plataforma, decisão do cliente).
- *Authentication → Emails → Reset Password*: trocar o link do modelo por
  `{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=recovery&next=/nova-senha`
  (o link padrão só funciona no mesmo navegador em que a pessoa pediu; com o `token_hash` funciona em qualquer aparelho). Traduzir o texto do e-mail para português.
- *Authentication → Sign In / Providers → Email*: decidir se o cadastro exige confirmação de e-mail ("Confirm email").
  O app funciona dos dois jeitos: sem confirmação, o dono entra direto em `/comecar`; com confirmação, o link do e-mail leva a `/auth/confirmar` e depois a `/comecar`.
  Com confirmação ligada, configurar um SMTP próprio (*Authentication → Emails → SMTP*): o e-mail padrão do Supabase tem limite baixo de envios por hora e sai com remetente genérico.
- **Conta do cliente (entrar com o celular), opcional.** Enquanto não houver provedor de mensagens, deixe como está: o site esconde o "Entrar" e o delivery funciona sem conta. Para ligar:
  1. Gerar um segredo: `echo "v1,whsec_$(openssl rand -base64 32)"`.
  2. *Authentication → Sign In / Providers → Phone*: ligar o telefone, com "Confirm phone" ligado. Se o painel exigir um provedor de SMS, escolher qualquer um com valores de mentira: quem envia é o gancho do passo 3.
  3. *Authentication → Auth Hooks → Send SMS*: tipo HTTPS, URL `https://seu-dominio.com.br/api/auth/enviar-codigo`, segredo do passo 1.
  4. No Coolify: `SEND_SMS_HOOK_SECRET` (o mesmo segredo) e `MENSAGENS_PROVEDOR` com o provedor escolhido (implementado em `src/lib/mensagens.ts`).
  5. *Authentication → Rate Limits*: conferir o limite de SMS por hora (cada código custa uma mensagem).
- Migrações: já aplicadas no projeto atual. Em um projeto novo, rodar `npx supabase link --project-ref <ref>` e `npx supabase db push` (sem o `seed.sql`).

## 5. Antes de abrir para o público (IMPORTANTE)

O projeto Supabase atual tem o **seed de desenvolvimento**: 3 restaurantes de exemplo e contas `@exemplo.com` com a senha pública `senha123`.

1. Criar o restaurante real e a conta do dono, pelo cadastro do site (`/cadastro`) ou pelo script:
   ```bash
   node --env-file=.env.local scripts/criar-restaurante.mjs \
     --slug nome-do-restaurante --nome "Nome do Restaurante" \
     --dono "Nome do Dono" --email dono@email.com --senha "senha-forte"
   ```
   (precisa de `SUPABASE_SECRET_KEY` no `.env.local`)
2. Desativar o seed: colar `supabase/scripts/desativar-seed.sql` no *SQL Editor* do Supabase e executar.
   Os restaurantes de exemplo saem do ar e as contas `@exemplo.com` ficam bloqueadas (nada é apagado).
3. O dono entra em `/login` e cadastra marca, cardápio, mesas, bairros, horários e equipe.

## 6. Conferência pós-deploy

- `https://seu-dominio.com.br/api/saude` responde `{"ok":true}`.
- `/login` abre; o dono entra e vê o painel com a cor do restaurante.
- `/<slug>` mostra o cardápio público.
- `/downloads/impressao/instalador` baixa o app de impressão; no painel *Impressoras*, conectar o computador e usar *Imprimir teste*.
- No celular do garçom: abrir `/garcom` no Chrome → menu → *Adicionar à tela inicial* (ícone e nome do restaurante).

## Observações

- Um único container. O limite de pedidos do site fica em memória (5 pedidos criados a cada 10 min por telefone e 20 por IP, por restaurante): com várias réplicas, precisaria de armazenamento compartilhado (Redis).
- O limite por IP depende do proxy repassar o IP do cliente (`X-Forwarded-For`/`X-Real-IP`; o Traefik do Coolify faz isso por padrão). Sem o cabeçalho, o site só limita por telefone. No cadastro e no pareamento do app, IP desconhecido conta como um só.
- Logs: aba *Logs* do app no Coolify.
- Atualizar: push no `main` + *Redeploy* (ou ativar *Auto Deploy* no Coolify).

## Domínio atual

- `https://uau.estudyou.com` (registro DNS A para o IP da VPS). O endereço sslip antigo continua nos *Domains* do Coolify só para redirecionar: `src/proxy.ts` manda todo `*.sslip.io` para o domínio oficial com 308, mantendo o caminho (links antigos continuam valendo; `/api/agente/*` e `/downloads/` não redirecionam).
- `SITE_URL=https://uau.estudyou.com` no Coolify (só runtime, não precisa de build): é o endereço oficial usado nos links de e-mail e no redirecionamento. Trocar de domínio = mudar essa variável e reiniciar.
- `NEXT_PUBLIC_SITE_URL` **não existe mais** (removida em 01/12). Era variável de build e, por existir durante o `next build` enquanto `SITE_URL` não existe, ganhava da outra: gravava no HTML o domínio de quando a imagem foi montada (ficou meses com o sslip morto) e, de quebra, deixava a landing ser prerenderizada — congelando o preço da promoção. Se ela ainda estiver em Settings → Variables, pode apagar.
- No Supabase (*Authentication → URL Configuration*): Site URL `https://uau.estudyou.com` e Redirect URL `https://uau.estudyou.com/**`.
