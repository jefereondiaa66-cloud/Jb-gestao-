#!/usr/bin/env node
// Teste de ponta a ponta da V381 (notas fiscais do Setor de Combustível): botão no início do setor, no menu, na Central e no + do celular; guardar
// com foto ou arquivo (um ou vários), pesquisa, período, ver, corrigir e excluir; ligação com a compra; o que já estava anexado aparece uma vez só.
// Programa REAL (saida/claude.html), banco simulado. Dados só de teste (fictícios), em memória. Pedido do Jefferson (30/12/2026). Computador (1300) e celular (390).
// Uso: node scripts/construir.mjs && node scripts/testar-notas-combustivel-v381.mjs [--fotos=pasta]
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = (process.argv.find((a) => a.startsWith('--fotos=')) || '').slice(8); if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const p2 = (n) => String(n).padStart(2, '0');
const dia = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const H = dia(0);

/* ---------- dados de teste (tudo inventado) ---------- */
const comp = {}, cons = {};
const cp = (id, n, data, nome, total, fiscal, x = {}) => { comp[id] = { id, tipoOp: 'compra', setor: 'combustivel', numero: n, data, hora: '08:00', vencimento: data, status: 'Concluída', fornecedorId: 'f1', fornecedor: { nome }, itens: [{ produtoId: 's10', nome: 'Diesel S10', unidade: 'L', qtd: total / 7, preco: 7, total, baixaEstoque: true }], subtotal: total, total, forma: 'PIX', condicao: 'A prazo', pagamentos: [], fiscal, criadoEm: data + 'T11:00:00.000Z', criadoPor: 'u_DONO', ...x }; };
cp('c1', 1, dia(3), 'Posto Exemplo', 7000, { status: 'Recebida', numero: '4455' });
cp('c2', 2, dia(40), 'Posto Modelo', 14000, { status: 'Recebida', numero: '900', pdf: { id: 'pdfdacompra01', nome: 'nota900.pdf', tipo: 'application/pdf' } });
cp('c3', 3, dia(2), 'Posto Exemplo', 700, { status: 'Pendente' }, { status: 'Cancelada', cancelamento: { em: dia(2) + 'T12:00:00Z', por: 'u_DONO', motivo: 'teste', itens: [] } });
const DOCS = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', cnpj: '11.222.333/0001-81', cidade: 'Cidade Exemplo/MA' } }],
  ['produtos', 's10', { id: 's10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  ['fornecedores', 'f1', { id: 'f1', setor: 'combustivel', nome: 'Posto Exemplo', situacao: 'Ativo' }], ['fornecedores', 'f2', { id: 'f2', setor: 'combustivel', nome: 'Posto Modelo', situacao: 'Ativo' }],
  ['locais', 'm1', { id: 'm1', setor: 'combustivel', nome: 'Máquina Teste', tipo: 'Máquina', situacao: 'Ativo' }],
  ['clCtrl', 'al1', { id: 'al1', tipo: 'abLenha', numero: 1, data: dia(5), postoId: 'f2', postoNome: 'Posto Modelo', motoristaId: 'x', motoristaNome: 'Motorista Um', valor: 350, produtoId: 's10', combNome: 'Diesel S10', descFornId: 'nao', pagamentos: [], anexo: { id: 'fotodalenha01', nome: 'cupom.jpg', tipo: 'image/jpeg' }, criadoEm: dia(5) + 'T12:00:00.000Z', criadoPor: 'u_DONO' }],
];
Object.values(comp).forEach((c) => { const m = c.data.slice(0, 7) + '-s0'; let d = DOCS.find((x) => x[0] === 'compras' && x[1] === m); if (!d) DOCS.push(d = ['compras', m, { chave: m, items: {} }]); d[2].items[c.id] = c; });
[1, 2, 3].forEach((n) => { cons['a' + n] = { id: 'a' + n, setor: 'combustivel', produtoId: 's10', localId: 'm1', data: H, hora: '0' + n + ':00', quantidade: 50, unidade: 'L', custoTotal: 350, custoUnit: 7, origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', criadoEm: H + 'T03:05:00.000Z', criadoPor: 'u_DONO' }; });
DOCS.push(['consumos', H.slice(0, 7) + '-s0', { chave: H.slice(0, 7) + '-s0', items: cons }]);

const http = createServer((req, res) => {
  const p = join(RAIZ, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch(existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {});
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

/* uma "foto" de nota desenhada na hora, grande como a do celular */
const fabrica = await (await browser.newContext()).newPage();
const fotoNota = async (n, w = 3000, h = 4000) => Buffer.from(await fabrica.evaluate(([n, w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#efe9dc'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w * .08, h * .06, w * .84, h * .88); g.fillStyle = '#222'; g.font = `700 ${w / 16}px sans-serif`; g.fillText('POSTO EXEMPLO', w * .14, h * .15); g.font = `${w / 26}px sans-serif`; ['Documento de teste', 'Nota nº ' + n, 'Diesel S10   1.000 L', 'Preço por litro   7,00', 'TOTAL   7.000,00'].forEach((t, i) => g.fillText(t, w * .14, h * (.24 + i * .07))); for (let i = 0; i < 26; i++) g.fillRect(w * (.14 + i * .027), h * .7, w * (i % 3 ? .006 : .014), h * .1); return c.toDataURL('image/jpeg', .95).split(',')[1]; }, [n, w, h]), 'base64');
const JPG = await fotoNota('4455'), JPG2 = await fotoNota('verso', 1200, 1600), PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

async function abrir(cel) {
  const ctx = await browser.newContext(cel ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1300, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  page.blobs = new Map();
  await page.exposeFunction('__guardaBlob', (id, b64, tipo) => { page.blobs.set(id, { b: Buffer.from(b64, 'base64'), tipo }); });
  await page.route('**/_blob/**', (r) => { const x = page.blobs.get(r.request().url().split('/_blob/')[1]); return x ? r.fulfill({ status: 200, contentType: x.tipo, body: x.b }) : r.fulfill({ status: 404, body: '' }); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: 'Dono' }])) };
    window.__up = []; window.__cai = 0;
    const assets = { upload: async (f, o) => { if (window.__cai > 0) { window.__cai--; const e = new Error('rede'); e.code = 'unavailable'; throw e; } await new Promise((r) => setTimeout(r, 60)); const b = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); const id = 'arquivo' + String(window.__up.length + 1).padStart(6, '0'), tipo = (o && o.type) || f.type; window.__up.push({ id, nome: f.name, tipo, tam: f.size }); await window.__guardaBlob(id, btoa(s), tipo); return { id, url: '/_blob/' + id, sizeBytes: f.size, contentType: tipo }; }, list: async () => ({ assets: [], usage: {} }), delete: async () => {} };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'assets' ? assets : null) };
  }, { codigo: servidorFalso, docs: DOCS });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true && DATA.consumos.length > 2, null, { timeout: 40000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('vis-vc'), null, { timeout: 15000 });
  await page.evaluate(() => marcarSetor('combustivel'));
  return page;
}
/* tudo o que não é nota: não pode mudar em nenhum momento */
const resto = (page) => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (k.startsWith('log/') || k.startsWith('uso/') || k.startsWith('diagnostico/') || (d.dados && d.dados.tipo === 'cbNota')) return; o[k] = JSON.stringify(d.dados); }); return JSON.stringify(o); });
try {
  for (const cel of [false, true]) {
    console.log(cel ? '\nCELULAR (390)' : '\nCOMPUTADOR (1300)');
    const page = await abrir(cel), nome = cel ? 'cel' : 'pc'; let nf = 0;
    const esp = (ms = 500) => page.waitForTimeout(ms);
    const ir = async (r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await esp(1100); };
    const foto = async (n) => { if (!FOTOS) return; await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; }); await page.screenshot({ path: join(FOTOS, `${nome}-${++nf}-${n}.png`) }); };
    const banco = () => page.evaluate(() => [...window.__srv.estado.docs.values()].map((d) => d.dados).filter((d) => d && d.tipo === 'cbNota'));
    const janela = () => page.evaluate(() => !!document.querySelector('.nf-j [data-nfok]'));
    const cartoes = () => page.$$eval('#conteudo .nf-c', (x) => x.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    const cabe = () => page.evaluate(() => { const j = document.querySelector('.nf-j'), r = j.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + .5 && r.top >= 0 && r.bottom <= innerHeight + .5 && j.scrollWidth <= j.clientWidth + 1 && [...j.querySelectorAll('.acoes .btn')].every((b) => { const x = b.getBoundingClientRect(); return x.top >= 0 && x.bottom <= innerHeight; }); });
    const arq = async (fs, qual = 'input[data-nfa]:not([capture])') => { await page.setInputFiles('.nf-j ' + qual, fs); await esp(300); };
    const r0 = await resto(page);

    await ir('setor-combustivel');
    ok(await page.locator('.nf-ini').count() === 1 && await page.locator('.nf-ini').isVisible(), 'botão "Notas fiscais" no início do Setor de Combustível'); await foto('inicio');
    ok(await page.evaluate(() => [...document.querySelectorAll('a[href="#/cbNota"]')].length >= 2), 'também no menu do setor');
    await page.locator('.nf-ini').click(); await esp(1100);
    ok((await page.evaluate(() => location.hash)) === '#/cbNota', 'abre a tela Notas fiscais');
    let C = await cartoes(); ok(C.length === 2 && C.some((x) => /Compra nº 000002/.test(x) && /Nota 900/.test(x)) && C.some((x) => /Abastecimento de lenha/.test(x)), 'o que já estava anexado em compra e em abastecimento de lenha aparece, uma vez cada'); await foto('lista-antes');

    /* sem arquivo não guarda; sair pergunta antes de perder */
    await page.click('[data-nf-nova]'); await esp(); ok(await janela() && await cabe(), 'a janela de guardar abre e cabe na tela'); await foto('janela');
    ok((await page.locator('.nf-j input[capture]').count()) === (cel ? 1 : 0), cel ? 'no celular tem Tirar foto (abre a câmera) e Escolher arquivo' : 'no computador, Escolher arquivo');
    await page.click('[data-nfok]'); await esp(300); ok(await janela() && !(await banco()).length, 'sem foto nem arquivo não guarda');
    await arq([{ name: 'planilha.xlsx', mimeType: 'application/octet-stream', buffer: PDF }]); ok((await page.locator('.nf-a').count()) === 0, 'arquivo que não é nota (planilha) não entra');
    await arq([{ name: 'foto1.jpg', mimeType: 'image/jpeg', buffer: JPG }], cel ? 'input[capture]' : undefined);
    ok((await page.locator('.nf-a').count()) === 1 && await page.evaluate(() => { const i = document.querySelector('.nf-a img'); return !!i && i.complete && i.naturalWidth > 0; }), 'a miniatura da foto aparece na hora');
    await page.click('.nf-j [data-r="0"]'); await esp(400); ok(await page.evaluate(() => /Sair sem guardar/.test(document.body.innerText)), 'Voltar com a foto tirada pergunta antes');
    await page.evaluate(() => { const v = [...document.querySelectorAll('.veu')].pop(); [...v.querySelectorAll('button')].find((b) => !/Sair/.test(b.textContent)).click(); }); await esp(400); ok(await janela() && (await page.locator('.nf-a').count()) === 1, 'e continua com a foto se a pessoa ficar');
    await page.evaluate(() => { const v = document.querySelector('.nf-j').parentElement; v.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await esp(300); ok(await janela(), 'tocar fora da janela não perde a foto');

    /* foto + verso + compra: completa os campos, reduz a foto, guarda uma vez só mesmo com dois toques */
    await arq([{ name: 'verso.jpg', mimeType: 'image/jpeg', buffer: JPG2 }]);
    await page.selectOption('#nfC', 'c1'); await esp(200);
    ok(await page.evaluate(() => nfF.value === 'Posto Exemplo' && nfN.value === '4455' && nfV.value === '7.000,00'), 'escolheu a compra: posto, número e valor vêm sozinhos');
    ok(await page.evaluate(() => ![...document.querySelectorAll('#nfC option')].some((o) => o.value === 'c3')), 'compra cancelada não aparece na escolha'); await foto('preenchida');
    await page.evaluate(() => { window.__cai = 1; }); await page.click('[data-nfok]'); await esp(1500);
    ok(await janela() && !(await banco()).length && /Guardar nota/.test(await page.innerText('[data-nfok]')), 'internet caiu no envio: nada fica pela metade e a janela continua aberta');
    await page.evaluate(() => { const b = document.querySelector('[data-nfok]'); b.click(); b.click(); }); await page.waitForFunction(() => !document.querySelector('.nf-j'), null, { timeout: 15000 }); await esp(900);
    let B = await banco(); ok(B.length === 1 && B[0].arquivos.length === 2 && B[0].compraId === 'c1' && B[0].numero === '4455' && B[0].valor === 7000 && B[0].fornecedorId === 'f1' && B[0].criadoPor === 'u_DONO', 'dois toques guardam uma nota só, com os dois arquivos e a compra');
    ok(!Object.keys(B[0]).some((k) => /^(url|file)$/.test(k)) && !B[0].arquivos.some((a) => 'file' in a || 'url' in a), 'no banco vai só o código do arquivo');
    ok((await page.evaluate(() => window.__up[0])).tam < JPG.length && (await page.evaluate(() => window.__up.length)) === 2, `a foto grande sobe menor (${Math.round(JPG.length / 1024)} KB virou ${Math.round((await page.evaluate(() => window.__up[0].tam)) / 1024)} KB)`);
    C = await cartoes(); ok(C.length === 3 && /Posto Exemplo/.test(C[0]) && /Nota 4455/.test(C[0]) && /Compra nº 000001/.test(C[0]) && /7\.000,00/.test(C[0]), 'aparece na lista com posto, número, compra e valor');
    await esp(500); ok(await page.evaluate(() => { const i = document.querySelector('.nf-c img'); return !!i && i.naturalWidth > 0; }), 'com a miniatura da foto guardada'); await foto('lista');

    /* PDF e XML, nota repetida */
    await page.click('[data-nf-nova]'); await esp(); await arq([{ name: 'nota.pdf', mimeType: 'application/pdf', buffer: PDF }, { name: 'nota.xml', mimeType: 'text/xml', buffer: Buffer.from('<nfe/>') }]);
    await page.fill('#nfF', 'Posto Modelo'); await page.fill('#nfN', '77'); await page.fill('#nfV', '1.234,56'); await page.fill('#nfO', 'Arla do mês'); await page.click('[data-nfok]'); await esp(1600);
    B = await banco(); const pdf = B.find((x) => x.numero === '77'); ok(!!pdf && pdf.valor === 1234.56 && !pdf.compraId && pdf.arquivos.map((a) => a.tipo).join() === 'application/pdf,application/xml', 'PDF e XML juntos, sem compra, valor certo');
    await page.click('[data-nf-nova]'); await esp(); await arq([{ name: 'nota.pdf', mimeType: 'application/pdf', buffer: PDF }]); await page.fill('#nfF', 'Posto Modelo'); await page.fill('#nfN', '77'); await page.click('[data-nfok]'); await esp(500);
    ok(await page.evaluate(() => /já está guardada/.test(document.body.innerText)) && (await banco()).length === 2, 'número repetido do mesmo posto avisa antes');
    await page.evaluate(() => { const v = [...document.querySelectorAll('.veu')].pop(); [...v.querySelectorAll('button')].find((b) => !/Guardar/.test(b.textContent)).click(); }); await esp(300);
    await page.click('.nf-j [data-r="0"]'); await esp(300); await page.evaluate(() => { const v = [...document.querySelectorAll('.veu')].pop(); [...v.querySelectorAll('button')].find((b) => /Sair sem guardar/.test(b.textContent)).click(); }); await esp(400); ok(!(await janela()) && (await banco()).length === 2, 'e dá para desistir');

    /* pesquisa e período */
    const busca = async (t) => { await page.evaluate((t) => { const i = document.querySelector('[data-nff="q"]'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, t); await esp(450); return cartoes(); };
    ok((await busca('modelo 77')).length === 1 && (await busca('000001')).length === 1 && (await busca('arla')).length === 1 && (await busca('nada disso')).length === 0, 'pesquisa por posto, número, compra e observação');
    await page.click('[data-nfl]'); await esp(700); ok((await cartoes()).length === 4, 'Limpar filtros mostra tudo de novo');
    await page.evaluate((d) => { const i = document.querySelector('[data-nff="de"]'); i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); }, dia(10)); await esp(400); ok((await cartoes()).length === 3, 'período tira a nota antiga');
    await page.evaluate(() => { const i = document.querySelector('[data-nff="de"]'); i.value = ''; i.dispatchEvent(new Event('change', { bubbles: true })); }); await esp(300);

    /* ver, corrigir, excluir */
    await page.locator('#conteudo .nf-c', { hasText: 'Nota 4455' }).click(); await esp(900);
    ok(await page.evaluate(() => document.querySelectorAll('.nf-v img').length === 2 && [...document.querySelectorAll('.nf-v img')].every((i) => i.naturalWidth > 0)) && await cabe(), 'tocar na nota mostra as fotos grandes'); await foto('ver');
    await page.click('[data-nfc]'); await esp(500); ok(await page.evaluate(() => nfN.value === '4455' && nfC.value === 'c1') && (await page.locator('.nf-a').count()) === 2, 'Corrigir abre com tudo preenchido');
    await page.fill('#nfN', '4456'); await page.click('[data-nfx="1"]'); await page.click('[data-nfok]'); await esp(1300);
    B = await banco(); ok(B.length === 2 && B.some((x) => x.numero === '4456' && x.arquivos.length === 1 && x.criadoEm), 'corrigiu a mesma nota, sem criar outra');
    await ir('compra/c1'); await page.evaluate(() => { document.querySelectorAll('.cpv-veu').forEach((x) => window.JB_COMP1 && JB_COMP1.fechar(false)); }); await esp(900);
    ok((await page.locator('.nf-cp .nf-c').count()) === 1 && await page.locator('[data-nfcp]').count() === 1, 'a nota aparece na tela da compra, com o botão de guardar outra'); await page.locator('.nf-cp').scrollIntoViewIfNeeded(); await foto('compra');
    await page.click('[data-nfcp]'); await esp(500); ok(await page.evaluate(() => nfC.value === 'c1' && nfF.value === 'Posto Exemplo'), 'e já vem com a compra escolhida'); await page.click('.nf-j [data-r="0"]'); await esp(400); ok(!(await janela()), 'sem nada digitado, Voltar fecha direto');
    await ir('cbNota'); await page.locator('#conteudo .nf-c', { hasText: 'Nota 900' }).click(); await esp(500);
    ok(await page.evaluate(() => !document.querySelector('[data-nfe]') && !document.querySelector('[data-nfc]') && document.querySelector('[data-nfir]').getAttribute('href') === '#/compra/c2'), 'a que veio da compra só se vê: o ajuste é na compra'); await page.click('.nf-j [data-r="0"]'); await esp(300);
    await page.locator('#conteudo .nf-c', { hasText: 'Nota 77' }).click(); await esp(400); await page.click('[data-nfe]'); await esp(400); await page.evaluate(() => { const v = [...document.querySelectorAll('.veu')].pop(); [...v.querySelectorAll('button')].find((b) => /^Excluir$/.test(b.textContent.trim())).click(); }); await esp(1000);
    B = await banco(); ok(B.length === 2 && B.find((x) => x.numero === '77').cancelado.por === 'u_DONO' && (await cartoes()).length === 3, 'excluir tira da lista e guarda quem excluiu (nada é apagado do banco)');
    ok(await page.evaluate(() => DATA.log.filter((l) => l.modulo === 'cbNota').length >= 4), 'guardar, corrigir e excluir ficam no histórico');

    /* endereço direto, + do celular, Central, Voltar */
    await ir('setor-combustivel'); await ir('cbNota/novo'); await esp(500); ok(await janela() && (await page.evaluate(() => location.hash)) === '#/cbNota', 'o atalho abre direto a janela de guardar');
    await page.evaluate(() => JBNAV.voltar()); await esp(500); ok(!(await janela()) && (await page.evaluate(() => location.hash)) === '#/cbNota', 'Voltar fecha a janela primeiro'); await page.evaluate(() => JBNAV.voltar()); await esp(900); ok((await page.evaluate(() => location.hash)) === '#/setor-combustivel', 'e depois volta ao início do setor');
    if (cel) { await page.click('#c2mob [data-jbq]'); await esp(500); ok(await page.evaluate(() => [...document.querySelectorAll('#jbqLanc .jbq-o')].some((x) => /Guardar nota fiscal/.test(x.textContent))), 'está no + do celular'); await foto('mais'); await page.locator('#jbqLanc .jbq-o', { hasText: 'Guardar nota fiscal' }).click(); await esp(1500); ok(await janela(), 'e abre a janela'); await page.click('.nf-j [data-r="0"]'); await esp(300); }
    await ir('clLanc'); ok(await page.evaluate(() => /Guardar nota fiscal/.test(document.querySelector('#conteudo').innerText)), 'está na Central de lançamentos');
    /* quem não tem envio de arquivos (consulta) não abre a janela */
    await ir('cbNota'); await page.evaluate(() => { APP.assets = null; }); await page.click('[data-nf-nova]'); await esp(400); ok(!(await janela()), 'sem permissão de enviar arquivo, avisa e não abre');
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nada passa da largura da tela');
    ok((await resto(page)) === r0, 'compras, estoque, Financeiro e o resto do banco ficaram iguais');
    ok(!page.erros.length, 'sem erro no programa' + (page.erros.length ? ': ' + page.erros.slice(0, 3).join(' | ') : ''));
    await page.context().close();
  }
} catch (e) { falhas++; console.error(e); } finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
