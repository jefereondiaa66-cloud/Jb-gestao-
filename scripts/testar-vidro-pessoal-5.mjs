#!/usr/bin/env node
// Teste do Setor Pessoal (DP) no visual "Vidro claro", PARTE 5 (V245): a CORREÇÃO depois da revisão independente das partes 1 a 4.
// Roda o programa REAL (saida/claude.html) num Chromium com o banco central simulado e dados FICTÍCIOS (scripts/lib/semente-dp.mjs).
// Confere, com a chave ligada e desligada:
//   1. a lista de conferência da folha: os ícones medem 30 px (não esticam)
//   2. "Lançamentos do setor" nos relatórios: o menu "Ações do lançamento" continua em cada linha, com os MESMOS itens da tela de sempre
//   3. a pesquisa das tabelas novas olha todas as colunas (dependente, contrato, mês), não só o nome do funcionário; V246: também acha VALOR
//      ("R$ 18.800,00" com espaço normal) e TEXTO de coluna que não é a primeira ("Fechada"), com ou sem a chave (falha se a busca voltar a olhar só a 1ª coluna)
//   4. abrir a tela de alertas não grava nada (só a ação da pessoa grava)
//   5. as seis janelas do desenho (admissão, férias, alteração salarial, afastamento, exame, rescisão): janela compacta com os MESMOS campos
//      (data-k) e o mesmo Salvar; escolhas em abas, resumo ao vivo, 4 passos na admissão, campos novos gravados e relidos; sem a chave, a janela de sempre
//   6. JB Inteligência: painel lateral por cima da tela, com o mesmo componente de conversa; fecha; sem a chave, a tela de sempre
//   7. gestão do ponto: clicar na linha abre o mesmo destino do olho; cabeçalho "Setor Pessoal"; Exames marca Pessoas
//   8. celular (390 px) sem rolagem lateral nas janelas e telas novas
// Uso: node scripts/construir.mjs && node scripts/testar-vidro-pessoal-5.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { sementeDP, sementeDP3 } from './lib/semente-dp.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const ARQ_ALT = process.env.JB_HTML || '';   // testa outra cópia do programa (usado para provar que o teste pega o defeito); sem isso, saida/claude.html
const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  if (ARQ_ALT && u === '/saida/claude.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(ARQ_ALT)); return; }
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const iniciar = ({ codigo, docs }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Pessoa Teste', papel: 'admin', ativo: true });
  docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d));
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), set: async () => {}, onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Pessoa Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  window.__imprimiu = 0; window.print = () => { window.__imprimiu++; };
  window.__abriu = []; window.open = (u) => { window.__abriu.push(String(u)); return null; };
};

const escritas = (page) => page.evaluate(() => JSON.stringify([...window.__srv.estado.docs.entries()].map(([k, v]) => [k, JSON.stringify(v).length])));
const nb = (s) => String(s).replace(/\s+/g, ' ').trim();
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, docs: [...sementeDP(), ...sementeDP3()] });
  await page.goto(base + '/saida/claude.html#/painel');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 40000 });
  await dormir(1500);
  const ev = (f, a) => page.evaluate(f, a);
  const q = (s) => page.evaluate((x) => !!document.querySelector(x), s);
  const n = (s) => page.evaluate((x) => document.querySelectorAll(x).length, s);
  const txt = (s) => page.evaluate((x) => { const e = document.querySelector(x); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s);
  const ir = async (r, t = 1200) => { await ev((x) => JBNAV.ir('#/' + x), r); await dormir(t); };
  const abrirRel = async (id) => { await ev((i) => { UIR.id = i; UIR.extra = ''; JBNAV.ir('#/relatorios'); if (location.hash === '#/relatorios') renderTela(); }, id); await dormir(1600); };
  const chave = async (v) => { await ev((x) => definirVidro(x), v); await dormir(1300); };
  const fecharJanela = async () => { if (await q('#camada .gaveta')) { await ev(() => { if (typeof GAV !== 'undefined' && GAV) GAV.sujo = false; fecharRota(); }); await dormir(500); } await ev(() => document.querySelectorAll('.veu:not(.jan)').forEach((v) => v.remove())); };

  console.log('\n1. dados fictícios');
  const nomes = await ev(() => DATA.funcionarios.map((f) => f.nome));
  ok(nomes.length >= 12 && nomes.every((x) => /\(fictício\)/.test(x)), `os ${nomes.length} funcionários de teste são todos fictícios (sufixo "(fictício)")`);

  console.log('\n2. conferência da folha: os ícones medem 30 px');
  await chave(true); await ir('conferencia', 1600);
  const ck = await ev(() => [...document.querySelectorAll('.vdp-cki')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  ok(ck.length >= 5 && ck.every(([w, h]) => w === 30 && h === 30), `os ${ck.length} ícones da lista de conferência medem 30 x 30 px (sem esticar)` + (ck.length ? ' [' + [...new Set(ck.map((x) => x.join('x')))].join(', ') + ']' : ''));
  await ir('folha', 1600);
  const bf = await ev(() => { const b = document.querySelectorAll('#bFechar'); return { n: b.length, t: b[0] ? b[0].innerText.replace(/\s+/g, ' ').trim() : '', mes: typeof mesLongo === 'function' ? mesLongo(UIF.mes) : '' }; });
  ok(bf.n === 1 && /^Fechar folha de /i.test(bf.t) && bf.t.toLowerCase().includes(String(bf.mes).toLowerCase()), `o botão de sempre (#bFechar) diz o mês que vai fechar: "${bf.t}"`);
  await chave(false); await ir('folha', 1400);
  const ck0 = await ev(() => ({ n: document.querySelectorAll('.vdp-cki').length, bt: (document.querySelector('#bFechar') || {}).innerText }));
  ok(ck0.n === 0 && /Fechar folha de/i.test(ck0.bt || ''), 'sem a chave: nenhuma peça nova e o botão de sempre');

  console.log('\n3. "Lançamentos do setor" (relatórios): o menu "Ações do lançamento" continua em cada linha');
  await chave(false); await abrirRel('lanc');
  const off = await ev(() => { const b = [...document.querySelectorAll('#conteudo .jbl-m')].filter((x) => x.offsetParent); return { n: b.length }; });
  const itensOff = await ev(() => { const b = [...document.querySelectorAll('#conteudo .jbl-m')].find((x) => x.offsetParent); if (!b) return null; b.click(); return new Promise((res) => setTimeout(() => { const l = [...document.querySelectorAll('.dc-pop [role=menuitem]')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); document.querySelectorAll('.dc-pop').forEach((p) => p.remove()); res(l); }, 400)); });
  ok(off.n > 0 && itensOff && itensOff.length > 0, `chave desligada: ${off.n} linhas com o menu "⋯" (itens da primeira: ${(itensOff || []).join(' | ')})`);
  await chave(true); await abrirRel('lanc');
  const on = await ev(() => { const t = document.querySelector('#conteudo details.vdp-antigo-rel'); const velhos = t ? t.querySelectorAll('.jbl-m').length : -1; const bs = [...document.querySelectorAll('#conteudo [data-vdp-ac=relmenu]')]; return { vis: bs.filter((x) => x.offsetParent).length, linhas: document.querySelectorAll('#conteudo .vdp-rtab tbody tr').length, velhos, ok: bs.every((b) => { const tr = document.querySelector('#conteudo details.vdp-antigo-rel tr[data-ri="' + b.dataset.i + '"]'); return !!tr && !!tr.querySelector('.jbl-m'); }), rot: bs[0] ? bs[0].getAttribute('aria-label') : '' }; });
  ok(on.vis > 0 && on.vis === Math.min(on.linhas, on.velhos) && on.ok, `chave ligada: o mesmo menu em cada linha da tabela nova (${on.vis} botões nas ${on.linhas} linhas mostradas; a tabela de sempre tem ${on.velhos}) e cada botão aponta a linha certa`);
  ok(on.rot === 'Ações do lançamento', 'o botão se chama "Ações do lançamento"');
  const itensOn = await ev(() => { const b = [...document.querySelectorAll('#conteudo [data-vdp-ac=relmenu]')][0]; b.click(); return new Promise((res) => setTimeout(() => { const l = [...document.querySelectorAll('.dc-pop [role=menuitem]')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()); document.querySelectorAll('.dc-pop').forEach((p) => p.remove()); res(l); }, 400)); });
  ok(JSON.stringify(itensOn) === JSON.stringify(itensOff), `os itens do menu são os mesmos da tela de sempre: ${(itensOn || []).join(' | ')}`);

  console.log('\n4. pesquisa das tabelas novas: olha todas as colunas');
  const pesquisar = async (termo) => { await page.fill('#conteudo .vdp-bq', termo); await dormir(900); return ev(() => [...document.querySelectorAll('#conteudo .vdp-tab tbody tr')].filter((t) => !t.querySelector('td[colspan]')).map((t) => t.innerText.replace(/\s+/g, ' ').trim())); };
  await ir('dependentes', 1500);
  const d0 = await pesquisar('');
  const dep = await ev(() => DATA.dependentes.map((d) => d.nome));
  const nomeDep = dep.find((x) => /Pequena/.test(x)) || dep[0];
  const d1 = await pesquisar(nomeDep.split(' ').slice(-2)[0]);
  ok(d0.length >= 2 && d1.length >= 1 && d1.length < d0.length && d1.every((t) => t.includes(nomeDep.split(' ').slice(-2)[0])), `Dependentes: pesquisar pelo nome do dependente ("${nomeDep.split(' ').slice(-2)[0]}") acha ${d1.length} de ${d0.length}`);
  const d2 = await pesquisar('Aurora');
  ok(d2.length >= 1 && d2.length < d0.length, `Dependentes: pesquisar pelo nome do funcionário continua achando (${d2.length})`);
  ok((await pesquisar('zzzzzz')).length === 0, 'Dependentes: texto que não existe não acha nada');
  await ir('contratos', 1500);
  const c0 = await pesquisar('');
  const c1 = await pesquisar('C-001');
  ok(c0.length >= 1 && c1.length >= 1 && c1.every((t) => /C-001/.test(t)), `Contratos: pesquisar pelo número do contrato ("C-001") acha ${c1.length} de ${c0.length}`);
  ok((await pesquisar('zzzzzz')).length === 0, 'Contratos: texto que não existe não acha nada');
  await abrirRel('r26');
  const m0 = await pesquisar('');
  const m1 = await pesquisar('jul/');
  const m2 = await pesquisar('nov/');
  ok(m0.length >= 2 && m1.length === 1 && /^jul\//.test(m1[0]) && m2.length >= 1 && m2.every((t) => /^nov\//.test(t)), `Relatório r26: pesquisar o mês ("jul/", "nov/") filtra as linhas (${m0.length} → ${m1.length} e ${m2.length})`);
  /* V246: a pesquisa tem de achar o que está escrito em QUALQUER coluna (valor em reais, situação), não só a primeira */
  const todas26 = await pesquisar('');
  const val26 = (todas26.map((t) => (/R\$[\s\u00a0]?([1-9][\d.]*,\d{2})/.exec(t) || [])[1]).find(Boolean)) || '';
  const v26 = await pesquisar('R$ ' + val26);   // o valor digitado com espaço normal
  const nVal = todas26.filter((t) => t.replace(/\u00a0/g, ' ').includes(val26)).length;
  ok(val26 && v26.length >= 1 && v26.length === nVal, `Relatório r26: o valor "R$ ${val26}" (coluna de valor, digitado com espaço normal) acha as ${nVal} linhas que o mostram (achou ${v26.length})`);
  const nFech = todas26.filter((t) => /fechada/i.test(t)).length;
  const f26 = await pesquisar('Fechada');
  ok(nFech >= 1 && f26.length === nFech, `Relatório r26: o texto da coluna "Folha" ("Fechada") acha as ${nFech} linhas (achou ${f26.length})`);
  await pesquisar('');

  console.log('\n5. alertas: abrir a tela não grava nada');
  await chave(true); await ir('painel', 1200);
  const b0 = await escritas(page);
  await ir('alertas', 2500);
  const b1 = await escritas(page);
  ok(b0 === b1, 'abrir #/alertas (e a tela de início) não grava nada no banco' + (b0 === b1 ? '' : ' [mudou: ' + JSON.parse(b1).filter((x) => !JSON.parse(b0).some((y) => y[0] === x[0] && y[1] === x[1])).map((x) => x[0]).join(', ') + ']'));
  const lido = await ev(() => { const b = document.querySelector('.vdp-alt2 [data-vdp-lido]'); if (!b) return false; b.click(); return true; });
  await dormir(1500);
  const b2 = await escritas(page);
  ok(lido && b2 !== b1 && (await ev(() => Object.keys(PREFS.resolvidas || {}).length >= 1)), 'marcar um alerta como lido (ação da pessoa) grava a preferência, com a data em "resolvidas"');

  console.log('\n6. as seis janelas do desenho: compactas, com os MESMOS campos e o mesmo Salvar');
  const JAN5 = {
    ferias: { rota: 'ferias/novo', col: 'ferias', set: { funcionarioId: 'f01', inicio: '2026-12-21', dias: '30' }, novos: { avisoEm: '2026-11-25' } },
    alteracoes: { rota: 'alteracoes/novo', col: 'alteracoes', set: { funcionarioId: 'f05', tipo: 'Aumento salarial', vigencia: '2026-12-01', autorizadoPor: 'Dono Exemplo (fictício)', salarioNovo: '2.500,00', motivo: 'Reajuste anual' }, novos: {} },
    afastamentos: { rota: 'afastamentos/novo', col: 'afastamentos', set: { funcionarioId: 'f05', tipo: 'Doença (atestado ou INSS)', inicio: '2026-12-01', retornoPrevisto: '2026-12-31' }, novos: { cid: 'Z00 (fictício)', beneficioInss: 'B31 (fictício)' } },
    exames: { rota: 'exames/novo', col: 'exames', set: { funcionarioId: 'f05', tipo: 'Periódico', data: '2026-12-02', clinica: 'Clínica Teste (fictício)' }, novos: {} },
    desligamentos: { rota: 'desligamentos/novo', col: 'desligamentos', set: { funcionarioId: 'f06', tipo: 'Pedido de demissão', data: '2026-12-20' }, novos: { comunicadoEm: '2026-12-10' } }
  };
  const setar = (k, v) => ev(([kk, vv]) => { const e = document.querySelector(`#camada [data-k="${kk}"]`); if (!e) return false; e.value = vv; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; }, [k, v]);
  const chaves = () => ev(() => [...document.querySelectorAll('#camada .gaveta [data-k]')].map((e) => e.dataset.k));
  const gav = () => ev(() => { const g = document.querySelector('#camada .gaveta'); if (!g) return null; const r = g.getBoundingClientRect(); const f = g.querySelector('form#frm'); return { compacta: g.hasAttribute('data-vdp-compact'), w: Math.round(r.width), fora: [...g.querySelectorAll('[data-k]')].filter((e) => !f || !f.contains(e)).length, mais: !!g.querySelector('.vdp-jmais'), passos: g.querySelectorAll('.vdp-jstep').length, resumo: !!g.querySelector('.vdp-jresumo, .vdp-jcalc, .vdp-jat'), trilho: (() => { const t = g.querySelector('nav.v82-secoes'); return t ? getComputedStyle(t).display : 'sem'; })(), salvar: g.querySelectorAll('[data-acao="salvar"]').length }; });
  for (const [mod, J] of Object.entries(JAN5)) {
    await chave(false); await ir(J.rota, 1400);
    const kOff = await chaves(); const gOff = await gav();
    ok(gOff && !gOff.compacta && !gOff.mais && gOff.passos === 0 && kOff.length >= 8, `${mod}: sem a chave a janela é a de sempre (${kOff.length} campos, sem peças novas)`);
    await fecharJanela();
    await chave(true); await ir(J.rota, 1500);
    const kOn = await chaves(); const gOn = await gav();
    ok(gOn && gOn.compacta && gOn.w >= 740 && gOn.w <= 800 && (gOn.trilho === 'none' || gOn.trilho === 'sem'), `${mod}: janela compacta de ${gOn && gOn.w} px, sem o trilho de seções de sempre`);
    ok(kOff.every((k) => kOn.includes(k)) && gOn.fora === 0 && gOn.salvar === 1, `${mod}: todos os ${kOff.length} campos de sempre (data-k) continuam DENTRO do formulário e há um só Salvar` + (kOff.filter((k) => !kOn.includes(k)).length ? ' [faltou: ' + kOff.filter((k) => !kOn.includes(k)).join(', ') + ']' : ''));
    ok(gOn.mais, `${mod}: o que o desenho não mostra de cara fica em "Mais campos" (nada some)`);
    const antes = await ev((c) => DATA[c].map((r) => r.id), J.col);
    for (const [k, v] of Object.entries(J.set)) { const feito = await setar(k, v); if (!feito) ok(false, `${mod}: campo ${k} existe`); }
    for (const [k, v] of Object.entries(J.novos)) { const feito = await setar(k, v); if (!feito) ok(false, `${mod}: campo novo ${k} existe`); }
    await dormir(500);
    const res = await ev(() => { const g = document.querySelector('#camada .gaveta'); return [...g.querySelectorAll('output, .vdp-jresumo b, .vdp-jat b, .vdp-jrose b')].map((o) => o.textContent.trim()).filter(Boolean); });
    if (mod === 'ferias') {
      const volta = await ev(([i, d]) => { const x = new Date(i + 'T12:00:00'); x.setDate(x.getDate() + +d); return x.toLocaleDateString('pt-BR'); }, [J.set.inicio, J.set.dias]);
      ok(res.some((r) => r.includes(volta)), `férias: o resumo ao vivo mostra a volta ao trabalho (${volta}) calculada pelas datas` + (res.length ? ' [' + res.join(' | ') + ']' : ''));
    }
    if (mod === 'afastamentos') ok(res.length >= 1, `afastamentos: resumo ao vivo (${res.join(' | ')})`);
    await page.click('#camada [data-acao="salvar"]'); await dormir(900);
    await ev(() => { const b = [...document.querySelectorAll('.veu:not(.jan) button')].find((x) => /assim mesmo/.test(x.textContent)); if (b) b.click(); }); await dormir(1500);
    const rec = await ev(([c, a]) => { const r = DATA[c].find((x) => !a.includes(x.id)); return r ? JSON.parse(JSON.stringify(r)) : null; }, [J.col, antes]);
    const erro = rec ? '' : await ev(() => [...document.querySelectorAll('#camada .cmp.erro .msg, .toast')].map((m) => m.innerText.slice(0, 90)).join(' | '));
    ok(!!rec, `${mod}: Salvar grava o registro pelo gravador de sempre` + (erro ? ' [' + erro + ']' : ''));
    if (rec) {
      const dif = Object.entries({ ...J.set, ...J.novos }).filter(([k, v]) => k !== 'salarioNovo' && String(rec[k]) !== String(v));
      ok(dif.length === 0, `${mod}: o registro tem o que foi preenchido, inclusive os campos novos ${Object.keys(J.novos).join(', ') || '(nenhum)'}` + (dif.length ? ' [diferente: ' + dif.map((x) => x[0] + '=' + rec[x[0]]).join(', ') + ']' : ''));
      await fecharJanela();
      if (Object.keys(J.novos).length) {
        /* o registro aberto pela lista usa a janela de sempre: salvar de novo NÃO pode perder os campos novos */
        await ev(([m, i]) => abrirRegistro(m, i), [J.col, rec.id]); await dormir(1500);
        await ev(() => { const s = document.querySelector('#camada [data-acao="salvar"]'); if (s) s.click(); }); await dormir(900);
        await ev(() => { const b = [...document.querySelectorAll('.veu:not(.jan) button')].find((x) => /assim mesmo/.test(x.textContent)); if (b) b.click(); }); await dormir(1500);
        const rec2 = await ev(([c, i]) => { const r = DATA[c].find((x) => x.id === i); return r ? JSON.parse(JSON.stringify(r)) : null; }, [J.col, rec.id]);
        ok(!!rec2 && Object.entries(J.novos).every(([k, v]) => rec2[k] === v), `${mod}: abrir o registro pela janela de sempre e salvar de novo mantém os campos novos (${Object.keys(J.novos).join(', ')})`);
      }
    }
    await fecharJanela();
  }

  console.log('\n7. Nova admissão: 4 passos, mesmos campos');
  await chave(false); await ir('funcionarios/novo', 1500);
  const kA0 = await chaves(); await fecharJanela();
  await chave(true); await ir('funcionarios/novo', 1600);
  const kA1 = await chaves(); const gA = await gav();
  ok(gA && gA.compacta && gA.passos === 1 && (await n('#camada .vdp-jstep button[data-vdp-passo]')) >= 4, 'a admissão mostra "Passo 1 de 4" com os quatro passos do desenho');
  ok(kA0.every((k) => kA1.includes(k)) && gA.fora === 0, `todos os ${kA0.length} campos de sempre continuam no formulário`);
  const nomesPassos = await ev(() => [...document.querySelectorAll('#camada .vdp-jstep button[data-vdp-passo]')].map((e) => e.textContent.replace(/[0-9]/g, '').trim()));
  ok(['Dados pessoais', 'Contrato', 'Jornada e pagamento', 'Conferir'].every((p) => nomesPassos.some((x) => x.includes(p))), 'passos: Dados pessoais, Contrato, Jornada e pagamento, Conferir');
  await page.fill('#camada [data-k="nome"]', 'Pessoa Passo Teste (fictício)');
  await dormir(800); await ev(() => { const b = document.querySelector('#camada [data-vdp-prox]'); if (b) b.click(); }); await dormir(500);
  const p1 = await ev(() => { const g = document.querySelector('#camada .gaveta'); return { passo: g.dataset.vdpPasso, nome: (g.querySelector('[data-k="nome"]') || {}).value, nomeVis: !!(g.querySelector('[data-k="nome"]') || {}).offsetParent }; });
  ok(p1.passo === '1' && !p1.nomeVis && p1.nome === 'Pessoa Passo Teste (fictício)', 'Próximo vai ao passo 2; o campo do passo 1 fica guardado (só escondido), sem perder o que foi digitado');
  const antesF = await ev(() => DATA.funcionarios.length);
  for (let i = 0; i < 3; i++) { await dormir(800); await ev(() => { const b = document.querySelector('#camada [data-vdp-prox]'); if (b && !b.hidden) b.click(); }); }   /* o programa ignora clique repetido em menos de 0,7 s */
  await dormir(500);
  const p3 = await ev(() => { const g = document.querySelector('#camada .gaveta'); const s = g.querySelector('[data-acao="salvar"]'); return { passo: g.dataset.vdpPasso, salvarVis: !!(s && s.offsetParent), sec: s ? s.classList.contains('vdp-sec') : null }; });
  ok(p3.passo === '3' && p3.salvarVis && !p3.sec, 'no último passo (Conferir) o Salvar de sempre fica em destaque');
  await fecharJanela();
  ok((await ev(() => DATA.funcionarios.length)) === antesF, 'andar pelos passos e fechar não grava nada');

  console.log('\n8. JB Inteligência: painel lateral');
  await chave(true); await ir('painel', 1200);
  await ev(() => { document.querySelector('button.c2-tb[aria-label="Inteligência"]').click(); }); await dormir(400);
  const temLink = await q('a.c2-op[href="#/ia"]');
  await ev(() => { const a = document.querySelector('a.c2-op[href="#/ia"]'); if (a) a.click(); }); await dormir(900);
  const ia = await ev(() => { const p = document.querySelector('.vdp-iad'); if (!p) return null; const r = p.getBoundingClientRect(); return { w: Math.round(r.width), hash: location.hash, lista: !!p.querySelector('#iaLista'), txt: !!p.querySelector('#iaTxt'), env: !!p.querySelector('#iaEnviar'), pop: !!document.querySelector('.c2-w.ab') }; });
  ok(temLink && ia && ia.w === 558 && ia.hash === '#/painel' && ia.lista && ia.txt && ia.env && !ia.pop, 'o botão da IA do alto abre o painel de 558 px por cima da tela em que a pessoa está (o mesmo chat: #iaLista, #iaTxt, #iaEnviar)' + (ia ? ' [' + JSON.stringify(ia) + ']' : ''));
  await ev(() => { UIIA.msgs = [{ r: 'u', txt: 'quem fez mais hora extra?' }, { r: 'a', txt: 'José fez 38 h de hora extra.' }]; JB_VIDRO_DP4.ia.fechar(); JB_VIDRO_DP4.ia.abrir(); }); await dormir(900);
  const temBt = await q('.vdp-iad .vdp-iach .vdp-bt');
  ok(temBt, 'a resposta traz o botão que abre a tela certa (Ver horas extras)');
  if (temBt) await page.click('.vdp-iad .vdp-iach .vdp-bt', { timeout: 5000 }); await dormir(900);
  ok(temBt && (await ev(() => location.hash)) === '#/horasExtras', 'o botão da resposta abre a tela de horas extras (pela navegação de sempre)');
  ok(!(await q('.vdp-iad')), 'ao abrir outra tela o painel se fecha');
  await ir('ia', 1500);
  ok((await ev(() => location.hash)) === '#/painel' && (await q('.vdp-iad')), 'a rota #/ia abre o painel por cima do Início');
  await page.click('.vdp-iad .vdp-iad-x'); await dormir(500);
  ok(!(await q('.vdp-iad')), 'o X fecha o painel');
  await chave(false); await ir('ia', 1500);
  ok((await ev(() => location.hash)) === '#/ia' && !(await q('.vdp-iad')) && (await q('#conteudo #iaLista, #conteudo .ia-painel, #conteudo #iaTxt')), 'sem a chave: a tela de IA de sempre, sem painel');

  console.log('\n9. gestão do ponto e cabeçalhos');
  await chave(true); await ir('pontoGestao', 1600);
  const linhas = await n('#conteudo tr[data-vdp-linha]');
  await ev(() => document.querySelector('#conteudo tr[data-vdp-linha] [data-vdp-ac=pg-ver]').click()); await dormir(900);
  const destinoOlho = await ev(() => location.hash);
  await ir('pontoGestao', 1600);
  await ev(() => document.querySelector('#conteudo tr[data-vdp-linha] td:nth-child(2)').click()); await dormir(900);
  const destinoLinha = await ev(() => location.hash);
  ok(linhas >= 1 && destinoOlho === destinoLinha && /pontoGestao/.test(destinoLinha), `clicar na linha de "Marcações de hoje" abre o mesmo destino do olho (${destinoLinha})`);
  await ir('pontoGestao', 1400);
  const chip = await ev(() => (document.querySelector('#c2snome .c3-nl') || {}).textContent);
  ok(/Setor Pessoal/.test(chip || ''), `no cabeçalho, o seletor de setor diz "${chip}" também em Gestão do ponto`);
  await ir('cadastrarRosto', 1400);
  const chip2 = await ev(() => (document.querySelector('#c2snome .c3-nl') || {}).textContent);
  ok(/Setor Pessoal/.test(chip2 || ''), `e em Cadastros faciais ("${chip2}")`);
  await ir('exames', 1400);
  ok((await txt('#conteudo>.vdp-faixa a.on')) === 'Pessoas', 'a faixa marca "Pessoas" em Exames (como no desenho)');
  await chave(false); await ir('pontoGestao', 1400);
  const chip3 = await ev(() => (document.querySelector('#c2snome .c3-nl') || {}).textContent);
  ok(!/Setor Pessoal/.test(chip3 || '') || chip3 === 'Setores', `sem a chave o seletor volta ao de sempre ("${chip3}")`);

  console.log('\n10. celular (390 px)');
  await chave(true);
  await page.setViewportSize({ width: 390, height: 800 }); await dormir(500);
  const lar = [];
  for (const r of ['conferencia', 'relatorios', 'alertas', 'pontoGestao', 'exames']) { await ir(r, 1400); const w = await ev(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); if (w.sw > w.iw + 1) lar.push(r + ' ' + w.sw); }
  const ck3 = await (async () => { await ir('conferencia', 1400); return ev(() => [...document.querySelectorAll('.vdp-cki')].every((e) => Math.round(e.getBoundingClientRect().width) === 30)); })();
  ok(lar.length === 0 && ck3, 'no celular as telas não têm rolagem lateral e os ícones continuam com 30 px' + (lar.length ? ': ' + lar.join(', ') : ''));
  for (const [mod, J] of [...Object.entries(JAN5), ['funcionarios', { rota: 'funcionarios/novo' }]]) {
    await ir(J.rota, 1400);
    const w = await ev(() => { const g = document.querySelector('#camada .gaveta'); const r = g ? g.getBoundingClientRect() : { width: 0, right: 0 }; return { gw: Math.round(r.width), sw: document.documentElement.scrollWidth, iw: window.innerWidth, saiu: g ? [...g.querySelectorAll('input,select,button')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > window.innerWidth + 1).length : -1 }; });
    ok(w.gw > 0 && w.gw <= 390 && w.sw <= w.iw + 1 && w.saiu === 0, `${mod}: a janela cabe nos 390 px (largura ${w.gw}, nenhum campo para fora)`);
    await fecharJanela();
  }
  await ir('painel', 1000);
  await ev(() => JB_VIDRO_DP4.ia.abrir()); await dormir(700);
  const w390 = await ev(() => { const p = document.querySelector('.vdp-iad'); return p ? Math.round(p.getBoundingClientRect().width) : 0; });
  ok(w390 > 0 && w390 <= 390, `o painel da IA ocupa a tela no celular (${w390} px)`);
  await ev(() => JB_VIDRO_DP4.ia.fechar());
  await page.setViewportSize({ width: 1366, height: 900 });

  console.log('\n11. erros');
  ok(erros.length === 0, 'nenhum erro de página' + (erros.length ? ': ' + erros[0] : ''));
  await ctx.close();
} finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} verificação(ões) falharam.` : '\nTodas as verificações passaram.');
process.exit(falhas ? 1 : 0);
