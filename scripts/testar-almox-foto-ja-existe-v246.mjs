#!/usr/bin/env node
// Teste de ponta a ponta da V246 (10/12/2026, pedido do Jeferson) no navegador, com o banco central simulado
// (scripts/lib/servidor-falso.mjs) e só dados de exemplo:
//   A entrada do almoxarifado não pede de novo a foto que o produto já tem no estoque do Combustível (setor automotivo):
//   1. produto sem foto no cadastro do item, mas com foto na entrada do Combustível: a Entrada de compra não pede a foto,
//      mostra a miniatura e confirma; nada é gravado no setor (a foto do Combustível fica como está)
//   2. produto sem foto em lugar nenhum: continua pedindo e não confirma
//   3. a entrada pela foto da nota (conferência): "tire a foto do produto" não aparece para o produto que já tem foto no Combustível e continua aparecendo para o que não tem
//   4. só leitura: as fotos e os lançamentos do Combustível ficam exatamente como estavam
// Uso: node scripts/construir.mjs && node scripts/testar-almox-foto-ja-existe-v246.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const docs = [
  ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo 1', situacao: 'Ativo', departamento: 'Produção', setor: 'Produção' }],
  ['funcionarios', 'f2', { id: 'f2', nome: 'Cozinheira Exemplo', situacao: 'Ativo', departamento: 'Cozinha', setor: 'Cozinha' }],
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
];
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
const page = await ctx.newPage();
const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
await page.addInitScript(({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.__pedidos = [];
  const leitor = { ler: async (o) => { window.__pedidos.push(o); await new Promise((r) => setTimeout(r, 120)); return { texto: JSON.stringify(window.__resposta || {}) }; } };
  window.__arquivos = []; window.__leituras = [];
  const assets = { upload: async (f) => { const id = 'a' + window.__arquivos.length.toString().padStart(31, '0'); window.__arquivos.push({ id, nome: f.name, tam: f.size }); return { id, url: '/_blob/' + id, sizeBytes: f.size, contentType: f.type }; }, list: async () => ({ assets: [] }), delete: async () => {} };
  const sample = async (input, o) => { window.__leituras.push({ imagens: o && o.images ? o.images.length : 0 }); await new Promise((r) => setTimeout(r, 50)); return { text: '```json\n' + JSON.stringify(window.__resposta) + '\n```', truncated: false }; };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 20, mediaTypes: ['image/jpeg', 'image/png'] }, tools: {} });
  sample.json = async () => ({});
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'leitor' ? leitor : n === 'assets' ? assets : n === 'sample' ? sample : null) };
}, { codigo: servidorFalso, docs });
await page.goto(base + '/saida/claude.html');
await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
const ir = async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(400); if (sel) await page.waitForSelector(sel, { timeout: 8000 }); };
const foto = (n) => page.screenshot({ path: join(OUT, 'foto-ja-existe-v246-' + n + '.png'), fullPage: false });
const it = (nome) => page.evaluate((n) => { const i = DATA.almItens.find((x) => x.nome === n); return i ? { ...i, saldo: ALMOX_V52.estI(i.id).saldo, cm: ALMOX_V52.estI(i.id).cm, sv: ALM_V146.semValorI(i) } : null; }, nome);
/* o que foi gravado chega à tela um instante depois da gravação: espera o saldo aparecer */
const esperaSaldo = (nome, q) => page.waitForFunction(([n, q]) => { const i = DATA.almItens.find((x) => x.nome === n); return !!i && ALMOX_V52.estI(i.id).saldo === q; }, [nome, q], { timeout: 10000 }).catch(() => {});
const textoTela = () => page.evaluate(() => (document.querySelector('#svCorpo') || document.body).innerText);
/* o JB ignora um segundo clique no mesmo tipo de botão em menos de 0,7 s (proteção contra clique duplo) */
let ultOk = 0;
const okModal = async () => { const f = 800 - (Date.now() - ultOk); if (f > 0) await page.waitForTimeout(f); await page.locator('.veu [data-ok]').last().click(); ultOk = Date.now(); };
const fecharModal = async () => { const b = page.locator('.veu [data-r]'); if (await b.count()) await b.last().click(); await page.waitForTimeout(200); };
/* depois de lançar, o JB pergunta se quer imprimir o comprovante (abre logo depois de gravar) */
const fecharComprovante = async () => { await page.waitForSelector('.veu [data-fmt="c80"]', { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(150); const b = page.locator('.veu [data-r]'); while (await b.count()) { await b.last().click(); await page.waitForTimeout(250); } };
const confirmarDlg = async () => { await page.waitForSelector('.veu .btn.perigo, .veu .btn.pri', { timeout: 5000 }); await page.locator('.veu .btn.perigo, .veu .btn.pri').last().click(); };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DwnwEIGBgYGBgYGAAB/wH/1dEu9QAAAABJRU5ErkJggg==', 'base64');
const marcar = async (busca, qtd) => { await page.fill('#lpQ', busca); await page.waitForTimeout(150);
  const cb = page.locator('#lpL [data-pk]:not(:checked)').first(); const id = await cb.getAttribute('data-pk'); await cb.click();
  await page.waitForSelector(`[data-pq="${id}"]`); await page.fill(`[data-pq="${id}"]`, String(qtd)); return id; };
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const erroToast = () => page.evaluate(() => [...document.querySelectorAll('.toast, [role="alert"], .toasts *')].map((e) => e.textContent).join(' | '));
const idDe = (nome) => page.evaluate((n) => (DATA.almItens.find((x) => x.nome === n) || {}).id || '', nome);
try {
  // 0. dados de exemplo: um produto do Combustível com foto na entrada do setor (e o item ligado, sem foto no cadastro) e outro sem foto em lugar nenhum
  await page.evaluate(async () => {
    APP.assets = { upload: async (f) => ({ id: 'blob-prod-' + f.size, contentType: f.type, sizeBytes: f.size }) };
    const mk = (o) => gravarRegistro('almItens', { ...MODS.almItens.padrao(), id: novoId(), ...o }, null, true);
    const a = await mk({ nome: 'Limpa contato elétrico spray', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await mk({ nome: 'Broca de aço para concreto', categoria: 'Peças e manutenção', unidade: 'unidade' });
    await gravar('almFornecedores', { id: 'fx1', nome: 'Casa de Peças Exemplo', ativo: true, criadoEm: new Date().toISOString() }, null);
    window.__idA = a.id;
  });
  await page.waitForFunction(() => DATA.almItens.length === 2 && DATA.almFornecedores.length === 1, null, { timeout: 10000 });
  /* a foto do produto está só no setor: o produto do Combustível com a entrada que tem foto; o item do almoxarifado continua sem foto no cadastro */
  await page.evaluate(async () => {
    const ag = new Date().toISOString();
    await gravar('produtos', { id: 'pc1', nome: 'Limpa contato elétrico spray', setor: 'combustivel', unidade: 'un', controlaEstoque: 'Sim', situacao: 'Ativo', almItemId: window.__idA, criadoEm: ag }, null);
    await gravar('estoqueMov', { id: 'm1', setor: 'combustivel', tipo: 'Entrada', integrado: true, produtoId: 'pc1', quantidade: 1, delta: 1, unidade: 'un', anterior: 0, atual: 1,
      foto: { id: 'blob-do-combustivel', nome: 'produto.jpg', tipo: 'image/jpeg', tam: 1 }, data: '2026-12-08', hora: '09:00', criadoEm: ag }, null);
  });
  await page.waitForFunction(() => DATA.produtos.some((p) => p.id === 'pc1') && DATA.estoqueMov.some((m) => m.id === 'm1'), null, { timeout: 10000 });
  const idDe2 = async (nome) => idDe(nome);
  const nEnt = () => page.evaluate(() => DATA.almEntradas.length);
  const escolher = async (k, nome) => { const id = await idDe2(nome); await page.click(`[data-eesc="${k}"]`); await page.waitForSelector(`[data-esc-id="${id}"]`, { timeout: 8000 }); await page.click(`[data-esc-id="${id}"]`); await page.waitForTimeout(250); return id; };
  const preencher = async (k, qtd, preco) => { await page.fill(`[data-li="${k}"] [data-ei="qtd"]`, String(qtd)); await page.fill(`[data-li="${k}"] [data-ei="preco"]`, String(preco)); };
  const antes = await page.evaluate(() => JSON.stringify({ it: DATA.almItens.map((i) => [i.id, i.foto || null]), p: DATA.produtos.length, mv: DATA.estoqueMov.map((m) => [m.id, m.foto || null]) }));
  ok(await page.evaluate(() => { const i = DATA.almItens.find((x) => x.id === window.__idA); return !(i.foto && i.foto.id) && DATA.estoqueMov.some((m) => m.produtoId === 'pc1' && m.foto && m.foto.id === 'blob-do-combustivel'); }), 'o item não tem foto no cadastro e a foto está só na entrada do Combustível');

  // 1. Entrada de compra: o produto que já tem foto no Combustível não pede a foto de novo
  await ir('#/almEntrada/nova', '#frmE');
  await page.selectOption('#eForn', 'fx1');
  await escolher(0, 'Limpa contato elétrico spray'); await preencher(0, 3, '12');
  ok(await page.locator('[data-eprodfoto]').count() === 0 && !/obrigatória/.test(await page.innerText('#eItens')), 'o produto que já tem foto no Combustível não pede a foto de novo na Entrada de compra');
  await page.waitForTimeout(500); await foto('01-ja-tem-foto');
  await page.click('#eOk'); await confirmarDlg();
  await page.waitForFunction(() => DATA.almEntradas.length === 1, null, { timeout: 15000 });
  ok(await nEnt() === 1, 'a entrada foi confirmada sem tirar foto');
  await fecharComprovante().catch(() => {});

  // 2. produto sem foto em lugar nenhum: continua pedindo e não confirma
  await ir('#/almEntrada/nova', '#frmE');
  await page.selectOption('#eForn', 'fx1');
  await escolher(0, 'Broca de aço para concreto'); await preencher(0, 2, '8');
  ok(await page.locator('[data-eprodfoto="0"]').count() === 1 && /obrigatória/.test(await page.innerText('#eItens')), 'o produto sem foto em lugar nenhum continua pedindo a foto');
  await page.click('#eOk'); await page.waitForTimeout(600);
  ok(await nEnt() === 1 && /foto do produto/i.test(await page.innerText('#eResumo')), 'sem a foto a entrada da broca não é confirmada');
  await page.waitForTimeout(500); await foto('02-sem-foto');

  // 3. entrada pela foto da nota (conferência): "tire a foto do produto" só para quem não tem foto em lugar nenhum
  const NOTA = {
    tipoDocumento: 'nota_fiscal',
    fornecedor: { nome: 'Casa de Peças Exemplo', cnpjCpf: null, endereco: null, cidade: null, uf: null, telefone: null },
    documento: { numero: '000777', serie: '1', chaveAcesso: null, dataEmissao: '2026-12-09' },
    itens: [
      { codigo: 'A1', descricao: 'Limpa contato elétrico spray', quantidade: 2, unidade: 'UN', valorUnitario: 12, valorTotal: 24, confianca: 'alta', categoriaItem: 'Peças e manutenção', unidadeSistema: 'unidade' },
      { codigo: 'B2', descricao: 'Broca de aço para concreto', quantidade: 1, unidade: 'UN', valorUnitario: 8, valorTotal: 8, confianca: 'alta', categoriaItem: 'Peças e manutenção', unidadeSistema: 'unidade' },
    ],
    valores: { produtos: 32, desconto: null, frete: null, ipi: null, icmsST: null, total: 32 },
    vencimentos: [], boleto: {}, pagamento: { situacao: 'desconhecido' }, categoriaFinanceira: null, ilegiveis: [], observacoes: null,
  };
  await page.evaluate((r) => { window.__resposta = r; location.hash = '#/almIA'; }, NOTA);
  await page.waitForSelector('#liaZona');
  await page.evaluate(async () => {
    const cv = document.createElement('canvas'); cv.width = 900; cv.height = 1300; const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 1300); x.fillStyle = '#000'; x.font = '28px sans-serif'; x.fillText('NOTA FISCAL 777', 40, 60);
    const b = await new Promise((r) => cv.toBlob(r, 'image/png'));
    LANC_IA_V65.adicionar([new File([b], 'nota777.png', { type: 'image/png' })]);
  });
  await page.waitForFunction(() => LANC_IA_V65.estado() && LANC_IA_V65.estado().fase === 'conferir', null, { timeout: 20000 });
  await page.click('#liaOnde [data-liadest="almox"]'); await page.waitForTimeout(200);   /* V385: a pergunta vem antes; respondeu estoque, pede a foto */
  const c3 = await page.evaluate(() => { const C = LANC_IA_V65.estado().C; const nomes = C.linhas.map((l) => (ALM_IA_BASE.ITEM(l.alvo) || {}).nome || l.alvo);
    return { nomes, fotoErros: LANC_IA_V65.alertas().erros.filter((e) => /tire a foto do produto/i.test(e)) }; });
  ok(c3.nomes[0] === 'Limpa contato elétrico spray' && c3.nomes[1] === 'Broca de aço para concreto', 'a nota foi ligada aos dois produtos já cadastrados');
  ok(c3.fotoErros.length === 1 && /Item 2 \(/.test(c3.fotoErros[0]) && /Broca/i.test(c3.fotoErros[0]), 'só a broca (sem foto em lugar nenhum) continua pedindo a foto na conferência; o limpa contato não pede');
  ok(await page.evaluate(() => { const l = document.querySelector('[data-lial="0"] .lia-foto'); return !!l && /Trocar a foto do produto/.test(l.textContent) && !!l.querySelector('img[src*="blob-do-combustivel"]'); }), 'o limpa contato mostra a foto que já existe no Combustível (miniatura)');
  await page.waitForTimeout(400); await foto('03-conferencia');

  // 4. só leitura: a foto e os lançamentos do Combustível ficaram exatamente como estavam
  const depois = await page.evaluate(() => JSON.stringify({ it: DATA.almItens.map((i) => [i.id, i.foto || null]), p: DATA.produtos.length, mv: DATA.estoqueMov.map((m) => [m.id, m.foto || null]) }));
  ok(depois === antes, 'o setor não foi alterado: as fotos e os lançamentos do Combustível ficaram como estavam');
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.message)); await foto('zz-erro').catch(() => {}); }
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
