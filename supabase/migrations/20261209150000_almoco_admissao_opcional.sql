-- Cadastro rápido de funcionário pela Cozinha (refeições): a DATA DE ADMISSÃO passa a ser OPCIONAL (pedido do dono, 09/12/2026).
-- Antes, o formulário vinha com o dia de hoje e a pessoa só aparecia na lista das refeições a partir desse dia.
-- O formulário da Cozinha deixou de pedir a data (o cadastro das refeições não é admissão); o servidor ainda aceita uma data válida, se vier.
-- Em branco: o funcionário é criado sem data de admissão, aparece nas refeições de todos os dias e o Setor Pessoal
-- confirma a data depois (a tela de PENDÊNCIAS do Pessoal passa a avisar "falta data de admissão").
-- Preenchida: continua tendo de ser uma data válida. Não mexe em nenhum registro existente.
-- Cópia antes: select seg.fazer_copia();   (feita em 09/12/2026: cópia nº 128)
-- Reversão: 20261209150000_almoco_admissao_opcional.down.sql (volta a admissão obrigatória; ninguém é apagado).

create or replace function public.jb_almoco_cadastrar(p jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_id text; v_nome text; v_cpf text; v_cargo text; v_adm date; v_hoje date; v_mat text;
  v_uid text; v_agora text; v_dados jsonb;
begin
  if not seg.liberado() then
    raise exception 'sessão encerrada ou inválida' using errcode = '28000';
  end if;
  if not (seg.eh_admin() or seg.pode('cozinha', 'criar') or seg.pode('dp', 'criar')) then
    raise exception 'Seu perfil não faz cadastro de funcionário.' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'dados inválidos' using errcode = '22023';
  end if;
  v_id := p->>'id';
  if v_id is null or v_id !~ '^[A-Za-z0-9_-]{6,60}$' then
    raise exception 'dados inválidos' using errcode = '22023';
  end if;
  v_nome := regexp_replace(btrim(coalesce(p->>'nome', '')), '\s+', ' ', 'g');
  if length(v_nome) < 5 or length(v_nome) > 120 or position(' ' in v_nome) = 0 then
    raise exception 'Escreva o nome completo do funcionário (nome e sobrenome).' using errcode = '22023';
  end if;
  v_cpf := regexp_replace(coalesce(p->>'cpf', ''), '[^0-9]', '', 'g');
  -- CPF opcional: em branco passa; preenchido, tem de ser válido
  if v_cpf <> '' and not seg.cpf_valido(v_cpf) then
    raise exception 'CPF inválido. Confira os 11 números.' using errcode = '22023';
  end if;
  v_cargo := nullif(left(regexp_replace(btrim(coalesce(p->>'cargo', '')), '\s+', ' ', 'g'), 80), '');
  v_hoje := (now() at time zone 'America/Fortaleza')::date;
  -- admissão OPCIONAL: em branco, o funcionário fica sem data e aparece nas refeições de todos os dias
  -- (o Setor Pessoal confirma a data depois); preenchida, tem de ser uma data válida
  if btrim(coalesce(p->>'admissao', '')) = '' then
    v_adm := null;
  else
    v_adm := seg.data_ou_nulo(p->>'admissao');
    if v_adm is null or v_adm < date '1950-01-01' or v_adm > v_hoje + 366 then
      raise exception 'Data de admissão inválida.' using errcode = '22023';
    end if;
  end if;

  -- um cadastro por vez: matrícula sem repetir e CPF conferido
  perform pg_advisory_xact_lock(hashtext('jb-funcionario-novo'));
  if exists (select 1 from public.docs d where d.colecao in ('funcionarios', 'sensivel') and d.id = v_id) then
    raise exception 'dados inválidos' using errcode = '22023';
  end if;
  if v_cpf <> '' and exists (select 1 from public.docs s join public.docs f on f.colecao = 'funcionarios' and f.id = s.id
             where s.colecao = 'sensivel' and regexp_replace(coalesce(s.dados->>'cpf', ''), '[^0-9]', '', 'g') = v_cpf) then
    raise exception 'Este CPF já está cadastrado no Setor Pessoal. Procure o nome na lista ou fale com o Setor Pessoal.' using errcode = 'JB409';
  end if;
  select lpad((coalesce(max(case when m ~ '^[0-9]{1,9}$' then m::int end), 0) + 1)::text, 4, '0') into v_mat
  from (select regexp_replace(coalesce(f.dados->>'matricula', ''), '[^0-9]', '', 'g') as m
        from public.docs f where f.colecao = 'funcionarios') q;

  v_uid := coalesce(seg.meu_uid_app(), auth.uid()::text);
  v_agora := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_dados := jsonb_build_object('id', v_id, 'nome', v_nome, 'situacao', 'Ativo',
    'matricula', v_mat, 'cadastroRapido', jsonb_build_object('origem', 'Cozinha', 'por', v_uid, 'em', v_agora),
    'criadoEm', v_agora, 'criadoPor', v_uid, 'alteradoEm', v_agora, 'alteradoPor', v_uid)
    || case when v_cargo is not null then jsonb_build_object('cargo', v_cargo) else '{}'::jsonb end
    || case when v_adm is not null then jsonb_build_object('admissao', to_char(v_adm, 'YYYY-MM-DD')) else '{}'::jsonb end;
  insert into public.docs (colecao, id, dados, criado_por, atualizado_por)
    values ('funcionarios', v_id, v_dados, auth.uid(), auth.uid());
  insert into public.docs (colecao, id, dados, criado_por, atualizado_por)
    values ('sensivel', v_id, jsonb_build_object('id', v_id) || case when v_cpf <> '' then jsonb_build_object('cpf', v_cpf) else '{}'::jsonb end, auth.uid(), auth.uid());
  perform seg.tocar_sessao();
  return jsonb_build_object('id', v_id, 'matricula', v_mat);
end $function$;


revoke all on function public.jb_almoco_cadastrar(jsonb) from public, anon;
grant execute on function public.jb_almoco_cadastrar(jsonb) to authenticated;
