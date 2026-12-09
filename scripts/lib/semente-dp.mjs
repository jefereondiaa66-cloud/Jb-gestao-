// Dados FICTÍCIOS do Setor Pessoal para os testes e para as fotos do visual novo (V208).
// Nada aqui é de pessoa de verdade: nomes inventados com o sufixo "(fictício)", CPF e salários de exemplo.
// As datas são relativas a "hoje", para o início sempre ter ponto da semana, férias vencendo e exame do mês.
// Formato: o mesmo do banco central (um documento por funcionário; ponto agrupado por dia; vales e horas extras por mês).
export function sementeDP(agora) {
  const hoje = agora ? new Date(agora) : new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const D = (k) => { const d = new Date(hoje); d.setDate(hoje.getDate() + k); return iso(d); };
  const mes = (k) => { const d = new Date(hoje.getFullYear(), hoje.getMonth() + k, 1); return d.getFullYear() + '-' + p2(d.getMonth() + 1); };
  const hashTxt = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
  const docs = [];
  docs.push(['config', 'aparencia', { dono: 'u_DONO' }]);
  docs.push(['config', 'cfg', { cargos: ['Operador de maromba', 'Auxiliar de produção', 'Forneiro', 'Motorista', 'Mecânico', 'Assistente administrativo', 'Cozinheira'], departamentos: ['Produção', 'Administrativo'], setores: ['Produção', 'Queima', 'Pátio e expedição', 'Manutenção', 'Administrativo', 'Cozinha e limpeza'] }]);
  const F = [
    // id, nome, setor, cargo, forma, sal, adm (dias antes de hoje), situação, tipo
    ['f01', 'Aurora Exemplo (fictício)', 'Produção', 'Operador de maromba', 'Mensal fixo', 2600, -2100, 'Ativo', 'Empregado CLT'],
    ['f02', 'Bento Modelo (fictício)', 'Produção', 'Auxiliar de produção', 'Mensal fixo', 1650, -1500, 'Ativo', 'Empregado CLT'],
    ['f03', 'Cecília Teste (fictício)', 'Queima', 'Forneiro', 'Mensal fixo', 2300, -1100, 'Ativo', 'Empregado CLT'],
    ['f04', 'Davi Amostra (fictício)', 'Pátio e expedição', 'Motorista', 'Mensal fixo', 2800, -800, 'Ativo', 'Empregado CLT'],
    ['f05', 'Elisa Padrão (fictício)', 'Administrativo', 'Assistente administrativo', 'Mensal fixo', 2400, -600, 'Ativo', 'Empregado CLT'],
    ['f06', 'Fábio Ficção (fictício)', 'Manutenção', 'Mecânico', 'Mensal fixo', 3100, -400, 'Em férias', 'Empregado CLT'],
    ['f07', 'Gabriela Simulada (fictício)', 'Cozinha e limpeza', 'Cozinheira', 'Mensal fixo', 1650, -300, 'Ativo', 'Contrato por prazo determinado'],
    ['f08', 'Hugo Imaginário (fictício)', 'Produção', 'Auxiliar de produção', 'Diária', 0, -200, 'Ativo', 'Sem carteira assinada (diarista ou informal)'],
    ['f09', 'Isadora Hipotética (fictício)', 'Pátio e expedição', 'Auxiliar de produção', 'Diária', 0, -120, 'Ativo', 'Sem carteira assinada (diarista ou informal)'],
    ['f10', 'Jonas Provisório (fictício)', 'Produção', 'Auxiliar de produção', 'Por produção', 0, -900, 'Afastado', 'Empregado CLT'],
    ['f11', 'Kátia Amostral (fictício)', 'Queima', 'Forneiro', 'Mensal fixo', 2300, -45, 'Ativo', 'Contrato por prazo determinado'],
    ['f12', 'Lauro Ex-colega (fictício)', 'Produção', 'Auxiliar de produção', 'Mensal fixo', 1650, -1900, 'Desligado', 'Empregado CLT'],
  ];
  F.forEach(([id, nome, setor, cargo, forma, sal, adm, sit, tipo], i) => {
    const d = new Date(hoje); d.setDate(hoje.getDate() + adm);
    const f = { id, nome, matricula: p2(i + 1) + '00', situacao: sit, departamento: setor === 'Administrativo' ? 'Administrativo' : 'Produção', setor, cargo, tipoContratacao: tipo, formaRemuneracao: forma,
      admissao: iso(d), entrada: '07:00', saida: '17:00', saidaIntervalo: '11:00', retornoIntervalo: '12:00', intervalo: 60, cargaSemanal: 44, periodicidade: forma === 'Diária' ? 'Semanal' : 'Mensal',
      formaPagamento: 'PIX', responsavel: 'Encarregado Exemplo', telefone: '(00) 90000-00' + p2(i + 1) };
    if (forma === 'Diária') f.valorDiaria = 110;
    if (forma === 'Por produção') { f.unidadeProducao = 'Milheiro'; f.valorUnidade = 35; }
    if (tipo.startsWith('Contrato por prazo')) { f.terminoContrato = D(i === 6 ? 4 : 40); }
    if (sit === 'Desligado') f.dataDesligamento = D(-20);
    docs.push(['funcionarios', id, f]);
    docs.push(['sensivel', id, { id, cpf: '000.000.0' + p2(i + 1) + '-00', nascimento: '1990-01-' + p2(i + 1), rg: '00' + p2(i + 1) + '000', salario: sal, cidade: 'Cidade Exemplo', uf: 'MA' }]);
  });
  // ponto dos últimos dias úteis (entrada, saída; faltas e uma marcação incompleta)
  const ativos = ['f01', 'f02', 'f03', 'f04', 'f05', 'f07', 'f08', 'f09', 'f11'];
  const porDia = {}; let n = 0;
  for (let k = -9; k <= 0; k++) {
    const dt = new Date(hoje); dt.setDate(hoje.getDate() + k); if (dt.getDay() === 0 || dt.getDay() === 6) continue;
    const dia = iso(dt); porDia[dia] = {};
    ativos.forEach((fid, i) => {
      const id = 'dr' + (++n);
      let r = { id, data: dia, funcionarioId: fid, setor: '', tipo: 'Presença normal', entrada: '07:0' + (i % 4), saidaIntervalo: '11:00', retornoIntervalo: '12:00', saida: k === 0 ? '' : '17:0' + (i % 3), lancadoPor: 'u_DONO' };
      if (k === -2 && fid === 'f02') r = { id, data: dia, funcionarioId: fid, setor: '', tipo: 'Falta não justificada', lancadoPor: 'u_DONO' };
      if (k === -3 && fid === 'f05') r = { id, data: dia, funcionarioId: fid, setor: '', tipo: 'Falta justificada', justificativa: 'Atestado (exemplo)', lancadoPor: 'u_DONO' };
      if (k === -1 && fid === 'f03') r = { id, data: dia, funcionarioId: fid, setor: '', tipo: 'Presença normal', entrada: '07:00', saidaIntervalo: '11:00', retornoIntervalo: '12:00', saida: '', lancadoPor: 'u_DONO' };
      if (k === 0 && i % 4 === 3) return;
      porDia[dia][id] = r;
    });
  }
  Object.entries(porDia).forEach(([dia, items]) => docs.push(['diario', dia, { chave: dia, items }]));
  // horas extras, vales e produção do mês (um documento por mês e parte)
  const bal = (col, partes, itens) => { const b = {}; itens.forEach((r) => { const k = String(r.data).slice(0, 7) + '-s' + (hashTxt(r.id) % partes); (b[k] = b[k] || { chave: k, items: {} }).items[r.id] = r; }); Object.entries(b).forEach(([k, v]) => docs.push([col, k, v])); };
  bal('horasExtras', 4, [
    { id: 'he1', funcionarioId: 'f01', data: D(-3), horas: 2, tipoDia: 'Dia útil', percentual: 50, valorHora: 12, situacao: 'Aprovada', autorizadoPor: 'Encarregado Exemplo', motivo: 'Pedido urgente (exemplo)' },
    { id: 'he2', funcionarioId: 'f04', data: D(-5), horas: 3, tipoDia: 'Dia útil', percentual: 50, valorHora: 14, situacao: 'Aprovada', autorizadoPor: 'Encarregado Exemplo', motivo: 'Entrega (exemplo)' },
    { id: 'he3', funcionarioId: 'f03', data: D(-1), horas: 1.5, tipoDia: 'Dia útil', percentual: 50, valorHora: 11, situacao: 'Prevista', autorizadoPor: 'Encarregado Exemplo', motivo: 'Forno (exemplo)' }]);
  bal('vales', 2, [
    { id: 'va1', data: D(-4), funcionarioId: 'f02', tipo: 'Vale', valor: 150, natureza: 'Desconto em folha', competenciaDesconto: mes(0), situacao: 'A descontar', autorizadoPor: 'Dono Exemplo', formaPagamento: 'Dinheiro' },
    { id: 'va2', data: D(-6), funcionarioId: 'f08', tipo: 'Adiantamento', valor: 200, natureza: 'Desconto em folha', competenciaDesconto: mes(0), situacao: 'A descontar', autorizadoPor: 'Dono Exemplo', formaPagamento: 'PIX' }]);
  bal('producao', 4, [
    { id: 'pr1', data: D(-2), funcionarioId: 'f10', unidade: 'Milheiro', referencia: 'Tijolo 8 furos', quantidade: 6, valorUnitario: 35, situacao: 'A pagar' }]);
  // férias: uma em andamento (f06), outra programada
  docs.push(['ferias', 'fe1', { id: 'fe1', funcionarioId: 'f06', aquisitivoInicio: D(-760), aquisitivoFim: D(-395), concessivoFim: D(-30), dataPrevista: D(-5), inicio: D(-5), dias: 15, fim: D(9), situacao: 'Em gozo', valorEstimado: 4133 }]);
  docs.push(['ferias', 'fe2', { id: 'fe2', funcionarioId: 'f04', aquisitivoInicio: D(-800), aquisitivoFim: D(-435), concessivoFim: D(-70), dataPrevista: D(40), inicio: D(40), dias: 30, fim: D(69), situacao: 'Programada', valorEstimado: 3733 }]);
  // afastamento em andamento (f10), exame que vence este mês (f01), advertência (f02), rescisão em andamento (f12)
  docs.push(['afastamentos', 'af1', { id: 'af1', funcionarioId: 'f10', tipo: 'Doença (atestado ou INSS)', inicio: D(-12), retornoPrevisto: D(18), situacao: 'Em andamento', obs: 'Exemplo' }]);
  docs.push(['exames', 'ex1', { id: 'ex1', funcionarioId: 'f01', tipo: 'Periódico', data: D(-350), validade: D(10), clinica: 'Clínica Exemplo', resultado: 'Apto' }]);
  docs.push(['exames', 'ex2', { id: 'ex2', funcionarioId: 'f03', tipo: 'Periódico', data: D(-100), validade: D(265), clinica: 'Clínica Exemplo', resultado: 'Apto' }]);
  docs.push(['advertencias', 'ad1', { id: 'ad1', funcionarioId: 'f02', data: D(-8), ocorrenciaData: D(-9), tipo: 'Orientação verbal', motivo: 'Atraso', descricao: 'Exemplo', aplicadaPor: 'Encarregado Exemplo', ciencia: 'Pendente' }]);
  docs.push(['desligamentos', 'de1', { id: 'de1', funcionarioId: 'f12', data: D(-20), tipo: 'Sem justa causa', situacao: 'Em andamento', valorEstimado: 5200, aviso: 'Indenizado' }]);
  docs.push(['contratos', 'co1', { id: 'co1', numero: 'C-001', funcionarioId: 'f07', tipo: 'Contrato de experiência', situacao: 'Vigente', inicio: D(-86), termino: D(4), diasAlerta: 15, objeto: 'Exemplo' }]);
  docs.push(['contratos', 'co2', { id: 'co2', numero: 'C-002', funcionarioId: 'f11', tipo: 'Contrato de experiência', situacao: 'Vigente', inicio: D(-45), termino: D(45), diasAlerta: 15, objeto: 'Exemplo' }]);
  // folha do mês passado fechada (o mês corrente fica aberto: a tela calcula na hora)
  const mp = mes(-1);
  docs.push(['folhas', mp, { id: mp, competencia: mp, situacao: 'Fechada', fechadoEm: mp + '-28T18:00:00.000Z', itens: F.filter((x) => x[7] === 'Ativo' || x[7] === 'Em férias').map((x) => ({ funcionarioId: x[0], nome: x[1], contratacao: x[8], setor: x[2], forma: x[4], fixo: x[5], diarias: 0, producao: 0, extras: 0, descFaltas: 0, descAtrasos: 0, descVales: 0, jaPago: 0, bruto: x[5], descontos: 0, total: x[5] })), totais: { pessoas: 10, liquido: 21000 } }]);
  return docs;
}
