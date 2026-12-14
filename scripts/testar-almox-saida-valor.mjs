#!/usr/bin/env node
// V239 (09/12/2026, pedido do Jeferson): requisição de saída que ficou gravada SEM valor (custo 0) passa a mostrar o valor
// pelo custo atual do produto. Caso real: aditivo, 4 unidades, saiu em 03/12 sem preço; o preço de R$ 15 entrou depois e a
// requisição continuou em R$ 0,00 (só aparecia a quantidade).
// No navegador, com o programa REAL (saida/claude.html) e o banco central SIMULADO. Só dados fictícios, em memória.
// Uso: node scripts/construir.mjs && node scripts/testar-almox-saida-valor.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mes = hoje.slice(0, 7);
const foto = { id: 'blob-fx', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 };
const base0 = { jbt: 'item', foto, categoria: 'Peças e manutenção', unidade: 'litro', ativo: true, data: hoje, criadoEm: '2026-11-01T09:00:00.000Z' };
const reg = {
  /* aditivo: sem compra com preço, mas com custo de referência de R$ 15 (entrou depois da saída) */
  i_adit: { ...base0, id: 'i_adit', codigo: 'PEC-901', nome: 'Aditivo teste 1 L', custoRef: 15 },
  /* peça sem nenhum preço: continua "sem valor" */
  i_sem: { ...base0, id: 'i_sem', codigo: 'PEC-902', nome: 'Peça sem preço teste' },
  /* peça cujo custo de referência hoje é R$ 15, mas a requisição foi gravada a R$ 10: o gravado não muda */
  i_cong: { ...base0, id: 'i_cong', codigo: 'PEC-903', nome: 'Peça com custo gravado teste', custoRef: 15 },
  aj1: { id: 'aj1', jbt: 'ajuste', itemId: 'i_adit', tipo: 'entrada', qtd: 14, data: hoje, motivo: 'Saldo inicial de teste', criadoEm: '2026-11-01T09:00:00.000Z' },
  aj2: { id: 'aj2', jbt: 'ajuste', itemId: 'i_sem', tipo: 'entrada', qtd: 10, data: hoje, motivo: 'Saldo inicial de teste', criadoEm: '2026-11-01T09:00:00.000Z' },
  aj3: { id: 'aj3', jbt: 'ajuste', itemId: 'i_cong', tipo: 'entrada', qtd: 10, data: hoje, motivo: 'Saldo inicial de teste', criadoEm: '2026-11-01T09:00:00.000Z' },
  r_adit: { id: 'r_adit', jbt: 'saida', numero: 5, data: hoje, setor: 'Administrativo', solicitante: 'Pessoa Fictícia', finalidade: 'teste', criadoEm: hoje + 'T11:50:00.000Z', criadoPor: 'u_DONO',
    itens: [{ itemId: 'i_adit', qtd: 4, custoUnit: 0, custoTotal: 0 }] },
  r_cong: { id: 'r_cong', jbt: 'saida', numero: 6, data: hoje, setor: 'Administrativo', solicitante: 'Pessoa Fictícia', finalidade: 'teste', criadoEm: hoje + 'T11:51:00.000Z', criadoPor: 'u_DONO',
    itens: [{ itemId: 'i_cong', qtd: 3, custoUnit: 10, custoTotal: 30 }] },
  r_sem: { id: 'r_sem', jbt: 'saida', numero: 7, data: hoje, setor: 'Administrativo', solicitante: 'Pessoa Fictícia', finalidade: 'teste', criadoEm: hoje + 'T11:52:00.000Z', criadoPor: 'u_DONO',
    itens: [{ itemId: 'i_sem', qtd: 2, custoUnit: 0, custoTotal: 0 }] },
};
const hashTxt = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const grupos = {};
Object.values(reg).forEach((r) => { const k = mes + '-s' + (hashTxt(r.id) % 6); (grupos[k] = grupos[k] || { chave: k, items: {} }).items[r.id] = r; });
const docs = [['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }]];
Object.entries(grupos).forEach(([k, d]) => docs.push(['alm', k, d]));

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.almSaidas.length === 3, null, { timeout: 30000 });
  const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); await page.waitForTimeout(350); };
  const texto = () => page.evaluate(() => (document.querySelector('#svCorpo') || document.body).innerText);
  const sai = (n) => page.evaluate((n) => JSON.parse(JSON.stringify(DATA.almSaidas.find((s) => +s.numero === n))), n);

  console.log('1. O valor sai pelo custo atual quando a requisição foi gravada sem valor');
  const v = await page.evaluate(() => { const f = (n) => ALMOX_V52.valorSaida(DATA.almSaidas.find((s) => +s.numero === n)); const c = (n) => JB_CUSTO_SAIDA(DATA.almSaidas.find((s) => +s.numero === n).itens[0]);
    return { adit: f(5), cong: f(6), sem: f(7), cAdit: c(5), cCong: c(6), cSem: c(7) }; });
  ok(v.adit === 60, `aditivo: 4 × R$ 15 = R$ 60 (deu ${v.adit})`);
  ok(v.cAdit.auto === true && v.cAdit.u === 15, 'a linha do aditivo avisa que o valor veio do custo atual');
  ok(v.cong === 30 && v.cCong.auto === false, 'custo que já estava gravado (R$ 10 × 3 = R$ 30) não muda, mesmo com o custo atual em R$ 15');
  ok(v.sem === 0 && v.cSem.auto === false, 'produto sem nenhum preço continua em R$ 0,00 (sem valor)');

  console.log('2. A tela da requisição mostra o valor, não só a quantidade');
  const a5 = await sai(5);
  await ir('#/almSaida/' + a5.id, '.vv-grade');
  const t2 = await texto();
  ok(/R\$\s*60,00/.test(t2), 'detalhe: valor R$ 60,00 aparece');
  ok(/R\$\s*15,00/.test(t2), 'detalhe: custo unitário R$ 15,00 aparece');
  ok(/pelo custo atual do produto/.test(t2), 'detalhe: avisa que o valor é pelo custo atual');
  const a6 = await sai(6);
  await ir('#/almSaida/' + a6.id, '.vv-grade');
  const t2b = await texto();
  ok(/R\$\s*30,00/.test(t2b) && !/pelo custo atual do produto/.test(t2b), 'detalhe da outra requisição: R$ 30,00 gravado, sem o aviso');

  console.log('3. Lista, semana e documento para assinar');
  await ir('#/almSaidas');
  const t3 = await page.evaluate(() => document.body.innerText);
  ok(/R\$\s*60,00/.test(t3), 'lista de requisições: R$ 60,00');
  await ir('#/almReqSemana/' + hoje, '.apr-rs-g');
  const t3b = await texto();
  ok(/R\$\s*60,00/.test(t3b) && /sem valor/.test(t3b), 'semana: R$ 60,00 do aditivo e "sem valor" só na peça sem preço');
  const tot = await page.evaluate(() => { const s = ALM_V146.saidasSemana(ALM_V146.segDe(hoje())); return Math.round(s.reduce((a, x) => a + x.valor, 0) * 100) / 100; });
  ok(tot === 90, `total da semana: 60 + 30 + 0 = R$ 90 (deu ${tot})`);
  const doc = await page.evaluate(() => JSON.stringify(ALMOX_V52.docSaida(DATA.almSaidas.find((s) => +s.numero === 5))));
  ok(/R\$\s*60,00/.test(doc) && /R\$\s*15,00/.test(doc), 'requisição para assinar: custo R$ 15,00 e valor R$ 60,00');

  console.log('4. Editar e salvar de novo grava o valor de vez');
  await ir('#/almSaida/' + a5.id + '/editar', '#sOk');
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector('#sOk').click());
  await page.waitForSelector('.veu .modal [data-r="1"]', { timeout: 6000 });
  await page.evaluate(() => { const bs = [...document.querySelectorAll('.veu .modal [data-r="1"]')]; bs[bs.length - 1].click(); });
  await page.waitForFunction(() => { const s = DATA.almSaidas.find((x) => +x.numero === 5); return s && s.itens[0].custoTotal === 60; }, null, { timeout: 10000 });
  const g5 = await sai(5);
  ok(g5.itens[0].custoUnit === 15 && g5.itens[0].custoTotal === 60, 'gravou custo unitário R$ 15 e total R$ 60 na linha');
  await page.waitForTimeout(500);
  const t4 = await texto();
  ok(/R\$\s*60,00/.test(t4) && !/pelo custo atual do produto/.test(t4), 'depois de salvar: R$ 60,00 já é o valor gravado (sem aviso)');

  console.log('5. Uma requisição nova já grava o valor');
  const nova = await page.evaluate(async () => {
    const d = { id: null, numero: null, data: hoje(), setor: 'Administrativo', maquinaId: '', finalidade: 'teste novo', solicitante: 'Pessoa Fictícia', autorizado: '', entregador: 'Paulo', obs: '', itens: [{ itemId: 'i_adit', qtd: 2 }] };
    const n0 = DATA.almSaidas.length; ALMOX_V52.setRS(d); JBNAV.ir('#/almSaida/nova');
    for (let k = 0; k < 100 && !document.querySelector('#sOk'); k++) await new Promise((r) => setTimeout(r, 50));
    const txtForm = document.body.innerText;
    document.querySelector('#sOk').click();
    for (let k = 0; k < 100 && !document.querySelector('.veu .modal [data-r="1"]'); k++) await new Promise((r) => setTimeout(r, 50));
    const bs = [...document.querySelectorAll('.veu .modal [data-r="1"]')]; bs[bs.length - 1].click();
    for (let k = 0; k < 160 && DATA.almSaidas.length === n0; k++) await new Promise((r) => setTimeout(r, 50));
    const s = DATA.almSaidas.slice().sort((a, b) => (+b.numero || 0) - (+a.numero || 0))[0];
    return { txtForm, linha: s && s.itens[0] };
  });
  ok(/R\$\s*30,00/.test(nova.txtForm), 'no formulário, 2 × R$ 15 mostra R$ 30,00');
  ok(nova.linha && nova.linha.custoUnit === 15 && nova.linha.custoTotal === 30, 'a requisição nova grava custo R$ 15 e total R$ 30');

  ok(erros.length === 0, 'nenhum erro de JavaScript na página' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
} catch (e) { console.error(e); falhas++; }
finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
