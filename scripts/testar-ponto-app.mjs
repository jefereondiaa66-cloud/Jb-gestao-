#!/usr/bin/env node
// V290 · JB Ponto (aplicativo só do ponto facial): a página REAL (dist/ponto.html) num Chromium com câmera simulada e rostos de
// exemplo da face-api, falando com um banco Postgres de verdade (PGlite, na memória) que roda a migração do aplicativo.
// Nenhum dado real. Uso: npm install --no-save playwright @electric-sql/pglite @vladmandic/face-api@1.7.15 && node scripts/construir.mjs && node scripts/testar-ponto-app.mjs
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { RAIZ } from './construir.mjs';
const req = createRequire(process.env.JB_MODULOS ? process.env.JB_MODULOS + '/x.js' : import.meta.url);
const { chromium } = req('playwright');
const pgl = dirname(req.resolve('@electric-sql/pglite'));
const { PGlite } = await import(pathToFileURL(join(pgl, 'index.js')).href);
const { pgcrypto } = await import(pathToFileURL(join(pgl, 'contrib/pgcrypto.js')).href);
const FA = dirname(dirname(req.resolve('@vladmandic/face-api')));
const TELAS = join(RAIZ, 'saida/teste-ponto-app'); mkdirSync(TELAS, { recursive: true });
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

/* ---------- banco de teste: o mínimo que já existe + a migração do ponto + a do aplicativo ---------- */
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
const VIV = '11111111-1111-1111-1111-111111111111', DONO = '22222222-2222-2222-2222-222222222222', OUTRO = '33333333-3333-3333-3333-333333333333';
await db.query(`insert into seg.perfis values ($1,'viviane','Viviane Teste','u_viviane',false),($2,'dono','Dono Teste','u_dono',true),($3,'outro','Outro Teste','u_outro',false)`, [VIV, DONO, OUTRO]);
const grava = (c, i, d) => db.query('insert into public.docs(colecao,id,dados) values ($1,$2,$3) on conflict (colecao,id) do update set dados=$3, versao=public.docs.versao+1', [c, i, d]);
const FUNCS = [['f1', 'Ana Teste Souza', 'Empregado CLT', 'Ativo'], ['f2', 'Bruna Teste Lima', 'Prestador de serviços autônomo (pessoa física)', 'Ativo'], ['f5', 'Elton Desligado', 'Empregado CLT', 'Desligado']];
for (const [id, nome, tipo, sit] of FUNCS) await grava('funcionarios', id, { id, nome, matricula: '10' + id[1], situacao: sit, tipoContratacao: tipo, setor: 'Produção', telefone: '99999-SEGREDO', obs: 'SEGREDO' });
await grava('config', 'empresa', { empresa: { cnpj: 'SEGREDO' }, pontoFacial: { minIntervalo: 10 } }); await grava('salarios', 'f1', { valor: 'SEGREDO' });
const { createHash } = await import('node:crypto'); await grava('rostos', '_senha', { id: '_senha', sal: 'abc', hash: createHash('sha256').update('abc:1234').digest('hex') });

/* ---------- servidor: site + funções do banco, do login e da foto ---------- */
const tokens = { viviane: VIV, dono: DONO, outro: OUTRO }; const est = { rede: true, fotos: [], saiu: 0, senhaProv: false };
let vez = Promise.resolve();
const chamar = (fn, args, papel, uid) => (vez = vez.catch(() => {}).then(() => db.transaction(async (t) => {
  await t.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(uid ? { sub: uid, role: papel } : { role: papel })]); await t.exec('set local role ' + papel);
  const ks = Object.keys(args); return (await t.query(`select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(',')}) r`, ks.map((k) => args[k]))).rows[0].r; })));
const corpo = (r) => new Promise((k) => { const p = []; r.on('data', (x) => p.push(x)); r.on('end', () => k(Buffer.concat(p))); });
const http = createServer(async (rq, rs) => {
  const u = decodeURIComponent(rq.url.split('?')[0]); const j = (s, o) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
  if (u.startsWith('/_api/')) {
    const b = await corpo(rq);
    if (u.endsWith('/jb-auth/login')) { const c = JSON.parse(b); return tokens[c.usuario] && c.senha === 'certa123' ? j(200, { access_token: c.usuario, trocarSenha: est.senhaProv }) : j(401, { erro: 'credenciais', mensagem: 'Usuário ou senha incorretos.' }); }
    if (u.endsWith('/jb-auth/logout')) { est.saiu++; return j(200, {}); }
    if (u.endsWith('/jb-ponto/foto')) { try { await chamar('jb_srv_pt_foto', { p_codigo: rq.headers['x-jb-aparelho'] }, 'service_role'); est.fotos.push(b.length); return j(200, { id: 'ab'.repeat(16), sizeBytes: b.length }); } catch { return j(401, {}); } }
    const uid = tokens[(rq.headers.authorization || '').replace('Bearer ', '')];
    try { return j(200, await chamar(u.split('/').pop(), JSON.parse(b), uid ? 'authenticated' : 'anon', uid)); } catch (e) { return j(400, { code: e.code, message: e.message }); }
  }
  const p = u.startsWith('/_fa/') ? join(FA, u.slice(5)) : join(RAIZ, 'dist', u); if (!existsSync(p)) { rs.writeHead(404); return rs.end(); }
  const t = { html: 'text/html; charset=utf-8', js: 'text/javascript', json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', jpg: 'image/jpeg', webmanifest: 'application/manifest+json' }[p.split('.').pop()] || 'application/octet-stream';
  rs.writeHead(200, { 'content-type': t }); rs.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + http.address().port;
const itens = async (c) => (await db.query("select e.value v from public.docs d, jsonb_each(d.dados->'items') e where d.colecao=$1", [c])).rows.map((r) => r.v);
const recusa = async (fn, a, papel, uid) => { try { await chamar(fn, a, papel, uid); return ''; } catch (e) { return e.code || 'erro'; } };

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  /* rostos de exemplo */
  const p0 = await browser.newPage(); await p0.goto(base + '/_fa/demo/sample3.jpg'); await p0.addScriptTag({ url: base + '/_fa/dist/face-api.js' });
  const Q = await p0.evaluate(async (base) => { const m = base + '/_fa/model/'; await faceapi.tf.ready(); await faceapi.nets.ssdMobilenetv1.loadFromUri(m); await faceapi.nets.faceLandmark68Net.loadFromUri(m); await faceapi.nets.faceRecognitionNet.loadFromUri(m); const out = [];
    for (const arq of ['sample3.jpg', 'sample6.jpg']) { const im = new Image(); im.src = base + '/_fa/demo/' + arq; await im.decode();
      for (const d of (await faceapi.detectAllFaces(im, new faceapi.SsdMobilenetv1Options({ minConfidence: .6 })).withFaceLandmarks().withFaceDescriptors()).sort((a, b) => a.detection.box.x - b.detection.box.x)) { const b = d.detection.box, H = Math.max(b.width, b.height) / .5, W = H * 480 / 640, c = document.createElement('canvas'); c.width = 480; c.height = 640; const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 480, 640); const L = Math.max(b.width, b.height) / .62, A = L * 640 / 480; x.drawImage(im, b.x + b.width / 2 - L / 2, b.y + b.height / 2 - A / 2, L, A, 0, 0, 480, 640);
        const a = new Int16Array(128); for (let i = 0; i < 128; i++) a[i] = Math.round(d.descriptor[i] * 20000); const u = new Uint8Array(a.buffer); let s = ''; u.forEach((n) => { s += String.fromCharCode(n); }); out.push({ img: c.toDataURL('image/jpeg', .92), cod: btoa(s) }); } } return out; }, base);
  await p0.close(); if (Q.length < 3) throw new Error('faltam rostos de exemplo');
  await grava('rostos', 'f1', { id: 'f1', cods: [Q[0].cod], ativo: true }); await grava('rostos', 'f2', { id: 'f2', cods: [Q[1].cod] }); await grava('rostos', 'f5', { id: 'f5', cods: [Q[2].cod], ativo: true });

  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, timezoneId: 'America/Fortaleza', locale: 'pt-BR' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await ctx.route(/supabase\.co/, async (r) => { if (!est.rede) return r.abort(); const q = r.request(), url = new URL(q.url()); const x = await fetch(base + '/_api' + url.pathname, { method: 'POST', headers: { authorization: q.headers().authorization || '', 'x-jb-aparelho': q.headers()['x-jb-aparelho'] || '' }, body: q.postDataBuffer() }); return r.fulfill({ status: x.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: await x.text() }); });
  await ctx.route(/versao\.json/, (r) => est.rede ? r.continue() : r.abort());
  await ctx.addInitScript((qs) => { const c = document.createElement('canvas'); c.width = 480; c.height = 640; const x = c.getContext('2d'), im = qs.map((q) => { const i = new Image(); i.src = q; return i; }); window.__rosto = -1;
    setInterval(() => { x.fillStyle = '#888'; x.fillRect(0, 0, 480, 640); const i = im[window.__rosto]; if (i && i.complete) x.drawImage(i, 0, 0); }, 60);
    navigator.mediaDevices.getUserMedia = async () => c.captureStream(15); navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'a' }, { kind: 'videoinput', deviceId: 'b' }]; }, Q.map((q) => q.img));
  const page = await ctx.newPage(); const erros = []; page.on('pageerror', (e) => erros.push(e.message));
  const rosto = (n) => page.evaluate((n) => { window.__rosto = n; }, n), foto = (n) => page.screenshot({ path: join(TELAS, n + '.png') });
  const entrar = async (u, s) => { await page.fill('#u', u); await page.fill('#s', s); await page.click('form button[type=submit]'); };

  await page.goto(base + '/ponto.html'); await page.waitForSelector('#u'); await page.waitForTimeout(600); await foto('1-entrada');
  for (const [w, h, n] of [[360, 600, 'baixo'], [1280, 760, 'computador']]) { await page.setViewportSize({ width: w, height: h }); await foto('1-entrada-' + n); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'entrada cabe na largura (' + n + ')'); } await page.setViewportSize({ width: 390, height: 780 });
  await entrar('viviane', 'errada'); await page.waitForFunction(() => /incorretos/.test(document.querySelector('#er').textContent)); ok(true, 'senha errada: avisa e não entra');
  await entrar('viviane', 'certa123'); await page.waitForFunction(() => /não está autorizado/.test(document.querySelector('#er').textContent)); ok(true, 'usuário sem autorização não liga o celular');
  await entrar('dono', 'certa123'); await page.waitForTimeout(1500); ok(!!(await page.$('#u')) && /não está autorizado/.test(await page.textContent('#er')), 'nem o administrador entra sem estar na lista');
  await chamar('jb_pt_autorizar', { p_user: VIV, p_sim: true }, 'authenticated', DONO); ok(await recusa('jb_pt_autorizar', { p_user: OUTRO, p_sim: true }, 'authenticated', VIV) === '42501', 'só o administrador autoriza');
  await entrar('viviane', 'certa123'); await page.waitForSelector('#abrir'); await foto('2-pronto'); await page.waitForTimeout(500);
  ok(est.saiu >= 2, 'a sessão do JB ERP é encerrada: no celular fica só o acesso do ponto');
  const cod = await page.evaluate(() => localStorage.getItem('jb-ponto-aparelho')); ok(/^[0-9a-f]{64}$/.test(cod), 'celular ligado');
  const d = JSON.stringify(await chamar('jb_pt_dados', { p_codigo: cod }, 'anon')); ok(!/SEGREDO|Elton|"hash"/.test(d), 'o celular não recebe salário, telefone, CNPJ, desligado nem a senha do ponto');
  ok(await recusa('jb_pt_dados', { p_codigo: 'a'.repeat(64) }, 'anon') === '28000' && await recusa('jb_pt_painel', {}, 'anon') === '42501' && await recusa('jb_pt_painel', {}, 'authenticated', VIV) === '42501', 'código inventado não entra; o painel é só do DP e do administrador');

  await page.click('#abrir'); await page.waitForFunction(() => JB_PONTO.travada(), null, { timeout: 15000 }); ok(await page.evaluate(() => !document.querySelector('.pz-dlg')), 'V376 · abriu a câmera, o ponto trava sozinho'); await rosto(0);
  await page.waitForFunction(() => /Ana Teste/.test((document.querySelector('#pzCard') || {}).textContent || ''), null, { timeout: 180000 }); await page.waitForTimeout(500); await foto('3-identificou');
  ok((await itens('pontoMarcacoes')).length === 0, 'identificar não grava nada');
  await page.click('#pzConf'); await page.waitForFunction(() => /registrado com sucesso/.test(document.querySelector('#pzRes').textContent), null, { timeout: 15000 }); await foto('4-registrado'); await rosto(-1); await page.waitForTimeout(1500);
  let M = await itens('pontoMarcacoes'); ok(M.length === 1 && M[0].funcionarioId === 'f1' && M[0].k === 'entrada' && M[0].por === 'u_viviane' && M[0].nsr === 1 && !!M[0].hash && M[0].origem === 'facial', 'ponto gravado na hora, com quem recolheu e número de sequência');
  ok(est.fotos.length === 1 && (await itens('pontoEventos')).some((e) => e.tipo === 'foto' && e.marcacaoId === M[0].id), 'a foto do momento vai junto, ligada à marcação');
  await page.waitForFunction(() => document.querySelector('#pzRes').hidden); await rosto(2); await page.waitForTimeout(9000); ok(await page.evaluate(() => document.querySelector('#pzCard').hidden), 'pessoa desligada não é identificada'); await rosto(-1);

  /* sem internet */
  est.rede = false; await rosto(1); await page.waitForFunction(() => /Bruna Teste/.test(document.querySelector('#pzCard').textContent), null, { timeout: 60000 }); await page.click('#pzConf');
  await page.waitForFunction(() => /Falta enviar/.test(document.querySelector('#pzRes').textContent), null, { timeout: 20000 }); await foto('5-sem-internet'); await rosto(-1); ok((await itens('pontoMarcacoes')).length === 1, 'sem internet: fica guardada no celular');
  est.rede = true; await page.evaluate(() => JB_PONTO.enviarFila()); for (let i = 0; i < 40 && (await itens('pontoMarcacoes')).length < 2; i++) await page.waitForTimeout(500);
  M = await itens('pontoMarcacoes'); ok(M.length === 2 && await page.evaluate(() => JB_PONTO.fila().length === 0), 'voltou a internet: enviou sozinha');
  ok(M.map((m) => m.nsr).sort().join() === '1,2', 'sequência sem pulo e sem repetição');

  /* senha, menu e registro sem reconhecimento */
  await page.waitForFunction(() => document.querySelector('#pzRes').hidden, null, { timeout: 15000 });
  ok(await page.evaluate(() => document.querySelector('#pzManual').hidden), 'só o facial: não há registro escolhendo a pessoa pelo nome');
  ok(!(await chamar('jb_pt_senha', { p_codigo: cod, p_senha: '9999' }, 'anon')).ok && (await chamar('jb_pt_senha', { p_codigo: cod, p_senha: '1234' }, 'anon')).ok, 'senha do ponto (travar a tela) conferida no servidor');
  await page.click('#pzMenu'); await page.waitForSelector('.pz-folha'); await foto('6-menu'); const mn = await page.evaluate(() => document.querySelector('.pz-folha').innerText); ok(/Sair deste celular/.test(mn) && !/Gestão/.test(mn), 'menu sem caminho para outros setores'); await page.click('.pz-fim');

  /* V376 · a tela fica presa no ponto: só sai com a senha */
  const preso = () => page.evaluate(() => !!document.querySelector('.pz') && JB_PONTO.travada() && location.pathname.endsWith('/ponto.html'));
  for (let i = 0; i < 3; i++) { await page.goBack({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500); }
  ok(await preso(), 'V376 · o botão Voltar do celular não tira do ponto (3 vezes seguidas)');
  const senha = async (item, s) => { await page.click('#pzMenu'); await page.waitForSelector('.pz-folha'); await page.click('.pz-folha [data-m="' + item + '"]'); await page.waitForSelector('.pz-dlg input'); await page.fill('.pz-dlg input', s); await page.click('.pz-dlg .pz-okb'); };
  await senha('sairApp', '9999'); await page.waitForFunction(() => /Senha errada/.test(document.querySelector('.pz-dlg .pz-er').textContent)); await foto('6-senha'); await page.click('.pz-dlg [data-r="0"]');
  ok(await preso() && await page.evaluate(() => !!localStorage.getItem('jb-ponto-aparelho')), 'V376 · sair deste celular pede a senha; senha errada não sai');
  await page.reload(); await page.waitForSelector('#abrir'); ok(await page.evaluate(() => JB_PONTO.travada()), 'V376 · recarregar não destrava'); await page.click('#abrir'); await page.waitForSelector('.pz video');
  await page.waitForFunction(() => JB_PONTO.pronta(), null, { timeout: 60000 });
  await senha('destravar', '1234'); await page.waitForFunction(() => !JB_PONTO.travada(), null, { timeout: 8000 }); await page.waitForTimeout(2500);
  ok(await page.evaluate(() => !JB_PONTO.travada() && !localStorage.getItem('jb-ponto-travada-v126')), 'V376 · a senha certa destrava');
  await page.evaluate(() => { const n = performance.now.bind(performance); performance.now = () => n() + 301000; }); await page.waitForFunction(() => JB_PONTO.travada(), null, { timeout: 5000 }); ok(true, 'V376 · esquecida destravada, trava de novo sozinha depois de 5 minutos');
  /* V376 · a fila anda: o aviso de uma pessoa não segura a leitura da próxima */
  await rosto(0); await page.waitForFunction(() => /Ana Teste/.test(document.querySelector('#pzRes').textContent) && !document.querySelector('#pzRes').hidden, null, { timeout: 60000 });
  const tf = Date.now(); await rosto(1); await page.waitForFunction(() => /Bruna Teste/.test(document.querySelector('#pzRes').textContent) && !document.querySelector('#pzRes').hidden, null, { timeout: 60000 }); const df = Date.now() - tf;
  ok(df < 6000, 'V376 · com o aviso da Ana (7 s) ainda na tela, já leu a Bruna em ' + (df / 1000).toFixed(1) + ' s'); await rosto(-1);
  ok((await itens('pontoMarcacoes')).length === 2, 'V376 · ler a próxima pessoa não grava nada'); await page.waitForFunction(() => document.querySelector('#pzRes').hidden, null, { timeout: 15000 });

  /* regras do banco */
  const m0 = M.find((m) => m.funcionarioId === 'f1'), marc = (x) => ({ p_codigo: cod, p_m: { id: m0.id, funcionarioId: 'f1', data: m0.data, k: 'entrada', hora: m0.hora, em: m0.em, origem: 'facial', fase: 'teste', ...x }, p_parte: 1 });
  await chamar('jb_pt_marcar', marc({}), 'anon'); ok((await itens('pontoMarcacoes')).length === 2, 'reenviar a mesma marcação não duplica');
  ok(await recusa('jb_pt_marcar', marc({ em: new Date(Date.parse(m0.em) + 1000).toISOString() }), 'anon') === 'JB409', 'marcação já registrada não muda');
  ok(await recusa('jb_pt_marcar', marc({ id: 'qualquer' }), 'anon') === '22023' && await recusa('jb_pt_marcar', marc({ origem: 'manual', id: m0.id + '-9' }), 'anon') === '22023' && await recusa('jb_pt_evento', { p_codigo: cod, p_e: { id: 'abcdefg', ts: new Date().toISOString(), tipo: 'tratamento' }, p_parte: 0 }, 'anon') === '22023', 'o celular não inventa registro nem anula ponto');
  await grava('config', 'empresa', { pontoFacial: { fase: 'oficial' } }); await grava('diario', m0.data, { items: { x1: { id: 'x1', funcionarioId: 'f1', data: m0.data, tipo: 'Presença normal', entrada: '06:59' } } });
  await chamar('jb_pt_diario', { p_codigo: cod, p_marcacao: m0.id }, 'anon'); await chamar('jb_pt_diario', { p_codigo: cod, p_marcacao: M.find((m) => m.funcionarioId === 'f2').id }, 'anon');
  const D = await itens('diario'); ok(D.length === 1 && D[0].entrada === '06:59' && D[0].pontoIds.entrada === m0.id, 'no registro definitivo entra no Diário sem apagar o que o DP escreveu; prestador fica fora');

  /* o DP cadastra um rosto com o celular aberto: chega sozinho */
  await grava('funcionarios', 'f9', { id: 'f9', nome: 'Nova Pessoa Teste', situacao: 'Ativo', tipoContratacao: 'Empregado CLT', setor: 'Forno' }); await grava('rostos', 'f9', { id: 'f9', cods: [Q[2].cod], ativo: true });
  const tn = Date.now(); await rosto(2); await page.waitForFunction(() => /Nova Pessoa/.test(document.querySelector('#pzCard').textContent), null, { timeout: 110000 }); ok(true, 'rosto cadastrado no Setor Pessoal chegou sozinho ao celular aberto, em ' + Math.round((Date.now() - tn) / 1000) + ' s'); await rosto(-1);

  ok((await db.query("select count(*)::int n from public.docs where colecao in ('pontoMarcacoes','pontoEventos') and dados->>'chave' is distinct from id")).rows[0].n === 0, 'arquivo do mês criado pelo celular leva a chave: aparece no Setor Pessoal');

  /* reabrir e desligar */
  await page.reload(); await page.waitForSelector('#abrir'); ok(true, 'abriu de novo sem pedir senha');
  const pn = await chamar('jb_pt_painel', {}, 'authenticated', DONO); ok(pn.aparelhos.length === 1 && pn.aparelhos[0].quem === 'Viviane Teste', 'o dono vê o celular ligado');
  await page.click('#abrir'); await page.waitForSelector('.pz'); await chamar('jb_pt_desligar', { p_id: pn.aparelhos[0].id }, 'authenticated', DONO); await page.evaluate(() => PT.puxar().catch(() => {})); await page.waitForSelector('#u');
  ok(await page.evaluate(() => !document.querySelector('.pz') && !localStorage.getItem('jb-ponto-aparelho')) && await recusa('jb_pt_dados', { p_codigo: cod }, 'anon') === '28000', 'desligou no Setor Pessoal: o celular perde o acesso na hora');
  ok(erros.length === 0, 'nenhum erro de programa' + (erros.length ? ': ' + erros.join(' | ') : ''));
} catch (e) { ok(false, 'erro no teste: ' + (e.stack || e)); }
await browser.close(); http.close(); console.log(falhas ? falhas + ' falha(s)' : 'JB Ponto: tudo certo'); process.exit(falhas ? 1 : 0);
