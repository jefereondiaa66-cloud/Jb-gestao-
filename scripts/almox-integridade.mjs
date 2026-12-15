#!/usr/bin/env node
// Conferência de INTEGRIDADE dos dados do Almoxarifado (Agente 10 - Segurança e testes). SÓ LEITURA, sem navegador e sem banco.
// Lê os arquivos exportados (fora do repositório) e procura inconsistências: item órfão, grupo que não existe, movimento com item
// inexistente, entrada cujo total não bate com as linhas, título do Financeiro sem entrada (e entrada sem título), ajuste com
// inventário inexistente, registro em pacote errado ou repetido, saldo que ficou negativo no meio do caminho, etc.
//
// Uso: node scripts/almox-integridade.mjs <pasta-dados> [--json arquivo]
// A pasta tem: alm-shards.json (obrigatório), fin-titulos-alm.json (títulos do Financeiro com origem Almoxarifado), ids-externos.json
// (ids de fornecedores/funcionários/locais de outras coleções) e outros-docs.json (produtos do Combustível), os três opcionais.
// O relatório mostra só números e ids (sem nomes de pessoas). Nada é gravado em lugar nenhum além do --json pedido.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const k = args.indexOf('--json'); const jsonSaida = k >= 0 ? args[k + 1] : null; if (k >= 0) args.splice(k, 2);
const pasta = args[0];
if (!pasta) { console.error('Uso: node scripts/almox-integridade.mjs <pasta-dados> [--json arquivo]'); process.exit(2); }
const ler = (n, obrig) => { const p = join(pasta, n); if (!existsSync(p)) { if (obrig) { console.error('Faltou ' + p); process.exit(2); } return null; } return JSON.parse(readFileSync(p, 'utf8')); };
const shards = ler('alm-shards.json', true), titulos = ler('fin-titulos-alm.json') || [], ext = ler('ids-externos.json') || {}, outros = ler('outros-docs.json') || [];

const r2 = (v) => Math.round((+v || 0) * 100) / 100, r3 = (v) => Math.round((+v || 0) * 1000) / 1000;
const hashTxt = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const regs = {}, vivos = [], nulos = []; const idEmShards = {};
shards.forEach((s) => Object.entries(s.items || {}).forEach(([id, v]) => {
  (idEmShards[id] = idEmShards[id] || []).push(s.id);
  if (v && typeof v === 'object') { const x = { ...v, id, _shard: s.id }; vivos.push(x); (regs[x.jbt] = regs[x.jbt] || []).push(x); } else nulos.push({ id, shard: s.id });
}));
const R = (t) => regs[t] || [];
const por = (l) => new Map(l.map((x) => [x.id, x]));
const itens = por(R('item')), grupos = por(R('grupo')), forn = por(R('fornecedor')), entradas = por(R('entrada')), saidas = por(R('saida')), invs = por(R('inventario')), funcs = por(R('func'));
const prodIds = new Set(outros.filter((d) => d.colecao === 'produtos').map((d) => d.id));
const funcPessoal = new Set(ext.funcionarios || []);

const achados = [];   // {grav, area, regra, n, ids[], nota}
const add = (grav, area, regra, lista, nota) => { achados.push({ grav, area, regra, n: lista.length, ids: lista.slice(0, 8).map((x) => (typeof x === 'string' ? x : x.id)), nota: nota || '' }); };
const sem = (l, f) => l.filter((x) => !f(x));
const temCampo = (l, c) => l.some((x) => x[c] != null);
const soma = (l, f) => l.reduce((a, x) => a + (+f(x) || 0), 0);
const hoje = '2026-12-15';

/* ---- 1. pacotes (shards) ---- */
const repetidos = Object.entries(idEmShards).filter(([, s]) => s.length > 1).map(([id, s]) => id + ' em ' + s.join('+'));
add('alta', 'pacotes', 'mesmo registro presente em mais de um pacote (duplicado)', repetidos);
const pacoteCerto = (x) => { const d = String(x.data || '').slice(0, 7); return d + '-s' + (hashTxt(x.id) % 6); };
add('media', 'pacotes', 'registro guardado em pacote diferente do esperado pela data (pode duplicar na edição)', vivos.filter((x) => x._shard !== pacoteCerto(x)), 'esperado = mês da data + resto do id por 6');
add('info', 'pacotes', 'marcas de exclusão (registro virou null no pacote)', nulos.map((x) => x.id + '@' + x.shard));
const semId = vivos.filter((x) => !x.jbt); add('media', 'pacotes', 'registro sem o campo jbt (tipo)', semId);

/* ---- 2. itens ---- */
add('media', 'itens', 'item com grupoId que não existe no cadastro de grupos', R('item').filter((i) => i.grupoId && !grupos.has(i.grupoId)));
add('baixa', 'itens', 'item sem grupo', R('item').filter((i) => !i.grupoId));
add('media', 'itens', 'item com fornecedor habitual que não existe', R('item').filter((i) => i.fornecedorId && !forn.has(i.fornecedorId)));
add('media', 'itens', 'item marcado duplicadoDe apontando para item inexistente', R('item').filter((i) => i.duplicadoDe && !itens.has(i.duplicadoDe)));
add('media', 'itens', 'item ligado ao Combustível (produtoSetorId) com produto inexistente', R('item').filter((i) => i.produtoSetorId && !prodIds.has(i.produtoSetorId)), prodIds.size ? '' : 'sem outros-docs.json: não conferido');
const cods = new Map(); R('item').forEach((i) => { const c = String(i.codigo || '').trim(); if (c) (cods.get(c) || cods.set(c, []).get(c)).push(i.id); });
add('alta', 'itens', 'código de item repetido', [...cods.entries()].filter(([, v]) => v.length > 1).map(([c, v]) => c + ': ' + v.join(',')));
add('media', 'itens', 'item sem código', R('item').filter((i) => !String(i.codigo || '').trim()));
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const chaveNome = new Map(); R('item').filter((i) => i.ativo !== false && !i.duplicadoDe).forEach((i) => { const c = norm(i.nome) + '|' + norm(i.categoria) + '|' + norm(i.marca); (chaveNome.get(c) || chaveNome.set(c, []).get(c)).push(i.id); });
add('media', 'itens', 'dois itens ativos com mesmo nome, categoria e marca (a tela bloqueia, mas existe)', [...chaveNome.values()].filter((v) => v.length > 1).map((v) => v.join(',')));
add('baixa', 'itens', 'item inativo que ainda tem saldo no estoque (ver dourado)', []);   // preenchido adiante
add('media', 'itens', 'EPI sem CA cadastrado', R('item').filter((i) => i.categoria === 'EPI' && !i.ca));
if (temCampo(R('item'), 'foto')) add('baixa', 'itens', 'item sem foto', R('item').filter((i) => !i.foto));
add('baixa', 'itens', 'item sem mínimo', R('item').filter((i) => i.minimo === '' || i.minimo == null));

/* ---- 3. movimentos com item inexistente ---- */
const linhasE = R('entrada').flatMap((e) => (e.itens || []).map((l) => ({ ...l, id: e.id })));
add('alta', 'movimentos', 'linha de entrada com item inexistente', linhasE.filter((l) => !itens.has(l.itemId)));
add('alta', 'movimentos', 'linha de saída com item inexistente', R('saida').flatMap((s) => (s.itens || []).map((l) => ({ ...l, id: s.id }))).filter((l) => !itens.has(l.itemId)));
add('alta', 'movimentos', 'ajuste com item inexistente', R('ajuste').filter((a) => !itens.has(a.itemId)));
add('alta', 'movimentos', 'EPI entregue com item inexistente', R('epi').filter((x) => !itens.has(x.itemId)));
add('alta', 'movimentos', 'empréstimo com item inexistente', R('emprestimo').filter((x) => !itens.has(x.itemId)));
add('alta', 'movimentos', 'devolução apontando para requisição inexistente', R('devolucao').filter((d) => !saidas.has(d.saidaId)));
add('media', 'movimentos', 'EPI entregue de item que não é da categoria EPI', R('epi').filter((x) => itens.has(x.itemId) && itens.get(x.itemId).categoria !== 'EPI'));
add('media', 'movimentos', 'EPI entregue para funcionário que não está nem no cadastro do almoxarifado nem no Pessoal', R('epi').filter((x) => !funcs.has(x.funcId) && !funcPessoal.has(x.funcId)));
add('baixa', 'movimentos', 'EPI entregue para quem não está no cadastro do almoxarifado (id do Pessoal ou texto)', R('epi').filter((x) => !funcs.has(x.funcId)), 'a ficha do funcionário só mostra quem está no cadastro do almoxarifado');
add('media', 'movimentos', 'requisição com funcId que não existe no cadastro do almoxarifado', R('saida').filter((s) => s.funcId && !funcs.has(s.funcId)));
add('baixa', 'movimentos', 'quantidade zero, negativa ou vazia em linha de movimento (a edição permite zerar para retirar a quantidade do lançamento)', [
  ...linhasE.filter((l) => !(+l.qtd > 0)), ...R('saida').flatMap((s) => (s.itens || []).filter((l) => !(+l.qtd > 0)).map(() => s)), ...R('ajuste').filter((a) => !(+a.qtd > 0)), ...R('epi').filter((x) => !(+x.qtd > 0))]);
add('media', 'movimentos', 'movimento com data futura (depois de 15/12/2026)', vivos.filter((x) => ['entrada', 'saida', 'ajuste', 'epi', 'devolucao', 'emprestimo'].includes(x.jbt) && String(x.data || '') > hoje));
add('media', 'movimentos', 'movimento sem data', vivos.filter((x) => ['entrada', 'saida', 'ajuste', 'epi', 'devolucao', 'emprestimo'].includes(x.jbt) && !x.data));
add('media', 'rastro', 'movimento sem criadoPor', vivos.filter((x) => ['item', 'entrada', 'saida', 'ajuste', 'epi', 'devolucao', 'emprestimo', 'inventario', 'grupo', 'fornecedor'].includes(x.jbt) && !x.criadoPor));
add('baixa', 'rastro', 'movimento sem criadoEm', vivos.filter((x) => ['item', 'entrada', 'saida', 'ajuste', 'epi', 'devolucao', 'emprestimo', 'inventario'].includes(x.jbt) && !x.criadoEm));
add('baixa', 'rastro', 'registro alterado sem alteradoPor', vivos.filter((x) => x.alteradoEm && !x.alteradoPor));

/* ---- 4. requisições ---- */
const nums = R('saida').map((s) => +s.numero || 0); const contN = {}; nums.forEach((n) => { contN[n] = (contN[n] || 0) + 1; });
add('alta', 'requisições', 'número de requisição repetido', Object.entries(contN).filter(([, c]) => c > 1).map(([n]) => 'Req. ' + n));
const faltam = []; for (let n = 1; n <= Math.max(0, ...nums); n++) if (!contN[n]) faltam.push('Req. ' + n);
add('baixa', 'requisições', 'buraco na numeração das requisições (número reservado e não usado, ou requisição excluída)', faltam);
add('media', 'requisições', 'requisição com custo gravado zero em alguma linha (lida pelo custo atual)', R('saida').filter((s) => (s.itens || []).some((l) => !(+l.custoUnit > 0))));
add('baixa', 'requisições', 'requisição sem quem recebeu, sem setor e sem máquina', R('saida').filter((s) => !String(s.solicitante || '').trim() && !String(s.setor || '').trim() && !s.maquinaId));

/* ---- 5. entradas e Financeiro ---- */
const totalLinhas = (e) => r2(soma(e.itens || [], (l) => (+l.qtd || 0) * (+l.preco || 0)));
add('alta', 'entradas', 'total da entrada diferente da soma das linhas + frete', R('entrada').filter((e) => Math.abs(r2(totalLinhas(e) + (+e.frete || 0)) - r2(e.total)) > 0.009));
add('media', 'entradas', 'soma das parcelas gravadas na entrada diferente do total (o título do Financeiro está certo; a entrada guardou a parcela antiga depois de um acerto de valor)', R('entrada').filter((e) => +e.total > 0 && Math.abs(r2(soma(e.parcelas || [], (p) => p.valor)) - r2(e.total)) > 0.009));
add('media', 'entradas', 'entrada com total da nota informado diferente do total lançado', R('entrada').filter((e) => e.totalNota != null && e.totalNota !== '' && Math.abs(r2(e.totalNota) - r2(e.total)) > 0.009));
add('alta', 'entradas', 'entrada com fornecedor que não existe', R('entrada').filter((e) => !forn.has(e.fornecedorId)));
add('media', 'entradas', 'entrada sem número da nota', R('entrada').filter((e) => !String(e.nota || '').trim()));
if (temCampo(R('entrada'), 'anexo') || temCampo(R('entrada'), 'anexos')) add('media', 'entradas', 'entrada sem anexo (foto da nota)', R('entrada').filter((e) => !e.anexo && !(e.anexos && e.anexos.length)));
else console.log('(nota) a exportação não traz anexo/foto: “entrada sem anexo” e “item sem foto” não foram conferidos aqui.');
add('media', 'entradas', 'linha de entrada sem preço', R('entrada').filter((e) => (e.itens || []).some((l) => l.preco === '' || l.preco == null)));
const dupNota = new Map(); R('entrada').forEach((e) => { const n = String(e.nota || '').trim(); if (n) { const c = e.fornecedorId + '|' + n; (dupNota.get(c) || dupNota.set(c, []).get(c)).push(e.id); } });
add('media', 'entradas', 'mesma nota do mesmo fornecedor lançada mais de uma vez', [...dupNota.values()].filter((v) => v.length > 1).map((v) => v.join(',')));
const dupVal = new Map(); R('entrada').forEach((e) => { const c = e.fornecedorId + '|' + e.data + '|' + r2(e.total); (dupVal.get(c) || dupVal.set(c, []).get(c)).push(e.id); });
add('media', 'entradas', 'duas entradas do mesmo fornecedor, dia e total (possível repetição)', [...dupVal.values()].filter((v) => v.length > 1).map((v) => v.join(',')));

const titPorId = new Map(titulos.map((t) => [t.id, t]));
add('alta', 'financeiro', 'título do Financeiro apontando para entrada que não existe', titulos.filter((t) => t.almEntradaId && !entradas.has(t.almEntradaId)));
add('media', 'financeiro', 'título de origem Almoxarifado sem almEntradaId (não aponta para a entrada)', titulos.filter((t) => !t.almEntradaId), 'pode ser normal: Central de Pagamentos');
add('alta', 'financeiro', 'entrada com finTitulos que não existem no Financeiro', R('entrada').filter((e) => (e.finTitulos || []).some((id) => !titPorId.has(id))));
add('alta', 'financeiro', 'entrada com valor e SEM conta a pagar no Financeiro', R('entrada').filter((e) => +e.total > 0 && !(e.finTitulos || []).length));
add('media', 'financeiro', 'entrada sem valor (total zero) e sem conta a pagar', R('entrada').filter((e) => !(+e.total > 0)));
add('alta', 'financeiro', 'título ligado à entrada, mas a entrada não lista o título em finTitulos', titulos.filter((t) => t.almEntradaId && entradas.has(t.almEntradaId) && !(entradas.get(t.almEntradaId).finTitulos || []).includes(t.id)));
const somaTit = {}; titulos.filter((t) => t.almEntradaId && !t.cancelado).forEach((t) => { somaTit[t.almEntradaId] = r2((somaTit[t.almEntradaId] || 0) + (+t.valor || 0)); });
add('media', 'financeiro', 'soma dos títulos ligados (pelo almEntradaId do título) diferente do total da entrada: o título não aponta de volta para a entrada', R('entrada').filter((e) => (e.finTitulos || []).length && Math.abs((somaTit[e.id] || 0) - r2(e.total)) > 0.009));
add('media', 'financeiro', 'título cancelado de entrada que continua existindo', titulos.filter((t) => t.cancelado && t.almEntradaId && entradas.has(t.almEntradaId)));
const pagoMais = titulos.filter((t) => { const p = soma((t.pagamentos || []).filter((x) => !x.estornado), (x) => x.valor); return p - (+t.valor || 0) > 0.009; });
add('alta', 'financeiro', 'título pago acima do valor', pagoMais);
const paridade = {}; titulos.forEach((t) => { if (t.almEntradaId) paridade[t.almEntradaId] = (paridade[t.almEntradaId] || 0) + 1; });
add('media', 'financeiro', 'número de títulos diferente do número de parcelas da entrada', R('entrada').filter((e) => (e.finTitulos || []).length && (e.parcelas || []).length !== (e.finTitulos || []).length));

/* ---- 6. ajustes e inventário ---- */
add('alta', 'ajustes', 'ajuste com inventarioId que não existe', R('ajuste').filter((a) => a.inventarioId && !invs.has(a.inventarioId)));
add('media', 'ajustes', 'ajuste de inventário (inventarioId) sem o motivo “Inventário de …”', R('ajuste').filter((a) => a.inventarioId && !/^Invent/i.test(a.motivo || '')));
add('media', 'ajustes', 'ajuste sem motivo', R('ajuste').filter((a) => !String(a.motivo || '').trim()));
add('media', 'ajustes', 'ajuste sem preço (entrada) — não entra no custo', R('ajuste').filter((a) => a.tipo !== 'saida' && !(+a.precoUnit > 0)));
add('baixa', 'ajustes', 'ajuste de lote (lote) que ficou com um registro só', (() => { const m = {}; R('ajuste').filter((a) => a.lote).forEach((a) => { (m[a.lote] = m[a.lote] || []).push(a.id); }); return Object.entries(m).filter(([, v]) => v.length === 1).map(([l]) => l); })());
add('info', 'inventário', 'inventário aberto', R('inventario').filter((v) => v.status !== 'fechado'), 'contagens salvas: ' + R('inventario').map((v) => Object.values(v.contagens || {}).filter((x) => x !== '' && x != null).length).join(','));
add('media', 'inventário', 'inventário fechado cujo número de ajustes não bate com o resultado gravado', R('inventario').filter((v) => v.status === 'fechado' && v.resultado && R('ajuste').filter((a) => a.inventarioId === v.id).length !== v.resultado.ajustes));

/* ---- 7. linha do tempo: saldo que ficou negativo no meio do caminho ---- */
{
  const ev = []; const add2 = (id, d, o, q) => { if (id && q) ev.push({ i: id, d: String(d || ''), o: String(o || ''), q }); };
  R('entrada').forEach((e) => (e.itens || []).forEach((l) => add2(l.itemId, e.data, e.criadoEm, +l.qtd || 0)));
  R('saida').forEach((s) => (s.itens || []).forEach((l) => add2(l.itemId, s.data, s.criadoEm, -((+l.qtd || 0) - (+l.qtdSetor || 0)))));
  R('devolucao').forEach((d) => (d.itens || []).forEach((l) => add2(l.itemId, d.data, d.criadoEm, +l.qtd || 0)));
  R('ajuste').forEach((a) => add2(a.itemId, a.data, a.criadoEm, a.tipo === 'saida' ? -(+a.qtd || 0) : +a.qtd || 0));
  R('epi').forEach((x) => add2(x.itemId, x.data, x.criadoEm, -(+x.qtd || 0)));
  const s = {}, neg = new Map();
  ev.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.o < b.o ? -1 : a.o > b.o ? 1 : 0)).forEach((x) => { s[x.i] = r3((s[x.i] || 0) + x.q); if (s[x.i] < -1e-9 && !neg.has(x.i)) neg.set(x.i, x.d + ' (' + s[x.i] + ')'); });
  add('media', 'saldo', 'item cujo saldo ficou NEGATIVO em algum ponto da linha do tempo (por data), mesmo que hoje esteja positivo', [...neg.keys()].map((i) => i + ' em ' + neg.get(i)), 'sinal de lançamento com data atrasada ou saída antes da entrada; o custo médio por data pode ficar distorcido');
  const inativoComSaldo = R('item').filter((i) => i.ativo === false && (s[i.id] || 0) > 1e-9);
  const a = achados.find((x) => x.regra.startsWith('item inativo que ainda tem saldo')); a.n = inativoComSaldo.length; a.ids = inativoComSaldo.slice(0, 8).map((i) => i.id);
  const comSaldoSemCadastroAtivo = R('item').filter((i) => i.duplicadoDe && (s[i.id] || 0) > 1e-9);
  add('media', 'itens', 'item marcado como duplicado que ainda tem saldo (o estoque devia ter passado para o cadastro certo)', comSaldoSemCadastroAtivo);
  add('info', 'saldo', 'itens com saldo calculado negativo hoje', Object.entries(s).filter(([, v]) => v < -1e-9).map(([i]) => i));
}

/* ---- relatório ---- */
const ordem = { alta: 0, media: 1, baixa: 2, info: 3 };
const com = achados.filter((a) => a.n > 0).sort((a, b) => ordem[a.grav] - ordem[b.grav]);
const ok = achados.filter((a) => a.n === 0 && a.grav !== 'info');
console.log('Integridade do Almoxarifado · registros vivos: ' + vivos.length + ' · marcas de exclusão: ' + nulos.length + ' · títulos do Financeiro (origem Almoxarifado): ' + titulos.length);
console.log('Tipos: ' + Object.entries(regs).map(([t, l]) => t + '=' + l.length).sort().join(' '));
console.log('\nACHADOS (' + com.length + ')');
com.forEach((a) => console.log(`[${a.grav.toUpperCase()}] ${a.area}: ${a.regra} → ${a.n}${a.ids.length ? ' (ex.: ' + a.ids.join('; ') + ')' : ''}${a.nota ? ' · ' + a.nota : ''}`));
console.log('\nCONFERIDO SEM PROBLEMA (' + ok.length + ')');
ok.forEach((a) => console.log(`[ok] ${a.area}: ${a.regra}`));
if (jsonSaida) writeFileSync(jsonSaida, JSON.stringify({ achados }, null, 1));
