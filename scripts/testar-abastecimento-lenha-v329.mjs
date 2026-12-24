#!/usr/bin/env node
// Teste do Abastecimento de lenha (V329): programa REAL (saida/claude.html) e banco simulado, só com dados fictícios.
// Segue o roteiro do pedido: cadastrar posto, motorista e veículo sem sair do lançamento; lançar por litros × preço e só pelo total;
// conferir a despesa na Lenha, no Financeiro e na Controladoria uma única vez; filtros e indicadores; edição com motivo; pagamento,
// estorno e cancelamento com histórico; celular e computador; lançamentos antigos intactos. FOTOS=<pasta> guarda capturas.
// Uso: node scripts/construir.mjs && node scripts/testar-abastecimento-lenha-v329.mjs
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mes = hoje.slice(0, 7);
const agora = new Date().toISOString();
const P = (id, nome) => ['produtos', id, { id, setor: 'combustivel', nome, unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo' }];
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  P('s10', 'Diesel S10'), P('s500', 'Diesel S500'),
  ['fornecedores', 'fp0', { id: 'fp0', setor: 'combustivel', nome: 'Posto Antigo Exemplo', tipoPessoa: 'Jurídica', situacao: 'Ativo' }],
  ['fornecedores', 'fl1', { id: 'fl1', setor: 'lenha', nome: 'Lenheiro Teste', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['locais', 'cam1', { id: 'cam1', setor: 'combustivel', nome: 'Caminhão Exemplo', tipo: 'Caminhão', identificacao: 'ABC1D23', situacao: 'Ativo', setorTrabalho: 'Lenha' }],
  /* lançamentos antigos, que não podem mudar */
  ['consumos', 'ab0', { id: 'ab0', setor: 'combustivel', produtoId: 's500', data: hoje, hora: '07:00', quantidade: 50, unidade: 'L', custoTotal: 365, origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', localId: 'cam1', criadoEm: agora, criadoPor: 'u_DONO' }],
  ['fTitulos', 'tit0', { id: 'tit0', numero: 1, data: hoje, competencia: mes, descricao: 'POSTO DA CIDADE', categoria: 'Combustível para entrega', setorOrigem: 'Geral (Financeiro)', beneficiarioTipo: 'Outro', beneficiario: 'Posto da cidade', beneficiarioNome: 'Posto da cidade', motorista: 'Fulano', valor: 200, vencimento: hoje, condicao: 'À vista', pagamentos: [], criadoEm: agora, criadoPor: 'u_DONO' }],
];
const EM_BLOCO = ['consumos', 'fTitulos'];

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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs, EM_BLOCO }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] });
    docs.filter((d) => !EM_BLOCO.includes(d[0])).forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
    window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: 'Dono' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
    window.JB_SEM_COMP1 = true;   // o teste abre o lançamento direto (o comprovante primeiro tem roteiro próprio)
  }, { codigo: servidorFalso, docs, EM_BLOCO });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(async (ds) => { for (const [c, , d] of ds) await gravar(c, d, null); }, docs.filter((d) => EM_BLOCO.includes(d[0])));
  await page.waitForFunction(() => DATA.consumos.length === 1 && DATA.fTitulos.length === 1 && (!APP.central || APP.central.estado().pendentes === 0), null, { timeout: 15000 });
  console.log('Abastecimento de lenha');
  const foto = async (n, inteira) => { if (!FOTOS) return; await page.evaluate(() => { document.querySelectorAll('#toasts .toast').forEach((x) => x.remove()); if (!document.querySelector('#camada .veu')) scrollTo(0, 0); const g = document.querySelector('#camada .gav-corpo'); if (g) g.scrollTop = 0; }); await page.screenshot({ path: join(FOTOS, n + '.png'), fullPage: !!inteira }); };
  const semRolagem = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  // compara registro por registro (os do mesmo mês ficam no mesmo pacote do banco)
  const antigos = () => page.evaluate(() => { const it = [...window.__srv.estado.docs.values()].filter((d) => ['consumos', 'fin', 'produtos', 'locais'].includes(d.colecao)).flatMap((d) => d.dados && d.dados.items ? Object.values(d.dados.items) : [d.dados]); return JSON.stringify(it.filter((x) => x && !x.transpLenha).map((x) => JSON.stringify(x)).sort()); });
  const antes = await antigos();
  const numeros = () => page.evaluate((m) => {
    const A = AB_LENHA_V329; const ctl = CONTROLADORIA.setoresMes(m); const mov = (s) => JB_MOV.linhas(s).filter((r) => String(r.uid).startsWith('al:'));
    const obs = FINANCEIRO_SETOR.obrigacoes().filter((o) => o.fonte === 'abLenha');
    return { n: DATA.abLenha.length, validos: A.validos().map((r) => ({ id: r.id, numero: r.numero, valor: r.valor, q: r.quantidade, p: r.precoLitro, posto: r.postoNome, mot: r.motoristaNome, veic: r.veiculoNome, placa: r.placa, hist: (r.historico || []).length })),
      ctl: (ctl.det.combustivel || []).filter((x) => x.o === 'Setor da Lenha').map((x) => x.v), obs: obs.map((o) => ({ ref: o.ref, valor: o.valor, st: o.s.st, saldo: o.s.saldo, origem: o.origem, canc: !!o.cancelado })),
      desp: A.comoDespesa().map((t) => t.valor), movC: mov('combustivel').map((r) => r.valor), movL: mov('lenha').map((r) => r.valor), titulos: DATA.fTitulos.length,
      caixa: (window.movimentosV48 ? movimentosV48() : []).filter((x) => String(x.k).startsWith('al:')).map((x) => x.valor), srv: [...window.__srv.estado.docs.values()].filter((d) => d.colecao === 'clCtrl' && d.dados.tipo === 'abLenha').length };
  }, mes);
  const soma = (a) => Math.round(a.reduce((x, y) => x + y, 0) * 100) / 100;

  /* ---- 1. a tela, pelo Setor de Combustível ---- */
  await page.evaluate(() => { SV = 'combustivel'; JBNAV.ir('#/abLenha'); });
  await page.waitForSelector('[data-al="novo"]', { timeout: 15000 });
  ok(await page.evaluate(() => /Nenhum abastecimento de lenha lançado ainda/.test(document.querySelector('#svCorpo').textContent)), 'a tela abre vazia, com o botão Novo abastecimento de lenha');
  await page.click('[data-al="novo"]');
  await page.waitForSelector('#c_postoId_q');
  ok(await page.evaluate(() => /gerado ao salvar/.test(document.querySelector('#camada [data-campo="_n"] input').value) && document.querySelector('#camada [data-campo="_setor"] input').value === 'Lenha' && !!document.querySelector('#camada [data-k="data"]').value && !!document.querySelector('#camada [data-k="hora"]').value), 'número automático, data e hora preenchidas e setor de destino Lenha');
  ok(await page.evaluate(() => [...document.querySelector('#camada [data-k="postoId"]').options].some((o) => o.textContent === 'Posto Antigo Exemplo')), 'o posto que o Combustível já tinha aparece na lista (cadastro reaproveitado)');

  /* ---- 2. posto novo sem sair do lançamento ---- */
  await page.fill('#camada [data-k="obs"]', 'observação que não pode sumir');
  await page.click('#camada [data-acao="alPosto"]'); await page.waitForSelector('#apF');
  ok(await page.evaluate(() => { const r = document.querySelector('.fi-modal').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; }), 'a janela de cadastro do posto cabe na tela do celular');
  await page.fill('#apF', 'Posto Teste'); await page.fill('#apC', '11.222.333/0001-80'); await page.click('.fi-modal [data-ok]'); await page.waitForTimeout(800);   // o programa ignora um segundo clique no mesmo botão em menos de 0,7 s
  ok(await page.evaluate(() => !!document.querySelector('#apF')), 'CNPJ com dígito errado é recusado');
  await page.fill('#apC', '11.222.333/0001-81'); await page.fill('#apCi', 'Cidade Exemplo'); await page.fill('#apU', 'ma'); await page.click('.fi-modal [data-ok]');
  await page.waitForFunction(() => !document.querySelector('#apF') && DATA.fornecedores.some((f) => f.fantasia === 'Posto Teste'), null, { timeout: 8000 });
  ok(await page.evaluate(() => { const f = DATA.fornecedores.find((x) => x.fantasia === 'Posto Teste'); const s = document.querySelector('#camada [data-k="postoId"]'); return s.value === f.id && f.setor === 'combustivel' && f.cnpj === '11.222.333/0001-81' && f.uf === 'MA' && document.querySelector('#camada [data-k="obs"]').value === 'observação que não pode sumir' && document.querySelector('#c_postoId_q').value === 'Posto Teste'; }), 'posto cadastrado e já escolhido, sem perder o que estava digitado');
  await page.click('#camada [data-acao="alPosto"]'); await page.waitForSelector('#apF'); await page.fill('#apF', 'Outro nome'); await page.fill('#apC', '11222333000181'); await page.click('.fi-modal [data-ok]');
  await page.waitForFunction(() => !document.querySelector('#apF'), null, { timeout: 8000 });
  ok(await page.evaluate(() => DATA.fornecedores.filter((f) => String(f.cnpj || '').replace(/\D/g, '') === '11222333000181').length === 1), 'o mesmo CNPJ não é cadastrado duas vezes');

  /* ---- 3. motorista e veículo sem sair do lançamento ---- */
  await page.click('#camada [data-acao="alMot"]'); await page.waitForSelector('#amN');
  await page.fill('#amN', 'Motorista Teste'); await page.click('#amMais'); await page.fill('.al-vl [data-vn]', 'Caminhão do Motorista'); await page.fill('.al-vl [data-vp]', 'xyz-9a88'); await page.click('.fi-modal [data-ok]');
  await page.waitForFunction(() => !document.querySelector('#amN') && DATA.motLenha.length === 1, null, { timeout: 8000 }); await page.waitForTimeout(200);
  ok(await page.evaluate(() => { const m = DATA.motLenha[0]; return document.querySelector('#camada [data-k="motoristaId"]').value === m.id && document.querySelector('#camada [data-k="veiculoId"]').value === m.veiculos[0].id && document.querySelector('#camada [data-k="placa"]').value === 'XYZ9A88'; }), 'motorista cadastrado e escolhido; o veículo dele e a placa vêm sozinhos');
  ok(await page.evaluate(() => [...document.querySelector('#camada [data-k="veiculoId"]').options].some((o) => /Caminhão Exemplo · ABC1D23/.test(o.textContent))), 'os veículos já cadastrados no sistema também aparecem');
  await page.click('#c_motoristaId_q'); await page.fill('#c_motoristaId_q', 'motorista tes');
  ok(await page.evaluate(() => { const b = [...document.querySelectorAll('#camada [data-campo="motoristaId"] .al-cb-l button')]; return b.length === 1 && b[0].textContent === 'Motorista Teste'; }), 'pesquisa rápida dentro do campo de seleção');
  await page.keyboard.press('Escape');

  /* ---- 4. litros × preço = total; salvar; cliques repetidos ---- */
  await page.selectOption('#camada [data-k="produtoId"]', 's10');
  await page.fill('#camada [data-k="quantidade"]', '100'); await page.fill('#camada [data-k="precoLitro"]', '6.5'); await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.querySelector('#camada [data-k="valor"]').value === '650,00' && /100 litros × R\$\s6,50 = /.test(document.querySelector('#camada [data-campo="_conta"]').textContent)), 'valor total calculado: 100 litros × R$ 6,50 = R$ 650,00');
  await foto('lenha-formulario-celular');
  ok(await semRolagem(), 'formulário sem rolagem lateral no celular');
  ok(await page.evaluate(() => { const h = document.querySelector('#camada .gav-cab h2').getBoundingClientRect(); return [...document.querySelectorAll('#camada .gav-cab > :not(.jan-tit)')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || r.bottom <= h.top + 1 || r.top >= h.bottom - 1 || r.left >= h.right - 1 || r.right <= h.left + 1; }) && h.right <= innerWidth; }), 'o nome da janela aparece inteiro no celular, sem nada por cima');
  await page.evaluate(() => { const b = document.querySelector('#camada [data-acao="salvar"]'); b.click(); b.click(); b.click(); });
  await page.waitForFunction(() => DATA.abLenha.length >= 1 && !document.querySelector('#camada #frm'), null, { timeout: 10000 }); await page.waitForTimeout(700);
  let R = await numeros();
  ok(R.n === 1 && R.srv === 1 && R.validos[0].numero === 1 && R.validos[0].valor === 650, `três cliques seguidos em Salvar gravam um lançamento só (${R.n}), número AL-0001`);
  ok(await page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].some((t) => /AL-0001 salvo: R\$\s650,00 na despesa de combustível da Lenha/.test(t.textContent))), 'mensagem de confirmação depois de salvar');
  ok(R.validos[0].posto === 'Posto Teste' && R.validos[0].mot === 'Motorista Teste' && R.validos[0].placa === 'XYZ9A88', 'posto, motorista, veículo e placa gravados no lançamento');
  /* ---- 5 e 6. a despesa na Lenha, uma vez só ---- */
  ok(R.obs.length === 1 && R.obs[0].valor === 650 && R.obs[0].origem === 'Setor da Lenha' && R.obs[0].ref === 'al:' + R.validos[0].id, 'Financeiro: uma conta de R$ 650,00 do Setor da Lenha, ligada ao abastecimento pelo código dele');
  ok(R.titulos === 1, 'nenhuma cópia foi criada no Financeiro (o compromisso é o próprio lançamento)');
  ok(soma(R.ctl) === 650 && R.ctl.length === 1, `Controladoria: R$ 650,00 de combustível do Setor da Lenha, uma vez só (${R.ctl})`);
  ok(soma(R.desp) === 650 && soma(R.movC) === 650 && soma(R.movL) === 650, 'Despesa com combustível e Movimentações (Combustível e Lenha) mostram o mesmo lançamento, uma vez em cada');

  /* ---- lançamento só pelo valor total ---- */
  await page.evaluate(() => { APP.assets = { upload: async (f) => ({ id: 'blob-teste-' + f.size, contentType: f.type, sizeBytes: f.size }) }; });
  await page.click('[data-al="novo"]'); await page.waitForSelector('#c_postoId_q');
  await page.evaluate(() => { const s = (k, v) => { const e = document.querySelector('#camada [data-k="' + k + '"]'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }; s('postoId', 'fp0'); s('motoristaId', DATA.motLenha[0].id); s('produtoId', 's500'); });
  await page.setInputFiles('#camada input[data-up="anexo"]', { name: 'cupom.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 teste') });
  await page.waitForFunction(() => /cupom\.pdf/.test(document.querySelector('#camada [data-campo="anexo"]').textContent), null, { timeout: 8000 });
  await page.fill('#camada [data-k="valor"]', '300,00'); await page.click('#camada [data-acao="salvar"]');
  await page.waitForFunction(() => DATA.abLenha.length === 2 && !document.querySelector('#camada #frm'), null, { timeout: 10000 }); await page.waitForTimeout(500);
  ok(await page.evaluate(() => { const r = DATA.abLenha.find((x) => x.numero === 2); return r && r.valor === 300 && !('quantidade' in r) && !('precoLitro' in r); }), 'lançamento só pelo valor total: litros e preço ficam em branco, sem valor inventado');
  ok(await page.evaluate(() => { const r = DATA.abLenha.find((x) => x.numero === 2); const l = document.querySelector('[data-res] tr[data-id="' + r.id + '"] a[href^="/_blob/"]'); return r.anexo && r.anexo.nome === 'cupom.pdf' && !!l; }), 'comprovante (foto ou PDF) anexado no lançamento e aberto direto pela lista');
  R = await numeros();
  ok(soma(R.ctl) === 950 && soma(R.obs.map((o) => o.valor)) === 950, 'os dois lançamentos somam R$ 950,00 na Lenha, sem duplicar');

  /* ---- 7. indicadores, filtros e detalhes ---- */
  await page.waitForSelector('.al-ks');
  ok(await page.evaluate(() => { const k = [...document.querySelectorAll('.al-k b')].map((b) => b.textContent.replace(/\s/g, ' ')); return /950,00/.test(k[0]) && /^100 L/.test(k[1]) && k[2] === '2' && /6,50/.test(k[3]); }), 'indicadores: R$ 950,00, 100 L, 2 abastecimentos e preço médio R$ 6,50 (só de quem tem litros)');
  await foto('lenha-tela-celular');
  ok(await semRolagem(), 'tela sem rolagem lateral no celular');
  await page.click('.al-gs [data-g="posto"]:has-text("Posto Teste")'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => document.querySelectorAll('[data-res] tr[data-id]').length === 1 && /650,00/.test(document.querySelector('.al-k b').textContent) && AB_LENHA_V329.estado.posto !== ''), 'tocar no total de um posto abre só os lançamentos dele, e os indicadores acompanham');
  await page.click('[data-limpa]'); await page.waitForTimeout(150);
  await page.click('[data-kpi="l"]'); await page.waitForTimeout(200);
  ok(await page.evaluate(() => document.querySelectorAll('[data-res] tr[data-id]').length === 1), 'tocar em Litros mostra os lançamentos que compõem o número');
  await page.click('[data-limpa]'); await page.waitForTimeout(150);
  const filtra = (p) => page.evaluate((p) => { Object.assign(AB_LENHA_V329.estado, { posto: '', mot: '', veic: '', comb: '', sit: '', q: '', so: '' }, p); return AB_LENHA_V329.linhas().length; }, p);
  ok(await filtra({ q: 'AL-0002' }) === 1 && await filtra({ q: 'xyz9a88' }) === 2 && await filtra({ comb: 's500' }) === 1 && await filtra({ sit: 'can' }) === 0 && await filtra({ sit: 'ab' }) === 2 && await filtra({ de: '2020-01-01', ate: '2020-01-31' }) === 0, 'filtros por número, placa, combustível, situação e período');
  await page.evaluate((h) => Object.assign(AB_LENHA_V329.estado, { q: '', comb: '', sit: '', de: h.slice(0, 8) + '01', ate: h }), hoje);
  await page.setViewportSize({ width: 1300, height: 900 }); await page.evaluate(() => renderTela()); await page.waitForTimeout(500);
  ok(await semRolagem(), 'tela sem rolagem lateral no computador'); await foto('lenha-tela-computador');

  /* ---- 8. edição autorizada, pagamento, estorno e cancelamento ---- */
  const id1 = R.validos.find((r) => r.numero === 1).id;
  await page.evaluate((id) => JBNAV.ir('#/abLenha/' + id), id1); await page.waitForSelector('#camada #frm [data-k="motivoEdicao"]');
  await page.fill('#camada [data-k="quantidade"]', '120'); await page.waitForTimeout(150); await page.click('#camada [data-acao="salvar"]'); await page.waitForTimeout(800);
  ok(await page.evaluate(() => !!document.querySelector('#camada #frm') && DATA.abLenha.find((r) => r.numero === 1).valor === 650), 'alterar exige o motivo');
  await page.fill('#camada [data-k="motivoEdicao"]', 'litros digitados errado'); await foto('lenha-edicao-computador'); await page.click('#camada [data-acao="salvar"]');
  await page.waitForFunction(() => DATA.abLenha.find((r) => r.numero === 1).valor === 780 && !document.querySelector('#camada #frm'), null, { timeout: 10000 }); await page.waitForTimeout(400);
  R = await numeros();
  ok(R.validos.find((r) => r.numero === 1).hist === 1 && soma(R.ctl) === 1080 && R.obs.find((o) => o.ref === 'al:' + id1).valor === 780 && R.srv === 2, 'edição com motivo: histórico guardado e Lenha, Financeiro e Controladoria passam juntos para R$ 780,00');
  ok(await page.evaluate((id) => { const h = DATA.abLenha.find((r) => r.id === id).historico[0]; return h.motivo === 'litros digitados errado' && h.por === 'u_DONO' && !!h.em && h.campos.some((c) => c.c === 'Litros' && c.de === '100' && c.para === '120'); }, id1), 'o histórico guarda quem, quando, o motivo e o antes e depois');
  await page.evaluate((id) => AB_LENHA_V329.pagar(id), id1); await page.waitForSelector('#alC');
  await page.selectOption('#alC', '__caixa'); await page.click('.fi-modal [data-ok]');
  await page.waitForFunction((id) => AB_LENHA_V329.sit(DATA.abLenha.find((r) => r.id === id)) === 'Pago', id1, { timeout: 8000 }); await page.waitForTimeout(300);
  R = await numeros();
  ok(R.obs.find((o) => o.ref === 'al:' + id1).saldo === 0 && soma(R.caixa) === 780 && soma(R.ctl) === 1080, 'pagamento registrado: conta quitada no Financeiro, saída de R$ 780,00 no Caixa e a despesa não muda');
  await page.evaluate((id) => AB_LENHA_V329.cancelar(id), id1); await page.waitForSelector('#alM');
  ok(await page.evaluate(() => /será estornado junto/.test(document.querySelector('.fi-modal').textContent)), 'cancelar um lançamento pago avisa que o pagamento é estornado junto');
  await page.click('.fi-modal [data-ok]'); await page.waitForTimeout(800);
  ok(await page.evaluate(() => !!document.querySelector('#alM')), 'cancelar exige o motivo');
  await page.fill('#alM', 'lançado no motorista errado'); await page.click('.fi-modal [data-ok]');
  await page.waitForFunction((id) => !!DATA.abLenha.find((r) => r.id === id).cancelado, id1, { timeout: 8000 }); await page.waitForTimeout(400);
  R = await numeros();
  ok(R.n === 2 && R.srv === 2 && R.validos.length === 1 && soma(R.ctl) === 300 && soma(R.desp) === 300 && soma(R.caixa) === 0 && R.obs.find((o) => o.ref === 'al:' + id1).canc && soma(R.movC) === 300 && soma(R.movL) === 300, 'cancelamento: o lançamento continua guardado, o pagamento é estornado e o valor sai da Lenha, do Financeiro, do Caixa e da Controladoria');
  ok(await page.evaluate((id) => { const r = DATA.abLenha.find((x) => x.id === id); return r.cancelado.motivo === 'lançado no motorista errado' && r.historico.length === 3 && r.pagamentos.length === 1 && !!r.pagamentos[0].estornado; }, id1), 'o cancelamento guarda o motivo, e o histórico tem a alteração, o pagamento e o cancelamento');
  ok(await filtra({ sit: 'can' }) === 1, 'o cancelado aparece no filtro Cancelados');
  await page.evaluate(() => { AB_LENHA_V329.estado.sit = ''; });

  /* ---- outros lugares onde o lançamento aparece ---- */
  await page.evaluate(() => { SV = 'lenha'; JBNAV.ir('#/setor-lenha'); }); await page.waitForSelector('.al-ini', { timeout: 15000 });
  ok(await page.evaluate(() => /300,00/.test(document.querySelector('.al-ini').textContent) && !/780,00/.test(document.querySelector('.al-ini').textContent)), 'início do Setor da Lenha mostra a despesa de combustível do transporte (só o que é válido)'); await foto('lenha-inicio-setor');
  await page.evaluate(() => { SV = 'combustivel'; JBNAV.ir('#/combEntrega'); }); await page.waitForSelector('a.btn[href="#/abLenha"]', { timeout: 15000 });
  ok(true, 'Despesa com combustível tem o botão Abastecimento de lenha');
  await page.evaluate(() => JBNAV.ir('#/combEntrega/lista')); await page.waitForSelector('tr[data-href^="#/abLenha/"]', { timeout: 15000 });
  ok(await page.evaluate(() => document.querySelectorAll('tr[data-href^="#/abLenha/"]').length === 1 && document.querySelectorAll('#svCorpo tbody tr[data-id]').length === 2), 'Despesa com combustível: o abastecimento de lenha junto com a despesa antiga, cada um uma vez');
  await page.click('tr[data-href^="#/abLenha/"]'); await page.waitForSelector('#frm', { timeout: 15000 });
  ok(await page.evaluate(() => /^#\/abLenha\//.test(location.hash)), 'tocar na linha da consulta abre o abastecimento de origem');
  await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(900);
  await page.evaluate(() => JBNAV.ir('#/abLenha')); await page.waitForSelector('[data-aba-al="postos"]'); await page.click('[data-aba-al="postos"]'); await page.waitForSelector('[data-cad] [data-c]');
  ok(await page.evaluate(() => document.querySelectorAll('[data-cad] [data-c]').length === 2), 'aba Postos: pesquisar, ver e editar os postos');
  await page.fill('[data-qc]', '11222333'); ok(await page.evaluate(() => document.querySelectorAll('[data-cad] [data-c]').length === 1), 'pesquisa de posto pelo CNPJ');
  await page.click('[data-aba-al="mots"]'); await page.waitForSelector('[data-cad] [data-c]');
  ok(await page.evaluate(() => [...document.querySelectorAll('[data-cad] [data-c] b')].some((b) => b.textContent === 'Motorista Teste')), 'aba Motoristas com o cadastro e os veículos');
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); ok(await semRolagem(), 'cadastros sem rolagem lateral no celular');
  /* V330: botão na frente do Setor de Combustível */
  await page.evaluate(() => { SV = 'combustivel'; JBNAV.ir('#/setor-combustivel'); }); await page.waitForSelector('.al-btn-ini', { timeout: 15000 }); await page.waitForTimeout(700);
  ok(await page.evaluate(() => { const b = document.querySelectorAll('.al-btn-ini'); const r = b[0].getBoundingClientRect(); return b.length === 1 && r.width > 0 && r.left >= 0 && r.right <= innerWidth && b[0].scrollWidth <= b[0].clientWidth + 1 && /Despesa de abastecimento de lenha/.test(b[0].textContent); }) && await semRolagem(), 'botão Despesa de abastecimento de lenha no início do Combustível, inteiro no celular'); await foto('combustivel-inicio-celular');
  await page.click('.al-btn-ini'); await page.waitForSelector('#c_postoId_q', { timeout: 15000 }); ok(true, 'o botão abre direto o abastecimento novo');
  /* V330: na fábrica (bomba) ou fora da fábrica (posto) */
  const vis = (k) => page.evaluate((x) => { const e = document.querySelector(`#camada [data-campo="${x}"]`); return !!e && e.getBoundingClientRect().height > 0; }, k);
  const poe = (k, v) => page.evaluate(([x, y]) => { const e = document.querySelector(`#camada [data-k="${x}"]`); e.value = y; e.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
  ok(await vis('onde') && await vis('postoId') && await vis('valor'), 'fora da fábrica: pede o nome do posto e o valor');
  await poe('onde', 'Na fábrica (bomba)'); await page.waitForTimeout(400);
  ok(!(await vis('postoId')) && !(await vis('valor')) && !(await vis('precoLitro')) && !(await vis('pgto')) && await vis('_bomba'), 'na fábrica: posto, valor e pagamento somem; aparece a saída da bomba');
  const a0 = await page.evaluate(() => { const p = AB_LENHA_V329 && DATA.produtos.find((x) => /S10/.test(x.nome) && x.setor === 'combustivel'); const m = AB_LENHA_V329.motoristas().find((x) => /Motorista Teste/.test(x.nome)); return { p: p.id, m: m.id, saldo: saldoP(p.id), al: DATA.abLenha.length, tit: DATA.fTitulos.length, ob: FINANCEIRO_SETOR.obrigacoes().length, ctl: CONTROLADORIA.setoresMes(mesAtual()) && 1 }; });
  await poe('motoristaId', a0.m); await page.waitForTimeout(200); await poe('produtoId', a0.p); await poe('quantidade', '40'); await page.waitForTimeout(300); await foto('lenha-na-fabrica-celular');
  await page.waitForTimeout(800); await page.click('#camada [data-acao="salvar"]'); await page.waitForTimeout(700);
  if (await page.evaluate(() => /passam do estoque/.test(document.body.innerText))) await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Salvar assim mesmo/.test(b.textContent)).click());
  await page.waitForFunction(() => DATA.consumos.some((c) => c.transpLenha), null, { timeout: 10000 }); await page.waitForTimeout(900);
  const a1 = await page.evaluate((x) => { const c = DATA.consumos.filter((k) => k.transpLenha); return { n: c.length, c: c[0], saldo: saldoP(x.p), al: DATA.abLenha.length, tit: DATA.fTitulos.length, ob: FINANCEIRO_SETOR.obrigacoes().length, dc: dcBombaV254().filter((k) => k.id === c[0].id).length, dv: AB_LENHA_V329.comoDespesa().filter((k) => k.id === c[0].id).length, fab: AB_LENHA_V329.daBomba().length }; }, a0);
  ok(a1.n === 1 && a1.c.origem === 'Estoque da fábrica' && a1.c.setor === 'combustivel' && a1.c.operador === 'Motorista Teste' && a1.c.onde === undefined, 'na fábrica grava uma saída da bomba só, com o motorista');
  ok(Math.abs(a0.saldo - a1.saldo - 40) < 0.001, 'na fábrica baixa os 40 litros do estoque');
  ok(a1.al === a0.al && a1.tit === a0.tit && a1.ob === a0.ob, 'na fábrica não cria conta a pagar nem abastecimento de posto');
  ok(a1.dc === 1 && a1.dv === 0 && a1.fab === 1, 'Despesa com combustível mostra a saída da bomba uma vez só');
  /* totalizador da bomba: soma o que saiu na fábrica e ignora o que foi abastecido no posto */
  const tot = await page.evaluate((x) => { const p = PROD(x.p), c = DATA.consumos.find((k) => k.transpLenha); const q = { ...p, bombaLeitura: 1000, bombaLeituraEm: '2026-01-01T00:00:00.000Z' }; const E = BOMBA_V55.eventos(q, []); return { t: E && E.total, tem: !!E && JSON.stringify(E).includes(c.id), al: !!E && DATA.abLenha.some((r) => JSON.stringify(E).includes(r.id)) }; }, a0).catch((e) => ({ erro: String(e) }));
  ok(tot.tem === true && tot.al === false, 'totalizador da bomba: entra o da fábrica, não entra o do posto ' + JSON.stringify(tot));
  await page.evaluate(() => { Object.assign(AB_LENHA_V329.estado, { aba: 'lanc', posto: '', mot: '', veic: '', comb: '', sit: '', q: '', so: '' }); JBNAV.ir('#/abLenha'); renderTela(); }); await page.waitForSelector('tr[data-ir^="#/consumos/"]', { timeout: 15000 });
  ok(await page.evaluate(() => document.querySelectorAll('tr[data-ir^="#/consumos/"]').length === 1 && /Bomba da fábrica/.test(document.querySelector('tr[data-ir^="#/consumos/"]').textContent)) && await semRolagem(), 'a lista mostra o abastecimento da fábrica como Bomba da fábrica');
  await page.click('tr[data-ir^="#/consumos/"]'); await page.waitForTimeout(1200); ok(await page.evaluate(() => /^#\/consumos\//.test(location.hash) && /Transporte de lenha/.test([...document.querySelectorAll('#camada input')].map((i) => i.value).join('|'))), 'tocar na linha abre a saída da bomba');

  /* ---- V332: motorista que é fornecedor de lenha: a despesa também desconta do que a cerâmica deve a ele ---- */
  await page.evaluate(async () => { await gravar('compras', { id: 'cl1', numero: 1, tipoOp: 'compra', setor: 'lenha', data: hoje(), fornecedorId: 'fl1', parte: { nome: 'Lenheiro Teste' }, itens: [{ produtoId: 'lenha1', nome: 'Lenha', quantidade: 10, unidade: 'm³', preco: 160, total: 1600 }], total: 1600, pagamentos: [], status: 'Em aberto', criadoEm: new Date().toISOString() }, null); JBNAV.ir('#/abLenha'); });
  await page.waitForTimeout(900);
  const deve = () => page.evaluate(() => finVenda(DATA.compras.find((c) => c.id === 'cl1')).saldo);
  ok(await deve() === 1600, 'antes: a cerâmica deve R$ 1.600,00 ao fornecedor');
  await page.evaluate(() => JBNAV.ir('#/abLenha/novo')); await page.waitForSelector('#c_postoId_q', { timeout: 15000 }); await page.waitForTimeout(500);
  const fm = await page.evaluate(() => AB_LENHA_V329.motoristas().find((x) => x.nome === 'Lenheiro Teste'));
  ok(!!fm, 'o fornecedor de lenha já aparece na lista de motoristas, sem cadastrar de novo');
  ok(await page.evaluate(() => (AB_LENHA_V329.fornDe('Lenheiro Teste da lenha') || {}).id === 'fl1' && AB_LENHA_V329.fornDe('Motorista Teste') === null), '"Fulano da lenha" é reconhecido como o fornecedor Fulano; outro motorista não');
  await poe('postoId', 'fp0'); await poe('motoristaId', fm.id); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.querySelector('#camada [data-k="descFornId"]').value === 'fl1'), 'escolher o motorista já marca de quem descontar');
  await poe('produtoId', 's500'); await poe('quantidade', '60'); await poe('valor', '444,00'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => /Desconta R\$\s444,00/.test(document.querySelector('#camada [data-campo="_forn"]').textContent) && /1\.156,00/.test(document.querySelector('#camada [data-campo="_forn"]').textContent)), 'antes de salvar mostra quanto fica a pagar a ele (R$ 1.156,00)');
  await page.evaluate(() => document.querySelector('#camada [data-campo="descFornId"]').scrollIntoView({ block: 'center' })); if (FOTOS) await page.screenshot({ path: join(FOTOS, 'lenha-desconto-celular.png') });
  await page.waitForTimeout(800); await page.click('#camada [data-acao="salvar"]'); await page.waitForTimeout(900);
  ok(await page.evaluate(() => !/Confirmar mesmo assim/.test(document.body.innerText)), 'não aparece mais o aviso "não desconta do que a cerâmica deve"');
  await page.waitForFunction(() => DATA.abLenha.some((r) => r.descFornId === 'fl1'), null, { timeout: 10000 }); await page.waitForTimeout(700);
  ok(await deve() === 1156, 'depois: a cerâmica deve R$ 1.156,00 ao fornecedor');
  const d1 = await page.evaluate(() => { const r = DATA.abLenha.find((x) => x.descFornId === 'fl1'); const cr = CB_LENHA.creds().filter((c) => c.rec.id === r.id); return { id: r.id, n: cr.length, v: cr[0].valor, posto: FINANCEIRO_SETOR.obrigacoes().filter((o) => o.ref === 'al:' + r.id).map((o) => o.valor), dc: AB_LENHA_V329.comoDespesa().filter((x) => x.id === r.id).length, dup: !!CB_LENHA.dup({ id: 'z', fornecedorId: 'fl1', data: r.data, litros: 60, valor: 444 }), ctl: JSON.stringify(CONTROLADORIA.setoresMes(mesAtual())) }; });
  ok(d1.n === 1 && d1.v === 444, 'um desconto só, de R$ 444,00'); ok(d1.posto.length === 1 && d1.posto[0] === 444 && d1.dc === 1, 'continua como conta a pagar ao posto e na Despesa com combustível, uma vez');
  ok(d1.dup, 'lançar o mesmo combustível à mão na Lenha é barrado'); ok(/combustível descontado do fornecedor de lenha Lenheiro Teste/.test(d1.ctl), 'na Controladoria não conta como custo de novo (o custo da lenha entra pela queima)');
  /* extrato do fornecedor de lenha (o relatório que a Lenha abre): a linha do abastecimento e o saldo já descontado */
  const ex = await page.evaluate(() => { const r = controleLenhaFornV('fl1'); const l = r.rows.filter((x) => x.pago === 444); return { n: l.length, desc: l[0] && l[0].desc, saldo: r.pe.saldo, doc: JSON.stringify(docExtratoLenhaFornV({}, 'fl1') || '') }; });
  ok(ex.n === 1 && /Combustível/.test(ex.desc) && ex.saldo === 1156, 'extrato do fornecedor: "' + ex.desc + '", pagamento de R$ 444,00 e saldo de R$ 1.156,00');
  ok(ex.doc.length > 200 && /1\.?156/.test(ex.doc), 'o documento do extrato sai com o saldo descontado');
  await page.evaluate(() => { SV = 'lenha'; JBNAV.ir('#/clComb'); }); await page.waitForSelector('tr[data-cr^="al:"]', { timeout: 15000 });
  ok(await page.evaluate(() => /Lenheiro Teste/.test(document.querySelector('tr[data-cr^="al:"]').textContent) && /444,00/.test(document.querySelector('tr[data-cr^="al:"]').textContent) && !/À mão/.test(document.querySelector('tr[data-cr^="al:"]').textContent)) && await semRolagem(), 'Setor da Lenha: o desconto aparece em Combustível e produtos dos fornecedores'); await foto('lenha-descontos-celular');
  await page.click('tr[data-cr^="al:"]'); await page.waitForSelector('#frm', { timeout: 10000 }); ok(await page.evaluate((id) => location.hash === '#/abLenha/' + id, d1.id), 'tocar no desconto abre o abastecimento de origem');
  await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(700);
  await page.evaluate((id) => AB_LENHA_V329.cancelar(id), d1.id); await page.waitForSelector('#alM'); await page.fill('#alM', 'lançado errado'); await page.click('.fi-modal [data-ok]'); await page.waitForFunction((id) => !!DATA.abLenha.find((r) => r.id === id).cancelado, d1.id, { timeout: 8000 });
  ok(await deve() === 1600, 'cancelar devolve o desconto: volta a dever R$ 1.600,00');
  /* fornecedor de lenha na bomba da fábrica: o mesmo abastecimento de sempre, com desconto e sem conta a pagar */
  await page.evaluate(() => JBNAV.ir('#/abLenha/novo')); await page.waitForSelector('#c_postoId_q', { timeout: 15000 }); await page.waitForTimeout(500);
  await poe('onde', 'Na fábrica (bomba)'); await page.waitForTimeout(300); await poe('motoristaId', fm.id); await poe('produtoId', 's500'); await poe('quantidade', '20'); await page.waitForTimeout(900); await page.evaluate(() => { const p = PROD('s500'); p.precoFornLenha = p.precoFornLenha || 7.9; });
  await page.click('#camada [data-acao="salvar"]'); await page.waitForTimeout(800);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Salvar assim mesmo/.test(x.textContent)); if (b) b.click(); });
  await page.waitForFunction(() => DATA.consumos.some((c) => c.combLenha), null, { timeout: 10000 }); await page.waitForTimeout(600);
  const fb = await page.evaluate(() => { const c = DATA.consumos.filter((x) => x.combLenha); return { n: c.length, f: c[0].combLenha.fornecedorId, v: c[0].combLenha.valor, cr: CB_LENHA.creds().filter((x) => x.rec.id === c[0].id).length, lista: AB_LENHA_V329.daBomba().some((x) => x.id === c[0].id) }; });
  ok(fb.n === 1 && fb.f === 'fl1' && fb.cr === 1 && fb.lista && await deve() === Math.round((1600 - fb.v) * 100) / 100, 'na fábrica, o fornecedor de lenha também é descontado, uma vez só (' + fb.v + ')');

  /* ---- 10. o que já existia ---- */
  ok(antes === await antigos(), 'lançamentos antigos (abastecimentos, Financeiro, produtos e veículos) não foram alterados');
  ok(!erros.length, 'sem erros de JavaScript ' + erros.join(' | '));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
