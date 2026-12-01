-- Super admin sem a segunda etapa (decisão do dono em 01/12): entra só com e-mail e senha.
--
-- Em 30/10 o acesso à plataforma passou a exigir um código de 6 números por e-mail, com a trava
-- no banco: `exigir_admin()` recusava a sessão que não tivesse confirmado o código, então nem
-- chamando a API direto adiantava. Agora o dono quer sem isso.
--
-- O que **continua** valendo, para o acesso não ficar só na senha:
--   * `eh_admin_plataforma()`: a conta tem de estar em `rest_privado.administradores` (nenhum
--     usuário comum vira admin por saber um endereço);
--   * todas as funções `admin_*` continuam passando por `exigir_admin()`;
--   * bloqueio por tentativa de login (conta e IP) e limite por IP na tela de entrada;
--   * `rest_privado.admin_registros`: tudo o que o admin faz continua registrado.
--
-- Some o que só existia para a segunda etapa: os códigos pendentes, as sessões confirmadas e os
-- computadores lembrados (o "lembrar por 30 dias" só servia para pular o código). São dados de
-- passagem — código de uso único, sessão e cookie —, nenhum deles com valor depois disto.

-- Admin é só quem está na lista; a sessão não precisa mais de segunda etapa.
create or replace function rest_privado.exigir_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not rest_privado.eh_admin_plataforma() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function rest_privado.exigir_admin() from public, anon, authenticated;

drop function if exists public.admin_confirmar_codigo(text);
drop function if exists public.admin_guardar_codigo(uuid, text);
drop function if exists public.admin_sessao_verificada();
drop function if exists public.admin_lembrar_aparelho(text, text);
drop function if exists public.admin_entrar_por_aparelho(text);
drop function if exists public.admin_esquecer_aparelhos();
drop function if exists rest_privado.admin_sessao_ok();

drop table if exists rest_privado.admin_codigos;
drop table if exists rest_privado.admin_sessoes;
drop table if exists rest_privado.admin_aparelhos;
