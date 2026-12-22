import { revenue } from './cargos.js?v=2';
import { questionKey, shuffled } from './game.js?v=10';

function disciplines(...names) {
  return ({ discipline }) => names.includes(discipline);
}

const civilServiceLaw = /^(Estatuto dos Funcionários Públicos de Curitiba|Lei Orgânica (?:de|do Município de) Curitiba|Estrutura do Executivo Municipal)/u;
const federalLaw = /Acesso à Informação|Proteção de Dados|Atendimento Prioritário|Estatuto da Criança e do Adolescente/u;

function agentLegislation({ discipline, topic }) {
  switch (discipline) {
    case 'Legislação Municipal': return civilServiceLaw.test(topic);
    case 'Legislação Federal': return federalLaw.test(topic);
    case 'Direito Constitucional': return topic !== 'Teoria da Constituição';
    case 'Direito Administrativo': return /Improbidade Administrativa|LINDB/u.test(topic);
    default: return false;
  }
}

const specificDisciplines = disciplines('Administração Pública', 'AFO', 'Administração Financeira e Orçamentária - AFO',
  'Arquivologia', 'Redação Oficial', 'Ética', 'Métodos e Técnicas de Pesquisa');

function agentSpecifics(question) {
  const { discipline, topic } = question;
  switch (discipline) {
    case 'Direito Administrativo': return !/LINDB/u.test(topic);
    case 'Direito Constitucional': return !/^Organização do Estado, Poder Legislativo/u.test(topic);
    case 'Legislação Municipal': return /^Processo Administrativo Municipal/u.test(topic);
    default: return specificDisciplines(question);
  }
}

// As cotas são as das provas objetivas, conforme as tabelas 10.1.1 dos editais retificados.
const pgmEssentialSubjects = [
  ['Direito Administrativo', 19, disciplines('Direito Administrativo')],
  ['Direito Constitucional', 17, disciplines('Direito Constitucional')],
  ['Direito Tributário, Processo Tributário e Direito Financeiro', 17,
    disciplines('Direito Tributário', 'Direito Processual Tributário', 'Processo Tributário', 'Direito Financeiro')],
  ['Direito Processual Civil', 17, disciplines('Direito Processual Civil')],
  ['Direito Urbanístico e Ambiental', 8, disciplines('Direito Urbanístico', 'Direito Ambiental')],
  ['Direito Civil', 8, disciplines('Direito Civil')],
];

export const exams = {
  pgm: {
    title: 'Procurador do Município · PGM Curitiba',
    notice: 'Edital nº 6/2026',
    minutes: 300,
    url: 'https://concursos.curitiba.pr.gov.br/documento/00/0/2026/6/302/1/1',
    accepts: ({ education, kind }) => education === 'superior' || (!education && kind === 'original'),
    subjects: [
      ...pgmEssentialSubjects,
      ['Direito do Trabalho e Processual do Trabalho', 6, disciplines('Direito do Trabalho', 'Direito Processual do Trabalho')],
      ['Direito Previdenciário', 3, disciplines('Direito Previdenciário')],
      ['Direito Empresarial', 3, disciplines('Direito Empresarial')],
      ['Direito Penal e Processual Penal', 2, disciplines('Direito Penal', 'Direito Processual Penal', 'Processo Penal')],
    ],
  },
  agente: {
    title: 'Agente Administrativo de Curitiba',
    notice: 'Edital nº 4/2026',
    minutes: 240,
    url: 'https://concursos.curitiba.pr.gov.br/documento/00/0/2026/4/19/1/1',
    accepts: ({ education }) => education === 'medio',
    subjects: [
      ['Língua Portuguesa', 5, disciplines('Língua Portuguesa')],
      ['Raciocínio Lógico', 5, disciplines('Raciocínio Lógico')],
      ['Noções de Informática', 5, disciplines('Informática', 'Noções de Informática')],
      ['Legislação', 5, agentLegislation],
      ['Conhecimentos Específicos', 20, agentSpecifics],
    ],
  },
  ...revenue,
};

export const pgmEssentialExam = {
  ...exams.pgm,
  format: 'Núcleo Essencial',
  subjects: pgmEssentialSubjects,
};

export function planExam(exam, questions, origin = '', random) {
  const eligible = questions.filter((question) => exam.accepts(question) && (!origin || question.kind === origin));
  const subjects = exam.subjects.map(([name, quota, accepts]) => {
    const candidates = eligible.filter(accepts);
    const ordered = random ? shuffled(candidates, random) : candidates;
    const preferredBoard = exam.job ? 'FGV' : 'FAFIPA';
    const priority = q => q.board === preferredBoard ? 0 : q.id.startsWith('LEX-') ? 2 : 1;
    ordered.sort((a,b) => priority(a)-priority(b));
    const groups = new Map();
    for (const question of ordered) {
      const key = questionKey(question);
      if (!groups.has(key)) groups.set(key, question);
    }
    // Reserve a first pass through each component of a combined module.
    if (exam.job === 'analista' && (name === 'Direito Tributário e Previdenciário' || name.endsWith('e Finanças Públicas'))) {
      const first = new Map();
      for (const [id, q] of groups) {
        const part = q.discipline === 'Direito Previdenciário' || q.discipline === 'Administração Pública';
        if (!first.has(part)) first.set(part, [id,q]);
      }
      return { name, quota, groups: new Map([...first.values(), ...groups]), filled: 0 };
    }
    return { name, quota, groups, filled: 0 };
  });
  // As vagas seguem a ordem das matérias na prova objetiva.
  const slots = subjects.flatMap((subject) => Array.from({ length: subject.quota }, () => ({ subject, key: null })));
  const owners = new Map();

  // Realoque um grupo já sorteado se ele puder preencher outra vaga sem repetir questão.
  function fill(slot, visited) {
    for (const key of slot.subject.groups.keys()) {
      if (visited.has(key)) continue;
      visited.add(key);
      const owner = owners.get(key);
      if (owner && !fill(owner, visited)) continue;
      owners.set(key, slot);
      slot.key = key;
      return true;
    }
    return false;
  }

  for (const slot of slots) fill(slot, new Set());
  const selected = [];
  for (const { subject, key } of slots) {
    if (key === null) continue;
    subject.filled += 1;
    selected.push({ ...subject.groups.get(key), examSubject: subject.name });
  }
  return {
    total: slots.length,
    questions: selected,
    distribution: subjects.map(({ name, quota, groups, filled }) =>
      ({ name, quota, available: groups.size, filled })),
  };
}
