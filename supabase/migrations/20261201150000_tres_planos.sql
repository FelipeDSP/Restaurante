-- Três planos (tabela do dono, 01/12): Delivery R$ 99,90, Essencial R$ 149,90 e Completo R$ 199,90.
--
-- O que muda de verdade, além do preço:
--   * O **Avançado some**. Era o degrau de R$ 199,90 com app do garçom e estoque; o Completo passa
--     a custar isso e leva tudo. Ninguém estava nele (as cinco assinaturas de hoje são Completo,
--     três cortesias e dois testes), então não há cliente mudando de degrau — mas o `update` abaixo
--     fica para o caso de alguém ter sido posto nele pelo painel da plataforma nesse meio-tempo.
--   * O **app do garçom desce para o Essencial**. Era de `avancado` para cima; quem paga R$ 149,90
--     passa a ter garçom no celular, que é o que a tabela nova promete.
--   * O **estoque sobe para o Completo**. Era do Avançado para cima e o Avançado não existe mais.
--
-- O id continua `presencial` para o plano que em cartaz se chama "Essencial": trocar o id mexeria
-- em constraint, funções e assinaturas sem ganhar nada, e `essencial` já foi, em outubro, o nome
-- do que virou `avancado` (migração `planos`), então reusar a palavra confundiria o histórico.

update public.assinaturas set plano = 'completo' where plano = 'avancado';

alter table public.assinaturas drop constraint assinaturas_plano_check;
alter table public.assinaturas
  add constraint assinaturas_plano_check check (plano in ('delivery', 'presencial', 'completo'));

-- Quem tem cada módulo. Mesmo corpo da versão de 24/11, com o Avançado fora, o garçom entrando
-- no Essencial e o estoque só no Completo.
create or replace function rest_privado.modulos_do_restaurante(p_restaurante_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array(
    select m from unnest(rest_privado.modulos_validos()) as m
    where not rest_privado.restaurante_suspenso(p_restaurante_id)
    and (
      a.restaurante_id is null or a.status = 'teste'
      or m = any (a.modulos_liberados)
      or m in ('cozinha', 'relatorios', 'cupons', 'entregadores')
      or (m = 'mesas' and a.plano in ('presencial', 'completo'))
      or (m = 'garcom' and a.plano in ('presencial', 'completo'))
      or (m = 'estoque' and a.plano = 'completo')
      or (m = 'qr' and a.plano = 'completo')
    )
    and not m = any (coalesce(a.modulos_bloqueados, '{}'))
  )
  from (select 1) as base
  left join public.assinaturas a on a.restaurante_id = p_restaurante_id;
$$;

-- O super admin não pode mais pôr ninguém no Avançado.
create or replace function public.admin_definir_assinatura(p_restaurante_id uuid, p_status text, p_plano text, p_teste_termina_em timestamptz, p_periodo_termina_em timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb;
begin
  perform rest_privado.exigir_admin();
  if p_status not in ('teste', 'ativa', 'atrasada', 'cancelada', 'cortesia') then
    raise exception 'Status inválido.' using errcode = 'P0001';
  end if;
  if p_plano not in ('delivery', 'presencial', 'completo') then
    raise exception 'Plano inválido.' using errcode = 'P0001';
  end if;
  if p_status = 'teste' and p_teste_termina_em is null then
    raise exception 'Informe até quando vai o teste.' using errcode = 'P0001';
  end if;

  select to_jsonb(a) - 'id' - 'restaurante_id' into v_antes from public.assinaturas a where a.restaurante_id = p_restaurante_id;
  if v_antes is null then
    raise exception 'Restaurante sem assinatura.' using errcode = 'P0001';
  end if;

  update public.assinaturas
  set status = p_status, plano = p_plano, teste_termina_em = p_teste_termina_em,
      periodo_termina_em = p_periodo_termina_em, atualizado_em = now()
  where restaurante_id = p_restaurante_id;

  insert into rest_privado.admin_registros (restaurante_id, user_id, acao, dados)
  values (p_restaurante_id, (select auth.uid()), 'assinatura', jsonb_build_object(
    'antes', jsonb_build_object('status', v_antes ->> 'status', 'plano', v_antes ->> 'plano',
      'teste_termina_em', v_antes ->> 'teste_termina_em', 'periodo_termina_em', v_antes ->> 'periodo_termina_em'),
    'depois', jsonb_build_object('status', p_status, 'plano', p_plano,
      'teste_termina_em', p_teste_termina_em, 'periodo_termina_em', p_periodo_termina_em)
  ));
end;
$$;
