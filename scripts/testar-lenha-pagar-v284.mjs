#!/usr/bin/env node
// V284 (22/12/2026) · Setor da Lenha › Pagar fornecedor: tela, atalhos, pagamento acima do saldo e estorno, como gerente.
// Programa REAL (saida/claude.html) com o banco simulado e dados fictícios (nada toca o banco de verdade).
// Uso: node scripts/construir.mjs && node scripts/testar-lenha-pagar-v284.mjs   (FOTOS=<pasta> guarda capturas)
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || '';
if (FOTOS) mkdirSync(FOTOS, { recursive: true });
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_lenha', { id: 'p_lenha', setor: 'lenha', nome: 'Lenha', unidade: 'm³', controlaEstoque: 'Sim', situacao: 'Ativo' }],
  ['locais', 'l_forno', { id: 'l_forno', setor: 'lenha', nome: 'Forno 1', tipo: 'Forno', situacao: 'Ativo' }],
  ['fornecedores', 'f_v', { id: 'f_v', setor: 'lenha', nome: 'VASCO', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['fornecedores', 'f_e', { id: 'f_e', setor: 'lenha', nome: 'EDUARDO', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['fornecedores', 'f_n', { id: 'f_n', setor: 'lenha', nome: 'NOVATO', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['fornecedores', 'f_p', { id: 'f_p', setor: 'lenha', nome: 'PAULO AFONSO', tipoPessoa: 'Física', situacao: 'Ativo' }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['fornecedores', 'f_posto', { id: 'f_posto', setor: 'combustivel', nome: 'Posto Exemplo', tipoPessoa: 'Jurídica', situacao: 'Ativo' }],
];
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
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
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
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 9000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      confirmarJanela: async () => { await T.esperar(() => document.querySelector('.veu .modal [data-r="1"], .veu .modal [data-ok]')); const b = document.querySelector('.veu .modal [data-r="1"]') || document.querySelector('.veu .modal [data-ok]'); b.click(); await T.dorme(150); },
      sincronizado: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 12000); await T.dorme(300); },
      comprar: async (setor, forn, prod, qtd, preco, extra) => {
        SV = setor; const R = novoRascunhoV(OP.compra, setor); Object.assign(R, { parteId: forn, itens: [{ produtoId: prod, qtd, preco }], condicao: 'A prazo', vencimento: extra && extra.venc || hoje(), forma: 'Boleto' }, setor === 'lenha' ? { lenhaLocal: 'chao' } : {}, extra && extra.r || {});
        RASC_V.compra = R; const antes = DATA.compras.length;
        for (let k = 0; k < 4 && !(location.hash === '#/compra/nova' && document.querySelector('#vdOk')); k++) { location.hash = '#/compra/nova'; await T.dorme(900); }
        await T.esperar(() => document.querySelector('#vdOk')); document.querySelector('#vdOk').click();
        await T.esperar(() => document.querySelector('.veu .modal [data-r="1"]') || DATA.compras.length > antes); if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
        await T.esperar(() => DATA.compras.length > antes); await T.dorme(300); return DATA.compras.slice().sort((a, b) => (+b.numero || 0) - (+a.numero || 0))[0];
      },
    };
  });
  const ini = await page.evaluate(async () => {
    const out = [];
    out.push((await T.comprar('lenha', 'f_v', 'p_lenha', 25.73, 65, { venc: addDias(hoje(), -3) })).total);
    out.push((await T.comprar('lenha', 'f_v', 'p_lenha', 27.65, 65, { venc: addDias(hoje(), -2) })).total);
    out.push((await T.comprar('lenha', 'f_e', 'p_lenha', 28.56, 80)).total);
    out.push((await T.comprar('lenha', 'f_v', 'p_lenha', 27.53, 65)).total);
    out.push((await T.comprar('lenha', 'f_p', 'p_lenha', 20, 60, { venc: addDias(hoje(), 5) })).total);
    await T.sincronizado();
    return out;
  });
  ini.push(await page.evaluate(async () => (await T.comprar('combustivel', 'f_posto', 'p_s10', 100, 6)).total));
  ini.push(await page.evaluate(async () => (await T.comprar('combustivel', 'f_posto', 'p_s10', 50, 6)).total));
  await page.evaluate(() => T.sincronizado());
  const foto = async (n, full = true) => { if (FOTOS) await page.screenshot({ path: join(FOTOS, n + '.png'), fullPage: full }); };
  const ir = async (h) => { await page.evaluate(async (h) => { SV = 'lenha'; JBNAV.ir(h); await T.dorme(1200); }, h); };
  await page.evaluate(() => {
    T.v = (s, x) => { const e = document.querySelector('.veu .modal ' + s); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
    T.ok = async (sel) => { document.querySelector('.veu .modal [data-ok]').click(); try { await T.esperar(() => !document.querySelector('.veu .modal ' + sel), 9000); } catch (e) { return false; } await T.sincronizado(); await T.dorme(700); return true; };
    /* como gerente do setor (sem o Financeiro), que é quem lança a lenha no dia a dia */
    APP.papel = 'gerente'; APP.isOwner = false; window.JB_MODULO_SRV = (m) => m !== 'financeiro';
  });
  console.log('Setor da Lenha › Pagar fornecedor (V284), como gerente');
  await ir('#/setor-lenha'); await foto('01-inicio');
  ok(await page.evaluate(() => !pode('fLenha', 'e') && CPL_LENHA.podePagar()), 'gerente não registra no Financeiro, mas paga a lenha pelo setor');
  const bt = await page.evaluate(() => { const a = [...document.querySelectorAll('#svCorpo a[href="#/lenhaPagar"]')].filter((x) => x.offsetParent); const r = a[0] && a[0].getBoundingClientRect(); return { n: a.length, y: r && r.top + scrollY, h: r && r.height }; });
  const fab = await page.evaluate(async () => { document.querySelector('#c2mob [data-jbq]').click(); await T.dorme(300); const a = document.querySelector('#jbqLanc a[href="#/lenhaPagar"]'), h = a && a.offsetParent && a.getAttribute('href'); JB_BARRA.fechar(); return h; });   /* V370: Pagar fornecedor fica dentro do + */
  ok(bt.n >= 2 && fab === '#/lenhaPagar' && bt.h >= 43, `botão "Pagar fornecedor" no início, no alto e em Contas a pagar (${JSON.stringify(bt)})`);
  await page.evaluate(() => document.querySelector('#svCorpo a[href="#/lenhaPagar"]').click()); await page.waitForTimeout(1200); await foto('02-pagar-fornecedor');
  const t1 = await page.evaluate(() => ({ t: document.querySelector('#svCorpo').innerText.replace(/\s+/g, ' '), h: location.hash, larg: document.documentElement.scrollWidth <= innerWidth + 1, alt: Math.min(...[...document.querySelectorAll('[data-lpf]')].map((b) => b.getBoundingClientRect().height)) }));
  ok(t1.h === '#/lenhaPagar' && /VASCO/.test(t1.t) && /5\.259,15/.test(t1.t) && /EDUARDO/.test(t1.t) && /8\.743,95/.test(t1.t), 'fornecedores com o que falta pagar e o total');
  ok(t1.larg && t1.alt >= 43, `cabe no celular e os botões são grandes (${t1.alt}px)`);
  /* paga acima do saldo pela tela nova, sem marcar nada */
  await page.evaluate(async () => { document.querySelector('[data-lpf="f_e"]').click(); await T.dorme(400); T.v('#cpF', 'PIX'); T.v('#cpC', '__caixa'); T.v('#cpV', '3.000,00'); await T.dorme(300); }); await foto('03-janela-acima', false);
  const p1 = await page.evaluate(async () => { const f = await T.ok('#cpV'); const x = CPL_LENHA.conta('f_e'); return { f, saldo: x.saldo, cred: x.credito }; });
  ok(p1.f && p1.saldo === 0 && Math.abs(p1.cred - 715.2) < 0.01, `R$ 3.000,00 para uma dívida de R$ 2.284,80: aceito, com R$ ${p1.cred} de crédito`);
  await foto('04-depois');
  const t2 = await page.evaluate(() => document.querySelector('#svCorpo').innerText.replace(/\s+/g, ' '));
  ok(/Sem saldo em aberto.*EDUARDO crédito de R\$\s?715,20 Adiantar/i.test(t2) && /Últimos pagamentos.*EDUARDO.*3\.000,00/i.test(t2), 'quem ficou quitado aparece para adiantar, com o crédito, e o pagamento aparece nos últimos');
  /* V285: forma que não está na lista, cadastrada dentro da própria lista */
  const nf = await page.evaluate(async () => {
    const out = {}; const cad = async (n, din) => { const m = [...document.querySelectorAll('.veu .modal')].pop(); m.querySelector('#fp62n').value = n; m.querySelector('#fp62d').value = din; m.querySelector('[data-ok]').click(); await T.esperar(() => !document.querySelector('#fp62n')); await T.dorme(200); };
    CPL_LENHA.abrirPagar('f_p'); await T.dorme(400); const s = document.querySelector('#cpF'); out.ult = s.options[s.options.length - 1].textContent;
    T.v('#cpF', 'Dinheiro'); T.v('#cpF', '__novaForma'); await T.dorme(200); out.abre = !!document.querySelector('#fp62n'); out.fica = s.value;
    [...document.querySelectorAll('.veu .modal')].pop().querySelector('[data-r="0"]').click(); await T.dorme(200); out.desiste = s.value === 'Dinheiro' && !!document.querySelector('#cpF');
    T.v('#cpF', '__novaForma'); await T.dorme(200); await cad('Nota na loja teste', 'Não'); out.val = s.value; out.semConta = document.querySelector('#cpCw').hidden;
    window.__pausa = true; return out; });
  await foto('06-forma-nova', false);
  Object.assign(nf, await page.evaluate(async () => { T.v('#cpV', '50,00'); const f = await T.ok('#cpV'); const g = CPL_LENHA.conta('f_p').pags[0]; const o = { f, forma: g.forma, sd: g.semDinheiro };
    const c = DATA.compras.find((x) => x.fornecedorId === 'f_p'); modalPagamentoV(c); await T.dorme(400); const s = document.querySelector('#mpForma'); o.lista = [...s.options].map((x) => x.value).filter((x) => /Nota na loja|__nova/.test(x)); document.querySelector('.veu .modal [data-r="0"]').click(); return o; }));
  ok(/Adicionar outra forma/.test(nf.ult) && nf.abre && nf.fica === 'Dinheiro' && nf.desiste, 'a lista termina em “+ Adicionar outra forma…”; desistir mantém a forma que estava');
  ok(nf.val === 'Nota na loja teste' && nf.semConta && nf.f && nf.forma === nf.val && nf.sd === true, `forma nova cadastrada na hora, já escolhida e gravada no pagamento, sem pedir conta quando não sai dinheiro (${JSON.stringify(nf)})`);
  ok(nf.lista.length === 2, 'a forma nova aparece também na janela da compra');
  for (const [h, id] of [['#/lenhaLancar', '#lxForma'], ['#/compra/nova', '#vdForma']]) { await ir(h); const r = await page.evaluate(async (id) => { const s = document.querySelector(id); if (!s) return 'sem lista'; const v0 = s.value; s.value = '__novaForma'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); await T.dorme(250); const m = document.querySelector('#fp62n'); if (!m) return 'não abriu'; m.value = 'Troca ' + id.slice(1); m.closest('.modal').querySelector('[data-ok]').click(); await T.esperar(() => !document.querySelector('#fp62n')); await T.dorme(500); return document.querySelector(id).value; }, id); ok(r === 'Troca ' + id.slice(1), `${h}: forma nova pela lista (${r})`); }
  /* pela compra: acima do saldo da compra quita as outras do mesmo fornecedor, começando pela que foi tocada */
  const p2 = await page.evaluate(async () => {
    const cs = DATA.compras.filter((c) => c.fornecedorId === 'f_v').sort((a, b) => a.numero - b.numero); const alvo = cs[2];
    modalPagamentoV(alvo); await T.dorme(400); T.v('#mpForma', 'PIX'); T.v('#mpConta48', '__caixa'); T.v('#mpValor', '2.000,00'); T.v('#mpMulta', '10,00'); const av = document.querySelector('#mpPassaV'); const aviso = av && !av.hidden && av.textContent;
    const f = await T.ok('#mpValor'); const x = CPL_LENHA.conta('f_v'); const at = DATA.compras.find((c) => c.id === alvo.id), pr = DATA.compras.find((c) => c.id === cs[0].id);
    return { f, aviso, saldo: x.saldo, alvo: finVenda(at).saldo, multa: at.pagamentos[0].multa, outra: finVenda(pr).pago, nMulta: DATA.compras.flatMap((c) => c.pagamentos || []).filter((p) => p.multa).length, caixa: DATA.compras.flatMap((c) => c.pagamentos || []).filter((p) => p.contaId === '__caixa').length };
  });
  ok(p2.f && /Passa do saldo/.test(p2.aviso || '') && p2.alvo === 0 && Math.abs(p2.outra - 210.55) < 0.01 && Math.abs(p2.saldo - 3259.15) < 0.01, `pela compra: R$ 2.000,00 numa compra de R$ 1.789,45 quita ela e abate R$ ${p2.outra} da mais antiga (${JSON.stringify(p2)})`);
  ok(p2.multa === 10 && p2.nMulta === 1, 'a multa informada fica uma vez só, na compra escolhida');
  /* estorno de tudo, com o crédito */
  await ir('#/lenhaPagar');
  const e1 = await page.evaluate(async () => { document.querySelector('[data-lpfe^="f_e|"]').click(); await T.dorme(400); T.v('#esM', 'valor errado'); const f = await T.ok('#esM'); const x = CPL_LENHA.conta('f_e'); return { f, saldo: x.saldo, cred: x.credito }; });
  ok(e1.f && Math.abs(e1.saldo - 2284.8) < 0.01 && e1.cred === 0, 'estornar pela tela nova devolve o saldo e cancela o crédito');
  /* fornecedor sem nenhum saldo: adiantar; a entrega seguinte já sai descontada */
  const ad = await page.evaluate(async () => { CPL_LENHA.abrirPagar('f_n'); await T.dorme(400); T.v('#cpF', 'Dinheiro'); T.v('#cpC', '__caixa'); T.v('#cpV', '500,00'); const f = await T.ok('#cpV'); const c0 = CPL_LENHA.conta('f_n').credito; const c = await T.comprar('lenha', 'f_n', 'p_lenha', 10, 80); await T.sincronizado(); return { f, c0, s: finVenda(DATA.compras.find((x) => x.id === c.id)).saldo }; });
  ok(ad.f && ad.c0 === 500 && ad.s === 300, `adiantar R$ 500 a quem não tem saldo: a entrega de R$ 800 fica com R$ ${ad.s} a pagar`);
  ok(await page.evaluate(() => DATA.fBaixaLenha.length === 0 && DATA.fTitulos.length > 0 && DATA.fTitulos.every((t) => t.setorOrigem === 'Setor da Lenha')), 'sem o Financeiro: nada gravado fora das compras e do adiantamento do Setor da Lenha');
  const rp = await page.evaluate(async () => { const h = CPL_LENHA.parecidos('f_n', 500, hoje()).length, e = CPL_LENHA.parecidos('f_e', 500, hoje()).length; const g = CPL_LENHA.conta('f_n').pags[0]; const D = CPL_LENHA.docBaixa(g, 'f_n'); return { h, e, doc: JSON.stringify(D).includes('500,00') }; });
  ok(rp.h === 1 && rp.e === 0 && rp.doc, 'aviso de pagamento repetido e comprovante continuam funcionando');
  /* combustível: a compra aceita acima do saldo; venda não muda */
  const cb = await page.evaluate(async () => { SV = 'combustivel'; const c = DATA.compras.find((x) => x.setor === 'combustivel' && x.total === 300); modalPagamentoV(c); await T.dorme(400); T.v('#mpForma', 'PIX'); T.v('#mpConta48', '__caixa'); T.v('#mpValor', '350,00'); const f = await T.ok('#mpValor'); const z = finVenda(DATA.compras.find((x) => x.id === c.id)); return { f, pago: z.pago, saldo: z.saldo, st: z.status }; });
  ok(cb.f && cb.pago === 350 && cb.saldo === 0 && cb.st === 'Pago', 'combustível: R$ 350 numa compra de R$ 300 também é aceito');
  /* V286: entrega antiga lançada depois não passa na frente das recentes em "Últimas compras" */
  await ir('#/setor-lenha');
  const uc = await page.evaluate(async () => { const v = await T.comprar('lenha', 'f_p', 'p_lenha', 5, 60); const r = DATA.compras.find((x) => x.id === v.id); await salvarOpV(r, { data: addDias(hoje(), -20) }, 'teste', []); await T.sincronizado(); SV = 'lenha'; JBNAV.ir('#/setor-lenha'); await T.dorme(1500);
    const b = [...document.querySelectorAll('#svCorpo .bloco')].find((x) => /Últimas compras/.test(x.querySelector('h3').textContent)); const L = [...b.querySelectorAll('a[href^="#/compra/"]')].map((x) => x.getAttribute('href')); return { n: L.length, tem: L.includes('#/compra/' + v.id) }; });
  ok(uc.n === 6 && !uc.tem, `“Últimas compras” segue a data da compra (${JSON.stringify(uc)})`);
  await ir('#/lenhaPagar'); await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(700); await foto('05-computador');
  await page.evaluate(() => { APP.papel = 'estoquista'; renderTela(); }); await page.waitForTimeout(600);
  ok(await page.evaluate(() => !document.querySelector('[data-lpf]') && !CPL_LENHA.podePagar()), 'quem não registra pagamentos continua sem pagar');
  ok(!erros.length, 'sem erro na página' + (erros.length ? ': ' + erros.join(' | ') : ''));
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} conferência(s) falharam.` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
