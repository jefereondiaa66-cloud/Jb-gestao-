#!/usr/bin/env node
// V326 · Aprimoramento do controle de ponto e jornada (prompt do dono de 23/12/2026), etapa do Painel, do espelho único e dos avisos:
//   Painel com os sete números do dia, filtro por vínculo e busca por setor; presença de prestadores e de quem tem outra escala
//   (turno pela meia-noite no dia em que começou); avisos do DP sem repetição; espelho único (a tela antiga avisa e leva ao que
//   vale; o "Ponto" do Setor Pessoal abre o Controle de jornada e as outras telas continuam a um toque); horário para um grupo.
// Programa real (saida/claude.html), banco simulado e pessoas FICTÍCIAS: nada é lido nem gravado no banco de verdade.
// Uso: npm install --no-save playwright && node scripts/construir.mjs && node scripts/testar-ponto-v326.mjs   (FOTOS=pasta guarda as telas)
import { HOJE, M, norma, montar } from './lib/cenario-ponto.mjs';
const { errosTodos, abrir, fim } = await montar();
let falhas = 0, total = 0; const ok = (c, m, x) => { total++; console.log('  ' + (c ? '✔' : '✘') + ' ' + m + (c ? '' : '  → ' + JSON.stringify(x))); if (!c) falhas++; };

/* ---------- o que este teste acrescenta ao cenário comum ----------
   Valter: vigia com carteira, fora do controle (outra escala), turno das 22h às 6h. Murilo: duas marcações lançadas à mão porque o
   rosto não foi reconhecido. Fábio: um teste de reconhecimento com erro. */
const marca = (its, id, data, k, hora, emDia, ex = {}) => { const m = 'pm' + data.replace(/-/g, '') + id + '-' + k; its[m] = { id: m, funcionarioId: id, data, k, hora, em: new Date((emDia || data) + 'T' + hora + ':13-03:00').toISOString(), origem: 'facial', fase: 'oficial', nsr: 1, ...ex }; };
const extra = (docs) => {
  const its = docs.find((d) => d[0] === 'pontoMarcacoes')[2].items, cfg = docs.find((d) => d[0] === 'jorCfg')[2], evs = docs.find((d) => d[0] === 'pontoEventos')[2].items;
  docs.push(['funcionarios', 'valter', { id: 'valter', nome: 'Valter Pires Lobo', matricula: '0191', situacao: 'Ativo', cargo: 'Vigia', setor: 'Portaria', admissao: '2025-03-03', tipoContratacao: 'Empregado CLT', formaRemuneracao: 'Mensal fixo' }], ['sensivel', 'valter', { id: 'valter', salario: 2100 }]);
  const r = JSON.parse(JSON.stringify(docs.find((d) => d[0] === 'rostos' && d[1] === 'alice'))); r[1] = 'valter'; r[2].id = r[2].funcionarioId = 'valter'; docs.push(r);
  cfg.isentos = ['valter'];
  marca(its, 'valter', '2027-01-13', 'entrada', '22:00'); marca(its, 'valter', '2027-01-13', 'saida', '06:04', '2027-01-14');
  marca(its, 'valter', '2027-01-14', 'entrada', '21:58'); marca(its, 'valter', '2027-01-14', 'saida', '06:02', '2027-01-15');
  its['pm20270113murilo-entrada'] = { ...its['pm20270113murilo-entrada'], origem: 'manual', motivo: 'nao_reconheceu' };
  evs.ev3 = { id: 'ev3', ts: '2027-01-12T13:00:00.000Z', uid: 'u_DONO', tipo: 'teste', resultado: 'erro', funcionarioId: 'fabio', txt: 'Teste de reconhecimento: apontou outra pessoa' };
  return docs; };
/* o vigia entrou às 22h01 da sexta e ainda não saiu: o relógio do teste fica em 2h da madrugada de sábado */
const noite = (docs) => { docs = extra(docs); marca(docs.find((d) => d[0] === 'pontoMarcacoes')[2].items, 'valter', '2027-01-15', 'entrada', '22:01'); return docs; };
/* só o setor Produção tem horário cadastrado, o ponto facial ainda está em fase de testes e uma pessoa recebe por diária */
const semHorario = (docs) => { docs = extra(docs); docs.find((d) => d[0] === 'jorCfg')[2].horarios = [{ id: 'prod', desde: '2026-12-16', e: '07:00', ia: '11:00', ib: '13:00', s: '17:24', func: '', setor: 'Produção' }];
  docs.find((d) => d[0] === 'config' && d[1] === 'empresa')[2].pontoFacial = { fase: 'testes' };
  Object.assign(docs.find((d) => d[0] === 'funcionarios' && d[1] === 'murilo')[2], { tipoContratacao: 'Sem carteira assinada (diarista ou informal)', formaRemuneracao: 'Diária' }); docs.find((d) => d[0] === 'sensivel' && d[1] === 'murilo')[2] = { id: 'murilo', valorDiaria: 80 };   // um diarista
  return docs; };

const marcasBanco = (pg) => pg.evaluate(() => window.__srv.estado.docs.get('pontoMarcacoes/2027-01-s0').dados.items);
const poe = (pg, u, v) => pg.evaluate(([u, v]) => { const e = document.querySelector('#jnCorpo [data-u="' + u + '"]'); e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' || e.type === 'date' ? 'change' : 'input', { bubbles: true })); if (e.type === 'search') e.dispatchEvent(new Event('change', { bubbles: true })); }, [u, v]);
const linhas = (pg) => pg.evaluate(() => [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
const cartoes = (pg) => pg.evaluate(() => ({ sete: [...document.querySelectorAll('#jnCorpo .jn-kp7 [data-a="kpi"]')].map((b) => [b.dataset.id, b.querySelector('span').innerText.trim(), b.querySelector('b').innerText.trim()]), mais: [...document.querySelectorAll('#jnCorpo .jn-mais [data-a="kpi"]')].map((b) => [b.dataset.id, b.querySelector('b').innerText.trim()]) }));
const de = (l, nome) => new RegExp('^(?:\\S{1,2}\\s)?' + nome).test(l);   // a linha começa pelo nome (com ou sem as iniciais do retrato)
const avisos = (pg) => pg.evaluate(() => alertasVisiveis().filter((a) => a.mod === 'jornada').map((a) => ({ key: a.key, prio: a.prio, titulo: a.titulo, det: a.det, rota: a.rota })));
let relogio = new Date('2027-01-15T12:10:00-03:00').getTime();
const avanca = async (pg) => { relogio += 2000; await pg.clock.setFixedTime(new Date(relogio)); };   // o programa ignora o segundo toque no mesmo botão em menos de 0,7 s

try {
  /* ====================== 1. Painel: os sete números do dia ====================== */
  console.log('Painel do dia (computador)');
  const A = await abrir(false, { docs: extra }); let x, y;
  const base0 = norma(await marcasBanco(A.page));
  await A.ir('#/jornada/painel', 1000);
  x = await cartoes(A.page);
  ok(x.sete.map((c) => c[1]).join('|') === 'Presentes|Ausentes|Atrasados|Em intervalo|Registros incompletos|Sem cadastro facial|Pendências do DP' && x.mais.length === 6, 'o Painel abre com os sete números do dia e seis números menores', x);
  const num = Object.fromEntries(x.sete.map((c) => [c[0], +c[2]]));
  ok(num.presentes === 5 && num.ausentes === 1 && num.atrasados === 3 && num.almoco === 4 && num.incompletos === 0 && num.semrosto === 1, 'presentes 5, ausentes 1, atrasados 3 (V352: sem tolerância, 07:01 e 07:02 contam), em intervalo 4, incompletos 0 e sem cadastro facial 1', num);
  y = await A.page.evaluate((M) => JB_JORNADA.pendencias(M).length + [].concat(...DATA.funcionarios.filter((f) => !DATA.jorCfg[0].isentos.includes(f.id) && !/Prestador/.test(f.tipoContratacao)).map((f) => JB_JORNADA.itensDesconto(f, M))).filter((i) => (i.st === 'A decidir' || i.st === 'Rever') && !i.semFixo).length, M);
  ok(num.pendentes === y && y > 0, 'o número de "Pendências do DP" é a soma das pendências do mês com os descontos sem decisão', [num.pendentes, y]);
  for (const [id, , n] of x.sete.filter((c) => c[0] !== 'pendentes')) {
    await A.page.click(`#jnCorpo [data-a="kpi"][data-id="${id}"]`); await A.page.waitForTimeout(350);
    y = await linhas(A.page); const vazio = await A.page.$('#jnCorpo .vazio');
    ok(+n ? y.length === +n : !!vazio && !y.length, `tocar em "${id}" mostra exatamente ${n} pessoa(s) na lista`, [y.length, !!vazio]);
    if (id === 'almoco') ok(['Alice', 'Caio', 'Helena', 'Ivo'].every((p) => y.some((l) => de(l, p))), 'em intervalo: quem saiu para o almoço e ainda não voltou', y.map((l) => l.slice(0, 20)));
    if (id === 'ausentes') ok(y.length === 1 && de(y[0], 'Olívia') && !y.some((l) => de(l, 'Sílvia')), 'ausente é quem tem rosto e não marcou; quem não tem rosto não entra como ausente', y.map((l) => l.slice(0, 20)));
    if (id === 'semrosto') ok(y.length === 1 && de(y[0], 'Sílvia') && /Sem cadastro facial/.test(y[0]), 'sem cadastro facial: aparece a pessoa, como pendência de cadastro', y.map((l) => l.slice(0, 90)));
    if (id === 'atrasados') ok(y.length === 3 && ['Caio', 'Helena', 'Larissa'].every((p) => y.some((l) => de(l, p))) && y.some((l) => de(l, 'Helena') && /Atraso de 1 min na entrada/.test(l)), 'atrasado (V352): quem chegou a partir de 1 minuto depois do horário, com os minutos escritos', y.map((l) => l.slice(0, 20)));
  }
  const naHora = async (h) => { await A.page.clock.setFixedTime(new Date('2027-01-15T' + h + '-03:00')); const r = await A.page.evaluate(() => { const d = JB_JORNADA.dia(F('olivia'), '2027-01-15'); return [d.sit, !!d.ausenteAgora]; }); await A.page.clock.setFixedTime(new Date(relogio)); return r; };
  x = [await naHora('07:00:30'), await naHora('07:01:30')]; ok(JSON.stringify(x) === '[["Não começou",false],["Ainda não marcou",true]]', 'V352: às 07:00 ainda não começou; às 07:01, quem não bateu já aparece como "Ainda não marcou"', x);
  await A.page.click('#jnCorpo [data-a="kpi"][data-id="ativos"]'); await A.page.waitForTimeout(350);
  x = await A.page.evaluate(() => [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].map((r) => { const c = [...r.cells].map((td) => td.innerText.replace(/\s+/g, ' ').trim()); return { nome: c[0], marcou: c.slice(1, 5).some((v) => /\d\d:\d\d/.test(v)), trab: c[5] }; }));
  ok(x.length === 11 && x.filter((r) => r.marcou).every((r) => /^\d+h\d\d/.test(r.trab) && !/^0h00/.test(r.trab)) && x.filter((r) => !r.marcou).every((r) => ['—', ''].includes(r.trab)), 'quem já marcou hoje aparece com o tempo trabalhado até agora (nenhum total zerado com marcação)', x.map((r) => [r.nome.slice(0, 12), r.marcou, r.trab]));
  // busca por setor, por matrícula e por nome
  await poe(A.page, 'busca', 'Manutenção'); await A.page.waitForTimeout(500); x = await linhas(A.page);
  ok(x.length === 2 && x.every((l) => /Manutenção/.test(l)) && x.some((l) => de(l, 'Fábio')) && x.some((l) => de(l, 'Renato')), 'a busca acha pelo setor', x.map((l) => l.slice(0, 40)));
  await poe(A.page, 'busca', '0105'); await A.page.waitForTimeout(500); x = await linhas(A.page);
  ok(x.length === 1 && de(x[0], 'Helena'), 'a busca acha pela matrícula', x.map((l) => l.slice(0, 40)));
  await poe(A.page, 'busca', ''); await A.page.waitForTimeout(400);
  // filtro por setor e por dia
  await poe(A.page, 'setor', 'Produção'); await A.page.waitForTimeout(500); x = await cartoes(A.page);
  ok(x.mais.find((c) => c[0] === 'ativos')[1] === '4' && (await linhas(A.page)).every((l) => /Produção/.test(l)), 'o filtro de setor vale para os números e para a lista', x.mais);
  await poe(A.page, 'setor', ''); await A.page.waitForTimeout(400);
  await poe(A.page, 'dia', '2027-01-14'); await A.page.waitForTimeout(500); x = await cartoes(A.page);
  ok(x.sete[0][1] === 'Trabalharam no dia' && +x.sete[0][2] === 10, 'em outro dia o primeiro número vira "Trabalharam no dia"', x.sete[0]);
  await A.foto('v326-painel');
  // "Pendências do DP" leva à área das pendências
  await poe(A.page, 'dia', HOJE); await A.page.waitForTimeout(400);
  await A.page.click('#jnCorpo [data-a="kpi"][data-id="pendentes"]'); await A.page.waitForTimeout(700);
  ok((await A.page.evaluate(() => location.hash)) === '#/jornada/ajustes' && !!(await A.page.$('#jnCorpo .jn-chips')), 'tocar em "Pendências do DP" abre a área das pendências', await A.page.evaluate(() => location.hash));

  /* ====================== 2. Vínculos: prestadores e outra escala só com a presença ====================== */
  console.log('\nPrestadores e outra escala: só presença');
  await A.ir('#/jornada/painel', 900);
  x = await A.page.evaluate(() => [...document.querySelectorAll('#jnCorpo [data-u="vinc"] option')].map((o) => [o.value, o.textContent]));
  ok(x.some((o) => o[0] === 'presenca' && /Prestadores e outra escala/.test(o[1])), 'o filtro de vínculo tem "Prestadores e outra escala (só presença)"', x);
  await poe(A.page, 'vinc', 'presenca'); await poe(A.page, 'dia', '2027-01-14'); await A.page.waitForTimeout(600);
  x = await A.page.evaluate(() => ({ nota: (document.querySelector('#jnCorpo .jn-nota') || {}).innerText || '', cab: [...document.querySelectorAll('#jnCorpo table.jn-tab thead th')].map((t) => t.innerText.trim()), k: [...document.querySelectorAll('#jnCorpo .jn-kpis .jn-k')].map((k) => k.innerText.replace(/\s+/g, ' ').trim()), sete: document.querySelectorAll('#jnCorpo .jn-kp7').length }));
  y = await linhas(A.page);
  ok(/Só presença/.test(x.nota) && !x.sete && !x.cab.some((c) => /Faltou|Descont|Atras/i.test(c)) && x.cab.includes('Vínculo'), 'a visão de presença não tem coluna de atraso, falta nem desconto', x);
  ok(y.length === 2 && y.some((l) => de(l, 'Tomás') && /Prestador de serviços/.test(l) && /06:00/.test(l) && /15:02/.test(l) && /9h02/.test(l) && /Presença registrada/.test(l)), 'o prestador aparece com a entrada, a saída e o tempo registrado', y);
  ok(y.some((l) => de(l, 'Valter') && /Outra escala/.test(l) && /21:58/.test(l) && /06:02/.test(l) && /8h04/.test(l) && /passou da meia-noite/.test(l) && /Presença registrada/.test(l)), 'turno das 22h às 6h: fica inteiro no dia em que começou, com o tempo certo', y);
  ok(x.k.join(' | ') === '2 Com registro no dia | 0 Presentes agora | 0 Sem registro no dia', 'os três números da presença batem com a lista', x.k);
  await A.foto('v326-presenca');
  x = await A.page.evaluate((M) => { const o = {}; for (const id of ['tomas', 'valter']) { const f = F(id), d = JB_JORNADA.dia(f, '2027-01-14'); const v = JB_JORNADA.dia(f, '2027-01-12'); o[id] = { vale: !!d.vale, prev: d.prev, falta: !!d.falta || !!v.falta, desc: d.desc + v.desc, sit: v.sit, itens: JB_JORNADA.itensDesconto(f, M).length, pend: JB_JORNADA.pendencias(M).filter((p) => p.funcionarioId === id).length, folha: JB_JORNADA.folha(id, M) }; } return o; }, M);
  ok(['tomas', 'valter'].every((id) => !x[id].vale && !x[id].prev && !x[id].falta && !x[id].desc && !x[id].itens && !x[id].pend && !x[id].folha && x[id].sit === 'Fora do controle de jornada'), 'para eles não há jornada prevista, falta, desconto, pendência nem valor para a folha: a presença não vira controle de jornada', x);
  x = await A.page.evaluate(() => { const r = JB_JORNADA.relatorio('presenca', { rel: 'presenca', de: '2027-01-01', ate: '2027-01-31', func: '' }); const o = { n: JB_JORNADA.relatorios.length, tem: JB_JORNADA.relatorios.includes('presenca'), linhas: r.rows.map((l) => [l.data, l.nome || l.funcionario || '', l.min, l.sit]) }; JB_JORNADA.relatorio('presenca', { rel: 'frequencia', de: '', ate: '' }); return o; });
  ok(x.tem && x.n === 13 && x.linhas.length === 4 && x.linhas.filter((l) => l[2] === 484).length === 2 && x.linhas.some((l) => l[2] === 542) && x.linhas.some((l) => l[2] === 548), 'o relatório "Presença de prestadores e outra escala" traz os mesmos registros e tempos', x);
  await poe(A.page, 'dia', HOJE); await A.page.waitForTimeout(500); x = await A.page.evaluate(() => [...document.querySelectorAll('#jnCorpo .jn-kpis .jn-k')].map((k) => k.innerText.replace(/\s+/g, ' ').trim()));
  ok(x.join(' | ') === '0 Com registro no dia | 0 Presentes agora | 2 Sem registro no dia', 'hoje ninguém deles marcou: aparece "Sem registro", sem virar falta', x);
  await poe(A.page, 'vinc', ''); await A.page.waitForTimeout(400);

  console.log('\nTurno que passa da meia-noite, ainda em aberto (2h da madrugada de sábado)');
  const N = await abrir(false, { docs: noite, agora: '2027-01-16T02:00:00-03:00' });
  x = await N.page.evaluate(() => { const f = F('valter'), a = JB_JORNADA.presenca(f, '2027-01-15'), b = JB_JORNADA.presenca(f, '2027-01-16'); return { a: [a.n, a.aberto, a.sit, a.m.entrada], b: [b.n, b.aberto, b.sit] }; });
  ok(x.a[0] === 1 && x.a[1] === true && x.a[2] === 'Presente agora' && x.a[3] === '22:01' && x.b[0] === 0 && x.b[2] === 'Sem registro', 'o registro continua sendo do dia em que o turno começou (sexta), não do sábado', x);
  await N.ir('#/jornada/painel', 900); await poe(N.page, 'vinc', 'presenca'); await N.page.waitForTimeout(600);
  x = await N.page.evaluate(() => ({ dia: document.querySelector('#jnCorpo [data-u="dia"]').value, k: [...document.querySelectorAll('#jnCorpo .jn-kpis .jn-k')].map((k) => k.innerText.replace(/\s+/g, ' ').trim()).join(' | ') })); y = await linhas(N.page);
  ok(x.dia === '2027-01-16' && x.k === '0 Com registro no dia | 1 Presentes agora | 1 Sem registro no dia' && y.some((l) => de(l, 'Valter') && /22:01/.test(l) && /Presente agora/.test(l) && /Turno iniciado em 15\/01/.test(l)), 'olhando o dia de hoje, quem começou ontem e ainda não saiu aparece como presente, com o dia em que o turno começou', [x, y]);
  await N.ctx.close();

  /* ====================== 3. Avisos do DP ====================== */
  console.log('\nAvisos do DP');
  x = await avisos(A.page); const chaves = x.map((a) => a.key);
  ok(new Set(chaves).size === chaves.length && x.every((a) => /^jor-/.test(a.key) && /^#\//.test(a.rota) && ['alta', 'media', 'baixa'].includes(a.prio) && a.titulo && a.det), 'cada aviso tem chave própria, prioridade, texto e a tela onde se resolve', x.map((a) => [a.key, a.prio, a.rota]));
  const acha = (l, re) => l.find((a) => re.test(a.key));
  ok(acha(x, /^jor-aus-2027-01-15$/) && /Marcação não realizada: 1 pessoa/.test(acha(x, /^jor-aus-/).titulo) && /Olívia/.test(acha(x, /^jor-aus-/).det) && /Só vira falta se o dia terminar sem marcação/.test(acha(x, /^jor-aus-/).det), 'marcação não realizada: diz quem ainda não marcou e que não é falta automática', acha(x, /^jor-aus-/));
  ok(acha(x, /^jor-atr-2027-01-15$/) && /Caio/.test(acha(x, /^jor-atr-/).det) && /depende da decisão do DP/.test(acha(x, /^jor-atr-/).det), 'atraso: diz quem chegou atrasado e que o desconto depende do DP', acha(x, /^jor-atr-/));
  ok(acha(x, /^jor-inc-2027-01-\d+$/) && acha(x, /^jor-pend-2027-01-\d+$/) && acha(x, /^jor-dec-2027-01-\d+$/), 'registro incompleto, pendências a conferir e descontos sem decisão, cada um num aviso do mês', chaves);
  ok(acha(x, /^jor-rosto-1$/) && /Sílvia/.test(acha(x, /^jor-rosto-/).det) && /vira pendência, não falta/.test(acha(x, /^jor-rosto-/).det), 'sem cadastro facial: avisa quem falta cadastrar, sem falar em falta', acha(x, /^jor-rosto-/));
  ok(acha(x, /^jor-falha-1-2$/) && /Murilo Antunes \(2\)/.test(acha(x, /^jor-falha-/).det), 'falha de reconhecimento: avisa quem teve marcação lançada à mão porque o rosto não foi reconhecido', acha(x, /^jor-falha-/));
  ok(!acha(x, /^jor-hor-/), 'com horário cadastrado para todos, não há aviso de horário', chaves);
  ok(JSON.stringify((await avisos(A.page)).map((a) => a.key)) === JSON.stringify(chaves), 'pedir os avisos de novo não cria aviso repetido', chaves);
  // aviso lido continua lido; aviso resolvido some sozinho
  x = await A.page.evaluate(async () => { const n0 = alertasVisiveis().filter((a) => !PREFS.lidas[a.key]).length; await marcarLidas(['jor-atr-2027-01-15']); renderTela(); return [n0, alertasVisiveis().filter((a) => !PREFS.lidas[a.key]).length, !!PREFS.lidas['jor-atr-2027-01-15']]; });
  ok(x[1] === x[0] - 1 && x[2], 'aviso marcado como lido não volta como novo', x);
  const inc0 = +acha(await avisos(A.page), /^jor-inc-/).key.split('-').pop();
  ok((await A.aj({ funcionarioId: 'helena', tipo: 'esquecimento', data: '2027-01-08', marcas: { saida: '17:24' }, motivo: 'Esqueceu de marcar a saída; confirmado pelo encarregado' })) === '', 'o DP completa a marcação que faltava (com motivo)');
  await A.page.waitForTimeout(500); x = await avisos(A.page); y = acha(x, /^jor-inc-/);
  ok(inc0 >= 1 && (inc0 === 1 ? !y : +y.key.split('-').pop() === inc0 - 1), 'resolvida a pendência, o aviso diminui ou some sozinho', [inc0, y && y.key]);
  await A.ir('#/alertas', 1000);
  x = await A.page.evaluate(() => ({ t: document.querySelector('#conteudo').innerText, sobra: document.documentElement.scrollWidth - innerWidth }));
  ok(/Marcação não realizada/.test(x.t) && /sem cadastro facial/.test(x.t) && /Falha de reconhecimento facial/.test(x.t) && x.sobra <= 1, 'os avisos aparecem na tela de Alertas, junto com os outros do DP', x.t.slice(0, 200));
  await A.foto('v326-alertas');

  /* ====================== 4. Outras pendências: revisão do cadastro facial, horário e divergência ====================== */
  console.log('\nRevisão do cadastro facial, horário não configurado e fase de testes');
  await A.ir('#/jornada/ajustes', 900);
  x = await A.page.evaluate(() => [...document.querySelectorAll('#jnCorpo .jn-outras li')].map((n) => n.innerText.replace(/\s+/g, ' ').trim()));
  y = x.find((l) => de(l, 'Falha de identificação')) || '';
  ok(/2 pessoas tiveram marcação sem reconhecimento/.test(y) && /Murilo Antunes \(2\)/.test(y) && /Fábio Rezende \(0\)/.test(y) && /Vale refazer o cadastro do rosto de/.test(y) && /Murilo/.test(y.split('Vale refazer')[1]) && /Fábio/.test(y.split('Vale refazer')[1]), 'o DP vê quem teve falha de identificação e quem precisa refazer o cadastro do rosto', y);
  ok(x.some((l) => de(l, 'Sem cadastro facial') && /Sílvia/.test(l) && /nunca falta automática/.test(l)) && x.some((l) => de(l, 'Divergência de jornada') && /Débora/.test(l)) && !x.some((l) => de(l, 'Horário não configurado')) && !x.some((l) => de(l, 'Diária sem regra')), 'quem não tem rosto e quem tem horário diferente na ficha aparecem como pendência do DP', x.map((l) => l.slice(0, 60)));
  ok(!(await A.page.evaluate(() => [...document.querySelectorAll('#jnCorpo .jn-nota')].some((n) => /fase de testes/.test(n.innerText)))), 'com o ponto no registro definitivo, não aparece o aviso de fase de testes');
  const S = await abrir(false, { docs: semHorario });
  x = await S.page.evaluate(() => { const f = F('debora'), d = JB_JORNADA.dia(f, '2027-01-13'); return { dia: [d.sit, d.prev, d.desc, !!d.falta, d.pend.length], hs: JSON.stringify(DATA.jorCfg[0].horarios) }; });
  ok(x.dia[0] === 'Sem horário cadastrado' && x.dia[1] === 0 && x.dia[2] === 0 && !x.dia[3] && !x.dia[4], 'quem não tem horário cadastrado não ganha horário inventado, falta nem desconto', x.dia);
  y = await avisos(S.page);
  ok(y.some((a) => a.key === 'jor-hor-7' && a.prio === 'alta' && /7 pessoas no controle sem horário cadastrado/.test(a.titulo) && a.rota === '#/jornada/horarios'), 'e vira aviso de prioridade alta para o DP, com o caminho para a aba Horários', y.map((a) => a.key));
  for (const a of ['painel', 'semana', 'espelho', 'ajustes', 'descontos', 'fechamento', 'relatorios', 'horarios']) await S.ir('#/jornada/' + a, 500);
  ok((await S.page.evaluate(() => JSON.stringify(DATA.jorCfg[0].horarios))) === x.hs && (await S.page.evaluate(() => JSON.stringify(window.__srv.estado.docs.get('jorCfg/cfg').dados.horarios))) === x.hs, 'abrir as telas não cadastra nem muda horário de ninguém', x.hs);
  await S.ir('#/jornada/ajustes', 800);
  x = await S.page.evaluate(() => [...document.querySelectorAll('#jnCorpo .jn-outras li')].map((n) => n.innerText.replace(/\s+/g, ' ').trim()));
  ok(x.some((l) => de(l, 'Horário não configurado') && /7 pessoas/.test(l) && /só é cadastrado pelo administrador/.test(l)), 'a pendência "Horário não configurado" lista as pessoas e diz quem cadastra', x.map((l) => l.slice(0, 70)));
  y = await S.page.evaluate((M) => { const f = F('murilo'), its = JB_JORNADA.itensDesconto(f, M); return { n: its.length, semFixo: its.every((i) => i.semFixo), folha: JB_JORNADA.folha('murilo', M), botao: [...document.querySelectorAll('#jnCorpo .jn-outras li')].filter((li) => /^Diária sem regra/.test(li.innerText.trim())).map((li) => !!li.querySelector('a,button')) }; }, M);
  ok(x.some((l) => de(l, 'Diária sem regra de desconto') && /Murilo Antunes/.test(l) && /não calcula desconto em dinheiro/.test(l) && /decisão da administração/.test(l)) && y.semFixo && y.botao.join() === 'false' && (!y.folha || !(y.folha.vFaltas + y.folha.vMin + y.folha.vDsr)), 'quem recebe por diária aparece como decisão da administração a validar, e o programa não calcula desconto em dinheiro para ele', [x.find((l) => /Diária/.test(l)), y]);
  await S.ir('#/jornada/painel', 800);
  ok(await S.page.evaluate(() => [...document.querySelectorAll('#jnCorpo .jn-nota')].some((n) => /O ponto facial está em fase de testes/.test(n.innerText) && /registro definitivo/.test(n.innerText))), 'com o ponto em fase de testes, o Painel avisa e diz onde passar para o registro definitivo');
  // Gestão do ponto: os textos sobre a jornada dizem de onde o horário vem hoje
  await S.ir('#/pontoGestao/implantacao', 900);
  x = await S.page.evaluate(() => document.querySelector('#conteudo').innerText.replace(/\s+/g, ' '));
  ok(/Horário de trabalho de quem está no Controle de jornada 7 pessoas do controle estão sem horário cadastrado/.test(x) && !/Jornada na ficha de cada funcionário/.test(x), 'na Gestão do ponto, "O que falta" cobra o horário do Controle de jornada (não a jornada da ficha)', x.slice(0, 200));
  await S.ctx.close();
  await A.ir('#/pontoGestao/implantacao', 900);
  x = await A.page.evaluate(() => document.querySelector('#conteudo').innerText.replace(/\s+/g, ' '));
  await A.ir('#/pontoGestao/config', 900);
  y = await A.page.evaluate(() => ({ t: document.querySelector('#conteudo').innerText.replace(/\s+/g, ' '), sobra: document.documentElement.scrollWidth - innerWidth }));
  ok(/Todos do controle têm horário cadastrado/.test(x) && /Quem está no Controle de jornada segue o horário cadastrado lá, na aba Horários/.test(y.t) && !/Cada funcionário segue a jornada da própria ficha/.test(y.t) && y.sobra <= 1, 'e as Configurações do ponto explicam que o horário vem do Controle de jornada', y.t.slice(0, 200));

  /* ====================== 5. Um espelho só ====================== */
  console.log('\nEspelho único');
  await A.ir('#/funcionarios', 1100);
  await A.page.evaluate(() => document.querySelector('[data-vdp-aba="ponto"]').click()); await A.page.waitForTimeout(1100);
  ok(/^#\/jornada/.test(await A.page.evaluate(() => location.hash)), 'no Setor Pessoal, "Ponto" abre o Controle de jornada', await A.page.evaluate(() => location.hash));
  x = await A.page.evaluate(() => { const b = document.querySelector('.vdp-telas'); return b ? b.innerText.replace(/\s+/g, ' ').trim() : null; });
  ok(/^Telas de Ponto \d+$/.test(x || ''), 'o Controle de jornada tem o botão "Telas de Ponto", como as telas antigas', x);
  await A.page.click('.vdp-telas'); await A.page.waitForTimeout(400);
  x = await A.page.evaluate(() => { const p = document.querySelector('.vdp-maispop'); if (!p) return null; const r = p.getBoundingClientRect(); return { itens: [...p.querySelectorAll('button')].map((b) => b.innerText.trim()), atual: (p.querySelector('[aria-current]') || {}).innerText, cabe: r.top >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 }; });
  ok(x && x.cabe && x.atual === 'Controle de jornada' && ['Espelho de ponto', 'Diário de ocorrências', 'Faltas', 'Gestão do ponto', 'Lançar', 'Vales e adiantamentos'].every((t) => x.itens.includes(t)), 'ele lista as outras telas do Ponto, com a atual marcada', x);
  await A.page.evaluate(() => [...document.querySelectorAll('.vdp-maispop button')].find((b) => b.innerText.trim() === 'Espelho de ponto').click()); await A.page.waitForTimeout(1300);
  x = await A.page.evaluate(() => { const b = document.querySelector('[data-jn-esp]'); return { hash: location.hash, pop: !!document.querySelector('.vdp-maispop'), aviso: b ? b.closest('.jn-nota').innerText.replace(/\s+/g, ' ') : null, fid: b && b.dataset.jnEsp, mes: b && b.dataset.m, sobra: document.documentElement.scrollWidth - innerWidth }; });
  ok(/^#\/ponto/.test(x.hash) && !x.pop && /está no Controle de jornada/.test(x.aviso || '') && /é ele que vale para a folha/.test(x.aviso || '') && x.mes === M && x.sobra <= 1, 'a tela antiga do espelho continua abrindo e avisa onde está o espelho que vale', x);
  const fid = x.fid; await A.foto('v326-espelho-antigo');
  await A.page.click('[data-jn-esp]'); await A.page.waitForTimeout(1000);
  x = await A.page.evaluate(() => ({ hash: location.hash, func: (document.querySelector('#jnCorpo [data-u="func"]') || {}).value, bts: [...document.querySelectorAll('#jnCorpo [data-a="expEsp"]')].map((b) => b.dataset.id) }));
  ok(x.hash === '#/jornada/espelho' && x.func === fid && x.bts.join(',') === 'ver,pdf,xlsx,assinar', 'o botão do aviso abre o espelho da mesma pessoa no Controle de jornada (Visualizar, PDF, Excel e Para assinar)', x);
  y = await A.page.evaluate((fid) => { const ls = [...document.querySelectorAll('#jnCorpo table.jn-tab tbody tr')].length, f = F(fid); let t = 0; for (let d = 1; d <= 31; d++) t += JB_JORNADA.dia(f, '2027-01-' + String(d).padStart(2, '0')).trab; return { ls, t, tela: (document.querySelector('#jnCorpo .jn-tot') || {}).innerText }; }, fid);
  ok(y.ls === 31 && y.t > 0 && new RegExp('Trabalhado: ' + Math.floor(y.t / 60) + 'h' + String(y.t % 60).padStart(2, '0')).test(y.tela || ''), 'o total trabalhado do espelho é a soma dos dias calculados pela mesma regra', y);
  // a impressão é interceptada só para olhar a folha que iria para a impressora
  await A.page.evaluate(() => { window.__impr = []; window.print = () => { const b = document.getElementById('printDoc'); window.__impr.push(b ? { cls: b.className, origem: b.dataset.origem, cols: b.querySelector('.fvd-tb').tHead.rows[0].cells.length } : null); }; });
  const totTela = y.tela;
  await A.page.click('#jnCorpo [data-a="expEsp"][data-id="assinar"]'); await A.page.waitForTimeout(1500);
  x = await A.page.evaluate(() => { const a = document.querySelector('#fvdDoc'), d = a.querySelector('.fvd-ass'), tb = a.querySelector('.fvd-tb'), w = tb.parentElement, q = a.querySelector('.fvd-quadro'); return { cls: a.className, ass: d ? d.innerText.replace(/\s+/g, ' ') : null, tudo: a.innerText.replace(/\s+/g, ' '), cab: [...tb.tHead.rows[0].cells].map((c) => c.innerText.trim().toUpperCase()), linhas: tb.tBodies[0].rows.length, dia: tb.tBodies[0].rows[2].cells[0].innerText, cabe: w.scrollWidth <= w.clientWidth + 1, quadro: q ? q.innerText.replace(/\s+/g, ' ') : '', impr: window.__impr }; });
  y = await A.page.evaluate((fid) => F(fid).nome, fid);
  ok(x.ass && x.ass.includes(y) && /Funcionário/.test(x.ass) && /Departamento Pessoal/.test(x.ass) && /Conferi as marcações deste espelho de ponto/.test(x.tudo), '"Para assinar" abre o espelho com a declaração e as linhas de assinatura do funcionário e do DP', x.ass);
  ok(!/paisagem/.test(x.cls) && x.cab.join('|') === 'DIA|ENTRADA|SAÍDA ALMOÇO|RETORNO|SAÍDA|TRABALHADO|DESCONTÁVEL|SITUAÇÃO' && x.linhas === 31 && /^03\/01\u00a0·\u00a0dom$/.test(x.dia) && x.cabe, 'ele sai numa folha em pé, com o dia, os quatro horários, o trabalhado, o descontável e a situação, sem coluna cortada', [x.cls, x.cab, x.linhas, x.dia, x.cabe]);
  ok(/FUNCIONÁRIO/i.test(x.quadro) && x.quadro.includes(y) && /Horário previsto 07:00 · 11:00 · 13:00 · 17:24/.test(x.quadro) && /8h24 por dia, 42 h por semana/.test(x.quadro), 'no alto, quem é o funcionário, a jornada e o horário previsto', x.quadro);
  ok(new RegExp('Trabalhado ' + (/Trabalhado: (\d+h\d\d)/.exec(totTela || '') || [])[1]).test(x.tudo) && /Saldo negativo \d+h\d\d Descontável \d+h\d\d/.test(x.tudo), 'os totais do documento são os mesmos do espelho da tela', [totTela, x.tudo.slice(-420)]);
  ok(x.impr.length === 1 && x.impr[0] && /folha/.test(x.impr[0].cls) && !/paisagem/.test(x.impr[0].cls) && x.impr[0].origem === 'jornada' && x.impr[0].cols === 8, 'e vai direto para a impressão, como folha em pé do Controle de jornada', x.impr);
  await A.foto('v326-para-assinar');
  await A.page.evaluate(() => JBNAV.voltar()); await A.page.waitForTimeout(700);
  // o documento completo continua igual (15 colunas) e, na impressão, sai em paisagem
  await A.page.click('#jnCorpo [data-a="expEsp"][data-id="ver"]'); await A.page.waitForTimeout(1300);
  x = await A.page.evaluate(() => { const a = document.querySelector('#fvdDoc'), tb = a.querySelector('.fvd-tb'); window.__impr = []; imprimirDoc(); return { cls: a.className, cab: [...tb.tHead.rows[0].cells].map((c) => c.innerText.trim().toUpperCase()), ass: !!a.querySelector('.fvd-ass') && a.querySelector('.fvd-ass').innerText.trim().length > 0, impr: window.__impr }; });
  ok(/paisagem/.test(x.cls) && x.cab.length === 15 && ['DATA', 'DIA', 'HORÁRIO PREVISTO', 'DÉFICIT BRUTO', 'ATRASO', 'SAÍDA ANTECIP.', 'JUSTIFICATIVA OU CONFERÊNCIA', 'DESCONTO APROVADO'].every((c) => x.cab.includes(c)) && !x.ass, 'o documento completo do espelho (Visualizar, PDF e Excel) continua com todas as colunas', [x.cls, x.cab]);
  ok(x.impr.length === 1 && x.impr[0] && /folha/.test(x.impr[0].cls) && /paisagem/.test(x.impr[0].cls) && x.impr[0].origem === 'jornada', 'na impressão, a folha larga do Controle de jornada é marcada para sair em paisagem (a tabela inteira)', x.impr);
  await A.page.evaluate(() => JBNAV.voltar()); await A.page.waitForTimeout(700);

  /* ====================== 6. Horário para um grupo: só grava com autorização ====================== */
  console.log('\nHorários: um grupo de pessoas e confirmação');
  await A.ir('#/jornada/horarios', 900);
  const hs0 = await A.page.evaluate(() => JSON.stringify(DATA.jorCfg[0].horarios)), prevHoje = await A.page.evaluate((H) => ['caio', 'fabio'].map((id) => JB_JORNADA.dia(F(id), H).prev), HOJE);
  for (const [k, v] of [['e', '08:00'], ['ia', '12:00'], ['ib', '13:36'], ['s', '18:00'], ['desde', '2027-02-01']]) await A.page.fill('#jh_' + k, v);
  await A.page.selectOption('#jh_q', 'g:'); await avanca(A.page); await A.page.click('#jnCorpo [data-a="salvaHor"]'); await A.page.waitForTimeout(600);
  x = await A.page.evaluate(() => { const m = document.querySelector('.modal.jn-mod'); if (!m) return null; const r = m.getBoundingClientRect(); return { n: m.querySelectorAll('.jn-li input').length, desab: m.querySelector('#jgOk').disabled, dica: m.querySelector('.jn-dica').innerText, cabe: r.top >= 0 && r.bottom <= innerHeight + 1, fora: [...m.querySelectorAll('.jn-li')].some((l) => /Tomás|Valter/.test(l.innerText)) }; });
  ok(x && x.n === 11 && x.desab && x.cabe && !x.fora && /08:00 às 12:00 e 13:36 às 18:00/.test(x.dica) && /Para quem não for marcado, nada muda/.test(x.dica) && /autorização da administração/.test(x.dica), 'a janela do grupo lista só quem está no controle, começa sem ninguém marcado e com o botão desligado', x);
  ok((await A.page.evaluate(() => JSON.stringify(DATA.jorCfg[0].horarios))) === hs0, 'abrir a janela não grava nada');
  await A.page.evaluate(() => { for (const id of ['caio', 'fabio']) document.querySelector('.modal.jn-mod .jn-li input[value="' + id + '"]').click(); }); await A.page.waitForTimeout(300);
  ok((await A.page.evaluate(() => document.querySelector('#jgOk').innerText.trim() + '|' + document.querySelector('#jgN').innerText.trim())) === 'Salvar para 2 pessoas|2 pessoas marcadas', 'o botão diz para quantas pessoas vai salvar');
  await A.foto('v326-horario-grupo');
  await avanca(A.page); await A.page.click('#jgOk'); await A.page.waitForTimeout(900);
  x = await A.page.evaluate(() => ({ modal: !!document.querySelector('.modal.jn-mod'), hs: DATA.jorCfg[0].horarios.map((h) => [h.desde, h.func || h.setor || 'todos', h.e, h.ia, h.ib, h.s].join(' ')), banco: window.__srv.estado.docs.get('jorCfg/cfg').dados.horarios.length, por: window.__srv.estado.docs.get('jorCfg/cfg').dados.alteradoPor }));
  ok(!x.modal && x.hs.length === 3 && x.banco === 3 && x.hs[0] === '2026-12-16 todos 07:00 11:00 13:00 17:24' && x.hs.includes('2027-02-01 caio 08:00 12:00 13:36 18:00') && x.hs.includes('2027-02-01 fabio 08:00 12:00 13:36 18:00') && x.por === 'u_DONO', 'salvou um horário próprio para cada pessoa marcada, com o responsável, e o horário geral ficou como estava', x);
  ok(JSON.stringify(await A.page.evaluate((H) => ['caio', 'fabio'].map((id) => JB_JORNADA.dia(F(id), H).prev), HOJE)) === JSON.stringify(prevHoje) && (await A.page.evaluate(() => JB_JORNADA.dia(F('caio'), '2027-02-01').P.h.e)) === '08:00', 'o horário novo só vale a partir da data escolhida: o cálculo de hoje não muda', prevHoje);
  // um horário só (um setor): pede a confirmação antes de gravar
  for (const [k, v] of [['e', '06:00'], ['ia', '10:00'], ['ib', '11:00'], ['s', '15:24'], ['desde', '2027-02-01']]) await A.page.fill('#jh_' + k, v);
  await A.page.selectOption('#jh_q', 's:Manutenção'); await avanca(A.page); await A.page.click('#jnCorpo [data-a="salvaHor"]'); await A.page.waitForTimeout(600);
  x = await A.page.evaluate(() => { const m = [...document.querySelectorAll('.modal')].pop(); return m ? m.innerText.replace(/\s+/g, ' ') : null; });
  ok(/Salvar este horário\?/.test(x || '') && /O setor Manutenção passa a ter a jornada calculada por 06:00 às 10:00 e 11:00 às 15:24, a partir de 01\/02\/2027/.test(x || '') && /autorização da administração/.test(x || ''), 'antes de salvar um horário, o programa mostra para quem é e pede a confirmação', x);
  await A.page.evaluate(() => { const m = [...document.querySelectorAll('.modal')].pop(); [...m.querySelectorAll('button')].find((b) => /^Cancelar$/.test(b.innerText.trim())).click(); }); await A.page.waitForTimeout(500);
  ok((await A.page.evaluate(() => DATA.jorCfg[0].horarios.length)) === 3, 'cancelando, nada é gravado');
  ok(!(await A.page.$('#jnCorpo .filtros[data-sem-filtro] .lc-fbt')), 'a barra de título "Horário de trabalho" não tem botão sem função');

  /* ====================== 7. No celular ====================== */
  console.log('\nNo celular');
  const C = await abrir(true, { docs: extra }); const baseC = norma(await marcasBanco(C.page));
  await C.ir('#/jornada/painel', 1000);
  x = await C.page.evaluate(() => { const ks = [...document.querySelectorAll('#jnCorpo .jn-kp7 .jn-k')].map((k) => k.getBoundingClientRect()), t = document.querySelector('#jnCorpo table.jn-tab, #jnCorpo .vazio'), b = document.querySelector('.vdp-telas'); return { n: ks.length, dentro: ks.every((r) => r.left >= 0 && r.right <= innerWidth + 1 && r.width > 120), colunas: new Set(ks.map((r) => Math.round(r.left))).size, lista: Math.round(t.getBoundingClientRect().top + scrollY), sobra: document.documentElement.scrollWidth - innerWidth, telas: b ? b.innerText.replace(/\s+/g, ' ').trim() : null }; });
  ok(x.n === 7 && x.dentro && x.colunas === 2 && x.sobra <= 1 && x.lista < 1000, 'o Painel cabe na tela: os sete números em duas colunas e a lista logo abaixo, sem rolar para o lado', x);
  ok(/^Telas de Ponto \d+$/.test(x.telas || ''), 'o botão "Telas de Ponto" também aparece no celular', x.telas);
  await C.foto('v326-painel');
  await C.page.click('.vdp-telas'); await C.page.waitForTimeout(400);
  x = await C.page.evaluate(() => { const p = document.querySelector('.vdp-maispop'), r = p.getBoundingClientRect(); return { n: p.querySelectorAll('button').length, cabe: r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1, rola: p.scrollHeight >= p.clientHeight }; });
  ok(x.n >= 10 && x.cabe, 'a lista das telas do Ponto abre dentro da tela do celular', x);
  await C.page.keyboard.press('Escape'); await C.page.waitForTimeout(300);
  ok(!(await C.page.$('.vdp-maispop')), 'e fecha com Esc ou tocando fora');
  await C.page.click('#jnCorpo [data-a="kpi"][data-id="pendentes"]'); await C.page.waitForTimeout(700);
  ok((await C.page.evaluate(() => location.hash)) === '#/jornada/ajustes' && (await C.semSobra()), '"Pendências do DP" abre as pendências também no celular');
  await C.ir('#/jornada/painel', 900); await poe(C.page, 'vinc', 'presenca'); await poe(C.page, 'dia', '2027-01-14'); await C.page.waitForTimeout(600);
  x = await C.page.evaluate(() => ({ t: document.querySelector('#jnCorpo').innerText.replace(/\s+/g, ' '), sobra: document.documentElement.scrollWidth - innerWidth }));
  ok(x.sobra <= 1 && /Tomás Figueira Lins/.test(x.t) && /Valter Pires Lobo/.test(x.t) && /passou da meia-noite/.test(x.t), 'a presença de prestadores e outra escala cabe no celular', x.t.slice(0, 160));
  await C.foto('v326-presenca'); await poe(C.page, 'vinc', ''); await C.page.waitForTimeout(300);
  await C.ir('#/alertas', 1000);
  ok((await C.semSobra()) && /Marcação não realizada/.test(await C.page.evaluate(() => document.querySelector('#conteudo').innerText)), 'os avisos do DP cabem na tela de Alertas do celular');
  await C.ir('#/jornada/horarios', 900);
  x = await C.page.evaluate(() => ({ fbt: document.querySelectorAll('#conteudo .lc-fbt').length, campo: Math.round(document.querySelector('#jh_e').getBoundingClientRect().height), sobra: document.documentElement.scrollWidth - innerWidth }));
  ok(x.fbt === 0 && x.campo > 30 && x.sobra <= 1, 'na aba Horários do celular não há botão "Filtros" sem função, e os campos do horário ficam à vista', x);
  await C.page.selectOption('#jh_q', 'g:'); await C.page.click('#jnCorpo [data-a="salvaHor"]'); await C.page.waitForTimeout(600);
  x = await C.page.evaluate(() => { const m = document.querySelector('.modal.jn-mod'); if (!m) return null; const r = m.getBoundingClientRect(), b = m.querySelector('#jgOk').getBoundingClientRect(); return { cabe: r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1, botao: b.top >= 0 && b.bottom <= innerHeight + 1, sobra: document.documentElement.scrollWidth - innerWidth }; });
  ok(x && x.cabe && x.botao && x.sobra <= 1, 'a janela do horário para um grupo cabe no celular, com o botão de salvar à vista', x);
  await C.foto('v326-horario-grupo');
  await C.page.evaluate(() => document.querySelector('.modal.jn-mod [data-r="0"]').click()); await C.page.waitForTimeout(300);
  ok((await C.page.evaluate(() => DATA.jorCfg[0].horarios.length)) === 1, 'fechar a janela sem salvar não muda nenhum horário');
  await C.ir('#/ponto', 1200);
  x = await C.page.evaluate(() => { const b = document.querySelector('[data-jn-esp]'); if (!b) return null; const r = b.getBoundingClientRect(); return { dentro: r.left >= 0 && r.right <= innerWidth + 1, sobra: document.documentElement.scrollWidth - innerWidth }; });
  ok(x && x.dentro && x.sobra <= 1, 'o aviso do espelho antigo e o botão cabem no celular', x);

  /* ====================== 8. Preservação ====================== */
  console.log('\nPreservação dos dados');
  ok(norma(await marcasBanco(A.page)) === base0 && norma(await marcasBanco(C.page)) === baseC, 'as marcações originais continuam todas iguais no banco (computador e celular)');
  x = await A.page.evaluate(() => ({ aj: DATA.jorAjustes.map((r) => [r.tipo, r.funcionarioId, !!r.criadoPor, !!r.criadoEm, (r.motivo || '').length >= 3]), isentos: DATA.jorCfg[0].isentos, inicio: DATA.jorCfg[0].inicio, fech: DATA.jorFech.length, desc: DATA.jorDescontos.length }));
  ok(x.aj.length === 1 && x.aj[0].slice(2).every(Boolean) && x.isentos.join() === 'valter' && x.inicio === '2027-01-04' && !x.fech && !x.desc, 'só foi gravado o que o DP mandou gravar: um ajuste com responsável e motivo; nenhum desconto, nenhum fechamento, ninguém mudou de vínculo', x);
  ok(!errosTodos.length, 'nenhum erro de programa', errosTodos.slice(0, 5));
} catch (e) { falhas++; console.log('  ✘ o teste parou: ' + (e && e.stack || e)); }
finally { await fim(); }
console.log(falhas ? `\nPonto V326: ${falhas} falha(s) em ${total} conferências.` : `\nPonto V326: tudo certo, ${total} conferências.`);
process.exit(falhas ? 1 : 0);
