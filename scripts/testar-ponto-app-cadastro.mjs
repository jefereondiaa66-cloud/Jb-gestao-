#!/usr/bin/env node
// V311 · JB Ponto: o cadastro do rosto pelo aplicativo, para quem o administrador liberar (pedido do dono, 23/12/2026).
//  1. As regras do banco, num Postgres de verdade na memória (PGlite) com a migração do aplicativo (V290) e a da V311:
//     sem a liberação não grava, só o administrador libera, quem cadastrou é escrito pelo banco, termo de ciência, refazer,
//     cadastro desativado pelo Setor Pessoal, captura a mais, dados errados, celular desligado e a reversão.
//  2. A página REAL do aplicativo (dist/ponto.html) num Chromium, com câmera simulada em que a cabeça vira de verdade
//     (scripts/lib/rosto-virado.mjs) e o reconhecimento rodando de verdade: a lista, o termo, as 7 etapas, a pessoa passa a
//     ser reconhecida no ponto, refazer, falha registrada, tela travada, liberação tirada, celular e computador.
//  3. O mesmo cadastro como no iPhone (identificação de iPhone, sem placa de vídeo).
//  4. A chave do administrador no programa (Gestão do ponto › Configurações › Aplicativo do ponto), falando com o mesmo banco.
// Nenhum dado real. Uso: npm install --no-save playwright @electric-sql/pglite @vladmandic/face-api@1.7.15 && node scripts/construir.mjs && node scripts/testar-ponto-app-cadastro.mjs
//      (FOTOS=<pasta> guarda capturas das telas; SO_BANCO=1 roda só a parte 1; SO_CHAVE=1 roda as partes 1 e 4)
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { RAIZ } from './construir.mjs';
import { girarRosto, girarFoto, soCabeca, medirGiro, quadrosDaPessoa } from './lib/rosto-virado.mjs';
const req = createRequire(process.env.JB_MODULOS ? process.env.JB_MODULOS + '/x.js' : import.meta.url);
const pgl = dirname(req.resolve('@electric-sql/pglite'));
const { PGlite } = await import(pathToFileURL(join(pgl, 'index.js')).href);
const { pgcrypto } = await import(pathToFileURL(join(pgl, 'contrib/pgcrypto.js')).href);
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
let falhas = 0; const ok = (c, m, d) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (d !== undefined) console.log('      o que veio: ' + JSON.stringify(d).slice(0, 700)); } };
const SOBE = readFileSync(join(RAIZ, 'supabase/migrations/20261223170000_ponto_app_cadastro.sql'), 'utf8'), DESCE = readFileSync(join(RAIZ, 'supabase/migrations/20261223170000_ponto_app_cadastro.down.sql'), 'utf8');
const COL = '11111111-1111-1111-1111-111111111111', DONO = '22222222-2222-2222-2222-222222222222', OUTRO = '33333333-3333-3333-3333-333333333333';

/* ---------- banco de teste: o mínimo que já existe + a migração do ponto + a do aplicativo + a da V311 ---------- */
async function banco() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema seg; create schema auth; create schema extensions; create extension pgcrypto schema extensions;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub', '')::uuid $$;
grant usage on schema public, auth to anon, authenticated, service_role;
create table public.docs (colecao text, id text, raiz text generated always as (split_part(colecao, '/', 1)) stored, dados jsonb, versao bigint not null default 1, criado_em timestamptz default now(), criado_por uuid, atualizado_em timestamptz default now(), atualizado_por uuid, primary key (colecao, id));
alter table public.docs enable row level security;
create table seg.perfis (user_id uuid primary key, usuario text, nome text, uid_app text, admin boolean default false, ativo boolean default true, bloqueado boolean default false, trocar_senha boolean default false);
create table seg.eventos (tipo text, user_id uuid, detalhes jsonb);
create table seg.permissoes (user_id uuid, modulo text, editar boolean);
create table seg.ponto_cadeia (id int primary key, nsr bigint, hash text); insert into seg.ponto_cadeia values (1, 0, '');
create function seg.liberado() returns boolean language sql stable security definer as $$ select exists (select 1 from seg.perfis where user_id = auth.uid() and ativo) $$;
create function seg.eh_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from seg.perfis where user_id = auth.uid() and admin) $$;
create function seg.pode(m text, o text) returns boolean language sql stable security definer as $$ select exists (select 1 from seg.permissoes where user_id = auth.uid() and modulo = m and editar) $$;
create function seg.ip_atual() returns text language sql as $$ select null::text $$;
create function seg.data_ou_nulo(p text) returns date language plpgsql as $$ begin return p::date; exception when others then return null; end $$;
create function seg.registrar_evento(a text, b uuid, c uuid, d text, e jsonb) returns void language sql as $$ insert into seg.eventos values (a, b, e) $$;`);
  const mp = readFileSync(join(RAIZ, 'supabase/migrations/20261115200000_seg_ponto_marcacoes.sql'), 'utf8');
  const pega = (n) => { const m = new RegExp('create or replace function seg\\.' + n + '\\([\\s\\S]*?as (\\$\\w*\\$)[\\s\\S]*?\\1[^;]*;', 'i').exec(mp); if (!m) throw new Error('não achei seg.' + n); return m[0]; };
  await db.exec(pega('ponto_elo') + '\n' + pega('ponto_proteger') + `
create trigger p_iu before insert or update on public.docs for each row when (split_part(new.colecao, '/', 1) in ('pontoMarcacoes', 'pontoEventos')) execute function seg.ponto_proteger();
create trigger p_d before delete on public.docs for each row when (split_part(old.colecao, '/', 1) in ('pontoMarcacoes', 'pontoEventos')) execute function seg.ponto_proteger();`);
  await db.exec(readFileSync(join(RAIZ, 'supabase/migrations/20261222200000_ponto_app.sql'), 'utf8'));
  await db.exec(SOBE);
  await db.query(`insert into seg.perfis values ($1,'coletora','Coletora Teste','u_coletora',false),($2,'dono','Dono Teste','u_dono',true),($3,'outro','Outro Teste','u_outro',false)`, [COL, DONO, OUTRO]);
  let vez = Promise.resolve();
  const chamar = (fn, args, papel, uid) => (vez = vez.catch(() => {}).then(() => db.transaction(async (t) => {
    await t.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(uid ? { sub: uid, role: papel } : { role: papel })]); await t.exec('set local role ' + papel);
    const ks = Object.keys(args); return (await t.query(`select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(',')}) r`, ks.map((k) => args[k]))).rows[0].r; })));
  const recusa = async (fn, a, papel, uid) => { try { await chamar(fn, a, papel, uid); return ''; } catch (e) { return (e.code || 'erro') + ' ' + e.message; } };
  const grava = (c, i, d) => db.query('insert into public.docs(colecao,id,dados) values ($1,$2,$3) on conflict (colecao,id) do update set dados=$3, versao=public.docs.versao+1', [c, i, d]);
  const doc = async (c, i) => (await db.query('select dados, versao, atualizado_por from public.docs where colecao=$1 and id=$2', [c, i])).rows[0] || null;
  const itens = async (c) => (await db.query("select e.value v from public.docs d, jsonb_each(d.dados->'items') e where d.colecao=$1", [c])).rows.map((r) => r.v);
  return { db, chamar, recusa, grava, doc, itens };
}
/* um código de rosto inventado, no formato do programa (128 números em 256 bytes, base64) */
const cod128 = (semente) => { const a = new Int16Array(128); for (let i = 0; i < 128; i++) a[i] = Math.round(Math.sin(semente * 13.7 + i) * 3000); return Buffer.from(a.buffer).toString('base64'); };
const cods = (s, n = 5) => Array.from({ length: n }, (_, i) => cod128(s * 10 + i));
const pessoa = (id, nome, sit = 'Ativo', x = {}) => ({ id, nome, matricula: '10' + id.slice(1), situacao: sit, tipoContratacao: 'Empregado CLT', setor: 'Produção', telefone: '99999-SEGREDO', obs: 'SEGREDO', ...x });

/* =====================================================================================================================
   1. AS REGRAS DO BANCO
   ===================================================================================================================== */
{
  const { db, chamar, recusa, grava, doc, itens } = await banco();
  for (const [id, nome, sit] of [['f1', 'Ana Teste Souza'], ['f2', 'Bruna Teste Lima'], ['f3', 'Carla Teste Dias'], ['f4', 'Diego Teste Prado'], ['f5', 'Elton Desligado', 'Desligado'], ['f6', 'Fábio Teste Nunes']]) await grava('funcionarios', id, pessoa(id, nome, sit));
  await grava('config', 'empresa', { empresa: { cnpj: 'SEGREDO' } });
  await chamar('jb_pt_autorizar', { p_user: COL, p_sim: true }, 'authenticated', DONO);
  const cod = (await chamar('jb_pt_ligar', { p: { nome: 'iPhone' } }, 'authenticated', COL)).codigo;
  const P = (x) => ({ p_codigo: cod, p_r: { funcionarioId: 'f1', cods: cods(1), modelo: 'face-api 1.7.15', roteiro: 'guiado', termo: true, ...x } });
  let r, d, c, ev, pn;

  console.log('1 · Sem a liberação, o celular só marca ponto');
  ok(JSON.stringify(await chamar('jb_pt_cad', { p_codigo: cod }, 'anon')) === '{"pode":false}', 'o banco responde só "não pode" (nenhuma lista)');
  r = await recusa('jb_pt_rosto', P({}), 'anon'); ok(/^42501/.test(r) && /não está liberado/.test(r) && await doc('rostos', 'f1') === null, 'tentar gravar um cadastro é recusado e nada é gravado', r);

  console.log('\n2 · Só o administrador libera');
  r = await recusa('jb_pt_cadastra', { p_user: COL, p_sim: true }, 'authenticated', COL); ok(/^42501/.test(r), 'a própria pessoa não se libera', r);
  ok(await recusa('jb_pt_cadastra', { p_user: COL, p_sim: true }, 'anon') !== '', 'sem sessão não libera');
  r = await recusa('jb_pt_cadastra', { p_user: OUTRO, p_sim: true }, 'authenticated', DONO); ok(/^22023/.test(r) && /Primeiro autorize/.test(r), 'quem não usa o aplicativo do ponto não é liberado', r);
  await chamar('jb_pt_cadastra', { p_user: COL, p_sim: true }, 'authenticated', DONO);
  pn = await chamar('jb_pt_painel', {}, 'authenticated', DONO);
  ok(pn.usuarios.find((u) => u.id === COL).cadastra === true && pn.usuarios.find((u) => u.id === COL).pode === true && pn.usuarios.find((u) => u.id === OUTRO).cadastra === false, 'a Gestão do ponto vê quem está liberado', pn.usuarios);
  ok((await db.query("select count(*)::int n from seg.eventos where tipo='ponto_autorizacao_cadastro'")).rows[0].n === 1, 'a liberação fica nos eventos de segurança');

  console.log('\n3 · Cadastro novo: o banco escreve quem fez, de qual celular e quando');
  c = await chamar('jb_pt_cad', { p_codigo: cod }, 'anon'); ok(c.pode === true && c.exigirTermo === true && c.rostos.length === 0, 'o celular fica sabendo que pode e que o termo de ciência é exigido', c);
  r = await recusa('jb_pt_rosto', P({ termo: undefined }), 'anon'); ok(/^22023/.test(r) && /termo de ciência/.test(r), 'sem confirmar o termo de ciência não grava', r);
  r = await recusa('jb_pt_rosto', P({ termo: { em: '2020-01-01' } }), 'anon'); ok(/^22023/.test(r), 'só vale a confirmação feita agora (não um termo escrito pelo celular)', r);
  const g = await chamar('jb_pt_rosto', P({}), 'anon'); ok(g.ok && g.rosto.id === 'f1' && g.rosto.n === 5 && g.rosto.termo === true && /^\d{4}-\d\d-\d\d$/.test(g.rosto.em), 'cadastro gravado', g);
  const g2 = await chamar('jb_pt_rosto', P({}), 'anon');
  ok(g2.ok && g2.jaTinha === true && (await doc('rostos', 'f1')).versao == 1 && (await itens('pontoEventos')).length === 1, 'o mesmo envio repetido (a resposta se perdeu e a pessoa tocou em "Tentar de novo") não regrava nem duplica a auditoria', g2);
  d = await doc('rostos', 'f1'); let D = d.dados;
  ok(D.id === 'f1' && D.funcionarioId === 'f1' && D.cods.length === 5 && D.fotos === 5 && D.ativo === true && D.roteiro === 'guiado' && D.app === true && D.cadastradoPor === 'u_coletora' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(D.cadastradoEm)
    && D.termo.por === 'u_coletora' && D.termo.em === D.cadastradoEm && typeof D.aparelho === 'string' && D.modelo === 'face-api 1.7.15' && d.atualizado_por === COL, 'o documento sai igual ao do Setor Pessoal, com quem cadastrou, a data, o celular e o termo', D);
  ev = await itens('pontoEventos'); ok(ev.length === 1 && ev[0].tipo === 'admin' && ev[0].acao === 'biometria_cadastrada' && ev[0].funcionarioId === 'f1' && ev[0].uid === 'u_coletora' && ev[0].app === true && ev[0].txt === 'Cadastro facial feito: Ana Teste Souza (5 capturas, pelo aplicativo JB Ponto)', 'aparece na Auditoria da Gestão do ponto', ev);
  ok((await db.query("select detalhes from seg.eventos where tipo='ponto_rosto_cadastrado'")).rows[0].detalhes.funcionario === 'f1' && (await db.query("select count(*)::int n from public.docs where colecao='pontoEventos' and dados->>'chave' is distinct from id")).rows[0].n === 0, 'e nos eventos de segurança; o arquivo do mês leva a chave');
  c = await chamar('jb_pt_cad', { p_codigo: cod }, 'anon'); ok(c.rostos.length === 1 && c.rostos[0].id === 'f1' && c.rostos[0].n === 5 && c.rostos[0].termo === true && c.rostos[0].ativo === undefined && !/SEGREDO|cods/.test(JSON.stringify(c)), 'a lista do celular mostra a situação, sem os códigos e sem dado do Departamento Pessoal', c);
  await chamar('jb_pt_rosto', { p_codigo: cod, p_r: { funcionarioId: 'f2', cods: cods(2), roteiro: 'guiado', termo: true, cadastradoPor: 'u_dono', cadastradoEm: '2020-01-01T00:00:00.000Z', ativo: false, app: false, aparelho: 'x', id: 'f1', modelo: 'x'.repeat(200) } }, 'anon');
  d = (await doc('rostos', 'f2')).dados; ok(d.cadastradoPor === 'u_coletora' && d.cadastradoEm > '2026' && d.ativo === true && d.app === true && d.id === 'f2' && d.aparelho !== 'x' && d.modelo.length === 40 && (await doc('rostos', 'f1')).versao == 1, 'o celular não escolhe quem cadastrou, a data nem o aparelho, e não toca no cadastro de outra pessoa', d);

  console.log('\n4 · Dados errados não entram');
  for (const [m, x] of [['4 capturas', { cods: cods(3, 4) }], ['7 capturas', { cods: cods(3, 7) }], ['código curto', { cods: [...cods(3, 4), 'AAAA'] }], ['código que não é texto', { cods: [...cods(3, 4), 12] }], ['sem códigos', { cods: undefined }], ['roteiro antigo', { roteiro: 'antigo' }], ['pessoa que não existe', { funcionarioId: 'zz' }], ['a senha do ponto', { funcionarioId: '_senha' }], ['sem pessoa', { funcionarioId: '' }]]) {
    r = await recusa('jb_pt_rosto', P({ funcionarioId: 'f3', ...x }), 'anon'); ok(/^22023/.test(r), m + ': recusado', r); }
  r = await recusa('jb_pt_rosto', P({ funcionarioId: 'f5' }), 'anon'); ok(/^22023/.test(r) && /só para quem está ativo/.test(r), 'pessoa desligada: recusado', r);
  r = await recusa('jb_pt_rosto', { p_codigo: cod, p_r: { ...P({ funcionarioId: 'f3' }).p_r, lixo: 'x'.repeat(7000) } }, 'anon'); ok(/^22023/.test(r), 'pacote grande demais: recusado', r);
  r = await recusa('jb_pt_rosto', { p_codigo: 'a'.repeat(64), p_r: P({}).p_r }, 'anon'); ok(/^28000/.test(r), 'código de celular inventado: recusado', r);
  ok(await doc('rostos', 'f3') === null && await doc('rostos', '_senha') === null && await doc('rostos', 'f5') === null, 'nenhuma dessas tentativas gravou nada');

  console.log('\n5 · Refazer; o que é do Setor Pessoal continua do Setor Pessoal');
  const antes = (await doc('rostos', 'f1')).dados; await new Promise((k) => setTimeout(k, 30));
  await chamar('jb_pt_rosto', P({ cods: cods(7), termo: undefined }), 'anon'); d = await doc('rostos', 'f1');
  ok(d.versao == 2 && JSON.stringify(d.dados.termo) === JSON.stringify(antes.termo) && d.dados.cods[0] !== antes.cods[0] && d.dados.cadastradoEm > antes.cadastradoEm && (await itens('pontoEventos')).some((e) => e.acao === 'biometria_atualizada' && /Cadastro facial atualizado: Ana Teste Souza/.test(e.txt)), 'refazer troca os códigos, mantém o termo que já existia (sem pedir de novo) e fica na auditoria', d.dados);
  await grava('rostos', 'f4', { id: 'f4', cods: cods(4), ativo: false, termo: { em: '2026-12-01T10:00:00.000Z', por: 'u_dono' }, cadastradoPor: 'u_dono' });
  r = await recusa('jb_pt_rosto', P({ funcionarioId: 'f4', cods: cods(8) }), 'anon'); d = (await doc('rostos', 'f4')).dados;
  ok(/^42501/.test(r) && /desativado no Setor Pessoal/.test(r) && d.ativo === false && d.cadastradoPor === 'u_dono' && (await chamar('jb_pt_cad', { p_codigo: cod }, 'anon')).rostos.find((x) => x.id === 'f4').ativo === false, 'cadastro desativado pelo Setor Pessoal: o celular não refaz nem reativa, e a lista mostra que está desativado', r);
  await grava('rostos', 'f3', { id: 'f3', cods: cods(5), ativo: true, termo: { em: '2026-12-01T10:00:00.000Z', por: 'u_dono' }, cadastradoPor: 'u_dono', cadastradoEm: '2026-12-01T10:00:00.000Z' });
  await chamar('jb_pt_rosto', P({ funcionarioId: 'f3', cods: cods(9), termo: undefined }), 'anon'); d = (await doc('rostos', 'f3')).dados;
  ok(d.termo.por === 'u_dono' && d.termo.em === '2026-12-01T10:00:00.000Z' && d.cadastradoPor === 'u_coletora', 'refazer um cadastro feito no Setor Pessoal mantém o termo registrado lá', d);
  await grava('config', 'empresa', { pontoFacial: { exigirTermo: false } });
  c = await chamar('jb_pt_cad', { p_codigo: cod }, 'anon'); await chamar('jb_pt_rosto', P({ funcionarioId: 'f6', cods: cods(6), termo: undefined }), 'anon');
  ok(c.exigirTermo === false && (await doc('rostos', 'f6')).dados.termo === null, 'com "Exigir o termo" desligado nas Configurações do ponto, grava sem termo (como no programa)');
  await grava('config', 'empresa', { empresa: {} });

  console.log('\n6 · Captura a mais (boné, capacete ou óculos)');
  const c1 = (await doc('rostos', 'f1')).dados.cods;
  r = await recusa('jb_pt_rosto', P({ cods: [...cods(11), cod128(99)] }), 'anon'); ok(/^22023/.test(r) && /captura a mais/.test(r), '6 capturas que não continuam o cadastro: recusado', r);
  await chamar('jb_pt_rosto', P({ cods: [...c1, cod128(99)], termo: undefined }), 'anon'); d = (await doc('rostos', 'f1')).dados;
  ok(d.cods.length === 6 && d.fotos === 6 && !!d.acessorioEm && d.cadastradoPor === 'u_coletora' && JSON.stringify(d.cods.slice(0, 5)) === JSON.stringify(c1) && !!d.termo, 'a 6ª captura entra no cadastro que este celular acabou de fazer, sem mexer no resto', d);
  await db.query("update public.docs set dados = dados || '{\"aparelho\":\"outro\"}'::jsonb where colecao='rostos' and id='f2'");
  r = await recusa('jb_pt_rosto', P({ funcionarioId: 'f2', cods: [...(await doc('rostos', 'f2')).dados.cods, cod128(97)] }), 'anon'); ok(/^22023/.test(r), 'captura a mais em cadastro que não é deste celular: recusado', r);

  console.log('\n7 · Tirar a liberação, desligar o celular e tirar do aplicativo');
  await chamar('jb_pt_cadastra', { p_user: COL, p_sim: false }, 'authenticated', DONO);
  r = await recusa('jb_pt_rosto', P({ cods: cods(12) }), 'anon'); ok(/^42501/.test(r) && (await chamar('jb_pt_cad', { p_codigo: cod }, 'anon')).pode === false && !!(await chamar('jb_pt_dados', { p_codigo: cod }, 'anon')).funcionarios, 'liberação tirada: para de cadastrar na hora e o ponto continua funcionando', r);
  await chamar('jb_pt_cadastra', { p_user: COL, p_sim: true }, 'authenticated', DONO);
  pn = await chamar('jb_pt_painel', {}, 'authenticated', DONO); await chamar('jb_pt_desligar', { p_id: pn.aparelhos[0].id }, 'authenticated', DONO);
  r = await recusa('jb_pt_rosto', P({ cods: cods(13) }), 'anon'); ok(/^28000/.test(r) && /^28000/.test(await recusa('jb_pt_cad', { p_codigo: cod }, 'anon')), 'celular desligado na Gestão do ponto: recusado', r);
  await chamar('jb_pt_autorizar', { p_user: COL, p_sim: false }, 'authenticated', DONO); await chamar('jb_pt_autorizar', { p_user: COL, p_sim: true }, 'authenticated', DONO);
  ok((await chamar('jb_pt_painel', {}, 'authenticated', DONO)).usuarios.find((u) => u.id === COL).cadastra === false, 'tirar a pessoa do aplicativo leva a liberação junto: autorizar de novo nasce só com o ponto');

  console.log('\n8 · Reversão');
  await db.exec(DESCE);
  const fs = (await db.query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='public' and p.proname like 'jb\\_pt\\_%') or (n.nspname='seg' and p.proname like 'pt\\_%') order by 1")).rows.map((x) => x.proname).join(' ');
  const cols = (await db.query("select column_name from information_schema.columns where table_schema='seg' and table_name='pt_usuarios' order by ordinal_position")).rows.map((x) => x.column_name).join(' ');
  const txt = (s) => /create or replace function public\.jb_pt_painel\(\)[\s\S]*?as \$function\$([\s\S]*?)\$function\$/.exec(s)[1];
  ok(fs === 'jb_pt_autorizar jb_pt_dados jb_pt_desligar jb_pt_diario jb_pt_evento jb_pt_ligar jb_pt_marcar jb_pt_painel jb_pt_sair jb_pt_senha pt_acrescentar pt_cfg pt_entrar pt_gere pt_hash pt_prestador' && cols === 'user_id autorizado_em autorizado_por'
    && txt(DESCE) === txt(readFileSync(join(RAIZ, 'supabase/migrations/20261222200000_ponto_app.sql'), 'utf8')), 'a reversão tira só o que a V311 pôs e devolve o painel da V290, letra por letra', [fs, cols]);
  ok((await doc('rostos', 'f1')).dados.cods.length === 6 && (await itens('pontoEventos')).length >= 4 && (await chamar('jb_pt_painel', {}, 'authenticated', DONO)).usuarios.find((u) => u.id === COL).cadastra === undefined, 'os cadastros feitos e a auditoria continuam lá');
  await db.exec(SOBE); await db.exec(SOBE);
  ok((await chamar('jb_pt_painel', {}, 'authenticated', DONO)).usuarios.find((u) => u.id === COL).cadastra === false, 'aplicar de novo (até duas vezes) funciona, e a liberação nasce desligada');
  await db.close();
}
if (process.env.SO_BANCO) { console.log(falhas ? `\n${falhas} falha(s)` : '\nJB Ponto, cadastro pelo aplicativo (banco): tudo certo'); process.exit(falhas ? 1 : 0); }

/* =====================================================================================================================
   2. O APLICATIVO DE VERDADE, COM A CÂMERA SIMULADA
   ===================================================================================================================== */
const { chromium } = req('playwright');
const FA = dirname(dirname(req.resolve('@vladmandic/face-api')));
const GL = ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const B = await banco();
for (const [id, nome, sit, x] of [['f1', 'Ana Teste Souza'], ['f2', 'Bruna Teste Lima', 'Ativo', { setor: 'Forno', cargo: 'Forneira' }], ['f3', 'Carla Teste Dias'], ['f4', 'Diego Teste Prado', 'Ativo', { tipoContratacao: 'Prestador de serviços autônomo (pessoa física)', setor: 'Manutenção' }], ['f5', 'Elton Desligado', 'Desligado']]) await B.grava('funcionarios', id, pessoa(id, nome, sit, x));
await B.grava('config', 'empresa', { empresa: { cnpj: 'SEGREDO' }, pontoFacial: { sempreTravada: false } });
await B.grava('rostos', '_senha', { id: '_senha', sal: 'abc', hash: createHash('sha256').update('abc:1234').digest('hex') });
/* o que o Setor Pessoal já tinha feito: Carla cadastrada (com termo) e Diego desativado */
await B.grava('rostos', 'f3', { id: 'f3', funcionarioId: 'f3', cods: cods(5), fotos: 5, ativo: true, termo: { em: '2026-12-01T10:00:00.000Z', por: 'u_dono' }, cadastradoPor: 'u_dono', cadastradoEm: '2026-12-01T10:00:00.000Z' });
await B.grava('rostos', 'f4', { id: 'f4', funcionarioId: 'f4', cods: cods(4), fotos: 5, ativo: false, termo: { em: '2026-12-01T10:00:00.000Z', por: 'u_dono' }, cadastradoPor: 'u_dono', cadastradoEm: '2026-12-01T10:00:00.000Z' });
await B.chamar('jb_pt_autorizar', { p_user: COL, p_sim: true }, 'authenticated', DONO);

const tokens = { coletora: COL, dono: DONO, outro: OUTRO }; const est = { fotos: 0, chamadas: [] };
const corpo = (r) => new Promise((k) => { const p = []; r.on('data', (x) => p.push(x)); r.on('end', () => k(Buffer.concat(p))); });
const http = createServer(async (rq, rs) => {
  const u = decodeURIComponent(rq.url.split('?')[0]); const j = (s, o) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
  if (u.startsWith('/_api/')) {
    const b = await corpo(rq);
    if (u.endsWith('/jb-auth/login')) { const c = JSON.parse(b); return tokens[c.usuario] && c.senha === 'certa123' ? j(200, { access_token: c.usuario }) : j(401, { erro: 'credenciais', mensagem: 'Usuário ou senha incorretos.' }); }
    if (u.endsWith('/jb-auth/logout')) return j(200, {});
    if (u.endsWith('/jb-ponto/foto')) { try { await B.chamar('jb_srv_pt_foto', { p_codigo: rq.headers['x-jb-aparelho'] }, 'service_role'); est.fotos++; return j(200, { id: 'ab'.repeat(16), sizeBytes: b.length }); } catch { return j(401, {}); } }
    const uid = tokens[(rq.headers.authorization || '').replace('Bearer ', '')], fn = u.split('/').pop(); est.chamadas.push(fn);
    try { return j(200, await B.chamar(fn, JSON.parse(b), uid ? 'authenticated' : 'anon', uid)); } catch (e) { return j(400, { code: e.code, message: e.message }); }
  }
  const p = u.startsWith('/_fa/') ? join(FA, u.slice(5)) : u === '/_erp/claude.html' ? join(RAIZ, 'saida/claude.html') : join(RAIZ, 'dist', u); if (!existsSync(p)) { rs.writeHead(404); return rs.end(); }
  const t = { html: 'text/html; charset=utf-8', js: 'text/javascript', json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', jpg: 'image/jpeg', webmanifest: 'application/manifest+json' }[p.split('.').pop()] || 'application/octet-stream';
  rs.writeHead(200, { 'content-type': t }); rs.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + http.address().port;

/* os quadros da câmera: duas pessoas das fotos de exemplo da face-api, cada uma de frente e virando para os dois lados */
let Q;
{
  const b0 = await chromium.launch({ args: GL }); const p0 = await b0.newPage();
  await p0.goto(base + '/_fa/demo/sample6.jpg'); await p0.addScriptTag({ url: base + '/_fa/dist/face-api.js' });
  const r0 = await p0.evaluate(async ({ base, fns, qp }) => {
    const m = base + '/_fa/model/'; await faceapi.tf.ready();
    await Promise.all([faceapi.nets.ssdMobilenetv1.loadFromUri(m), faceapi.nets.tinyFaceDetector.loadFromUri(m), faceapi.nets.faceLandmark68Net.loadFromUri(m)]);
    const gerar = (0, eval)('(' + qp + ')'), Q = {}, nomes = ['A', 'B'], motivos = [];
    for (const arq of ['sample6.jpg', 'sample5.jpg']) {
      if (!nomes.length) break;
      const im = new Image(); im.src = base + '/_fa/demo/' + arq; await im.decode();
      const ds = (await faceapi.detectAllFaces(im, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.6 }))).sort((a, b) => a.box.x - b.box.x);
      for (let i = 0; i < ds.length && nomes.length; i++) {
        const b = ds[i].box, lado = Math.max(b.width, b.height), H = lado / 0.5, W = H * 640 / 480;
        const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 640, 480);
        x.drawImage(im, b.x + b.width / 2 - W / 2, b.y + b.height / 2 - H / 2, W, H, 0, 0, 640, 480);
        const r = await gerar(c, fns); if (!r || r.erro) { motivos.push(arq + ', rosto ' + (i + 1) + ': ' + (r ? r.erro : 'sem resposta')); continue; }
        const n = nomes.shift(); for (const k of ['frente', 'esq', 'dir']) Q[n + '.' + k] = r[k];
      }
    }
    return nomes.length ? { erro: motivos } : { Q };
  }, { base, fns: { girarRosto: girarRosto.toString(), girarFoto: girarFoto.toString(), soCabeca: soCabeca.toString(), medirGiro: medirGiro.toString() }, qp: quadrosDaPessoa.toString() });
  await b0.close();
  if (!r0 || r0.erro) { console.log('não consegui montar os quadros de duas pessoas com a cabeça virando'); for (const m of (r0 && r0.erro) || []) console.log('   ' + String(m).slice(0, 600)); process.exit(1); }
  Q = r0.Q;
}
/* a câmera simulada (mostra o quadro que o teste escolher) e uma voz que anota o que foi dito */
const iniciar = ({ quadros }) => {
  const CAM = window.__cam = { quadro: 'vazio', pedidos: [], imgs: {} };
  const prontas = Promise.all(Object.entries(quadros).map(([k, u]) => { const im = new Image(); im.src = u; CAM.imgs[k] = im; return im.decode(); }));
  const nova = (lado) => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); let n = 0;
    const pintar = () => { const r = CAM.quadro;
      if (r === 'escuro') { x.fillStyle = '#060606'; x.fillRect(0, 0, 640, 480); } else if (r === 'vazio' || !CAM.imgs[r]) { x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 640, 480); } else x.drawImage(CAM.imgs[r], 0, 0, 640, 480);
      x.fillStyle = 'rgb(' + (n++ % 200) + ',90,90)'; x.fillRect(0, 0, 3, 3); };
    pintar(); const tm = setInterval(pintar, 80);
    const st = c.captureStream(12), t = st.getVideoTracks()[0], gs = t.getSettings.bind(t), parar = t.stop.bind(t);
    t.getSettings = () => ({ ...gs(), facingMode: lado, deviceId: lado === 'environment' ? 'cam-tras' : 'cam-frente' });
    t.stop = () => { clearInterval(tm); parar(); }; return st;
  };
  navigator.mediaDevices.getUserMedia = async (c) => {
    await prontas; const v = (c && c.video) || {}; let lado = 'user';
    if (v.deviceId && v.deviceId.exact) lado = v.deviceId.exact === 'cam-frente' ? 'user' : 'environment';
    else if (v.facingMode) lado = v.facingMode.exact || v.facingMode.ideal || v.facingMode;
    CAM.pedidos.push(lado); return nova(lado);
  };
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'cam-tras', label: 'camera 0, facing back' }, { kind: 'videoinput', deviceId: 'cam-frente', label: 'camera 1, facing front' }];
  const V = window.__voz = { falas: [], atual: null };
  class Fala { constructor(t) { this.text = t; this.lang = ''; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; this.onend = null; this.onerror = null; } }
  const synth = { speaking: false, pending: false, paused: false, getVoices: () => [{ name: 'Voz de teste em português', lang: 'pt-BR', localService: true }],
    speak(u) { const mudo = !(u.volume > 0) || !String(u.text).trim(); if (!mudo) V.falas.push(u.text); synth.speaking = true;
      V.atual = { u, tm: setTimeout(() => { synth.speaking = false; V.atual = null; if (u.onend) u.onend({}); }, mudo ? 20 : Math.min(4200, 350 + u.text.length * 55)) }; },
    cancel() { if (V.atual) { clearTimeout(V.atual.tm); const u = V.atual.u; V.atual = null; synth.speaking = false; setTimeout(() => { if (u.onerror) u.onerror({ error: 'interrupted' }); }, 0); } },
    resume() {}, pause() {}, addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true }); window.SpeechSynthesisUtterance = Fala;
};
const rotas = async (ctx) => {
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await ctx.route(/supabase\.co/, async (r) => { const q = r.request(), url = new URL(q.url()); if (est.cai && url.pathname.endsWith('/' + est.cai)) return r.abort();   // a internet caiu bem nessa chamada
    const x = await fetch(base + '/_api' + url.pathname, { method: 'POST', headers: { authorization: q.headers().authorization || '', 'x-jb-aparelho': q.headers()['x-jb-aparelho'] || '' }, body: q.postDataBuffer() }); return r.fulfill({ status: x.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: await x.text() }); });
};
/* o que o teste faz na página, igual para o celular comum e para o iPhone */
const maos = (page) => {
  const M = {
    quadro: (q) => page.evaluate((q) => { window.__cam.quadro = q; }, q),
    cad: () => page.evaluate(() => JB_PONTO.cadastro()),
    ate: (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms }),
    etapa: (k, ms = 150000) => M.ate((k) => { const c = JB_PONTO.cadastro(); return !!c && c.etapa === k && !c.parado && c.pronto; }, k, ms),
    sucesso: (ms = 180000) => M.ate(() => /Cadastro facial realizado com sucesso/.test((document.querySelector('.pz-cad') || {}).textContent || ''), null, ms),
    guiado: async (p) => { await M.quadro(p + '.frente'); await M.etapa('esq'); await M.quadro(p + '.esq'); await M.etapa('dir'); await M.quadro(p + '.dir'); await M.etapa('volta'); await M.quadro(p + '.frente'); await M.sucesso(); },
    entrar: async (u, s) => { await page.fill('#u', u); await page.fill('#s', s); await page.click('form button[type=submit]'); },
    foto: async (n) => { if (FOTOS) { await page.waitForTimeout(400); await page.screenshot({ path: join(FOTOS, n + '.png') }); } },
    lista: () => page.evaluate(() => ({ res: document.getElementById('cdRes').textContent, fil: Array.from(document.querySelectorAll('#cdF button')).map((b) => b.querySelector('span').textContent + ' ' + b.querySelector('b').textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' | '),
      linhas: Array.from(document.querySelectorAll('#cdL li[data-id]')).map((l) => ({ id: l.dataset.id, s: l.dataset.s, nome: l.querySelector('b').textContent, sub: l.querySelector('small').textContent, selo: l.querySelector('.cd-s').textContent, bt: (l.querySelector('button') || {}).textContent || '' })) })),
    aviso: (re, ms = 8000) => M.ate((f) => new RegExp(f).test((document.querySelector('.tst') || {}).textContent || ''), re.source, ms).then(() => true, () => false),
    cabe: () => page.evaluate(() => ({ largura: document.documentElement.scrollWidth <= innerWidth + 1, bts: Array.from(document.querySelectorAll('.cd button, .veu button, .pz-cad .pz-cadb button, .pz-dlg button')).filter((b) => b.offsetParent).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim().slice(0, 24), dentro: r.left >= -0.5 && r.right <= innerWidth + 0.5, cortado: b.scrollWidth > b.clientWidth + 1, alt: Math.round(r.height) }; }) })),
  };
  return M;
};
const cabeBem = (m, min = 40) => m.largura && m.bts.length > 0 && m.bts.every((b) => b.dentro && !b.cortado && b.alt >= min);

const browser = await chromium.launch({ args: GL });
try {
  if (process.env.SO_CHAVE) { await B.chamar('jb_pt_cadastra', { p_user: COL, p_sim: true }, 'authenticated', DONO); await B.chamar('jb_pt_ligar', { p: { nome: 'iPhone' } }, 'authenticated', COL); } else {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, timezoneId: 'America/Fortaleza', locale: 'pt-BR' });
  await rotas(ctx); await ctx.addInitScript(iniciar, { quadros: Q });
  const page = await ctx.newPage(); const erros = []; page.on('pageerror', (e) => erros.push(e.message));
  const M = maos(page);

  console.log('\n9 · Aplicativo sem a liberação: continua só com o ponto');
  await page.goto(base + '/ponto.html'); await page.waitForSelector('#u'); await M.entrar('coletora', 'certa123'); await page.waitForSelector('#abrir'); await page.waitForTimeout(400);
  ok(!(await page.$('#cadastrar')) && est.chamadas.includes('jb_pt_cad'), 'a tela de entrada não mostra "Cadastrar rosto" (o aplicativo perguntou ao banco e a resposta foi não)');
  await page.click('#abrir'); await page.waitForSelector('#pzMenu'); await page.click('#pzMenu'); await page.waitForSelector('.pz-folha');
  let mn = await page.evaluate(() => document.querySelector('.pz-folha').innerText); ok(!/Cadastrar rosto/.test(mn) && /Sair deste celular/.test(mn) && !/Gestão/.test(mn), 'o Menu da câmera também não mostra', mn); await page.click('.pz-fim');
  await page.evaluate(() => JB_PONTO.fechar());
  const r9 = await page.evaluate(async () => { await JB_PONTO.abrirCadastro('f1'); let e = ''; try { await APP.db.doc('rostos/f1').set({ cods: ['x'] }); } catch (x) { e = x.code; } let s = ''; try { await APP.db.doc('rostos/_senha').set({ cods: ['x'], hash: 'x' }); } catch (x) { s = x.code; }
    return { aberto: !!document.querySelector('.pz-cad, .veu'), aviso: (document.querySelector('.tst') || {}).textContent || '', e, s, pode: JB_PONTO.podeCadastrar() }; });
  ok(!r9.aberto && r9.aviso === 'Seu perfil não faz cadastro facial.' && r9.e === 'permission_denied' && r9.s === 'permission_denied' && r9.pode === false && !est.chamadas.includes('jb_pt_rosto') && await B.doc('rostos', 'f1') === null, 'chamar o cadastro por fora não abre nada: "Seu perfil não faz cadastro facial." e nada vai ao banco', r9);

  console.log('\n10 · O administrador libera: a opção aparece sozinha');
  await B.chamar('jb_pt_cadastra', { p_user: COL, p_sim: true }, 'authenticated', DONO);
  await page.evaluate(() => { document.querySelectorAll('.tst').forEach((x) => x.remove()); return PT.puxar(true).then(() => TELA.atualizar()); });
  await page.waitForSelector('#cadastrar', { timeout: 8000 }); ok(true, 'a tela de entrada ganha o botão "Cadastrar rosto"'); await M.foto('app-cadastro-1-entrada');
  await page.click('#abrir'); await page.waitForSelector('#pzMenu'); await page.click('#pzMenu'); await page.waitForSelector('.pz-folha'); await M.foto('app-cadastro-2-menu');
  mn = await page.evaluate(() => document.querySelector('.pz-folha').innerText); ok(/Cadastrar rosto/.test(mn) && /Sair deste celular/.test(mn) && !/Gestão/.test(mn), 'e o Menu da câmera ganha "Cadastrar rosto" (sem caminho para outros setores)', mn);
  await page.click('.pz-folha [data-m="cadApp"]'); await page.waitForSelector('#cdL li[data-id]');
  let L = await M.lista();
  ok(!(await page.$('.pz')) && L.res === '2 pessoas sem cadastro · 1 cadastrada' && L.fil === 'Sem cadastro 2* | Cadastrados 2 | Todos 4' && L.linhas.map((l) => l.id + ':' + l.bt).join() === 'f1:Cadastrar,f2:Cadastrar', 'fecha a câmera e abre a lista: primeiro quem está sem cadastro, com o botão Cadastrar', L);
  ok(L.linhas[1].sub === 'Matrícula 102 · Forno' && !/SEGREDO|Elton/.test(await page.evaluate(() => document.body.innerText)), 'cada pessoa com matrícula e setor; nada do Departamento Pessoal e ninguém desligado');
  await M.foto('app-cadastro-3-lista');
  await page.click('#cdF [data-f="com"]'); L = await M.lista();
  ok(L.linhas.map((l) => l.id + ':' + l.selo + ':' + l.bt).join(' / ') === 'f3:Cadastrado · 5 capturas:Refazer / f4:Desativado no Setor Pessoal:' && /Prestador de serviços/.test(L.linhas[1].sub), 'em Cadastrados: quem tem cadastro pode ser refeito; quem o Setor Pessoal desativou aparece sem botão', L.linhas);
  await page.click('#cdF [data-f="todos"]'); await page.fill('#cdQ', 'forno'); L = await M.lista(); const soForno = L.linhas.map((l) => l.id).join();
  await page.fill('#cdQ', 'zzz'); const vazio = await page.evaluate(() => document.querySelector('#cdL').textContent.trim()); await page.fill('#cdQ', 'CARLA'); L = await M.lista();
  ok(soForno === 'f2' && vazio === 'Ninguém com esse nome nesta lista.' && L.linhas.map((l) => l.id).join() === 'f3', 'a busca acha pelo nome e pelo setor, com ou sem maiúscula');
  await page.fill('#cdQ', ''); await page.click('#cdF [data-f="sem"]');
  for (const [w, h, n] of [[360, 640, 'celular pequeno'], [390, 780, 'celular'], [1280, 760, 'computador']]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(250); const m = await M.cabe(); ok(cabeBem(m, 42), `a lista cabe no ${n} (${w} × ${h}): nada sai da tela e nenhum botão fica cortado`, m); if (w === 1280) await M.foto('app-cadastro-3-lista-computador'); }
  await page.setViewportSize({ width: 390, height: 780 });

  console.log('\n11 · Cadastro novo pelo aplicativo: termo de ciência e as 7 etapas guiadas');
  await M.quadro('A.frente'); await page.click('#cdL li[data-id="f1"] [data-c="novo"]'); await page.waitForSelector('#pzTermoOk', { timeout: 8000 });
  let m11 = await M.cabe(); const termoTxt = await page.evaluate(() => document.querySelector('.veu .modal').innerText);
  ok(/Termo de ciência do reconhecimento facial/.test(termoTxt) && /Ana Teste Souza leu e assinou o termo/.test(termoTxt) && cabeBem(m11, 44) && await page.evaluate(() => { const r = document.querySelector('.veu .modal').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && getComputedStyle(document.querySelector('.veu')).position === 'fixed'; }), 'pede o termo de ciência (o mesmo do Setor Pessoal), numa janela que cabe no celular', m11);
  await M.foto('app-cadastro-4-termo');
  await page.click('.veu [data-r="1"]'); ok(await M.aviso(/Marque que o termo foi assinado para continuar/) && !(await page.$('.pz-cad')), 'sem marcar que a pessoa assinou, não começa: "Marque que o termo foi assinado para continuar."');
  await page.evaluate(() => { window.__imp = 0; const p = HTMLIFrameElement.prototype; if (!p.__jb) { p.__jb = 1; const d = Object.getOwnPropertyDescriptor(p, 'contentWindow'); Object.defineProperty(p, 'contentWindow', { get() { const w = d.get.call(this); try { w.print = () => { window.__imp++; }; } catch (e) {} return w; } }); } });
  await page.click('.veu [data-r="p"]'); await page.waitForTimeout(700);
  const imp = await page.evaluate(() => { const fr = Array.from(document.querySelectorAll('iframe')).pop(); return { n: window.__imp, txt: fr ? fr.contentDocument.body.innerText : '', aberto: !!document.querySelector('.veu .modal') }; });
  ok(imp.n === 1 && /Termo de ciência: reconhecimento facial no registro de ponto/.test(imp.txt) && /Eu, Ana Teste Souza, matrícula 101, declaro/.test(imp.txt) && /LGPD/.test(imp.txt) && imp.aberto, '"Imprimir o termo" manda para a impressora o termo com o nome da pessoa, e a janela continua aberta', imp);
  await page.click('.veu [data-r="0"]'); await page.waitForTimeout(400); ok(!(await page.$('.veu, .pz-cad')) && await B.doc('rostos', 'f1') === null, 'Cancelar no termo fecha sem abrir a câmera e sem gravar nada');
  await page.click('#cdL li[data-id="f1"] [data-c="novo"]'); await page.waitForSelector('#pzTermoOk'); await page.check('#pzTermoOk'); await page.click('.veu [data-r="1"]'); await page.waitForSelector('.pz-cad video', { timeout: 8000 });
  const t11 = Date.now(); await M.etapa('esq'); await page.waitForTimeout(300);
  const r11 = await page.evaluate(() => { const v = document.querySelector('.pz-cad'); return { etapas: Array.from(v.querySelectorAll('#pzPontos li')).map((l) => l.textContent.trim()).join('|'), n: v.querySelector('#pkCadN').textContent, instr: v.querySelector('#pzInstr').textContent, nome: v.querySelector('.pzc-cab h3').textContent, sub: v.querySelector('.pzc-sub').textContent, bts: Array.from(v.querySelectorAll('.pz-cadb button')).filter((b) => !b.hidden).map((b) => b.textContent.trim()).join('|'), fonte: getComputedStyle(v.querySelector('#pzInstr')).fontSize }; });
  const vz = await page.evaluate(async () => { const b = document.querySelector('.pz-cad #pzVoz'), a = b.getAttribute('aria-pressed'); b.click(); await new Promise((k) => setTimeout(k, 300)); const m = b.getAttribute('aria-pressed'), aj = document.querySelector('.pz-cad #pzAjuda').textContent; b.click(); await new Promise((k) => setTimeout(k, 300)); return [a, m, aj, b.getAttribute('aria-pressed')]; });
  ok(vz[0] === 'true' && vz[1] === 'false' && /Orientação por voz desligada\. As instruções continuam na tela\./.test(vz[2]) && vz[3] === 'true', 'o botão da voz desliga e liga de novo, como no programa', vz);
  ok(r11.etapas === '1Posição|2Frente|3Centro|4Esquerda|5Direita|6Retorno|7Concluir' && r11.n === 'Etapa 4 de 7' && r11.instr === 'Movimente a cabeça para a esquerda' && r11.nome === 'Ana Teste Souza' && r11.bts === 'Capturar agora|Reiniciar|Cancelar', 'abre o cadastro guiado de sempre: 7 etapas, nome da pessoa e os botões Capturar agora, Reiniciar e Cancelar', r11);
  for (const [w, h, n] of [[360, 640, 'celular pequeno'], [390, 780, 'celular'], [780, 390, 'celular deitado']]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300);
    const m = await page.evaluate(() => { const v = document.querySelector('.pz-cad'), g = v.querySelector('.pz-guia').getBoundingClientRect(), p = v.querySelector('.pz-cadp').getBoundingClientRect(), i = v.querySelector('#pzInstr').getBoundingClientRect();
      return { cobre: !(g.right <= p.left || g.left >= p.right || g.bottom <= p.top || g.top >= p.bottom), instr: i.width > 0 && i.top >= 0 && i.bottom <= innerHeight, largura: document.documentElement.scrollWidth <= innerWidth + 1, bts: Array.from(v.querySelectorAll('.pz-cadb button')).filter((b) => !b.hidden).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), dentro: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, cortado: b.scrollWidth > b.clientWidth + 1, alt: Math.round(r.height) }; }) }; });
    ok(!m.cobre && m.instr && m.largura && m.bts.length === 3 && m.bts.every((b) => b.dentro && !b.cortado && b.alt >= 40), `no aplicativo a tela do cadastro cabe no ${n} (${w} × ${h}): a marca do rosto e o quadro não se cobrem e os 3 botões aparecem inteiros`, m); if (w === 390) await M.foto('app-cadastro-5-etapas'); }
  await page.setViewportSize({ width: 390, height: 780 });
  await M.quadro('A.esq'); await M.etapa('dir'); await M.quadro('A.dir'); await M.etapa('volta'); await M.quadro('A.frente'); await M.sucesso(); await M.foto('app-cadastro-6-sucesso');
  let d = await B.doc('rostos', 'f1'); let D = d && d.dados;
  ok(!!D && D.cods.length === 5 && D.fotos === 5 && D.roteiro === 'guiado' && D.ativo === true && D.app === true && D.cadastradoPor === 'u_coletora' && D.termo && D.termo.por === 'u_coletora' && typeof D.aparelho === 'string' && d.atualizado_por === COL, `cadastro concluído e gravado no banco com quem fez, de qual celular e o termo (${Math.round((Date.now() - t11) / 1000)} s)`, D);
  let ev = await B.itens('pontoEventos');
  ok(ev.filter((e) => e.tipo === 'admin').length === 1 && ev.some((e) => e.acao === 'biometria_cadastrada' && e.funcionarioId === 'f1' && e.uid === 'u_coletora' && /pelo aplicativo JB Ponto/.test(e.txt)) && est.chamadas.filter((f) => f === 'jb_pt_rosto').length === 1, 'fica na Auditoria da Gestão do ponto, uma vez só (o registro é do banco, não do celular)', ev);
  const fl = await page.evaluate(() => window.__voz.falas.slice());
  ok(fl.includes('Olhe diretamente para a câmera.') && fl.some((t) => /cabeça para a esquerda/.test(t)) && fl.some((t) => /cabeça para a direita/.test(t)) && fl.includes('Retorne à posição central.') && fl[fl.length - 1] === 'Cadastro facial realizado com sucesso.', 'a voz guia as etapas também no aplicativo', fl);
  /* captura a mais com boné ou óculos: entra no mesmo cadastro, pelo mesmo caminho do banco */
  await page.click('#pzcExtra'); await M.ate(() => /Captura com o acessório|6 capturas/.test((document.querySelector('.pz-cad') || {}).textContent || '') && /realizado com sucesso/.test(document.querySelector('.pz-cad').textContent), null, 90000);
  d = await B.doc('rostos', 'f1'); D = d.dados;
  ok(D.cods.length === 6 && D.fotos === 6 && !!D.acessorioEm && D.cadastradoPor === 'u_coletora' && !!D.termo && (await B.itens('pontoEventos')).some((e) => e.acao === 'biometria_atualizada' && /Captura com acessório acrescentada ao cadastro facial: Ana Teste Souza \(6 capturas/.test(e.txt)) && /6 capturas, uma delas com o acessório do trabalho/.test(await page.evaluate(() => document.querySelector('.pz-cad').textContent)), '"Captura a mais com boné ou óculos" também funciona pelo aplicativo: a 6ª captura entra no mesmo cadastro', D);
  await page.click('#pzFim'); await M.ate(() => !document.querySelector('.pz-cad'), null, 8000);
  ok(await M.aviso(/Rosto de Ana cadastrado\./), 'ao fechar, avisa "Rosto de Ana cadastrado."');
  L = await M.lista(); ok(L.res === '1 pessoa sem cadastro · 2 cadastradas' && L.linhas.map((l) => l.id).join() === 'f2' && L.fil === 'Sem cadastro 1* | Cadastrados 3 | Todos 4', 'a lista se atualiza na hora: Ana sai de "Sem cadastro"', L);

  console.log('\n12 · A pessoa cadastrada pelo aplicativo já é reconhecida no ponto');
  await M.quadro('vazio'); await page.click('#cdVolta'); await page.waitForSelector('.pz #pzMenu'); await M.quadro('A.frente');
  await M.ate(() => /Ana Teste/.test((document.querySelector('#pzCard') || {}).textContent || ''), null, 120000); await page.click('#pzConf');
  await M.ate(() => /registrado com sucesso/.test(document.querySelector('#pzRes').textContent), null, 20000); await M.quadro('vazio'); await page.waitForTimeout(1200);
  const mc = await B.itens('pontoMarcacoes'); ok(mc.length === 1 && mc[0].funcionarioId === 'f1' && mc[0].por === 'u_coletora' && mc[0].origem === 'facial' && mc[0].nsr === 1, '"Voltar ao ponto" abre a câmera, identifica a Ana e registra a marcação', mc);
  await M.ate(() => document.querySelector('#pzRes').hidden, null, 20000);

  console.log('\n13 · Falha no meio do cadastro: nada é gravado e a falha fica registrada');
  await page.click('#pzMenu'); await page.waitForSelector('.pz-folha'); await page.click('.pz-folha [data-m="cadApp"]'); await page.waitForSelector('#cdL li[data-id="f2"]');
  await M.quadro('B.frente'); await page.click('#cdL li[data-id="f2"] [data-c="novo"]'); await page.waitForSelector('#pzTermoOk'); await page.check('#pzTermoOk'); await page.click('.veu [data-r="1"]'); await page.waitForSelector('.pz-cad video');
  await page.evaluate(() => { JB_PONTO._prazosCadastro.esq = 9000; }); await M.etapa('esq');
  await M.ate(() => { const c = JB_PONTO.cadastro(); return !!c && c.parado && !!document.querySelector('.pz-cad .pzc-falha'); }, null, 40000);
  const f13 = await page.evaluate(() => ({ t: document.querySelector('.pz-cad .pzc-ft b').textContent, bts: Array.from(document.querySelectorAll('.pz-cad .pzc-falha button')).map((b) => b.textContent.trim()).join('|') }));
  for (let i = 0; i < 30 && !(await B.itens('pontoEventos')).some((e) => e.tipo === 'falha' && e.motivo === 'cadastro'); i++) await page.waitForTimeout(300);
  ev = (await B.itens('pontoEventos')).filter((e) => e.tipo === 'falha' && e.motivo === 'cadastro');
  ok(f13.t === 'Não identifiquei o movimento para a esquerda' && f13.bts === 'Tentar de novo|Reiniciar|Cancelar' && ev.length === 1 && ev[0].funcionarioId === 'f2' && ev[0].uid === 'u_coletora' && /^Cadastro pelo aplicativo parou na etapa esq \(tempo\), tentativa 1, 2 captura\(s\)$/.test(ev[0].txt) && /"nav"/.test(ev[0].erro) && !/data:image/.test(JSON.stringify(ev[0])), 'sem virar a cabeça a etapa acaba no prazo, com o que fazer; a falha vai para o Setor Pessoal com a etapa, a causa e as medidas, sem imagem', [f13, ev]);
  await page.click('.pz-cad .pzc-falha button:has-text("Cancelar")'); await M.ate(() => !document.querySelector('.pz-cad'), null, 8000); await page.evaluate(() => { JB_PONTO._prazosCadastro.esq = 30000; });
  ok(await B.doc('rostos', 'f2') === null && (await M.lista()).linhas.map((l) => l.id).join() === 'f2' && !(await page.$('.tst.ok')), 'cancelou: nada gravado, Bruna continua "Sem cadastro"');

  console.log('\n14 · Refazer um cadastro; quem foi desativado no Setor Pessoal fica de fora');
  await page.click('#cdF [data-f="com"]'); await M.quadro('B.frente'); await page.click('#cdL li[data-id="f3"] [data-c="refazer"]'); await page.waitForSelector('.pz-dlg');
  const p14 = await page.evaluate(() => document.querySelector('.pz-dlg').innerText); const m14 = await M.cabe();
  ok(/Refazer o cadastro de Carla Teste Dias\?/.test(p14) && /troca o que existe/.test(p14) && cabeBem(m14, 40), 'antes de refazer, pergunta', p14); await M.foto('app-cadastro-7-refazer');
  await page.click('.pz-dlg [data-r="0"]'); await page.waitForTimeout(400); ok(!(await page.$('.pz-cad, .veu')) && (await B.doc('rostos', 'f3')).versao == 1, 'Cancelar não muda nada');
  await page.click('#cdL li[data-id="f3"] [data-c="refazer"]'); await page.waitForSelector('.pz-dlg'); await page.click('.pz-dlg [data-r="1"]'); await page.waitForSelector('.pz-cad video', { timeout: 8000 });
  ok(!(await page.$('#pzTermoOk')), 'não pede o termo de novo: a Carla já tinha o termo registrado no Setor Pessoal');
  await M.guiado('B'); d = await B.doc('rostos', 'f3'); D = d.dados;
  ok(d.versao == 2 && D.cadastradoPor === 'u_coletora' && D.app === true && D.termo.por === 'u_dono' && D.termo.em === '2026-12-01T10:00:00.000Z' && D.cods[0] !== cods(5)[0] && (await B.itens('pontoEventos')).some((e) => e.acao === 'biometria_atualizada' && e.funcionarioId === 'f3'), 'refeito: os códigos novos entram, o termo do Setor Pessoal fica e a troca vai para a auditoria', D);
  await page.click('#pzFim'); await M.ate(() => !document.querySelector('.pz-cad'), null, 8000);
  const r14 = await page.evaluate(async () => { document.querySelectorAll('.tst').forEach((x) => x.remove()); await JB_PONTO.abrirCadastro('f4'); return { aberto: !!document.querySelector('.pz-cad, .veu'), aviso: (document.querySelector('.tst') || {}).textContent || '' }; });
  ok(!r14.aberto && /desativado no Setor Pessoal/.test(r14.aviso) && (await B.doc('rostos', 'f4')).dados.ativo === false, 'Diego, desativado no Setor Pessoal: o aplicativo não abre o cadastro dele', r14);

  console.log('\n14b · Rosto parecido com outro cadastro avisa; sem internet na hora de salvar, tenta de novo sem refazer as etapas');
  await B.grava('funcionarios', 'f6', pessoa('f6', 'Fábio Teste Nunes')); await page.evaluate(() => PT.puxar().then(() => TELA.atualizar()));
  await page.click('#cdF [data-f="sem"]'); await page.waitForSelector('#cdL li[data-id="f6"]'); ok(true, 'funcionário novo no Departamento Pessoal aparece na lista do aplicativo');
  await M.quadro('B.frente'); await page.click('#cdL li[data-id="f6"] [data-c="novo"]'); await page.waitForSelector('#pzTermoOk'); await page.check('#pzTermoOk'); await page.click('.veu [data-r="1"]'); await page.waitForSelector('.pz-cad video');
  est.cai = 'jb_pt_rosto';
  await M.etapa('esq'); await M.quadro('B.esq'); await M.etapa('dir'); await M.quadro('B.dir'); await M.etapa('volta'); await M.quadro('B.frente');
  await page.waitForSelector('.pz-dlg', { timeout: 150000 }); const par = await page.evaluate(() => document.querySelector('.pz-dlg').innerText);
  ok(/Rosto parecido com outro cadastro/.test(par) && /Carla Teste Dias/.test(par), 'o mesmo rosto em outro nome: avisa "Rosto parecido com outro cadastro" e diz de quem (o aviso de sempre, também no aplicativo)', par);
  ok(/procurar o Setor Pessoal para marcar o ponto/.test(par) && !/registro sem reconhecimento/.test(par), 'o aviso fala do que existe no aplicativo (não cita o registro sem reconhecimento, que o aplicativo não tem)');
  await page.click('.pz-dlg .pz-okb'); await M.ate(() => /Não foi possível salvar\./.test((document.querySelector('.pz-cad') || {}).textContent || ''), null, 20000);
  const s14 = await page.evaluate(() => ({ txt: document.querySelector('.pz-cad #pzAjuda').textContent, bts: Array.from(document.querySelectorAll('.pz-cad .pz-cadb button')).map((b) => b.textContent.trim()).join('|'), capturas: JB_PONTO.cadastro().capturas }));
  ok(s14.txt === 'Sem internet: o cadastro ainda não foi salvo. Confira o Wi-Fi e toque em Tentar de novo.' && s14.bts === 'Tentar de novo|Fechar' && s14.capturas === 5 && await B.doc('rostos', 'f6') === null, 'a internet cai na hora de salvar: avisa, não grava pela metade e guarda as 5 capturas', s14);
  est.cai = ''; await page.click('#pzDeNovo'); await page.waitForSelector('.pz-dlg'); await page.click('.pz-dlg .pz-okb'); await M.sucesso(30000);
  d = await B.doc('rostos', 'f6'); ok(!!d && d.versao == 1 && d.dados.cods.length === 5 && d.dados.cadastradoPor === 'u_coletora' && (await B.itens('pontoEventos')).filter((e) => e.tipo === 'admin' && e.funcionarioId === 'f6').length === 1, '"Tentar de novo" salva sem refazer as 7 etapas, uma vez só', d && d.dados);
  await page.click('#pzFim'); await M.ate(() => !document.querySelector('.pz-cad'), null, 8000);

  console.log('\n15 · Tela travada: o cadastro só abre com a senha do ponto, e a tela volta a travar');
  await M.quadro('vazio'); await page.click('#cdVolta'); await page.waitForSelector('.pz #pzMenu'); await page.click('#pzMenu'); await page.waitForSelector('.pz-folha'); await page.click('.pz-folha [data-m="travar"]');
  await page.waitForSelector('.pz-dlg input[type=password]'); await page.fill('.pz-dlg input[type=password]', '1234'); await page.click('.pz-dlg .pz-okb'); await M.ate(() => JB_PONTO.travada() && !document.querySelector('.pz-dlg'), null, 10000);
  await page.click('#pzMenu'); await page.waitForSelector('.pz-folha'); await page.click('.pz-folha [data-m="cadApp"]'); await page.waitForSelector('.pz-dlg input[type=password]');
  await page.fill('.pz-dlg input[type=password]', '9999'); await page.click('.pz-dlg .pz-okb'); await M.ate(() => /Senha errada/.test((document.querySelector('.pz-dlg .pz-er') || {}).textContent || ''), null, 8000);
  ok(!!(await page.$('.pz')) && !(await page.$('#cdL')), 'com a tela travada, "Cadastrar rosto" pede a senha do ponto; senha errada não abre');
  await page.fill('.pz-dlg input[type=password]', '1234'); await page.click('.pz-dlg .pz-okb'); await page.waitForSelector('#cdL li[data-id]');
  await page.click('#cdVolta'); await page.waitForSelector('.pz #pzMenu'); ok(await page.evaluate(() => JB_PONTO.travada()), 'com a senha certa abre a lista; ao voltar para o ponto, a tela está travada de novo');
  await page.evaluate(() => JB_PONTO.fechar()); await page.waitForSelector('#cadastrar'); await page.click('#cadastrar'); await page.waitForSelector('.pz-dlg input[type=password]'); await page.click('.pz-dlg [data-r="0"]'); await page.waitForTimeout(300);
  ok(!(await page.$('#cdL')), 'pela tela de entrada é igual: travado, só com a senha');
  await page.click('#cadastrar'); await page.waitForSelector('.pz-dlg input[type=password]'); await page.fill('.pz-dlg input[type=password]', '1234'); await page.click('.pz-dlg .pz-okb'); await page.waitForSelector('#cdL li[data-id]');

  console.log('\n16 · O administrador tira a liberação com a lista aberta');
  await B.chamar('jb_pt_cadastra', { p_user: COL, p_sim: false }, 'authenticated', DONO);
  await page.evaluate(() => PT.puxar(true).then(() => TELA.atualizar()));
  await page.waitForSelector('.pz #pzMenu', { timeout: 8000 });
  ok(await M.aviso(/não está mais liberado para cadastrar rosto/) && !(await page.$('#cdL')), 'a lista fecha, avisa e o aplicativo volta para o ponto');
  await page.click('#pzMenu'); await page.waitForSelector('.pz-folha'); mn = await page.evaluate(() => document.querySelector('.pz-folha').innerText); await page.click('.pz-fim');
  const r16 = await page.evaluate(async () => { let e = ''; try { await APP.db.doc('rostos/f2').set({ cods: ['x'], roteiro: 'guiado' }); } catch (x) { e = x.code; } return e; });
  ok(!/Cadastrar rosto/.test(mn) && r16 === 'permission_denied' && await B.doc('rostos', 'f2') === null, 'o Menu perde a opção e nada mais é gravado');
  ok(erros.length === 0, 'nenhum erro de programa no aplicativo' + (erros.length ? ': ' + erros.join(' | ') : ''));
  await ctx.close();

  /* ===================================================================================================================
     3. COMO NO IPHONE: identificação de iPhone, tela em pé e SEM placa de vídeo (o reconhecimento roda no processador)
     =================================================================================================================== */
  console.log('\n17 · Como no iPhone (o aparelho de quem recolhe os pontos)');
  await B.chamar('jb_pt_cadastra', { p_user: COL, p_sim: true }, 'authenticated', DONO);
  const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1';
  const ci = await browser.newContext({ viewport: { width: 414, height: 800 }, userAgent: UA, hasTouch: true, isMobile: true, timezoneId: 'America/Fortaleza', locale: 'pt-BR' });
  await rotas(ci); await ci.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; }); await ci.addInitScript(iniciar, { quadros: Q });
  const pi = await ci.newPage(); const errosI = []; pi.on('pageerror', (e) => errosI.push(e.message)); const I = maos(pi);
  await pi.goto(base + '/ponto.html'); await pi.waitForSelector('#u'); await I.entrar('coletora', 'certa123'); await pi.waitForSelector('#cadastrar', { timeout: 15000 });
  ok(/iPhone/.test((await B.chamar('jb_pt_painel', {}, 'authenticated', DONO)).aparelhos[0].nome), 'entrou e o celular aparece na Gestão do ponto como iPhone');
  await pi.click('#cadastrar'); await pi.waitForSelector('#cdL li[data-id="f2"]'); await I.quadro('A.frente'); await pi.click('#cdF [data-f="com"]'); await pi.click('#cdL li[data-id="f1"] [data-c="refazer"]'); await pi.waitForSelector('.pz-dlg'); await pi.click('.pz-dlg [data-r="1"]');
  const v17 = Number((await B.doc('rostos', 'f1')).versao);
  await pi.waitForSelector('.pz-cad video', { timeout: 8000 }); const tI = Date.now(); await I.guiado('A'); await I.foto('app-cadastro-8-iphone');
  const dI = await pi.evaluate(() => ({ ia: JB_PONTO.modoIA() + ' / ' + JB_PONTO.motorIA(), m: JB_PONTO.medidas() })); const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0);
  d = await B.doc('rostos', 'f1'); D = d.dados;
  ok(dI.ia === 'operario / wasm' && Number(d.versao) === v17 + 1 && D.cods.length === 5 && !D.acessorioEm && D.cadastradoPor === 'u_coletora' && D.termo.por === 'u_coletora' && D.aparelho !== (await B.itens('pontoEventos')).find((e) => e.acao === 'biometria_cadastrada').aparelho, `cadastro guiado refeito no iPhone (${dI.ia}) em ${Math.round((Date.now() - tI) / 1000)} s: frente, esquerda, direita e centro, 5 códigos gravados (olhada do giro ${med(dI.m.pose)} ms, código do rosto ${med(dI.m.ver)} ms neste computador)`, [dI.ia, D && D.cods && D.cods.length]);
  const mI = await pi.evaluate(() => { const v = document.querySelector('.pz-cad'); return { largura: document.documentElement.scrollWidth <= innerWidth + 1, ok: /realizado com sucesso/.test(v.textContent), bts: Array.from(v.querySelectorAll('.pz-cadb button')).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim().slice(0, 30), dentro: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, cortado: b.scrollWidth > b.clientWidth + 1 }; }) }; });
  ok(mI.largura && mI.ok && mI.bts.length === 2 && mI.bts.every((b) => b.dentro && !b.cortado), 'a tela de sucesso cabe no iPhone, com "Pronto" e a captura a mais com boné ou óculos', mI);
  await pi.click('#pzFim'); await I.ate(() => !document.querySelector('.pz-cad'), null, 8000); await I.quadro('vazio'); await pi.click('#cdVolta'); await pi.waitForSelector('.pz #pzMenu'); await I.quadro('A.frente');
  await I.ate(() => /Ana Teste/.test((document.querySelector('#pzCard') || {}).textContent || ''), null, 180000); ok(true, 'e o ponto, no mesmo iPhone, identifica a pessoa recém-cadastrada');
  ok(errosI.length === 0, 'nenhum erro de programa no iPhone' + (errosI.length ? ': ' + errosI.join(' | ') : ''));
  await ci.close();
  }

  /* ===================================================================================================================
     4. A CHAVE DO ADMINISTRADOR, NO PROGRAMA: Gestão do ponto › Configurações › Aplicativo do ponto (visual Vidro claro)
        O programa é o de verdade (saida/claude.html, banco central simulado) e as funções jb_pt_* são as do banco de teste.
     =================================================================================================================== */
  console.log('\n18 · A chave no programa: só o administrador liga e desliga');
  const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
  const iniciarERP = ({ codigo }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'), srv = criar({ admins: ['u_DONO'] });
    srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }); srv.estado.gravarDireto('funcionarios', 'f1', { id: 'f1', nome: 'Ana Teste Souza', situacao: 'Ativo', tipoContratacao: 'CLT', setor: 'Produção' }); srv.estado.gravarDireto('config', 'empresa', {});
    /* como na nuvem de verdade: o dono ligou o visual Vidro claro para todos (config/aparencia → vidroTodos) */
    srv.estado.gravarDireto('config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true });
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: i === 'u_DONO' ? 'Dono' : '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'assets' ? { upload: async () => ({ id: 'x' }) } : null) };
    /* como na nuvem: as funções do aplicativo do ponto são chamadas no banco, com a sessão de quem está no programa */
    window.__quem = 'dono';
    window.JB_NUVEM_API = { rpc: async (fn, a) => { const r = await fetch('/_api/rest/v1/rpc/' + fn, { method: 'POST', headers: { authorization: 'Bearer ' + window.__quem }, body: JSON.stringify(a || {}) }), j = await r.json(); if (!r.ok) { const e = new Error(j.message); e.code = j.code === '42501' ? 'permission_denied' : j.code; throw e; } return j; } };
  };
  await B.db.query("insert into seg.permissoes values ($1, 'dp', true)", [OUTRO]);   // "outro" é do Departamento Pessoal, mas não é administrador
  const liberada = async () => (await B.db.query('select cadastra_rosto c, cadastra_por p from seg.pt_usuarios where user_id=$1', [COL])).rows[0];
  for (const [w, h, nome, movel] of [[390, 780, 'celular', true], [1366, 768, 'computador', false]]) {
    const ce = await browser.newContext({ viewport: { width: w, height: h }, ...(movel ? { isMobile: true, hasTouch: true } : {}), timezoneId: 'America/Fortaleza', locale: 'pt-BR' });
    await ce.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); await ce.addInitScript(iniciarERP, { codigo: servidorFalso });
    const pe = await ce.newPage(); const errosE = []; pe.on('pageerror', (e) => errosE.push(e.message));
    await pe.goto(base + '/_erp/claude.html'); await pe.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 60000 });
    await pe.evaluate(() => JBNAV.ir('#/painel')); await pe.waitForFunction(() => document.documentElement.classList.contains('vis-vc'), null, { timeout: 15000 }).catch(() => {}); await pe.waitForTimeout(1500);
    /* o programa relê o painel do aplicativo no máximo a cada 20 s: espera esse tempo, sai da aba e volta */
    const reabrirCfg = async (pronto) => { await pe.waitForTimeout(21000); await pe.evaluate(() => JBNAV.ir('#/pontoGestao/funcionarios')); await pe.waitForTimeout(500); await pe.evaluate(() => JBNAV.ir('#/pontoGestao/config')); await pe.waitForFunction(pronto, null, { timeout: 25000 }); };
    const linhaV = () => pe.evaluate(() => { const l = Array.from(document.querySelectorAll('#pgApp .pg-op')).find((x) => /Usuário coletora/.test(x.textContent)); return l ? { txt: l.querySelector('small').textContent, bts: Array.from(l.querySelectorAll('button')).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), dentro: r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1, cortado: b.scrollWidth > b.clientWidth + 1, alt: Math.round(r.height) }; }) } : null; });
    const responder = async (rot) => { await pe.waitForFunction(() => Array.from(document.querySelectorAll('.modal')).some((m) => m.getBoundingClientRect().width > 0), null, { timeout: 8000 }); const t = await pe.evaluate(() => Array.from(document.querySelectorAll('.modal')).filter((m) => m.getBoundingClientRect().width > 0).pop().innerText);
      await pe.evaluate((rot) => Array.from(Array.from(document.querySelectorAll('.modal')).filter((m) => m.getBoundingClientRect().width > 0).pop().querySelectorAll('button')).find((b) => b.textContent.trim() === rot).click(), rot); return t; };
    await pe.evaluate(() => JBNAV.ir('#/pontoGestao/config')); await pe.waitForFunction(() => /Quem pode usar/.test((document.querySelector('#pgApp') || {}).textContent || ''), null, { timeout: 25000 });
    let lv = await linhaV(); const ap = await pe.evaluate(() => document.querySelector('#pgApp').innerText);
    ok(await pe.evaluate(() => document.documentElement.classList.contains('vis-vc') && document.body.classList.contains('vc-dp')), `${nome}: a tela está no visual Vidro claro, como todo mundo usa`);
    ok(/Coletora Teste · iPhone/.test(ap) && lv && lv.txt === 'Usuário coletora · marca o ponto e cadastra rosto' && lv.bts.map((b) => b.t).join('|') === 'Tirar o cadastro de rosto|Tirar do aplicativo' && lv.bts.every((b) => b.dentro && !b.cortado && b.alt >= 30) && await pe.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${nome} (${w} × ${h}): o administrador vê o celular ligado e, em "Quem pode usar", que a Coletora marca o ponto e cadastra rosto`, lv);
    if (FOTOS) { await pe.evaluate(() => document.querySelector('#pgApp').scrollIntoView({ block: 'start' })); await pe.waitForTimeout(400); await pe.screenshot({ path: join(FOTOS, 'app-cadastro-9-chave-' + nome + '.png') }); }
    await pe.click('#pgApp [data-a="appCadNao"]'); let pergunta = await responder('Cancelar'); await pe.waitForTimeout(500);
    ok(/Tirar o cadastro de rosto\?/.test(pergunta) && /Os cadastros já feitos continuam valendo/.test(pergunta) && (await liberada()).c === true, `${nome}: tirar pergunta antes, e Cancelar não muda nada`, pergunta);
    await pe.click('#pgApp [data-a="appCadNao"]'); await responder('Tirar'); await pe.waitForFunction(() => /só marca o ponto/.test((document.querySelector('#pgApp') || {}).textContent || ''), null, { timeout: 10000 }); lv = await linhaV();
    ok((await liberada()).c === false && lv.txt === 'Usuário coletora · só marca o ponto' && lv.bts[0].t === 'Liberar o cadastro de rosto', `${nome}: tirou, o banco registrou e a linha passa a dizer "só marca o ponto"`, lv);
    await pe.click('#pgApp [data-a="appCadSim"]'); pergunta = await responder('Liberar'); await pe.waitForFunction(() => /marca o ponto e cadastra rosto/.test((document.querySelector('#pgApp') || {}).textContent || ''), null, { timeout: 10000 });
    const lb = await liberada(); ok(/Liberar o cadastro de rosto\?/.test(pergunta) && /continua sem ver o Setor Pessoal/.test(pergunta) && lb.c === true && lb.p === DONO, `${nome}: liberou de novo, com o nome de quem liberou guardado no banco`, [pergunta, lb]);
    if (!movel) {
      /* quem é do Departamento Pessoal mas não é administrador: vê os celulares, não vê nem liga a chave */
      await pe.evaluate(() => { window.__quem = 'outro'; }); await reabrirCfg(() => { const t = (document.querySelector('#pgApp') || {}).textContent || ''; return /Ligado em/.test(t) && !/Quem pode usar/.test(t); });
      const dp = await pe.evaluate(() => ({ txt: document.querySelector('#pgApp').innerText, bts: Array.from(document.querySelectorAll('#pgApp button')).map((b) => b.dataset.a).join() }));
      const r18 = await pe.evaluate(async (id) => { try { await JB_NUVEM_API.rpc('jb_pt_cadastra', { p_user: id, p_sim: false }); return 'passou'; } catch (e) { return e.code; } }, COL);
      ok(/Coletora Teste · iPhone/.test(dp.txt) && !/Quem pode usar/.test(dp.txt) && /^appLink(,appDesligar)+$/.test(dp.bts) && r18 === 'permission_denied' && (await liberada()).c === true, 'quem é do DP sem ser administrador vê os celulares ligados, mas não vê a chave nem consegue mudar por fora', [dp.bts, r18]);
    }
    ok(errosE.length === 0, `${nome}: nenhum erro de programa` + (errosE.length ? ': ' + errosE.join(' | ') : '')); await ce.close();
  }
} catch (e) { ok(false, 'erro no teste: ' + (e.stack || e)); }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s)` : '\nJB Ponto, cadastro pelo aplicativo: tudo certo'); process.exit(falhas ? 1 : 0);
