-- Avisos da equipe pelo app nativo (FCM), ao lado do Web Push que já existe.
--
-- Por que na mesma tabela e não numa nova: "membros_avisos" é a lista de aparelhos em que a pessoa
-- quer ser avisada, e o que muda entre um celular com o app instalado e um navegador é só o
-- *endereço* para onde o aviso vai. Duas tabelas obrigariam `avisarMembro()` a fazer duas
-- consultas, dois laços e duas limpezas de inscrição morta — e a cada aviso novo haveria dois
-- lugares para esquecer de mexer.
--
-- Web Push identifica o aparelho por endpoint + duas chaves; o FCM, por um token só. Então as três
-- colunas do Web Push passam a aceitar nulo e uma restrição garante que a linha é de um tipo ou do
-- outro, nunca metade de cada.
alter table public.membros_avisos
  add column tipo text not null default 'web' check (tipo in ('web', 'fcm')),
  add column token text check (length(token) between 20 and 4096),
  alter column endpoint drop not null,
  alter column p256dh drop not null,
  alter column auth drop not null;

-- Linha de navegador tem os três campos do Web Push e nenhum token; linha de app tem só o token.
alter table public.membros_avisos
  add constraint membros_avisos_tipo_coerente check (
    case tipo
      when 'web' then endpoint is not null and p256dh is not null and auth is not null and token is null
      when 'fcm' then token is not null and endpoint is null and p256dh is null and auth is null
    end
  );

-- Um token do FCM é um aparelho com o app instalado, e um aparelho avisa uma pessoa só. Sem isto,
-- o celular que trocou de dono (ou de restaurante, no seletor) deixaria a linha velha para trás e
-- o chamado de uma pessoa chegaria no bolso da outra. Único no sistema, não por membro, de
-- propósito: reinstalar ou entrar como outra pessoa *move* o aparelho em vez de duplicá-lo.
create unique index membros_avisos_token on public.membros_avisos (token) where token is not null;

-- A unicidade antiga (membro_id, endpoint) continua valendo para as linhas de navegador: endpoint
-- nulo não conflita com nulo nenhum.

comment on column public.membros_avisos.tipo is
  'web = inscrição do navegador (endpoint + chaves); fcm = token do app nativo.';
comment on column public.membros_avisos.token is
  'Token do FCM do aparelho com o app instalado. Serve para Android e iPhone (o Firebase entrega nos dois).';
