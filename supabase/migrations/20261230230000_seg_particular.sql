-- V389 (31/12/2026): controle "Particular", dentro do Financeiro. Módulo e coleção próprios: só lê e grava quem tem a permissão "particular" (ou o administrador).
-- Nada se apaga de vez (excluir marca o registro), o banco carimba quem fez e quando, e o histórico de cada registro não muda.
-- Só acrescenta: nenhuma tabela, regra ou dado que já existe muda. A permissão de cada pessoa é dada à parte (Usuários e segurança).
-- Reversão: 20261230230000_seg_particular.down.sql
insert into seg.modulos (codigo, nome, descricao, ordem)
values ('particular', 'Particular', 'Controle particular dentro do Financeiro. Marque só para quem o dono autorizar.', 16)
on conflict (codigo) do nothing;
insert into seg.colecoes (raiz, modulo, agrupada, tipo, auditar) values ('part', 'particular', false, 'dados', true)
on conflict (raiz) do nothing;

create or replace function seg.particular_proteger() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  n jsonb; h0 jsonb; h1 jsonb; c0 int; c1 int; i int; v_uid text; v_nome text; v_em text; v_data date; v_admin boolean;
begin
  -- manutenção pelo próprio banco (sem usuário na sessão): sem regra, como nas outras coleções protegidas
  if auth.uid() is null then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'DELETE' then raise exception 'Este registro não se apaga de vez: use Excluir na tela.' using errcode = 'JB409'; end if;
  if new.colecao <> 'part' then raise exception 'dados inválidos' using errcode = '22023'; end if;
  if tg_op = 'UPDATE' and old.dados = new.dados then return new; end if;
  -- direto no cadastro: a ponte do Claude (jbcore.aplicar) grava em nome do administrador, sem sessão de navegador
  select x.nome, x.admin and x.ativo into v_nome, v_admin from seg.perfis x where x.user_id = auth.uid();
  v_admin := coalesce(v_admin, false); v_uid := coalesce(seg.meu_uid_app(), auth.uid()::text);
  v_em := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  n := new.dados;

  if new.id = 'cfg' then
    if jsonb_typeof(n->'pessoas') is distinct from 'array' then raise exception 'dados inválidos' using errcode = '22023'; end if;
    new.dados := n || jsonb_build_object('alteradoPor', v_uid, 'alteradoEm', v_em); return new;
  end if;

  v_data := seg.data_ou_nulo(n->>'data');
  if v_data is null or v_data > (now() at time zone 'America/Fortaleza')::date + 1 then raise exception 'Data do pagamento inválida.' using errcode = '22023'; end if;
  if jsonb_typeof(n->'valor') is distinct from 'number' or (n->>'valor')::numeric <= 0 then raise exception 'Informe um valor maior que zero.' using errcode = '22023'; end if;
  if btrim(coalesce(n->'mensal'->>'pessoa', '')) = '' or coalesce(n->'mensal'->>'mes', '') !~ '^\d{4}-\d{2}$' or btrim(coalesce(n->>'forma', '')) = '' then
    raise exception 'Preencha para quem, o mês e a forma de pagamento.' using errcode = '22023';
  end if;

  h0 := case when tg_op = 'UPDATE' and jsonb_typeof(old.dados->'historico') = 'array' then old.dados->'historico' else '[]'::jsonb end;
  h1 := case when jsonb_typeof(n->'historico') = 'array' then n->'historico' else '[]'::jsonb end;
  c0 := jsonb_array_length(h0); c1 := jsonb_array_length(h1);
  if tg_op = 'INSERT' then
    n := (n - 'excluido') || jsonb_build_object('criadoPor', v_uid, 'criadoNome', coalesce(v_nome, ''), 'criadoEm', v_em);
    h1 := jsonb_build_array(jsonb_build_object('acao', 'lançou', 'campos', '[]'::jsonb)); c1 := 1;
  else
    if jsonb_typeof(old.dados->'excluido') = 'object' and not v_admin then raise exception 'Este pagamento já foi excluído.' using errcode = 'JB409'; end if;
    if c1 <= c0 then raise exception 'A alteração veio sem o histórico. Atualize a página e tente de novo.' using errcode = 'JB409'; end if;
    for i in 0 .. c0 - 1 loop
      if (h1->i) is distinct from (h0->i) then raise exception 'Alguém mudou este pagamento agora há pouco. Abra de novo e confira.' using errcode = 'JB409'; end if;
    end loop;
    n := n || jsonb_build_object('criadoPor', old.dados->'criadoPor', 'criadoNome', old.dados->'criadoNome', 'criadoEm', old.dados->'criadoEm');
    if jsonb_typeof(n->'excluido') = 'object' and jsonb_typeof(old.dados->'excluido') is distinct from 'object' then
      if not (v_admin or seg.pode('particular', 'excluir')) then raise exception 'sem permissão para excluir' using errcode = '42501'; end if;
      n := jsonb_set(n, '{excluido}', jsonb_build_object('por', v_uid, 'nome', coalesce(v_nome, ''), 'em', v_em));
    end if;
  end if;
  for i in c0 .. c1 - 1 loop
    h1 := jsonb_set(h1, array[i::text], (h1->i) || jsonb_build_object('por', v_uid, 'nome', coalesce(v_nome, ''), 'em', v_em));
  end loop;
  new.dados := n || jsonb_build_object('historico', h1, 'alteradoPor', v_uid, 'alteradoEm', v_em);
  return new;
end $$;
revoke all on function seg.particular_proteger() from public, anon, authenticated;

create or replace trigger docs_particular_proteger_iu before insert or update on public.docs
  for each row when (split_part(new.colecao, '/', 1) = 'part') execute function seg.particular_proteger();
create or replace trigger docs_particular_proteger_d before delete on public.docs
  for each row when (split_part(old.colecao, '/', 1) = 'part') execute function seg.particular_proteger();

-- comprovantes desta tela: só abre quem tem a permissão; ninguém apaga o arquivo
create or replace function seg.anexo_particular(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.docs d where d.raiz = 'part' and (d.dados->'anexo'->>'id' = p_nome
    or d.dados->'historico' @> jsonb_build_array(jsonb_build_object('campos', jsonb_build_array(jsonb_build_object('arq', p_nome))))))
$$;
revoke all on function seg.anexo_particular(text) from public, anon;
grant execute on function seg.anexo_particular(text) to authenticated;
drop policy if exists jb_anexos_particular on storage.objects;
create policy jb_anexos_particular on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'anexos' or (select seg.pode('particular', 'ler')) or not seg.anexo_particular(name));
drop policy if exists jb_anexos_particular_guarda on storage.objects;
create policy jb_anexos_particular_guarda on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'anexos' or not seg.anexo_particular(name));

-- histórico de alterações do banco: quem não tem a permissão não vê os registros desta tela (o resto continua igual)
do $$
declare v text := pg_get_functiondef('public.jb_admin_auditoria(integer,bigint,text,text)'::regprocedure);
  a text := 'and (v_admin or split_part(colecao, ''/'', 1) not in (''pagNome'', ''pagNomeCfg''))';
begin
  if position('''part''' in v) > 0 then return; end if;
  if position(a in v) = 0 then raise exception 'jb_admin_auditoria mudou: confira antes de aplicar'; end if;
  execute replace(v, a, a || E'\n        and (v_admin or split_part(colecao, ''/'', 1) <> ''part'' or seg.pode(''particular'', ''ler''))');
end $$;
