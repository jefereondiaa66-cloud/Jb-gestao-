#!/usr/bin/env node
// Teste de ponta a ponta do módulo Pneus da frota (V256, Setor de Combustível),
// no navegador, com o programa REAL (saida/claude.html) e o banco central simulado
// (scripts/lib/servidor-falso.mjs). Dados de teste, só em memória.
// Confere: entrada com nota fiscal, saldo inicial, instalação, retirada, rodízio, transferência, manutenção e
// reforma (custo sem mexer no valor de compra), estoque automático, custos, alertas, relatórios, permissões,
// cancelamento sem apagar e nenhuma coleção nova (tudo na clCtrl).
//
// Uso: node scripts/construir.mjs && node scripts/testar-pneus.mjs
// FOTOS=<pasta> guarda capturas das telas (computador e celular).
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const docs = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
  ['produtos', 'p_s10', { id: 'p_s10', setor: 'combustivel', nome: 'Diesel S10', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Combustível', tipoComb: 'Diesel' }],
  ['locais', 'l_cam', { id: 'l_cam', setor: 'combustivel', nome: 'Caminhão Teste 01', tipo: 'Caminhão', identificacao: 'ABC1D23', controleUso: 'Hodômetro (km)', situacao: 'Ativo', responsavel: 'Motorista Teste', revIntervalo: 5000, revMeses: 6 }],
  ['locais', 'l_emp', { id: 'l_emp', setor: 'combustivel', nome: 'Empilhadeira Teste', tipo: 'Empilhadeira', controleUso: 'Horímetro (horas)', situacao: 'Ativo', revIntervalo: 250 }],
  ['locais', 'l_forno', { id: 'l_forno', setor: 'lenha', nome: 'Forno 1', tipo: 'Forno', situacao: 'Ativo' }],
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
const resultados = [];
let falhas = 0;
const ERROS = [];
const ok = (c, m) => { resultados.push([c ? 'ok' : 'FALHOU', m]); console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const naoExec = (m) => { resultados.push(['não executado', m]); console.log(`  – NÃO EXECUTADO: ${m}`); };
try {
  const ctx = await browser.newContext();
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = ERROS;
  page.on('pageerror', (e) => erros.push(String(e && (process.env.PILHA ? e.stack : e.message))));
  page.on('dialog', (d) => d.accept());
  page.on('console', (m) => { if (process.env.DIAG_CONSOLE && (m.type() === 'error' || m.type() === 'warning')) ERROS.push('console: ' + m.text().slice(0, 300)); });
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

  /* utilidades dentro da página */
  await page.evaluate(() => {
    window.T = {
      esperar: async (f, ms = 8000) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (f()) return true; } catch (e) {} await new Promise((r) => setTimeout(r, 40)); } throw new Error('esperou demais: ' + f + ' | rota ' + location.hash + ' | janela: ' + ((document.querySelector('.veu .modal') || {}).textContent || '—').slice(0, 160) + ' | gaveta: ' + (GAV ? GAV.mod + '/' + GAV.id + (GAV.sujo ? ' (alterada)' : '') : '—')); },
      dorme: (ms) => new Promise((r) => setTimeout(r, ms)),
      /* o que está no banco central (simulado), seja documento solto ou agrupado */
      banco: (col) => { const out = []; window.__srv.estado.docs.forEach((d) => { if (d.colecao !== col) return; if (d.dados && d.dados.items) Object.entries(d.dados.items).forEach(([id, v]) => { if (v) out.push({ ...v, id }); }); else out.push({ ...d.dados, id: d.id }); }); return out; },
      /* confirma a janela que estiver aberta (confirmar() ou modalV()) */
      confirmarJanela: async () => { await T.esperar(() => document.querySelector('.veu .modal [data-r="1"], .veu .modal [data-ok]')); const b = document.querySelector('.veu .modal [data-r="1"]') || document.querySelector('.veu .modal [data-ok]'); b.click(); await T.dorme(150); },
      salvarGaveta: async () => { await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]')); document.querySelector('#camada [data-acao="salvar"]').click(); await T.dorme(250); if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
        const er = [...document.querySelectorAll('#camada .cmp.erro')].map((w) => (w.querySelector('.rot') || {}).textContent + ': ' + (w.querySelector('.msg') || {}).textContent); if (er.length) throw new Error('formulário não salvou: ' + er.join(' | ')); },
      escolher: (k, v) => { const el = document.querySelector('#camada [data-k="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); },
      abrirNovo: async (mod, setor, dados) => { SV = setor; PREFILL = { mod, dados }; location.hash = '#/' + mod + '/novo'; await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]')); },
      sincronizado: async () => { await T.esperar(() => !APP.central || APP.central.estado().pendentes === 0, 10000); await T.dorme(300); },
      comprar: async (setor, forn, prod, qtd, preco, extra) => {
        SV = setor; const R = novoRascunhoV(OP.compra, setor); Object.assign(R, { parteId: forn, itens: [{ produtoId: prod, qtd, preco }], condicao: 'A prazo', vencimento: hoje(), forma: 'Boleto' }, setor === 'lenha' ? { lenhaLocal: 'chao' } : {}, extra || {});
        RASC_V.compra = R; const antes = DATA.compras.length;
        /* a barra de abas às vezes volta para a aba anterior logo depois de trocar a rota: confere e tenta de novo */
        for (let k = 0; k < 4 && !(location.hash === '#/compra/nova' && document.querySelector('#vdOk')); k++) { location.hash = '#/compra/nova'; await T.dorme(900); }
        await T.esperar(() => document.querySelector('#vdOk')); document.querySelector('#vdOk').click();
        await T.esperar(() => document.querySelector('.veu .modal [data-r="1"]') || DATA.compras.length > antes); if (document.querySelector('.veu .modal [data-r="1"]')) await T.confirmarJanela();
        await T.esperar(() => DATA.compras.length > antes); await T.dorme(300); if (DATA.compras.length !== antes + 1) throw new Error('compra gravada ' + (DATA.compras.length - antes) + ' vezes'); return DATA.compras.slice().sort((a, b) => (+b.numero || 0) - (+a.numero || 0))[0];
      },
    };
  });


  console.log('Pneus da frota (V256)');
  /* 0. o módulo carregou e todas as telas abrem sem erro */
  const s0 = await page.evaluate(async () => {
    const out = { api: !!window.PNEUS_V, rotas: {} };
    for (const r of ['pneus', 'pnPneu', 'pnEstoque', 'pnNota', 'pnVeic', 'pnMov', 'pnServ', 'pnInsp', 'pnFin', 'pnRel']) {
      SV = 'combustivel'; location.hash = '#/' + r; await T.dorme(700);
      out.rotas[r] = { len: (document.querySelector('#tela, main, .conteudo') || document.body).innerText.length, abas: document.querySelectorAll('.pn-abas a').length, erro: /Cannot|undefined|NaN/.test((document.querySelector('.pn-corpo') || document.body).innerText) };
    }
    return out;
  });
  ok(s0.api, 'módulo Pneus carregou (PNEUS_V)');
  ok(Object.values(s0.rotas).every((x) => x.abas >= 8), 'barra de telas aparece em todas as rotas: ' + JSON.stringify(Object.fromEntries(Object.entries(s0.rotas).map(([k, v]) => [k, v.abas]))));
  ok(Object.values(s0.rotas).every((x) => !x.erro), 'nenhuma tela mostra undefined, NaN ou erro');

  await page.evaluate(() => {
    /* tenta salvar a gaveta e devolve os erros (sem lançar) */
    T.tentar = async () => {
      document.querySelector('#camada [data-acao="salvar"]').click(); await T.dorme(300);
      let aviso = null; if (document.querySelector('.veu .modal [data-r="1"]')) { aviso = document.querySelector('.veu .modal').innerText.slice(0, 160); await T.confirmarJanela(); await T.dorme(250); }
      return { aviso, erros: [...document.querySelectorAll('#camada .cmp.erro')].map((w) => ((w.querySelector('.rot') || {}).textContent || '') + ': ' + ((w.querySelector('.msg') || {}).textContent || '')) };
    };
    T.fechar = async () => { if (document.querySelector('#camada [data-acao="salvar"]')) { fecharRota(true); await T.dorme(300); } };
    /* abre a entrada com nota fiscal: a janela padrão de lançamento (a mesma de todo o programa) */
    T.abrirNF = async () => { SV = 'combustivel'; location.hash = '#/pnEntrada'; await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]') && document.querySelector('#camada .pn-it'), 10000); await T.dorme(300); };
    T.lin = (i, c, v) => { const el = document.querySelector('#camada .pn-it[data-i="' + i + '"] [data-c="' + c + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    T.toasts = () => [...document.querySelectorAll('.toast, #toast, .tst')].map((x) => x.innerText).join(' | ');
    T.rec = (tipo) => T.banco('clCtrl').filter((x) => x.tipo === tipo);
  });

  /* 1. desenho dos pneus do caminhão (cadastro do veículo ganha só o tipo de eixo) */
  const s1 = await page.evaluate(async () => {
    SV = 'combustivel'; location.hash = '#/pnVeic/l_cam'; await T.esperar(() => document.querySelector('.pn-lay')); await T.dorme(200);
    const antes = PNEUS_V.layoutDe(LOCAL('l_cam'));
    document.querySelector('.pn-lay').click(); await T.esperar(() => document.querySelector('#lyK'));
    const opcoes = [...document.querySelectorAll('#lyK option')].map((o) => o.value);
    document.querySelector('#lyK').value = 'truck'; document.querySelector('.veu [data-ok]').click();
    await T.esperar(() => PNEUS_V.layoutDe(LOCAL('l_cam')) === 'truck'); await T.sincronizado(); await T.dorme(400);
    const pos = PNEUS_V.posicoes(LOCAL('l_cam'));
    return { antes, opcoes, n: pos.length, cods: pos.map((p) => p.cod), svg: !!document.querySelector('.pn-svg'), grupos: document.querySelectorAll('.pn-pos').length, emp: PNEUS_V.layoutDe(LOCAL('l_emp')) };
  });
  ok(!s1.antes && s1.opcoes.includes('truck') && s1.opcoes.length >= 6, `veículo sem desenho antes (${s1.antes || 'nenhum'}) e ${s1.opcoes.length} tipos de eixo para escolher`);
  ok(s1.n >= 10 && s1.svg && s1.grupos === s1.n, `desenho do caminhão com ${s1.n} posições clicáveis (${s1.cods.slice(0, 4).join(', ')}…)`);
  ok(!s1.emp, 'a empilhadeira continua sem desenho (cada veículo tem o seu)');
  const POS = s1.cods;

  /* 2. saldo inicial: um pneu em estoque e outro já instalado (sem nota fiscal retroativa) */
  const s2 = await page.evaluate(async (POS) => {
    await T.abrirNovo('pnPneu', 'combustivel', { marca: 'Michelin', modelo: 'X Multi Z', medida: '275/80R22.5', condicao: 'Usado', valorUnit: 1500, kmInicial: 20000, vidaUtilKm: 100000, serie: 'MIC-001', dataAquisicao: addDias(hoje(), -60), situacaoInicial: 'Em estoque' });
    const rotulo = document.querySelector('#camada').innerText; await T.salvarGaveta(); await T.esperar(() => DATA.pnPneu.length === 1 && DATA.pnMov.length === 1, 10000); await T.sincronizado();
    const p1 = DATA.pnPneu[0]; const e1 = PNEUS_V.est(p1.id);
    await T.abrirNovo('pnPneu', 'combustivel', { marca: 'Michelin', modelo: 'X Multi Z', medida: '275/80 R22.5', condicao: 'Novo', valorUnit: 1800, vidaUtilKm: 100000, situacaoInicial: 'Instalado em veículo', instLocalId: 'l_cam', instPosicao: POS[0], instKm: 30000, instData: addDias(hoje(), -40), instMotorista: 'Motorista Teste', instFeitoPor: 'Borracheiro Zé' });
    const r = await T.tentar(); if (r.erros.length) return { erro: r.erros };
    await T.esperar(() => DATA.pnPneu.length === 2 && DATA.pnMov.length === 3, 10000); await T.sincronizado();
    const p2 = DATA.pnPneu.find((p) => p.id !== p1.id); const e2 = PNEUS_V.est(p2.id);
    return { texto: /Saldo inicial/.test(rotulo), c1: p1.codigo, med1: p1.medida, st1: e1.st, cond1: e1.cond, c2: p2.codigo, st2: e2.st, loc2: e2.localId, pos2: e2.posicao, km2: e2.kmInst, movs: DATA.pnMov.map((m) => m.tipoMov + (m.saldoInicial ? '*' : '')).sort().join(','), semNota: !p1.notaId && !p2.notaId, orig: p1.origem };
  }, POS);
  ok(!s2.erro, 'saldo inicial gravado sem erro' + (s2.erro ? ': ' + s2.erro.join(' | ') : ''));
  ok(s2.c1 === 'PN-0001' && s2.c2 === 'PN-0002' && s2.med1 === '275/80 R22.5', `cada pneu recebe código próprio (${s2.c1}, ${s2.c2}) e a medida é padronizada (${s2.med1})`);
  ok(s2.st1 === 'Em estoque' && s2.cond1 === 'Usado' && s2.st2 === 'Instalado' && s2.loc2 === 'l_cam' && s2.pos2 === POS[0] && s2.km2 === 30000, `saldo inicial: um em estoque (usado) e outro instalado em ${s2.loc2}, posição ${s2.pos2}, ${s2.km2} km`);
  ok(/Entrada\*/.test(s2.movs) && /Instalação\*/.test(s2.movs) && s2.semNota && /Saldo inicial/.test(s2.orig), `entradas marcadas como saldo inicial, sem nota fiscal retroativa (${s2.movs})`);

  /* 3. entrada com nota fiscal: vários pneus, cada um identificado (a nota em si é opcional: V259) */
  const s3 = await page.evaluate(async () => {
    await T.abrirNF();
    const set = (k, v) => T.escolher(k, v); const lin = T.lin;
    const tent = async () => { await T.dorme(800); const r = await T.tentar(); return { aberto: !!document.querySelector('#camada [data-acao="salvar"]'), tx: r.erros.join(' | ') + ' ' + (r.aviso || '') }; };
    const out = { campos: ['numero', 'chave', 'data', 'fornecedor', 'cnpj', 'pagamento'].every((k) => document.querySelector('#camada [data-k="' + k + '"]')) && !!document.querySelector('#camada [data-campo="arquivo"]'), janela: !!document.querySelector('.veu.jan'), partes: [...document.querySelectorAll('#camada fieldset.sec legend')].map((x) => x.textContent).join(' / ') };
    out.v1 = await tent();                                         /* nada preenchido */
    set('numero', '12345'); set('data', addDias(hoje(), -45)); set('fornecedor', 'Pneus Norte Ltda'); set('cnpj', '11222333000181'); set('pagamento', '30/60 dias');
    lin(0, 'marca', 'Pirelli'); lin(0, 'modelo', 'FG01'); lin(0, 'medida', '295/80R22.5'); lin(0, 'qtd', '3'); lin(0, 'valor', '2.000,00'); lin(0, 'vida', '90000'); lin(0, 'series', 'S1\nS2');
    out.v2 = await tent();                                         /* 3 pneus mas 2 séries */
    lin(0, 'series', 'S1\nS2\nS3');
    set('chave', '123');
    out.v3 = await tent();                                         /* chave curta */
    set('chave', '');
    document.querySelector('#camada [data-nfadd]').click(); await T.dorme(250);
    lin(1, 'marca', 'Goodyear'); lin(1, 'modelo', 'Armor Max'); lin(1, 'medida', '275/80R22.5'); lin(1, 'qtd', '2'); lin(1, 'valor', '1.500,00');
    out.total = document.querySelector('#camada #nfTot').innerText;
    out.remove = !!document.querySelector('#camada [data-nfrm]');
    out.valores = [0, 1].map((i) => document.querySelector('#camada .pn-it[data-i="' + i + '"] [data-c="marca"]').value).join(',');
    const antes = DATA.pnPneu.length; await T.dorme(800); await T.salvarGaveta();
    await T.esperar(() => DATA.pnNota.length === 1 && DATA.pnPneu.length === antes + 5 && DATA.pnMov.length === 3 + 5, 15000); await T.sincronizado(); await T.dorme(400);
    const nf = DATA.pnNota[0]; const novos = DATA.pnPneu.filter((p) => p.notaId === nf.id).sort((a, b) => a.codigo.localeCompare(b.codigo));
    out.nf = { numero: nf.numero, qtd: nf.qtd, total: nf.total, forn: nf.fornecedor, cnpj: nf.cnpj, pag: nf.pagamento, itens: (nf.itens || []).length, semRascunho: !('linhas' in nf) && !('_novo' in nf) };
    out.novos = novos.map((p) => [p.codigo, p.marca, p.serie || '', p.valorUnit, PNEUS_V.est(p.id).st].join('|'));
    out.entradas = DATA.pnMov.filter((m) => m.notaId === nf.id && m.tipoMov === 'Entrada').length;
    out.dup = await (async () => { await T.abrirNF(); set('numero', '12345'); set('fornecedor', 'Pneus Norte Ltda'); lin(0, 'marca', 'X'); lin(0, 'modelo', 'Y'); lin(0, 'medida', '1'); lin(0, 'valor', '10,00'); const r = await tent(); fecharRota(true); await T.dorme(300); return r; })();
    out.tiposBanco = T.banco('clCtrl').map((x) => x.tipo).filter((v, i, a) => a.indexOf(v) === i).sort().join(',');
    return out;
  });
  ok(s3.janela && /Nota fiscal/.test(s3.partes) && /Pneus da nota/.test(s3.partes), `a entrada abre na janela padrão de lançamento, em partes (${s3.partes})`);
  ok(s3.campos, 'a entrada pede número, chave de acesso, arquivo da nota, fornecedor, CNPJ e condição de pagamento');
  ok(s3.v1.aberto && !/número da nota/i.test(s3.v1.tx) && !/fornecedor/i.test(s3.v1.tx) && /marca/i.test(s3.v1.tx), 'número e fornecedor da nota não são mais exigidos; a recusa é só pelos dados do pneu (marca, modelo, medida, valor)');
  ok(s3.v2.aberto && /série/i.test(s3.v2.tx), 'três pneus e duas séries: recusa e pede uma série por pneu');
  ok(s3.v3.aberto && /44/.test(s3.v3.tx), 'chave de acesso com menos de 44 dígitos é recusada');
  ok(s3.valores === 'Pirelli,Goodyear' && /5/.test(s3.total) && /9\.000,00/.test(s3.total), `total da nota calculado na tela: ${s3.total.replace(/\n/g, ' ')}`);
  ok(s3.nf.numero === '12345' && s3.nf.qtd === 5 && s3.nf.total === 9000 && s3.nf.itens === 2 && s3.nf.cnpj === '11222333000181' && s3.nf.pag === '30/60 dias' && s3.nf.semRascunho, `nota gravada: nº ${s3.nf.numero}, ${s3.nf.qtd} pneus, ${s3.nf.total} reais, ${s3.nf.itens} itens, CNPJ e pagamento`);
  ok(s3.novos.length === 5 && s3.novos[0].startsWith('PN-0003|Pirelli|S1|2000|Em estoque') && s3.novos[2].startsWith('PN-0005|Pirelli|S3|2000') && s3.novos[3].startsWith('PN-0006|Goodyear||1500'), `cada pneu da nota tem código, série e valor próprios: ${s3.novos.join(' · ')}`);
  ok(s3.entradas === 5, 'cada pneu da nota ganhou o seu movimento de entrada no estoque');
  ok(s3.dup.aberto && /já foi lançada/i.test(s3.dup.tx), 'a mesma nota do mesmo fornecedor não entra duas vezes');
  ok(s3.tiposBanco === 'pnMov,pnNota,pnPneu', `tudo gravado na coleção clCtrl (${s3.tiposBanco}); nenhuma coleção nova`);


  /* 4. instalação, rodízio, retirada: cada movimento exige responsável, motivo, km e atualiza o estoque sozinho */
  await page.evaluate(() => {
    T.lancar = async (mod, pre, campos) => {
      await T.abrirNovo(mod, 'combustivel', pre);
      for (const [k, v] of campos) { T.escolher(k, v); await T.dorme(70); }
      const r = await T.tentar();
      if (r.erros.length) await T.fechar(); else { await T.dorme(400); await T.sincronizado(); }
      return r;
    };
    T.pn = (cod) => DATA.pnPneu.find((p) => p.codigo === cod);
    T.est = (cod) => { const e = PNEUS_V.est(T.pn(cod).id); return { st: e.st, loc: e.localId || '', pos: e.posicao || '', cond: e.cond }; };
  });
  const s4 = await page.evaluate(async (POS) => {
    const o = {}; const id3 = T.pn('PN-0003').id, id4 = T.pn('PN-0004').id, id1 = T.pn('PN-0001').id;
    const d = (n) => addDias(hoje(), n);
    /* sem responsável, sem km e sem motivo: recusa */
    await T.abrirNovo('pnMov', 'combustivel', { tipoMov: 'Instalação', pneuId: id3 });
    T.escolher('localId', 'l_cam'); T.escolher('posicao', POS[2]); T.escolher('motorista', ''); T.escolher('km', ''); T.escolher('data', d(-30)); T.escolher('hora', '08:00');
    const r0 = await T.tentar(); await T.fechar(); o.faltas = r0.erros.join(' | ');
    /* posição já ocupada: a regra do formulário recusa */
    const ve = MODS.pnMov.validar({ tipoMov: 'Instalação', pneuId: id3, localId: 'l_cam', posicao: POS[0], km: 30500, motorista: 'X', motivo: 'Outro', data: d(-30), hora: '08:00' });
    o.ocupada = ve.posicao || '';
    /* instalar de verdade */
    const r1 = await T.lancar('pnMov', { tipoMov: 'Instalação', pneuId: id3 }, [['localId', 'l_cam'], ['posicao', POS[2]], ['km', 30500], ['motivo', 'Pneu novo no veículo'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-30)], ['hora', '08:00']]);
    o.r1 = r1.erros.join(' | '); o.e3 = T.est('PN-0003');
    const r2 = await T.lancar('pnMov', { tipoMov: 'Instalação', pneuId: id4 }, [['localId', 'l_cam'], ['posicao', POS[3]], ['km', 30600], ['motivo', 'Pneu novo no veículo'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-29)], ['hora', '08:00']]);
    const r3 = await T.lancar('pnMov', { tipoMov: 'Instalação', pneuId: id1 }, [['localId', 'l_cam'], ['posicao', POS[5]], ['km', 30700], ['motivo', 'Substituição por desgaste'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-28)], ['hora', '08:00']]);
    o.r23 = r2.erros.concat(r3.erros).join(' | '); o.e4 = T.est('PN-0004'); o.e1 = T.est('PN-0001');
    o.estoque = PNEUS_V.resumo().estoque; o.inst = PNEUS_V.resumo().instalados;
    /* o pneu instalado não aparece mais para instalar de novo */
    await T.abrirNovo('pnMov', 'combustivel', { tipoMov: 'Instalação' });
    o.opcoes = [...document.querySelectorAll('#camada [data-k="pneuId"] option')].map((x) => x.textContent).join(' || '); await T.fechar();
    /* rodízio: PN-0003 troca de lugar com PN-0004 */
    const r4 = await T.lancar('pnMov', { tipoMov: 'Rodízio', pneuId: id3 }, [['posicaoDest', POS[3]], ['km', 31000], ['motivo', 'Rodízio de posição'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-20)], ['hora', '09:00']]);
    o.r4 = r4.erros.join(' | '); o.e3b = T.est('PN-0003'); o.e4b = T.est('PN-0004'); o.movsRod = DATA.pnMov.filter((m) => m.tipoMov === 'Rodízio').length;
    return o;
  }, POS);
  ok(/responsável/i.test(s4.faltas) && /(km|leitura|hodômetro)/i.test(s4.faltas), `instalação sem responsável e sem km é recusada: ${s4.faltas}`);
  ok(/ocupad|já tem|já está/i.test(s4.ocupada), `posição ocupada é recusada: ${s4.ocupada}`);
  ok(!s4.r1 && s4.e3.st === 'Instalado' && s4.e3.loc === 'l_cam' && s4.e3.pos === POS[2], `instalação atualiza o pneu: PN-0003 em ${s4.e3.pos} de ${s4.e3.loc}`);
  ok(!s4.r23 && s4.e4.pos === POS[3] && s4.e1.pos === POS[5] && s4.e1.st === 'Instalado', 'outros dois pneus instalados (PN-0004 e PN-0001, que saiu do estoque)');
  ok(s4.inst === 4 && s4.estoque === 3, `estoque atualizado sozinho: ${s4.inst} instalados e ${s4.estoque} em estoque`);
  ok(!/PN-0003|PN-0004|PN-0001|PN-0002/.test(s4.opcoes), `pneu já instalado não aparece para instalar de novo (${s4.opcoes.slice(0, 120)})`);
  ok(!s4.r4 && s4.e3b.pos === POS[3] && s4.e4b.pos === POS[2] && s4.movsRod === 2, `rodízio troca os dois pneus de lugar (PN-0003 em ${s4.e3b.pos}, PN-0004 em ${s4.e4b.pos}) com 2 lançamentos`);

  /* 5. retirada com destino, manutenção com custo, retorno, transferência, envio e descarte */
  const s5 = await page.evaluate(async (POS) => {
    const o = {}; const d = (n) => addDias(hoje(), n); const id2 = T.pn('PN-0002').id, id1 = T.pn('PN-0001').id, id5 = T.pn('PN-0005').id, id6 = T.pn('PN-0006').id, id7 = T.pn('PN-0007').id;
    /* retirada sem destino: recusa */
    await T.abrirNovo('pnMov', 'combustivel', { tipoMov: 'Retirada', pneuId: id2 });
    T.escolher('km', 40000); T.escolher('motivo', 'Vai para conserto ou reforma'); T.escolher('data', d(-10)); T.escolher('hora', '08:00');
    const r0 = await T.tentar(); await T.fechar(); o.semDestino = r0.erros.join(' | ');
    const r1 = await T.lancar('pnMov', { tipoMov: 'Retirada', pneuId: id2 }, [['destino', 'Manutenção'], ['km', 40000], ['motivo', 'Vai para conserto ou reforma'], ['motorista', 'Motorista Teste'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-10)], ['hora', '08:00']]);
    o.r1 = r1.erros.join(' | '); o.e2 = T.est('PN-0002'); o.km2 = PNEUS_V.vida(T.pn('PN-0002')).km;
    /* serviço com valor: soma no custo e não muda o valor de compra */
    const antes = T.pn('PN-0002').valorUnit;
    const r2 = await T.lancar('pnServ', { pneuId: id2 }, [['tipoServ', 'Conserto'], ['situacao', 'Concluído'], ['dataEntrada', d(-9)], ['dataConclusao', d(-8)], ['fornecedor', 'Borracharia Silva'], ['valor', 350], ['descricao', 'Vulcanização de furo na banda']]);
    o.r2 = r2.erros.join(' | ') + (r2.aviso ? ' [aviso: ' + r2.aviso.slice(0, 60) + ']' : '');
    await T.esperar(() => DATA.pnServ.length === 1); const c2 = PNEUS_V.custo(T.pn('PN-0002'));
    o.custo = { aq: c2.aq, man: c2.man, total: c2.total }; o.valorUnitDepois = T.pn('PN-0002').valorUnit; o.valorUnitAntes = antes;
    o.bancoValor = T.rec('pnPneu').find((p) => p.codigo === 'PN-0002').valorUnit;
    o.alertaComp = PNEUS_V.alertas().some((a) => a.tipo === 'Comprovante pendente');
    o.ainda = T.est('PN-0002').st;
    const r3 = await T.lancar('pnMov', { tipoMov: 'Retorno', pneuId: id2 }, [['condicao', 'Usado'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-7)], ['hora', '10:00']]);
    o.r3 = r3.erros.join(' | '); o.e2b = T.est('PN-0002');
    /* retirada com destino estoque, depois de muitos km: perto do fim da vida útil */
    const r4 = await T.lancar('pnMov', { tipoMov: 'Retirada', pneuId: id1 }, [['destino', 'Estoque'], ['km', 105000], ['motivo', 'Substituição por desgaste'], ['motorista', 'Motorista Teste'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-5)], ['hora', '08:00']]);
    o.r4 = r4.erros.join(' | '); o.e1 = T.est('PN-0001'); o.v1 = PNEUS_V.vida(T.pn('PN-0001'));
    o.alertaVida = PNEUS_V.alertas().filter((a) => a.tipo === 'Fim da vida útil').map((a) => a.titulo).join(',');
    /* transferência para a empilhadeira (outro cadastro de veículo, com o seu desenho) */
    await window.gravarRegistro('locais', { ...LOCAL('l_emp'), pnLayout: 'maquina', pnEstepes: 0 }, LOCAL('l_emp'), false); await T.dorme(300);
    const r5 = await T.lancar('pnMov', { tipoMov: 'Instalação', pneuId: id5 }, [['localId', 'l_cam'], ['posicao', POS[1]], ['km', 105100], ['motivo', 'Pneu novo no veículo'], ['motorista', 'Motorista Teste'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-4)], ['hora', '08:00']]);
    const posEmp = PNEUS_V.posicoes(LOCAL('l_emp'))[0].cod;
    const r6 = await T.lancar('pnMov', { tipoMov: 'Transferência', pneuId: id5 }, [['localDestId', 'l_emp'], ['posicaoDest', posEmp], ['km', 105200], ['kmDest', 1200], ['motivo', 'Troca de veículo'], ['motorista', 'Operador Teste'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-3)], ['hora', '08:00']]);
    o.r56 = r5.erros.concat(r6.erros).join(' | '); o.e5 = T.est('PN-0005'); o.posEmp = posEmp; o.km5 = PNEUS_V.vida(T.pn('PN-0005')).km;
    /* envio para reforma e descarte direto do estoque */
    const r7 = await T.lancar('pnMov', { tipoMov: 'Envio', pneuId: id6 }, [['destino', 'Reforma'], ['feitoPor', 'Borracheiro Zé'], ['data', d(-20)], ['hora', '08:00']]);
    o.r7 = r7.erros.join(' | '); o.e6 = T.est('PN-0006');
    const r8 = await T.lancar('pnMov', { tipoMov: 'Descarte', pneuId: id7 }, [['feitoPor', 'Borracheiro Zé'], ['data', d(-1)], ['hora', '08:00'], ['obs', 'Corte na lateral']]);
    o.r8 = r8.erros.join(' | '); o.e7 = T.est('PN-0007'); o.total = DATA.pnPneu.length; o.res = PNEUS_V.resumo();
    return o;
  }, POS);
  ok(/destino/i.test(s5.semDestino), `retirada sem destino é recusada: ${s5.semDestino}`);
  ok(!s5.r1 && s5.e2.st === 'Em manutenção' && s5.km2 === 10000, `retirada com destino Manutenção: PN-0002 ${s5.e2.st}, rodou ${s5.km2} km no veículo`);
  ok(!/Cannot|erro/i.test(s5.r2) && s5.custo.aq === 1800 && s5.custo.man === 350 && s5.custo.total === 2150, `serviço de R$ 350 entra no custo do pneu: compra ${s5.custo.aq} + serviço ${s5.custo.man} = ${s5.custo.total}`);
  ok(s5.valorUnitDepois === s5.valorUnitAntes && s5.bancoValor === 1800, `valor de compra do pneu continua ${s5.bancoValor} no cadastro e no banco central`);
  ok(s5.alertaComp, 'serviço sem comprovante vira alerta "Comprovante pendente"');
  ok(!s5.r3 && s5.ainda === 'Em manutenção' && s5.e2b.st === 'Em estoque' && s5.e2b.cond === 'Usado', 'retorno devolve o pneu ao estoque (condição usado)');
  ok(!s5.r4 && s5.e1.st === 'Em estoque' && s5.v1.km === 74300 && s5.v1.total === 94300 && /PN-0001/.test(s5.alertaVida), `PN-0001 rodou ${s5.v1.km} km aqui (${s5.v1.total} com os anteriores) e gerou alerta de fim da vida útil`);
  ok(!s5.r56 && s5.e5.st === 'Instalado' && s5.e5.loc === 'l_emp' && s5.e5.pos === s5.posEmp, `transferência: PN-0005 foi do caminhão para ${s5.e5.loc}, posição ${s5.e5.pos}`);
  ok(!s5.r7 && s5.e6.st === 'Em reforma', 'envio para reforma tira o pneu do estoque');
  ok(!s5.r8 && s5.e7.st === 'Descartado' && s5.total === 7, `descarte muda a situação e nada é apagado (${s5.total} pneus continuam cadastrados)`);


  /* 6. estoque, inspeção, alertas e ajuste dos alertas */
  const s6 = await page.evaluate(async () => {
    const o = {}; const d = (n) => addDias(hoje(), n);
    const R = PNEUS_V.resumo(); o.res = { total: R.total, estoque: R.estoque, usados: R.usados, inst: R.instalados, manut: R.manut, reforma: R.reforma, desc: R.desc, inv: R.valorInv, vEst: R.valorEst, vInst: R.valorInst, medio: R.custoMedio };
    const r1 = await T.lancar('pnInsp', { pneuId: T.pn('PN-0004').id }, [['data', d(-2)], ['sulco', 2.5], ['pressao', 100], ['desgaste', 85], ['estado', 'Ruim'], ['responsavel', 'Inspetor Teste']]);
    o.r1 = r1.erros.join(' | '); await T.esperar(() => DATA.pnInsp.length === 1);
    const A = PNEUS_V.alertas(); o.tipos = [...new Set(A.map((a) => a.tipo))].sort().join(','); o.titulos = A.map((a) => a.tipo + ': ' + a.titulo).join(' ## ');
    o.pend = window.LEMBRETES_V61().filter((x) => x.mod === 'pneus').length;
    /* ajuste dos alertas: inspeção a cada 10 dias deixa o caminhão pendente */
    PNEUS_V.modalCfg(); await T.esperar(() => document.querySelector('#cgInsp'));
    document.querySelector('#cgInsp').value = '10'; document.querySelector('#cgEst').value = '-3';
    document.querySelector('.veu [data-ok]').click(); await T.dorme(400); o.cfgRecusa = T.toasts(); 
    document.querySelector('#cgEst').value = '2'; await T.dorme(800); document.querySelector('.veu [data-ok]').click();
    await T.esperar(() => DATA.pnCfg.length === 1); await T.sincronizado();
    o.cfg = DATA.pnCfg[0].diasInsp; o.pendInsp = PNEUS_V.alertas().filter((a) => a.tipo === 'Inspeção pendente').map((a) => a.titulo).join(',');
    return o;
  });
  ok(s6.res.total === 6 && s6.res.estoque === 2 && s6.res.usados === 2 && s6.res.inst === 3 && s6.res.manut === 0 && s6.res.reforma === 1 && s6.res.desc === 1, `contagem do estoque: ${JSON.stringify(s6.res)}`);
  ok(s6.res.inv === 12300 && s6.res.vEst === 3300 && s6.res.vInst === 6000 && s6.res.medio === 1800, `valores: investido ${s6.res.inv}, em estoque ${s6.res.vEst}, instalado ${s6.res.vInst}, custo médio ${s6.res.medio}`);
  ok(!s6.r1, 'inspeção registrada (sulco, pressão, desgaste, estado e quem inspecionou)');
  ok(/Estoque baixo/.test(s6.tipos) && /295\/80 R22\.5/.test(s6.titulos), `alerta de estoque baixo pela medida: ${(s6.titulos.match(/Estoque baixo: [^#]*/) || [''])[0].trim()}`);
  ok(/Desgaste elevado: PN-0004/.test(s6.titulos), 'alerta de desgaste elevado vem da inspeção (sulco 2,5 mm, estado ruim)');
  ok(/Fim da vida útil: Perto da vida útil: PN-0001|Perto da vida útil: PN-0001/.test(s6.titulos), 'alerta de km perto do fim da vida útil');
  ok(/Pneu parado na reforma: PN-0006/.test(s6.titulos) && /Comprovante pendente/.test(s6.tipos), 'pneu parado na reforma há 20 dias e comprovante pendente também alertam');
  ok(s6.pend >= 4, `os alertas aparecem também em PENDÊNCIAS (${s6.pend})`);
  ok(/mínimo|entre 0/i.test(s6.cfgRecusa) || /Estoque mínimo/.test(s6.cfgRecusa), 'ajuste de alerta com valor inválido é recusado');
  ok(s6.cfg === 10 && /Caminhão Teste 01/.test(s6.pendInsp), `ajuste salvo (inspeção a cada ${s6.cfg} dias) e o caminhão passou a ter inspeção pendente`);

  /* 7. telas: estoque, ficha com histórico completo, veículo com custos, custos e relatórios */
  const s7 = await page.evaluate(async () => {
    const o = {}; SV = 'combustivel';
    location.hash = '#/pnEstoque'; await T.esperar(() => document.querySelector('.pn-tbl')); await T.dorme(200);
    const tx = document.querySelector('.pn-corpo').innerText; o.estoque = { modelos: document.querySelectorAll('.pn-tbl')[0].querySelectorAll('tbody tr').length, baixo: /Estoque baixo/.test(tx), kpi: /Disponíveis[\s\S]{0,20}2/.test(tx) };
    location.hash = '#/pnFicha/' + T.pn('PN-0002').id; await T.esperar(() => document.querySelector('.pn-tl')); await T.dorme(200);
    const f = document.querySelector('.pn-corpo').innerText; o.ficha = { eventos: document.querySelectorAll('.pn-tl li').length, compra: /1\.800,00/.test(f), serv: /350,00/.test(f), total: /2\.150,00/.test(f), tipos: ['Entrada', 'Instalação', 'Retirada', 'Conserto', 'Retorno'].filter((t) => f.includes(t)).length, acao: !!document.querySelector('.pn-inst'), cancelar: document.querySelectorAll('[data-cmov]').length };
    location.hash = '#/pnVeic/l_cam'; await T.esperar(() => document.querySelector('.pn-svg')); await T.dorme(200);
    const cv = PNEUS_V.custoVeic(LOCAL('l_cam')); o.veic = { inst: cv.inst, aqInst: cv.aqInst, serv: cv.serv, km: cv.km, cpk: cv.cpk != null && cv.cpk > 0, aloc: cv.aloc, posicoes: document.querySelectorAll('.pn-pos').length, cheias: document.querySelectorAll('.pn-pos:not(.vazio)').length, verm: document.querySelectorAll('.pn-pos.pe').length + document.querySelectorAll('.pn-pos.at').length, hist: document.querySelectorAll('.pn-corpo .lst li').length };
    document.querySelector('.pn-pos:not(.vazio)').dispatchEvent(new Event('click', { bubbles: true })); await T.esperar(() => document.querySelector('.pn-pop')); o.pop = document.querySelector('.veu').innerText.includes('Retirar'); document.querySelector('.veu [data-r="0"]').click(); await T.dorme(100);
    location.hash = '#/pnFin'; await T.esperar(() => document.querySelector('.pn-tbl')); await T.dorme(200);
    const c = document.querySelector('.pn-corpo').innerText; o.custos = { invest: /12\.300,00/.test(c), serv: /350,00/.test(c), veiculo: /Caminhão Teste 01/.test(c), barras: document.querySelectorAll('.pn-bl').length };
    location.hash = '#/pneus'; await T.esperar(() => document.querySelector('.pn-hero .kpi')); await T.dorme(200);
    o.painel = { kpis: document.querySelectorAll('.pn-hero .kpi').length, alertas: document.querySelectorAll('.pn-corpo .lst li').length > 3, botoes: ['.pn-nf', '.pn-troca', '.pn-mov', '.pn-serv', '.pn-insp', '.pn-saldo', '.pn-cfg'].filter((s) => document.querySelector(s)).length };
    location.hash = '#/pnPneu'; await T.esperar(() => document.querySelector('.pn-card')); await T.dorme(200);
    o.inv = { cards: document.querySelectorAll('.pn-card').length };
    const q = document.querySelector('[data-pnq]'); q.value = 'goodyear'; q.dispatchEvent(new Event('input', { bubbles: true })); await T.dorme(150); o.inv.busca = document.querySelectorAll('.pn-card').length;
    q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-pnf] button[data-k="Instalado"]').click(); await T.dorme(150); o.inv.instalados = document.querySelectorAll('.pn-card').length;
    return o;
  });
  ok(s7.estoque.modelos === 3 && s7.estoque.baixo && s7.estoque.kpi, `estoque por modelo (${s7.estoque.modelos} modelos), alerta de mínimo e total disponível`);
  ok(s7.ficha.eventos >= 5 && s7.ficha.tipos === 5 && s7.ficha.compra && s7.ficha.serv && s7.ficha.total, `ficha do pneu: ${s7.ficha.eventos} eventos (entrada, instalação, retirada, conserto, retorno) e custo 1.800 + 350 = 2.150`);
  ok(s7.ficha.acao && s7.ficha.cancelar === 1, 'ficha mostra a ação certa para o estado (instalar) e só o último lançamento pode ser cancelado');
  ok(s7.veic.posicoes === 11 && s7.veic.cheias === 2 && s7.veic.inst === 2 && s7.veic.aqInst === 4000 && s7.veic.serv === 350, `veículo: ${s7.veic.cheias} de ${s7.veic.posicoes} posições ocupadas, investido ${s7.veic.aqInst}, serviços ${s7.veic.serv}`);
  ok(s7.veic.km === 75200 && s7.veic.cpk && s7.veic.aloc >= 3650, `custo acumulado do veículo ${s7.veic.aloc.toFixed(2)} e custo por km calculado (${s7.veic.km} km com pneus)`);
  ok(s7.veic.verm >= 1 && s7.pop, 'desenho colore o pneu em alerta e abre o menu do pneu (retirar, rodízio, inspeção, serviço)');
  ok(s7.custos.invest && s7.custos.serv && s7.custos.veiculo && s7.custos.barras === 12, 'tela de custos: investido, serviços, custo por veículo e compras dos últimos 12 meses');
  ok(s7.painel.kpis === 7 && s7.painel.alertas && s7.painel.botoes === 7, 'painel com 7 indicadores (agora com o valor de mercado), alertas e os 7 botões de ação (agora com Instalar / saída de pneu)');
  ok(s7.inv.cards === 7 && s7.inv.busca === 2 && s7.inv.instalados === 3, `inventário: ${s7.inv.cards} pneus, busca "goodyear" acha ${s7.inv.busca}, filtro Instalados mostra ${s7.inv.instalados}`);


  /* 8. relatórios: os 12, com filtros, em documento e em tela */
  const s8 = await page.evaluate(async () => {
    const o = { rel: {}, filtros: {} }; const base = { ini: '', fim: '', localId: '', marca: '', modelo: '', situacao: '', pneuId: '' };
    for (const def of PNEUS_V.RELS) {
      try {
        const R = def.fn({ ...base, pneuId: def.id === 'historico' ? T.pn('PN-0002').id : '' });
        const D = PNEUS_V.docRel(def, { ...base });
        o.rel[def.id] = { n: R.secoes[0].rows.length, secoes: R.secoes.length, blocos: (D.blocos || []).length, cols: R.secoes[0].cols.length, largura: R.secoes[0].rows.every((r) => r.length === R.secoes[0].cols.length) };
      } catch (e) { o.rel[def.id] = { erro: String(e && e.message) }; }
    }
    o.nMov = DATA.pnMov.length;
    const inv = PNEUS_V.RELS.find((r) => r.id === 'inv');
    o.filtros = { inst: inv.fn({ ...base, situacao: 'Instalado' }).secoes[0].rows.length, marca: inv.fn({ ...base, marca: 'Pirelli' }).secoes[0].rows.length, emp: inv.fn({ ...base, localId: 'l_emp' }).secoes[0].rows.length };
    const comp = PNEUS_V.RELS.find((r) => r.id === 'compras'); o.filtros.periodoFora = comp.fn({ ...base, ini: addDias(hoje(), -10) }).secoes[0].rows.length; o.filtros.periodoDentro = comp.fn({ ...base, ini: addDias(hoje(), -60), fim: addDias(hoje(), -30) }).secoes[0].rows.length;
    /* na tela: cada cartão abre a pré-visualização sem erro e o botão oferece ver, imprimir/PDF e Excel */
    SV = 'combustivel'; location.hash = '#/pnRel'; await T.esperar(() => document.querySelector('.pn-relc')); o.cartoes = document.querySelectorAll('.pn-relc').length; o.tela = [];
    for (const c of [...document.querySelectorAll('.pn-relc')]) { const id = c.dataset.rel; document.querySelector('.pn-relc[data-rel="' + id + '"]').click(); await T.dorme(250); const tx = document.querySelector('.pn-corpo').innerText; o.tela.push(id + ':' + (/undefined|NaN|\[object/.test(tx) ? 'ERRO' : 'ok') + ':' + document.querySelectorAll('[data-previa] tbody tr').length); }
    document.querySelector('.pn-relc[data-rel="inv"]').click(); await T.dorme(250); document.querySelector('[data-gerar]').click(); await T.dorme(250); const m = document.body.innerText; o.menu = { ver: /Visualizar/.test(m), xls: /Exportar Excel/.test(m) };
    return o;
  });
  const R8 = s8.rel;
  ok(Object.values(R8).every((r) => !r.erro && r.blocos > 0 && r.largura) && Object.keys(R8).length === 13, `13 relatórios (os 12 pedidos e as movimentações) montam em documento, com colunas alinhadas ${Object.entries(R8).filter(([, r]) => r.erro).map(([k, r]) => k + ': ' + r.erro).join('; ')}`);
  ok(R8.inv.n === 7 && R8.caminhao.n === 2 && R8.estoque.n === 2 && R8.instalados.n === 3 && R8.manut.n === 1 && R8.compras.n === 1 && R8.fornecedores.n === 1 && R8.gastos.n === 2 && R8.descartados.n === 1, `linhas: inventário ${R8.inv.n}, por caminhão ${R8.caminhao.n}, estoque ${R8.estoque.n}, instalados ${R8.instalados.n}, manutenção ${R8.manut.n}, compras ${R8.compras.n}, fornecedor ${R8.fornecedores.n}, gastos ${R8.gastos.n}, descartados ${R8.descartados.n}`);
  ok(R8.historico.n === 5 && R8.limite.n >= 2 && R8.frota.secoes === 3 && R8.mov.n === s8.nMov, `histórico de um pneu (${R8.historico.n} eventos), próximos do limite (${R8.limite.n}), custo da frota (${R8.frota.secoes} quadros), movimentações (${R8.mov.n})`);
  ok(s8.filtros.inst === 3 && s8.filtros.marca === 3 && s8.filtros.emp === 1 && s8.filtros.periodoFora === 0 && s8.filtros.periodoDentro === 1, `filtros funcionam: situação ${s8.filtros.inst}, marca ${s8.filtros.marca}, veículo ${s8.filtros.emp}, período ${s8.filtros.periodoDentro}/${s8.filtros.periodoFora}`);
  ok(s8.cartoes === 13 && s8.tela.every((x) => /:ok:/.test(x)) && s8.menu.ver && s8.menu.xls, `tela de relatórios: 13 cartões sem erro, menu com visualizar, imprimir/PDF e Excel (${s8.tela.join(' ')})`);

  /* 9. permissões por perfil */
  const s9 = await page.evaluate(async () => {
    const o = {}; const antes = APP.papel; const mv = DATA.pnMov[DATA.pnMov.length - 1];
    for (const p of ['admin', 'gerente', 'estoquista', 'financeiro', 'visitante']) { APP.papel = p; o[p] = { v: pode('pneus', 'v'), e: pode('pnMov', 'e'), nf: pode('pnNota', 'e'), canc: PNEUS_V.podeCancelar(DATA.pnMov.find((m) => m.tipoMov === 'Retorno')).ok }; }
    APP.papel = 'financeiro'; SV = 'combustivel'; location.hash = '#/pnPneu'; await T.dorme(400); renderTela(); await T.dorme(400);
    o.finTela = { cards: document.querySelectorAll('.pn-card').length, botaoNF: !!document.querySelector('.pn-nf'), botaoSaldo: !!document.querySelector('.pn-saldo') };
    let bloq = ''; try { PNEUS_V.modalNota(); await T.dorme(200); bloq = T.toasts(); } catch (e) { bloq = 'erro ' + e.message; }
    o.nfBloqueada = /não pode/i.test(bloq) && !document.querySelector('#camada .pn-it') && !document.querySelector('.veu .pn-lin');
    APP.papel = antes; renderTela(); await T.dorme(300);
    return o;
  });
  ok(s9.admin.v && s9.admin.e && s9.gerente.e && s9.estoquista.e && !s9.financeiro.e && s9.financeiro.v && !s9.visitante.v, `perfis: admin, gerente e estoquista lançam; financeiro só consulta; visitante não vê (${JSON.stringify(Object.fromEntries(Object.entries(s9).filter(([k]) => ['admin', 'financeiro', 'visitante'].includes(k)).map(([k, v]) => [k, +v.v + '' + +v.e])))})`);
  ok(s9.admin.canc && s9.gerente.canc && !s9.estoquista.canc && !s9.financeiro.canc, 'só administrador e gerente cancelam lançamento');
  ok(s9.finTela.cards > 0 && !s9.finTela.botaoNF && !s9.finTela.botaoSaldo && s9.nfBloqueada, 'perfil só de consulta vê o inventário, não vê os botões de lançar e não abre a entrada: ' + JSON.stringify([s9.finTela, s9.nfBloqueada]));

  /* 10. com o envio de arquivos liberado: a foto do pneu continua obrigatória; a nota fiscal é opcional e, se faltar, fica pendente */
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const s10a = await page.evaluate(async () => {
    window.__up = 0; APP.assets = { upload: async (f) => { window.__up++; return { id: 'blob_' + window.__up, contentType: f.type, sizeBytes: f.size }; } };
    await T.abrirNF();
    T.escolher('numero', '777'); T.escolher('data', addDias(hoje(), -1)); T.escolher('fornecedor', 'Pneus Norte Ltda');
    T.lin(0, 'marca', 'Bridgestone'); T.lin(0, 'modelo', 'M729'); T.lin(0, 'medida', '295/80R22.5'); T.lin(0, 'qtd', '1'); T.lin(0, 'valor', '2.100,00');
    await T.dorme(800); const r = await T.tentar();
    return { semArquivo: r.erros.join(' | '), notas: DATA.pnNota.length };
  });
  await page.setInputFiles('#camada [data-campo="arquivo"] input[type=file]', { name: 'nota777.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 teste') });
  await page.waitForFunction(() => /nota777/.test(document.querySelector('#camada [data-campo="arquivo"]').innerText), null, { timeout: 8000 });
  const s10b = await page.evaluate(async () => { await T.dorme(800); const r = await T.tentar(); return { semFoto: r.erros.join(' | '), notas: DATA.pnNota.length }; });
  await page.setInputFiles('#camada [data-nffoto="0"]', { name: 'pneu.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => /Foto anexada/.test(document.querySelector('#camada [data-fnome]').textContent), null, { timeout: 8000 });
  const s10c = await page.evaluate(async () => {
    await T.dorme(800); await T.salvarGaveta();
    await T.esperar(() => DATA.pnNota.length === 2 && DATA.pnPneu.length === 8, 10000); await T.sincronizado(); await T.dorme(300);
    const nf = DATA.pnNota.find((n) => n.numero === '777'); const p = DATA.pnPneu.find((x) => x.notaId === nf.id); const m = DATA.pnMov.find((x) => x.pneuId === p.id);
    const r = { arq: nf.arquivo && nf.arquivo.id, foto: p.foto && p.foto.id, codigo: p.codigo, movFoto: m && m.foto && m.foto.id, alerta777: PNEUS_V.alertas().some((a) => a.tipo === 'NF pendente' && /777/.test(a.titulo)), alertaAntiga: PNEUS_V.alertas().some((a) => a.tipo === 'NF pendente' && /12345/.test(a.titulo)) };
    const falta = MODS.pnMov.validar({ tipoMov: 'Instalação', pneuId: p.id, localId: 'l_cam', posicao: '1D', km: 1, motorista: 'x', feitoPor: 'y', motivo: 'Outro', data: addDias(hoje(), -1), hora: '08:00' });
    r.fotoObrigatoria = !!falta.foto; APP.assets = undefined; return r;
  });
  ok(!/nota fiscal anexada/.test(s10a.semArquivo) && /foto do pneu é obrigatória/.test(s10a.semArquivo) && s10a.notas === 1, 'sem o arquivo da nota fiscal, a recusa não é mais por causa da nota (só falta a foto do pneu)');
  ok(/foto do pneu é obrigatória/.test(s10b.semFoto) && s10b.notas === 1, 'com a nota anexada mas sem a foto do pneu, ainda é recusada');
  ok(s10c.alertaAntiga, 'a nota antiga, lançada sem arquivo (antes de liberar o envio), aparece como NF pendente');
  ok(/^blob_/.test(s10c.arq) && /^blob_/.test(s10c.foto) && s10c.codigo === 'PN-0008' && !!s10c.movFoto && !s10c.alerta777, `com nota e foto a entrada vale: arquivo ${s10c.arq}, foto ${s10c.foto}, pneu ${s10c.codigo}, sem alerta de NF pendente para ela`);
  ok(s10c.fotoObrigatoria, 'instalação e retirada também exigem a foto do pneu quando o envio de arquivos está liberado');

  /* 10d. nota fiscal opcional: sem número, sem fornecedor e sem arquivo a entrada vale e a nota fica PENDENTE até ser completada */
  await page.evaluate(async () => {
    window.__up = 100; APP.assets = { upload: async (f) => { window.__up++; return { id: 'blob_' + window.__up, contentType: f.type, sizeBytes: f.size }; } };
    await T.abrirNF();
    T.escolher('data', addDias(hoje(), -1));
    T.lin(0, 'marca', 'Michelin'); T.lin(0, 'modelo', 'XZE2'); T.lin(0, 'medida', '275/80R22.5'); T.lin(0, 'qtd', '1'); T.lin(0, 'valor', '1.900,00');
  });
  await page.setInputFiles('#camada [data-nffoto="0"]', { name: 'pneu2.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => /Foto anexada/.test(document.querySelector('#camada [data-fnome]').textContent), null, { timeout: 8000 });
  const s10d = await page.evaluate(async () => {
    const avisoNovo = (document.querySelector('#camada .aviso') || {}).innerText || '';
    await T.dorme(800); await T.salvarGaveta();
    await T.esperar(() => DATA.pnNota.length === 3 && DATA.pnPneu.length === 9, 10000); await T.sincronizado(); await T.dorme(300);
    const nf = DATA.pnNota.find((n) => !String(n.numero || '').trim()); const p = DATA.pnPneu.find((x) => x.notaId === nf.id); const m = DATA.pnMov.find((x) => x.pneuId === p.id);
    const A = PNEUS_V.alertas().filter((a) => a.tipo === 'NF pendente' && a.rota === '#/pnNota/' + nf.id);
    const r = { avisoNovo, salvou: !!nf, numero: nf.numero, forn: nf.fornecedor || '', sinc: nf.id, alerta: A.map((a) => a.titulo + ' | ' + a.det).join(' ; '), movObs: m && m.obs, fornPneu: p.fornecedor || '' };
    /* a lista, a ficha e os relatórios não quebram com a nota sem número */
    SV = 'combustivel'; JBNAV.ir('#/pnNota'); await T.dorme(1200); r.lista = document.body.innerText.includes('sem número') && !/undefined|NaN/.test(document.body.innerText);
    JBNAV.ir('#/pnFicha/' + p.id); await T.dorme(1200); r.ficha = !/undefined|NaN/.test(document.body.innerText) && /pendente/i.test(document.body.innerText);
    /* completa a nota (número + fornecedor + arquivo) e a pendência some */
    abrirRegistro('pnNota', nf.id); try { await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]'), 8000); } catch (e) { throw new Error('DIAG ' + String(e.message).slice(0, 200) + ' | toasts: ' + T.toasts() + ' | camada: ' + document.querySelector('#camada').innerHTML.slice(0, 200) + ' | existe: ' + !!DATA.pnNota.find((n) => n.id === nf.id) + ' | tela: ' + document.querySelector('#conteudo').innerText.slice(0, 160)); } await T.dorme(400);
    r.avisoAberta = (document.querySelector('#camada .aviso') || {}).innerText || '';
    T.escolher('numero', '9001'); T.escolher('fornecedor', 'Pneus Norte Ltda');
    r.id = nf.id; return r;
  });
  await page.setInputFiles('#camada [data-campo="arquivo"] input[type=file]', { name: 'nota9001.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 teste') });
  await page.waitForFunction(() => /nota9001/.test(document.querySelector('#camada [data-campo="arquivo"]').innerText), null, { timeout: 8000 });
  const s10e = await page.evaluate(async (id) => {
    await T.dorme(800); await T.salvarGaveta(); await T.dorme(900); await T.sincronizado();
    const nf = DATA.pnNota.find((n) => n.id === id);
    const r = { numero: nf.numero, forn: nf.fornecedor, arq: nf.arquivo && nf.arquivo.id, alerta: PNEUS_V.alertas().some((a) => a.tipo === 'NF pendente' && a.rota === '#/pnNota/' + id), notas: DATA.pnNota.length, pneus: DATA.pnPneu.length };
    APP.assets = undefined; return r;
  }, s10d.id);
  ok(/opcional/i.test(s10d.avisoNovo) && /pendente/i.test(s10d.avisoNovo), 'na entrada nova a tela avisa que a nota é opcional e que o que faltar fica pendente');
  ok(s10d.salvou && !s10d.numero && !s10d.forn, 'entrada sem número, sem fornecedor e sem arquivo da nota é aceita e gravada');
  ok(/sem número/i.test(s10d.alerta) && /número da nota/.test(s10d.alerta) && /fornecedor/.test(s10d.alerta) && /foto ou PDF/.test(s10d.alerta), 'a nota em branco gera o alerta NF pendente dizendo o que falta: ' + s10d.alerta);
  ok(/sem número de nota fiscal/i.test(s10d.movObs || '') && !s10d.fornPneu, 'o lançamento de entrada do pneu registra que a nota está pendente');
  ok(s10d.lista && s10d.ficha, 'a lista de notas e a ficha do pneu mostram "sem número / pendente", sem undefined nem NaN');
  ok(/pendente/i.test(s10d.avisoAberta), 'ao abrir a nota pendente a tela mostra o que falta');
  ok(s10e.numero === '9001' && s10e.forn === 'Pneus Norte Ltda' && /^blob_/.test(s10e.arq) && !s10e.alerta && s10e.notas === 3 && s10e.pneus === 9, 'completar a nota (número, fornecedor e arquivo) tira a pendência, sem criar pneus de novo');

  /* 11. cancelar sem apagar: o lançamento fica no histórico com o motivo */
  const s11 = await page.evaluate(async () => {
    const o = {}; SV = 'combustivel'; const p = T.pn('PN-0002'); const ent = DATA.pnMov.find((m) => m.pneuId === p.id && m.tipoMov === 'Entrada'); const n0 = DATA.pnMov.length;
    o.entradaNaoCancela = !PNEUS_V.podeCancelar(ent).ok;
    location.hash = '#/pnFicha/' + p.id; await T.esperar(() => document.querySelector('[data-cmov]')); await T.dorme(300);
    document.querySelector('[data-cmov]').click(); await T.esperar(() => document.querySelector('#pmMotivo'));
    document.querySelector('#pmMotivo').value = 'ab'; document.querySelector('.veu [data-ok]').click(); await T.dorme(800); o.curto = T.toasts(); o.abertoAinda = !!document.querySelector('#pmMotivo');
    document.querySelector('#pmMotivo').value = 'Retorno lançado por engano, o pneu ainda está na borracharia.'; await T.dorme(800); document.querySelector('.veu [data-ok]').click();
    await T.esperar(() => DATA.pnMov.some((m) => m.cancelado), 10000); await T.sincronizado(); await T.dorme(500);
    const c = DATA.pnMov.find((m) => m.cancelado); o.canc = { tipo: c.tipoMov, motivo: c.motivoCancel, quem: !!c.canceladoPor }; o.n = [n0, DATA.pnMov.length]; o.est = T.est('PN-0002').st;
    o.tela = document.querySelector('.pn-corpo').innerText.includes('(cancelado)'); o.resEstoque = PNEUS_V.resumo().estoque;
    return o;
  });
  ok(s11.entradaNaoCancela, 'a entrada no estoque não pode ser cancelada (ela é a origem do pneu)');
  ok(/motivo/i.test(s11.curto) && s11.abertoAinda, 'cancelar exige um motivo escrito');
  ok(s11.canc.tipo === 'Retorno' && /por engano/.test(s11.canc.motivo) && s11.canc.quem && s11.n[0] === s11.n[1], `lançamento cancelado continua no histórico com motivo e autor (${s11.n[1]} lançamentos, nenhum apagado)`);
  ok(s11.est === 'Em manutenção' && s11.tela && s11.resEstoque === 3, 'cancelar desfaz o efeito: o pneu volta para a manutenção e o estoque cai para ' + s11.resEstoque);



  /* 11b. V259: instalar / saída de pneu (troca rápida), instalação em Manutenção / Instalação e valor de mercado */
  const s11a = await page.evaluate(async () => {
    const o = {}; SV = 'combustivel'; const L = LOCAL('l_cam'); const oc = PNEUS_V.ocupantes(L.id); const pos = PNEUS_V.posicoes(L).map((x) => x.cod);
    const ocupada = pos.find((c) => oc.get(c)); const saiu = oc.get(ocupada);
    const ent = PNEUS_V.pneusVivos().find((p) => PNEUS_V.est(p.id).st === 'Em estoque');
    o.ocupada = ocupada; o.saiId = saiu.id; o.saiCod = saiu.codigo; o.entId = ent.id; o.entCod = ent.codigo;
    o.kmAntes = PNEUS_V.est(saiu.id).kmInst;
    o.abas = [...document.querySelectorAll('.pn-abas a')].map((a) => a.textContent.trim());
    location.hash = '#/pneus'; await T.dorme(700); o.btnPainel = !!document.querySelector('.pn-troca'); o.txtPainel = (document.querySelector('.pn-corpo') || document.body).innerText;
    window.__up = 300; APP.assets = { upload: async (f) => { window.__up++; return { id: 'blob_' + window.__up, contentType: f.type, sizeBytes: f.size }; } };
    await T.abrirNovo('pnTroca', 'combustivel', { localId: 'l_cam', posicao: ocupada });
    o.posVal = (document.querySelector('#camada [data-k="posicao"]') || {}).value; o.kmPre = (document.querySelector('#camada [data-k="km"]') || {}).value;
    o.mostraSaiu = document.querySelector('#camada').innerText.includes(saiu.codigo);
    o.temMotivo = !!document.querySelector('#camada [data-k="motivoSaida"]') && !!document.querySelector('#camada [data-k="destinoSaida"]');
    const r0 = await T.tentar(); o.faltas = r0.erros.join(' | ');
    T.escolher('motivoSaida', 'Estourou'); await T.dorme(150); o.destinoSug = document.querySelector('#camada [data-k="destinoSaida"]').value;
    T.escolher('pneuEntraId', ent.id); T.escolher('feitoPor', 'Borracheiro Zé'); T.escolher('motorista', 'Motorista Teste'); T.escolher('valorInstalacao', 120);
    o.opEntra = [...document.querySelectorAll('#camada [data-k="pneuEntraId"] option')].map((x) => x.textContent).join(' || ');
    o.kmBom = Math.max(+o.kmPre || 0, (o.kmAntes || 0) + 500); T.escolher('km', o.kmBom); await T.dorme(200);
    const r1 = await T.tentar(); o.semFoto = r1.erros.join(' | ');
    return o;
  });
  await page.setInputFiles('#camada [data-campo="foto"] input[type=file]', { name: 'pneu-novo.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => /pneu-novo/.test(document.querySelector('#camada [data-campo="foto"]').innerText), null, { timeout: 8000 });
  const s11c = await page.evaluate(async (ini) => {
    const o = {}; const n0 = [DATA.pnMov.length, DATA.pnServ.length]; await T.dorme(700);
    T.escolher('km', 1); await T.dorme(200); const rk = await T.tentar(); o.kmErros = rk.erros.join(' | ') + (rk.aviso ? ' [aviso: ' + rk.aviso + ']' : ''); o.kmBaixo = /Menor que a leitura/.test(o.kmErros) && DATA.pnTroca.length === 0;
    T.escolher('km', ini.kmBom); await T.dorme(900); /* o programa ignora dois cliques em Salvar com menos de 0,7 s de diferença */ const r = await T.tentar(); o.erros = r.erros.join(' | ') + (r.aviso ? ' [aviso]' : ''); 
    await T.dorme(500); try { await T.esperar(() => DATA.pnTroca.length === 1 && DATA.pnMov.length === n0[0] + 2 && DATA.pnServ.length === n0[1] + 1, 12000); } catch (e) { o.travou = 'trocas ' + DATA.pnTroca.length + ', movs +' + (DATA.pnMov.length - n0[0]) + ', serv +' + (DATA.pnServ.length - n0[1]) + ', erros na tela: ' + [...document.querySelectorAll('#camada .cmp.erro')].map((w) => (w.querySelector('.msg') || {}).textContent).join(' | '); return o; }
    await T.sincronizado(); await T.dorme(400);
    const t = DATA.pnTroca[0]; o.troca = { sai: t.pneuSaiId === ini.saiId, ent: t.pneuEntraId === ini.entId, motivo: t.motivoSaida, dest: t.destinoSaida, veic: !!t.veiculo };
    const ms = DATA.pnMov.find((m) => m.id === t.movSaidaId), me = DATA.pnMov.find((m) => m.id === t.movEntraId), sv = DATA.pnServ.find((v) => v.id === t.servId);
    o.mov = { saidaTipo: ms && ms.tipoMov, saidaDest: ms && ms.destino, entraTipo: me && me.tipoMov, entraPos: me && me.posicao, entraFoto: !!(me && me.foto && me.foto.id), mesmaHora: !!(ms && me && ms.data === me.data && ms.hora === me.hora) };
    o.serv = sv ? { tipo: sv.tipoServ, forn: sv.fornecedor, valor: sv.valor, pneu: sv.pneuId === ini.entId, desc: sv.descricao, sit: sv.situacao } : null;
    o.eSai = T.est(ini.saiCod); o.eEnt = T.est(ini.entCod);
    o.custoEnt = PNEUS_V.custo(PNEUS_V.pneusVivos().find((p) => p.id === ini.entId)).man;
    o.ordem = PNEUS_V.est(ini.saiId).ult && PNEUS_V.est(ini.saiId).ult.tipoMov;
    o.alertaTroca = PNEUS_V.alertas().some((a) => a.tipo === 'Troca incompleta');
    location.hash = '#/pnTroca'; await T.dorme(800); o.lista = (document.querySelector('.pn-corpo, #tela, main') || document.body).innerText; APP.assets = undefined;
    return o;
  }, s11a);
  ok(s11a.btnPainel && /Instalar \/ saída de pneu/.test(s11a.txtPainel), 'o painel tem o botão Instalar / saída de pneu');
  ok(s11a.abas.includes('Manutenção / Instalação') && !s11a.abas.includes('Manutenção'), 'a aba Manutenção virou Manutenção / Instalação: ' + s11a.abas.join(', '));
  ok(s11a.posVal === s11a.ocupada && s11a.mostraSaiu && s11a.temMotivo, `troca rápida: já abre com o veículo e a posição ${s11a.ocupada} e mostra o pneu que sai (${s11a.saiCod}); km sugerido: ${s11a.kmPre || 'nenhuma leitura do veículo ainda'}`);
  ok(/aconteceu/i.test(s11a.faltas) && /estoque/i.test(s11a.faltas), 'sem dizer o que houve com o pneu que sai e sem escolher o que entra: recusa (' + s11a.faltas.slice(0, 120) + ')');
  ok(s11a.destinoSug === 'Descarte', 'estourou: o destino do pneu que saiu já vem como Descarte');
  ok(s11a.opEntra.includes(s11a.entCod) && !s11a.opEntra.includes(s11a.saiCod), 'só os pneus do estoque aparecem para entrar');
  
  ok(/foto/i.test(s11a.semFoto), 'sem a foto do pneu que entrou, a troca é recusada: ' + s11a.semFoto);
  ok(!s11c.travou, 'a troca foi gravada: ' + (s11c.travou || 'ok') + ' | ' + s11c.erros);
  if (s11c.travou) throw new Error('troca não gravada: ' + s11c.travou + ' | ' + s11c.erros);
  ok(s11c.kmBaixo, `km menor que o da instalação do pneu que sai (${s11a.kmAntes}) é recusado e nada é gravado: ${s11c.kmErros}`);
  ok(!/\S/.test(s11c.erros.replace(/\[aviso\]/, '')) || /\[aviso\]/.test(s11c.erros), 'com a foto, a troca é aceita (' + s11c.erros + ')');
  ok(s11c.troca.sai && s11c.troca.ent && s11c.troca.motivo === 'Estourou' && s11c.troca.dest === 'Descarte' && s11c.troca.veic, 'a troca guarda o pneu que saiu, o que entrou, o motivo e o destino');
  ok(s11c.mov.saidaTipo === 'Retirada' && s11c.mov.saidaDest === 'Descarte' && s11c.mov.entraTipo === 'Instalação' && s11c.mov.entraPos === s11a.ocupada && s11c.mov.entraFoto && s11c.mov.mesmaHora, 'a troca lançou sozinha a retirada (descarte) e a instalação na mesma posição, com a foto');
  ok(s11c.eSai.st === 'Descartado' && s11c.eEnt.st === 'Instalado' && s11c.eEnt.pos === s11a.ocupada, `o pneu que saiu ficou ${s11c.eSai.st} e o que entrou ficou ${s11c.eEnt.st} na posição ${s11c.eEnt.pos}`);
  ok(s11c.serv && s11c.serv.tipo === 'Instalação' && s11c.serv.forn === 'Borracheiro Zé' && s11c.serv.valor === 120 && s11c.serv.pneu && s11c.serv.sit === 'Concluído' && /Instalação do pneu/.test(s11c.serv.desc), 'o custo informado virou serviço de Instalação (quem instalou, quanto custou) sem digitar descrição');
  ok(s11c.custoEnt >= 120 && !s11c.alertaTroca, 'o custo da instalação soma no custo do pneu que entrou e não há alerta de troca incompleta');
  ok(/Estourou|Descarte/.test(s11c.lista) && !/undefined|NaN/.test(s11c.lista), 'a lista de trocas mostra a troca feita, sem undefined nem NaN');

  /* 11c. posição livre (só entra) e pneu que já saiu do estoque; instalação em Manutenção / Instalação sem descrição */
  const s11d = await page.evaluate(async () => {
    const o = {}; SV = 'combustivel'; const L = LOCAL('l_cam'); const oc = PNEUS_V.ocupantes(L.id); const pos = PNEUS_V.posicoes(L).map((x) => x.cod);
    const livre = pos.find((c) => !oc.get(c)); const ent = PNEUS_V.pneusVivos().find((p) => PNEUS_V.est(p.id).st === 'Em estoque');
    o.livre = livre; o.entCod = ent && ent.codigo;
    if (!livre || !ent) return o;
    const v = (extra) => ({ localId: 'l_cam', posicao: livre, pneuEntraId: ent.id, feitoPor: 'Borracheiro Zé', motorista: 'Motorista Teste', km: 90000, data: addDias(hoje(), -1), hora: '08:00', ...extra });
    o.vLivre = Object.keys(MODS.pnTroca.validar(v({}))).filter((k) => k !== '_aviso').join(',');
    const outro = PNEUS_V.pneusVivos().find((p) => PNEUS_V.est(p.id).st === 'Instalado');
    o.vForaEstoque = (MODS.pnTroca.validar(v({ pneuEntraId: outro.id })).pneuEntraId || '');
    o.vSemFeito = (MODS.pnTroca.validar(v({ feitoPor: '' })).feitoPor || '');
    /* serviço de instalação sem descrição é aceito; conserto sem descrição continua exigindo */
    const reqDesc = (tipoServ) => { const f = MODS.pnServ.fields.find((x) => x.k === 'descricao'); return typeof f.req === 'function' ? !!f.req({ tipoServ }) : !!f.req; };
    o.vInst = reqDesc('Instalação') ? 'descricao' : ''; o.vConserto = reqDesc('Conserto') ? 'descricao' : '';
    o.tipos = MODS.pnServ.fields.find((f) => f.k === 'tipoServ').op; o.tipos = (typeof o.tipos === 'function' ? o.tipos({}) : o.tipos).map((x) => (Array.isArray(x) ? x[0] : x)).join(',');
    /* a ficha de um pneu instalado tem o botão Trocar este pneu */
    const inst = PNEUS_V.pneusVivos().find((p) => PNEUS_V.est(p.id).st === 'Instalado'); location.hash = '#/pnFicha/' + inst.id; await T.dorme(900); o.btnFicha = !!document.querySelector('.pn-trocar');
    document.querySelector('.pn-trocar').click(); await T.esperar(() => document.querySelector('#camada [data-acao="salvar"]'), 8000); await T.dorme(300);
    o.fichaAbre = { loc: (document.querySelector('#camada [data-k="localId"]') || {}).value, pos: (document.querySelector('#camada [data-k="posicao"]') || {}).value, esperada: PNEUS_V.est(inst.id).posicao }; await T.fechar();
    return o;
  });
  ok(s11d.livre && s11d.entCod && !s11d.vLivre, 'posição livre: só o pneu entra, sem pedir motivo nem destino (' + (s11d.vLivre || 'sem erros') + ')');
  ok(/estoque/i.test(s11d.vForaEstoque), 'pneu que já está instalado não pode entrar de novo: ' + s11d.vForaEstoque);
  ok(/quem instalou/i.test(s11d.vSemFeito), 'a troca exige dizer quem instalou');
  ok(!/descricao/.test(s11d.vInst) && /descricao/.test(s11d.vConserto), 'em Manutenção / Instalação, o tipo Instalação não exige descrição; conserto continua exigindo');
  ok(/^Instalação,/.test(s11d.tipos), 'Instalação é o primeiro tipo de serviço: ' + s11d.tipos);
  ok(s11d.btnFicha && s11d.fichaAbre.loc === 'l_cam' && s11d.fichaAbre.pos === s11d.fichaAbre.esperada, 'a ficha do pneu instalado tem o botão Trocar este pneu, que abre a troca já na posição dele');

  /* 11d. valor de mercado: campo à parte, indicador no painel, e não muda o valor da nota nem o custo */
  const s11e = await page.evaluate(async () => {
    const o = {}; SV = 'combustivel'; const p = PNEUS_V.pneusVivos().find((x) => PNEUS_V.est(x.id).st === 'Em estoque');
    const antes = { valorUnit: p.valorUnit, custo: PNEUS_V.custo(p).total, merc: PNEUS_V.resumo().valorMerc, sem: PNEUS_V.resumo().semMerc };
    await T.abrirNovo('pnPneu', 'combustivel', {}); o.campo = !!document.querySelector('#camada [data-k="valorMercado"]'); await T.fechar();
    location.hash = '#/pnPneu/' + p.id; await T.esperar(() => document.querySelector('#camada [data-k="valorMercado"]'), 8000); await T.dorme(300);
    T.escolher('valorMercado', 1650); T.escolher('valorMercadoObs', 'pesquisa em lojas online'); await T.dorme(150);
    o.dataSug = !!document.querySelector('#camada [data-k="valorMercadoData"]');
    await T.salvarGaveta(); await T.sincronizado(); await T.dorme(500);
    const dep = PNEUS_V.pneusVivos().find((x) => x.id === p.id); const r = PNEUS_V.resumo();
    o.dep = { merc: dep.valorMercado, data: dep.valorMercadoData === hoje(), obs: dep.valorMercadoObs, valorUnit: dep.valorUnit === antes.valorUnit, custo: PNEUS_V.custo(dep).total === antes.custo };
    o.res = { soma: r.valorMerc - antes.merc, sem: antes.sem - r.semMerc };
    o.invalido = (MODS.pnPneu.validar({ ...dep, valorMercado: 'abc' }).valorMercado || '');
    location.hash = '#/pneus'; await T.dorme(800); o.kpi = /Valor de mercado/.test(document.querySelector('.pn-hero').innerText) && /1\.650,00/.test(document.querySelector('.pn-hero').innerText);
    location.hash = '#/pnFicha/' + p.id; await T.dorme(800); o.ficha = /Valor de mercado/.test(document.querySelector('.pn-corpo').innerText);
    return o;
  });
  ok(s11e.campo, 'o cadastro do pneu tem o campo Valor de mercado hoje (estimado)');
  ok(s11e.dep.merc === 1650 && s11e.dep.data && s11e.dep.obs === 'pesquisa em lojas online', 'valor de mercado gravado com a data de hoje e de onde veio');
  ok(s11e.dep.valorUnit && s11e.dep.custo && s11e.res.soma === 1650 && s11e.res.sem === 1, 'o valor de mercado não muda o valor da nota nem o custo do pneu; só entra no total de mercado');
  ok(/inválid/i.test(s11e.invalido), 'valor de mercado inválido é recusado');
  ok(s11e.kpi && s11e.ficha, 'o painel mostra o indicador Valor de mercado e a ficha mostra o valor do pneu');

  /* 12. celular (390 px): nenhuma tela do módulo com rolagem para o lado e botões ao alcance do dedo */
  await page.setViewportSize({ width: 390, height: 844 });
  const s12 = await page.evaluate(async () => {
    const o = {}; SV = 'combustivel'; const p = T.pn('PN-0003');
    const rotas = { painel: '#/pneus', inventario: '#/pnPneu', estoque: '#/pnEstoque', ficha: '#/pnFicha/' + p.id, veiculos: '#/pnVeic', veiculo: '#/pnVeic/l_cam', movs: '#/pnMov', servicos: '#/pnServ', troca: '#/pnTroca', custos: '#/pnFin', relatorios: '#/pnRel', refs: '#/pnRef' };
    for (const [k, r] of Object.entries(rotas)) {
      location.hash = r; await T.dorme(700);
      const w = document.documentElement.clientWidth; const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
      const largos = [...document.querySelectorAll('.pn-corpo *, .pn-abas')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > w + 2 && !e.closest('.pn-rolar, .pn-tabela, table, [data-rolar]'); }).length;
      o[k] = { sobra: sw - w, largos };
    }
    location.hash = '#/pnPneu'; await T.dorme(500); PNEUS_V.modalNota(); await T.esperar(() => document.querySelector('#camada .pn-it'), 10000); await T.dorme(500);
    const m = document.querySelector('#camada .veu.jan .gav, #camada .veu.jan > *'); const b = m.getBoundingClientRect(); const corpo = document.querySelector('#camada .gav-corpo');
    o.modalNF = { esq: Math.round(b.left), dir: Math.round(b.right), larg: document.documentElement.clientWidth };
    /* rola até o fim da janela: o botão Salvar fica à vista o tempo todo e o Cancelar fecha */
    const sv = document.querySelector('#camada [data-acao="salvar"]'), cn = document.querySelector('#camada .gav-pe [data-fechar]');
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.width > 0; };
    o.rolaNF = { sobra: corpo.scrollHeight - corpo.clientHeight, salvarVisivel: vis(sv), cancelarVisivel: vis(cn) };
    corpo.scrollTop = corpo.scrollHeight; await T.dorme(250); o.rolaNF.fimVisivel = vis(sv) && vis(cn) && corpo.scrollTop > 0;
    cn.click(); await T.dorme(700); o.fechou = !document.querySelector('#camada .veu') && !document.querySelector('.veu .modal');
    return o;
  });
  const sobras = Object.entries(s12).filter(([k, v]) => !['modalNF', 'rolaNF', 'fechou'].includes(k) && (v.sobra > 2 || v.largos > 0));
  ok(sobras.length === 0, `celular: nenhuma das 12 telas passa da largura da tela ${sobras.map(([k, v]) => k + ' (+' + v.sobra + 'px, ' + v.largos + ' itens)').join(', ')}`);
  ok(s12.fechou && s12.modalNF.esq >= 0 && s12.modalNF.dir <= s12.modalNF.larg, `celular: a janela da nota fiscal cabe na tela (${s12.modalNF.esq} a ${s12.modalNF.dir} de ${s12.modalNF.larg}) e o Cancelar fecha`);
  ok(s12.rolaNF.sobra > 100 && s12.rolaNF.salvarVisivel && s12.rolaNF.cancelarVisivel && s12.rolaNF.fimVisivel, `celular: o corpo da janela da nota rola por dentro (${s12.rolaNF.sobra}px a mais) e Salvar e Cancelar ficam sempre à vista`);
  /* 12b. celular: as janelinhas do módulo (posição do veículo, desenho dos pneus, alertas, motivo) nunca passam da tela, rolam por dentro
     e o botão de voltar fica à vista: antes a janela crescia além da tela e a pessoa ficava presa nela */
  const s12b = await page.evaluate(async () => {
    const o = {}; SV = 'combustivel';
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= -1 && r.bottom <= innerHeight + 1; };
    const medir = async (nome, abrir) => {
      await abrir(); await T.dorme(500);
      const m = document.querySelector('.veu .modal'); if (!m) { o[nome] = { semJanela: true }; return; }
      const b = m.getBoundingClientRect(); const vb = m.querySelector('[data-r="0"], [data-fechar]');
      const r = { cabe: b.top >= 0 && b.bottom <= innerHeight + 1 && b.left >= 0 && b.right <= innerWidth + 1, rola: m.scrollHeight - m.clientHeight, voltarVisivel: !!vb && vis(vb) };
      if (vb) { vb.click(); await T.dorme(700); r.fechou = !document.querySelector('.veu .modal'); } o[nome] = r;
    };
    await medir('cfg', async () => { location.hash = '#/pneus'; await T.dorme(500); PNEUS_V.modalCfg(); });
    await medir('desenho', async () => { location.hash = '#/pnVeic/l_cam'; await T.dorme(900); document.querySelector('.pn-lay').click(); });
    await medir('posicao', async () => { location.hash = '#/pnVeic/l_cam'; await T.dorme(900); document.querySelector('[data-pos]').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    const mov = DATA.pnMov.find((x) => !x.cancelado && x.tipoMov === 'Retorno');
    if (mov) await medir('motivo', async () => { location.hash = '#/pnFicha/' + mov.pneuId; await T.dorme(900); const b = document.querySelector('[data-cmov]'); if (b) b.click(); });
    return o;
  });
  for (const [nome, r] of Object.entries(s12b)) ok(!r.semJanela && r.cabe && r.voltarVisivel && r.fechou, `celular: a janelinha "${nome}" cabe na tela, o Voltar fica à vista (rola ${r.rola}px por dentro) e fecha ao tocar`);
  await page.setViewportSize({ width: 1280, height: 900 });

  if (process.env.FOTOS) {
    for (const [larg, alt, suf] of [[1280, 900, 'pc'], [390, 844, 'cel']]) {
      await page.setViewportSize({ width: larg, height: alt });
      for (const [rota, nome] of [['#/pneus', 'painel'], ['#/pnPneu', 'inventario'], ['#/pnFicha/' + (await page.evaluate(() => T.pn('PN-0003').id)), 'ficha'], ['#/pnVeic/l_cam', 'veiculo'], ['#/pnFin', 'custos'], ['#/pnRel', 'relatorios'], ['#/pnMov/novo', 'lancamento']]) {
        await page.evaluate(async (r) => { SV = 'combustivel'; location.hash = r; await T.dorme(900); }, rota);
        await page.screenshot({ path: join(process.env.FOTOS, `pneus-${nome}-${suf}.png`), fullPage: true });
        await page.evaluate(async () => { if (GAV) { fecharRota(true); await T.dorme(300); } });
      }
    }
  }
  const relevantes = erros.filter((e) => !/Chart|XLSX|jspdf|fonts|Failed to fetch|NetworkError/i.test(e));
  ok(relevantes.length === 0, `sem erros de JavaScript${relevantes.length ? ': ' + relevantes.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
} catch (e) {
  falhas++; console.error('  ✘ o teste parou:', e && (e.stack || e.message || e)); if (ERROS.length) console.error('  erros da página:', ERROS.slice(-6).join(' || '));
} finally {
  await browser.close(); http.close();
}
const n = (k) => resultados.filter((r) => r[0] === k).length;
console.log(`\nPneus da frota: ${n('ok')} aprovados, ${n('FALHOU')} falharam, ${n('não executado')} não executados.`);
process.exit(falhas ? 1 : 0);
