#!/usr/bin/env node
// V380 (30/12/2026): Fluxo de caixa com várias linhas de uma vez, como no Excel — entrada e saída em colunas, banco e data que descem para as
// linhas de baixo, Enter, colar da planilha, rascunho neste aparelho, linha incompleta, linha repetida e salvar tudo junto. Programa REAL
// (saida/claude.html) e banco central simulado: nomes e valores inventados. Uso: node scripts/construir.mjs && node scripts/testar-caixa-linhas-v380.mjs
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const cod = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const http = createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(readFileSync(join(RAIZ, 'saida/claude.html'))); });
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${http.address().port}`;
const h = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return Math.abs(x); };
const FIN = {}; [['s1', 'CORA', 1000], ['s2', 'PICPAY', 500]].forEach(([id, banco, valor], i) => { const k = '2026-12-s' + (h(id) % 8); (FIN[k] = FIN[k] || { chave: k, items: {} }).items[id] = { id, tipo: 'regcx', data: '2026-12-14', ordem: i + 1, mov: 'E', saldo: true, soEstes: true, valor, descricao: 'SALDO', banco, obs: '', criadoEm: '2026-12-14T11:00:00.000Z', criadoPor: 'u_D' }; });
const ini = ({ codigo, FIN, papel }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')'); const srv = criar({ admins: papel ? [] : ['u_D'] });
  srv.estado.gravarDireto('acesso', 'u_D', { id: 'u_D', nome: 'Pessoa de Teste', papel: papel || 'admin', ativo: true }); srv.estado.gravarDireto('config', 'aparencia', { id: 'aparencia', vidroTodos: true });
  Object.entries(FIN).forEach(([k, d]) => srv.estado.gravarDireto('fin', k, d)); window.__srv = srv;
  const vz = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const us = { me: async () => ({ id: 'u_D', name: 'Pessoa de Teste', avatarUrl: '', isOwner: !papel, canEdit: true }), id: async () => 'u_D', isOwner: () => !papel, canEdit: () => true, profiles: async (i) => Object.fromEntries(i.map((x) => [x, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vz : n === 'user' ? us : n === 'mcp' ? srv.mcp : null) };
};
let falhas = 0, feitas = 0; const ok = (c, m, d) => { feitas++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (d !== undefined) console.log('      detalhe: ' + JSON.stringify(d).slice(0, 900)); } };
const nav = await chromium.launch(); const erros = [];
try {
  for (const [nome, vp] of [['computador', { viewport: { width: 1360, height: 800 } }], ['computador pequeno', { viewport: { width: 1024, height: 640 } }], ['celular', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }]]) {
    console.log(nome); const ctx = await nav.newContext({ ...vp, locale: 'pt-BR', timezoneId: 'America/Fortaleza' }); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', (e) => erros.push(String(e && e.message))); await p.clock.install({ time: new Date('2026-12-14T15:00:00Z') }); await p.clock.resume(); await p.addInitScript(ini, { codigo: cod, FIN });
    const abrir = async () => { await p.goto(url); await p.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado, null, { timeout: 60000 }); await p.waitForTimeout(700); await p.evaluate(() => JBNAV.ir('#/ffluxo')); await p.waitForTimeout(1000); await p.click('#rxNovo'); await p.waitForSelector('.rcl'); await p.waitForTimeout(250); };
    const V = () => p.evaluate(() => [...document.querySelectorAll('.rcl-t tbody tr')].map((r) => [...r.querySelectorAll('[data-lk]')].map((x) => x.value).join('|'))); const cheias = async () => (await V()).filter((x) => !/^\|\|\|/.test(x));
    const onde = () => p.evaluate(() => { const a = document.activeElement, r = a.closest('tr'); return (r ? r.dataset.ln : '-') + ':' + (a.dataset.lk || ''); }); const avisos = () => p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' / '));
    const rx = () => p.evaluate(() => DATA.fin.filter((x) => x.tipo === 'regcx' && !x.saldo).sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem).map((x) => [x.data.slice(8), x.ordem, x.mov, x.valor, x.descricao, x.banco, x.obs].join('|')));
    const c = (i, k) => `tr[data-ln="${i}"] [data-lk="${k}"]`;
    await abrir(); const m = await p.evaluate(() => { const j = document.querySelector('.rcl').getBoundingClientRect(), cx = document.querySelector('.rcl-cx'); const b = document.querySelector('[data-lsalva]').getBoundingClientRect(); return { n: document.querySelectorAll('.rcl-t tbody tr').length, dentro: j.left >= 0 && j.right <= innerWidth && j.top >= 0 && j.bottom <= innerHeight + 1, lado: cx.scrollWidth <= cx.clientWidth + 1, bt: b.bottom <= innerHeight && b.height >= 36, off: document.querySelector('[data-lsalva]').disabled }; });
    ok(m.n >= 3 && m.dentro && m.lado && m.bt && m.off, 'abre a folha com linhas em branco, dentro da tela e com o botão Salvar à vista', m);
    await p.click(c(0, 'ds')); await p.keyboard.type('CLIENTE EXEMPLO'); await p.keyboard.press('Enter'); const a1 = await onde(); await p.keyboard.type('200,00'); await p.keyboard.press('Enter'); const a2 = await onde(); await p.keyboard.type('DESPESA EXEMPLO'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); const a3 = await onde(); await p.keyboard.type('50,00');
    ok(a1 === '0:e' && a2 === '1:ds' && a3 === '1:s', 'Enter: descrição, entrada (ou saída) e já a linha de baixo', [a1, a2, a3]);
    const cor = await p.evaluate(() => ['ent', 'sai'].map((k) => { const d = document.querySelector('.rcl-t tr.' + k + ' td.d'); return d && getComputedStyle(d).backgroundColor + getComputedStyle(d.querySelector('input')).color; })); ok(cor[0] === 'rgb(230, 237, 248)rgb(47, 85, 151)' && cor[1] === 'rgb(252, 235, 236)rgb(200, 20, 31)', 'linha azul na entrada e vermelha na saída', cor);
    const so = () => p.evaluate(() => document.querySelector('.rcl-so').textContent.replace(/\u00a0/g, ' ')); ok(/R\$ 200,00.*R\$ 50,00.*R\$ 1\.650,00/.test(await so()) && /Salvar 2 lançamentos/.test(await p.textContent('[data-lsalva]')), 'totais e restante enquanto digita', await so());
    await p.fill(c(1, 'e'), '70,00'); ok((await p.inputValue(c(1, 's'))) === '', 'valor em Entrada limpa a Saída da mesma linha (nunca os dois)'); await p.fill(c(1, 's'), '50,00');
    await p.selectOption(c(1, 'b'), 'PICPAY'); await p.fill(c(1, 'd'), '2026-12-13'); await p.fill(c(1, 'ob'), 'teste'); const v2 = await V(); ok(/PICPAY\|2026-12-13/.test(v2[2]) && /CORA\|2026-12-14/.test(v2[0]), 'banco e data descem para as linhas de baixo em branco, sem mexer nas de cima', v2.slice(0, 4));
    await p.selectOption(c(2, 'b'), '+'); await p.waitForTimeout(150); ok(await p.evaluate(() => document.querySelector('tr[data-ln="2"] [data-lk="b"]').tagName === 'INPUT'), 'Outro banco: escreve o nome na própria linha'); await p.fill(c(2, 'ds'), 'TARIFA EXEMPLO'); await p.fill(c(2, 'b'), 'Banco Novo'); await p.fill(c(2, 's'), '5,00');
    if (FOTOS) await p.screenshot({ path: join(FOTOS, nome.replace(/ /g, '-') + '.png') });
    await p.click(c(3, 'ds')); await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'DESCRIÇÃO\tENTRADA\tSAÍDA\tBANCO\r\nCOLADA UM\t R$ 1.250,50 \t\tPicPay\r\nCOLADA DOIS\t\tR$ 30,00\tCORA\r\n\t\t\t\r\nTOTAL\tR$ 1.250,50\tR$ 30,00\t\r\n'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await p.waitForTimeout(300);
    let L = await cheias(); ok(L.length === 5 && /^COLADA UM\|1\.250,50\|\|PICPAY/.test(L[3]) && /^COLADA DOIS\|\|30,00\|CORA/.test(L[4]), 'colar do Excel: entra uma linha para cada, sem o título e sem o total', L);
    await p.click('[data-lvolta]'); await p.waitForTimeout(250); ok(!(await rx()).length && /ficaram guardadas/.test(await avisos()), 'fechar não salva e avisa que as linhas ficaram guardadas', await avisos()); await abrir(); ok(JSON.stringify(await cheias()) === JSON.stringify(L), 'voltam depois de recarregar o programa', await cheias());
    await p.fill(c(5, 'ds'), 'SEM VALOR'); await p.click('[data-lsalva]'); await p.waitForTimeout(300); ok((await onde()) === '5:s' && !(await rx()).length && await p.evaluate(() => /Informe o valor/.test(document.querySelector('tr[data-ln="5"]').textContent)), 'linha incompleta: mostra qual e não salva nada', [await onde(), await rx()]);
    await p.click('[data-lx="5"]'); await p.waitForTimeout(750); /* a trava de clique duplo do programa ignora o 2º clique em menos de 0,7 s */ await p.click('[data-lsalva]'); await p.waitForFunction(() => !document.querySelector('.rcl'), null, { timeout: 12000 }); await p.waitForTimeout(1500); const R = await rx();
    ok(JSON.stringify(R) === JSON.stringify(['13|1|S|50|DESPESA EXEMPLO|PICPAY|teste', '13|2|S|5|TARIFA EXEMPLO|BANCO NOVO|', '13|3|E|1250.5|COLADA UM|PICPAY|', '13|4|S|30|COLADA DOIS|CORA|', '14|3|E|200|CLIENTE EXEMPLO|CORA|']), 'salva as cinco de uma vez, cada uma no dia, na ordem e no banco dela', R);
    ok(await p.evaluate(() => localStorage.getItem('jb_rcx_lote') === null && !(DATA.fTitulos || []).length && DATA.fin.filter((x) => x.tipo === 'regcx' && !x.saldo).every((x) => x.criadoPor === 'u_D' && x.criadoEm)), 'limpa o rascunho, guarda quem lançou e não cria conta nem despesa');
    await p.click('#rxNovo'); await p.waitForSelector('.rcl'); await p.fill(c(0, 'ds'), 'cliente exemplo'); await p.selectOption(c(0, 'b'), 'CORA'); await p.click(c(0, 'e')); await p.keyboard.type('200'); await p.click('[data-lsalva]'); await p.waitForFunction(() => document.querySelectorAll('.veu').length === 2, null, { timeout: 5000 }).catch(() => {});
    ok(await p.evaluate(() => /já está lançada/.test([...document.querySelectorAll('.veu')].pop().textContent)) && (await rx()).length === 5, 'lançamento igual no mesmo dia: pergunta antes (e o Salvar vale no primeiro clique, logo depois de digitar o valor)'); await p.evaluate(() => [...document.querySelectorAll('.veu button')].filter((b) => /Cancelar/.test(b.textContent)).pop().click()); await p.waitForTimeout(300); ok(await p.evaluate(() => !!document.querySelector('.rcl')) && (await rx()).length === 5, 'cancelar volta para a folha, sem salvar');
    await p.click('[data-lsal]'); await p.waitForSelector('#rxDs'); ok(await p.evaluate(() => /Saldo do banco/.test(document.querySelector('[data-rt].on').textContent)), 'Informar saldo do banco continua na janela de sempre'); await ctx.close();
  }
  console.log('perfil só de leitura'); { const ctx = await nav.newContext({ viewport: { width: 1280, height: 860 } }); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); const p = await ctx.newPage(); await p.addInitScript(ini, { codigo: cod, FIN, papel: 'consulta' }); await p.goto(url); await p.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto && APP.carregado, null, { timeout: 60000 }); ok(await p.evaluate(() => { JB_REGCX.lote('2026-12-14'); return !document.querySelector('.rcl'); }), 'quem não lança no Financeiro não abre a folha'); await ctx.close(); }
  ok(!erros.length, 'sem erro no programa', erros);
} catch (e) { falhas++; console.error('  ✘ ' + (e && e.stack || e)); } finally { await nav.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s) em ${feitas}.` : `\nTudo certo: ${feitas} conferências.`); process.exit(falhas ? 1 : 0);
