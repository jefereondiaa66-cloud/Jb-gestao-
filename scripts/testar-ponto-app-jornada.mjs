#!/usr/bin/env node
// V290 · JB Ponto e Controle de jornada (V280): o aplicativo sugere as quatro marcações no horário da fábrica (07:00, 11:00, 13:00,
// 17:24) e as marcações gravadas por ele entram na conta de 8h24 por dia e 42 h por semana. Dados fictícios.
// Uso: node scripts/construir.mjs && node scripts/testar-ponto-app-jornada.mjs (JB_MODULOS como no testar-ponto-app.mjs)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(process.env.JB_MODULOS ? process.env.JB_MODULOS + '/x.js' : import.meta.url)('playwright');
const falso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const http = createServer((q, r) => { const u = q.url.split('?')[0]; try { const b = readFileSync(join(RAIZ, u)); r.writeHead(200, { 'content-type': u.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + http.address().port;
const JC = { id: 'cfg', inicio: '2027-01-04', isentos: [], feriados: [], horarios: [{ id: 'g', e: '07:00', ia: '11:00', ib: '13:00', s: '17:24', desde: '2026-12-16', func: '', setor: '' }] };
const DIAS = { '2027-01-04': ['07:00', '11:00', '13:00', '17:24'], '2027-01-05': ['07:04', '11:00', '13:00', '17:24'], '2027-01-06': ['07:20', '11:00', '13:00', '17:24'], '2027-01-07': ['07:00', '11:00', '13:00', '18:00'], '2027-01-08': ['07:00', '11:00', null, '17:24'] };
const b = await chromium.launch();
try {
  const novo = async () => { const c = await b.newContext({ timezoneId: 'America/Fortaleza', locale: 'pt-BR' }); await c.clock.install({ time: new Date('2027-01-11T15:00:00Z') }); await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); return c.newPage(); };
  const p = await novo(); await p.goto(base + '/dist/ponto.html');
  const s = await p.evaluate((JC) => { APP.carregado = true; JORNADA = JC; DATA.funcionarios = [{ id: 'f1', nome: 'Ana Teste', situacao: 'Ativo', tipoContratacao: '' }]; DATA.pontoEventos = []; DATA.pontoMarcacoes = []; const o = [];
    for (const [h, k] of [['07:00'], ['11:00'], ['13:00'], ['17:24']]) { const d = new Date('2027-01-04T' + h + ':10-03:00'), r = JB_PONTO.alvo('f1', d); o.push(h + ' ' + r.op[0]); DATA.pontoMarcacoes = DATA.pontoMarcacoes.concat([{ id: 'm' + h, funcionarioId: 'f1', data: '2027-01-04', k: r.op[0], hora: h, em: d.toISOString() }]); }
    o.push('fim ' + JB_PONTO.alvo('f1', new Date('2027-01-04T20:00:00-03:00')).op.length); const e = esperadoDia(F('f1'), '2027-01-04'), sab = esperadoDia(F('f1'), '2027-01-09'); return { o, min: e.min, sab }; }, JC);
  ok(s.o.join() === '07:00 entrada,11:00 saidaIntervalo,13:00 retornoIntervalo,17:24 saida,fim 0', 'sugestão na ordem certa: ' + s.o.join(' · '));
  ok(s.min === 504 && s.sab === null, 'jornada prevista de 504 min (8h24); sábado sem jornada');
  const q = await novo(); q.on('pageerror', (e) => console.log('   erro', e.message));
  await q.addInitScript(({ codigo, JC, DIAS }) => { const srv = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')')({ admins: ['u_DONO'] }), g = (c, i, d) => srv.estado.gravarDireto(c, i, d);
    g('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }); g('funcionarios', 'f1', { id: 'f1', nome: 'Ana Teste', situacao: 'Ativo', tipoContratacao: 'Empregado CLT', setor: 'Produção', admissao: '2026-01-05' }); g('config', 'empresa', {}); g('jorCfg', 'cfg', JC);
    const it = {}, K = ['entrada', 'saidaIntervalo', 'retornoIntervalo', 'saida']; for (const d in DIAS) DIAS[d].forEach((h, i) => { if (!h) return; const id = 'pm' + d.replace(/-/g, '') + 'f1-' + K[i]; it[id] = { id, funcionarioId: 'f1', setor: 'Produção', data: d, k: K[i], hora: h, em: new Date(d + 'T' + h + ':00-03:00').toISOString(), origem: 'facial', fase: 'teste', por: 'u_v', camera: 'frente', conf: null, vivo: null, motivo: null, aparelho: 'x', app: true, nsr: 1, srv: new Date(d + 'T' + h + ':02-03:00').toISOString() }; }); g('pontoMarcacoes', '2027-01-s0', { chave: '2027-01-s0', items: it }); window.__srv = srv; }, { codigo: falso, JC, DIAS });
  const t = readFileSync(join(RAIZ, 'scripts/testar-ponto-facial.mjs'), 'utf8'), a = t.indexOf('  const vazio = { doc:'), z = t.indexOf('/* a câmera', a) > 0 ? t.indexOf('/* a câmera', a) : -1;

  await q.addInitScript({ content: '(()=>{const srv=window.__srv;' + t.slice(a, t.indexOf('\n', t.indexOf('window.claude', a))) + '})()' });
  await q.goto(base + '/saida/claude.html'); await q.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado && DATA.pontoMarcacoes.length > 0 && JB_JORNADA.ativo(), null, { timeout: 60000 });
  const r = await q.evaluate((ds) => { const f = F('f1'), o = {}; for (const d of ds) { const x = JB_JORNADA.dia(f, d); o[d] = { trab: x.trab, desc: x.desc, sit: x.sit, exced: x.exced, pend: x.pend.length, og: x.og.entrada }; } const w = JB_JORNADA.semana(f, ds[0]); return { o, prev: w.previstoTotal, apr: JB_JORNADA.itensDesconto(f, '2027-01').length }; }, Object.keys(DIAS));
  const D = Object.values(r.o); console.log('   ', JSON.stringify(D));
  ok(D[0].trab === 504 && !D[0].desc && D[0].og === 'Facial', 'ponto do aplicativo fecha 8h24 no Controle de jornada'); ok(r.prev === 2520, 'semana prevista: 42 horas');
  ok(!D[1].desc, '4 minutos de atraso: aparecem, mas a CLT não deixa descontar (V352)'); ok(D[2].desc === 20, '20 minutos de atraso: ficam para o DP decidir'); ok(!D[3].desc && D[3].exced === 36 && D[3].pend === 1, '36 minutos a mais: vai para conferência, sem virar hora extra'); ok(!D[4].desc && D[4].pend === 1, 'esqueceu uma marcação: vira pendência, sem desconto');
} catch (e) { ok(false, e.stack); }
await b.close(); http.close(); console.log(falhas ? falhas + ' falha(s)' : 'JB Ponto e jornada: tudo certo'); process.exit(falhas ? 1 : 0);
