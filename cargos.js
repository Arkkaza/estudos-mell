// Anexo I e itens 9.1, 9.6 e 9.7 do Edital 1/2026.
const url = 'https://conhecimento.fgv.br/sites/default/files/concursos/rfb_concuro_edital_2026_minuta_rev_mw_17_12_26-1-1_0.pdf';
const local = /Curitiba|municipal de |Município de |estadual (?:do|de)|legislação local|lei (?:complementar )?(municipal|estadual)|tribunal de contas do estado|paraná|regime próprio de previdência dos servidores/i;
const label = q => q.topic + ' ' + q.subtopic;
const federal = q => !local.test(label(q) + ' ' + q.stem);
const finance = q => /^(Direito Financeiro|AFO|Administração Financeira)/.test(q.discipline) &&
  /receitas? (públicas?|correntes?|de capital|orçamentárias?)|classificação da receita|funções econômicas|ingressos públicos/i.test(label(q)) &&
  !/líquida|repartição|emenda|vinculação|final de mandato|responsabilidade fiscal|estágios/i.test(label(q));
const management = q => (q.discipline === 'Administração Pública' || q.discipline === 'Administração Geral') && /teorias?|planejamento|metas|gestão|organiza|funções administrativas|administração pública|matriz|indicadores|departamentalização|balanced scorecard|ishikawa|avaliação/i.test(label(q)) && !/custo de capital/i.test(q.topic);
const taxLaw = q => q.discipline === 'Legislação Tributária' || (q.discipline === 'Direito Tributário' &&
  /contribuição (social )?sobre bens e serviços|imposto seletivo|simples nacional|imposto sobre a renda|imposto sobre produtos industrializados|imposto sobre a propriedade territorial rural|contribuição social sobre o lucro líquido|cofins|pis\/pasep|imposto sobre operações/i.test(label(q)) &&
  !/comitê gestor/i.test(label(q)));
const tax = q => q.discipline === 'Direito Tributário' && !taxLaw(q) && !/execução fiscal|processo judicial|legislação municipal|ação (anulatória|de execução)|embargos|mandado de segurança/i.test(label(q));
const social = q => q.discipline === 'Direito Previdenciário' &&
  /seguridade|segurado|carência|regime geral|custeio|filiação|contribuições previdenciárias|dependentes|princípios e objetivos|8\.212|salário-de-contribuição|financiamento da seguridade|previdência social|receitas das contribuições/i.test(label(q)) &&
  !/^benefícios|aposentadoria|pensão por morte|auxílio|acidente do trabalho/i.test(label(q));
const admin = q => (q.discipline === 'Direito Administrativo' &&
  /princípios|poderes|consórcios públicos|órgãos públicos|agente|servidor|organização|indireta|direta|fundaç|empresa|sociedade|autarquia|ato administrativo|atos administrativos|responsabilidade|licita|contrato|controle|improbidade|processo administrativo|serviço público|bens públicos|intervenção|desapropria|tombamento|servidão|terceiro setor|proteção de dados|acesso à informação|14\.133|8\.112|9\.784|8\.429|concess|permissão|delegação|anulação|revogação/i.test(label(q))) ||
  q.discipline === 'Legislação Federal' && /proteção de dados|acesso à informação|13\.709|12\.527/i.test(label(q));
const data = q => q.discipline === 'Fluência em Dados' || (q.discipline === 'Tecnologia da Informação' && /dados|python|\bR\b|sql|programação|business intelligence|noSQL|modelo relacional|software|inteligência artificial|big data|nuvem|algoritmo/i.test(label(q))) || (q.discipline === 'Informática' &&
  (q.topic === 'Inteligência Artificial' || /confidencialidade|criptografia|segurança da informação|controle de acesso/i.test(q.subtopic)));
const basic = auditor => [
  ['Língua Portuguesa',10], ['Língua Inglesa',auditor ? 6 : 8],
  ['Raciocínio Lógico-Matemático e Estatística',auditor ? 6 : 8,q => ['Raciocínio Lógico','Estatística','Matemática'].includes(q.discipline)],
  ['Direito Constitucional',8,q => q.discipline === 'Direito Constitucional' && !/constituição estadual|lei orgânica municipal|tribunal regional eleitoral|justiça militar|justiça do trabalho/i.test(label(q))],
  ['Direito Administrativo',8,admin],
  ...(auditor ? [['Economia e Finanças Públicas',6,q => finance(q) || ['Economia','Economia e Finanças'].includes(q.discipline)],['Administração Geral e Pública',6,management]]
    : [['Administração Geral e Pública e Finanças Públicas',8,q => management(q) || finance(q) || q.discipline === 'Economia e Finanças' && /financiamento|fiscal|resultado primário|receitas|dívida/i.test(label(q))]]),
  ['Fluência em Dados',10,data],
];
const specific = auditor => auditor ? [
  ['Contabilidade Geral e Avançada',12,q => ['Contabilidade Geral','Contabilidade Avançada'].includes(q.discipline)],
  ['Auditoria',10],['Direito Tributário',12,tax],['Direito Previdenciário',10,social],
  ['Legislação Tributária',12,taxLaw],['Comércio Internacional',12],['Legislação Aduaneira',12],
] : [
  ['Contabilidade Geral',16],['Direito Tributário e Previdenciário',20,q => tax(q) || social(q)],
  ['Legislação Tributária',22,taxLaw],['Legislação Aduaneira',22],
];
const essays = {
  auditor: [
    ['Direito Tributário','Uma sociedade recebeu lançamento de ofício e impugnou-o tempestivamente. Explique a constituição do crédito, os efeitos da impugnação sobre a cobrança e a possibilidade de certidão de regularidade. Diferencie suspensão, extinção e exclusão.'],
    ['Legislação Aduaneira','Uma empresa pretende transportar mercadorias estrangeiras do porto de entrada a um porto seco antes do despacho para consumo. Analise o regime aplicável, os efeitos tributários, o controle do percurso e a diferença entre a conclusão do trânsito e o desembaraço para consumo.'],
  ],
  analista: [['Direito Tributário e Previdenciário','Uma empresa remunera empregados e omite pagamentos de sua escrituração. Examine a obrigação principal e as obrigações acessórias, os sujeitos envolvidos, o financiamento da seguridade social e os instrumentos de fiscalização e constituição do crédito.']],
};
export const positions = {pgm:'Procurador Municipal - PGM',analista:'Analista Tributário',auditor:'Auditor Fiscal'};
export const revenue = {};
for (const job of ['analista','auditor']) {
  for (const morning of [true,false]) {
    const shift = morning ? 'Manhã' : 'Tarde';
    revenue[job + shift] = {
      job, title: positions[job] + ' · ' + shift, notice:'Receita Federal · FGV · Edital nº 1/2026', url,
      minutes:240, hours:morning ? '8h às 12h' : '15h às 19h', weight:morning ? 1 : 2,
      essays:morning ? essays[job] : [],
      accepts:q => q.options.length === 5 && federal(q),
      subjects:(morning ? basic : specific)(job === 'auditor').map(([name,n,test]) => [name,n,test ?? (q => q.discipline === name)]),
    };
  }
}
export function inProgram(q, job, pgm) {
  if (!job) return true;
  if (job !== 'pgm') return Object.values(revenue).some(e => e.job === job && e.accepts(q) && e.subjects.some(([, ,test]) => test(q)));
  if (q.discipline === 'Direito Sanitário e Saúde') return /8\.080|8\.142|organização (e funcionamento )?do sistema único|princípios e diretrizes - artigo 7/i.test(label(q));
  if (q.discipline === 'Direito do Consumidor') return /serviços? públicos?/i.test(label(q) + ' ' + q.stem);
  if (q.discipline === 'Legislação Municipal') return /Curitiba|Executivo Municipal|Processo Administrativo Municipal/i.test(label(q));
  if (q.discipline === 'Legislação Federal') return /proteção de dados|acesso à informação|6\.830|4\.320|201\/1967|13\.465|140\/2011/i.test(label(q));
  if (q.discipline === 'Direito Penal') return /licita|administração pública|funcionário público|peculato|prevaricação|corrupção|abuso de autoridade|prefeito|impedimento indevido|contrato administrativo|modificação ou alteração/i.test(label(q));
  if (/Direitos (Coletivos|Difusos)/.test(q.discipline)) return /ação civil pública|tutela coletiva/i.test(label(q));
  return pgm.subjects.some(([, ,test]) => test(q)) && !/município de (?!Curitiba)|lei (?:complementar )?municipal (?:de |do )(?!Curitiba)|lei estadual|legislação estadual|regime jurídico dos servidores públicos civis da união/i.test(label(q));
}
