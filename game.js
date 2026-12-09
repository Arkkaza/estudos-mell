const collator = new Intl.Collator('pt-BR');

export function filterQuestions(questions, { discipline = '', topic = '', subtopic = '' }) {
  return questions.filter((question) =>
    (!discipline || question.discipline === discipline) &&
    (!topic || question.topic === topic) &&
    (!subtopic || question.subtopic === subtopic),
  );
}

export function filterLabels(questions, field) {
  const labels = questions.map((question) => question[field]).filter(Boolean);
  return [...new Set(labels)].sort(collator.compare);
}

export function filterStudyQuestions(questions, { topics, subtopics }) {
  return questions.filter(({ topic, subtopic }) =>
    (topics.size === 0 || topics.has(topic)) &&
    (!subtopics.has(topic) || subtopics.get(topic).has(subtopic)),
  );
}

export function questionKey(question) {
  return question.repeatGroup ? `group:${question.repeatGroup}` : `id:${question.id}`;
}

function uniqueQuestions(questions) {
  const seen = new Set();
  return questions.filter((question) => {
    const key = questionKey(question);
    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

export function availableCount(questions) {
  return uniqueQuestions(questions).length;
}

export function shuffled(items, random = Math.random) {
  const order = [...items];
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [order[index], order[swapIndex]] = [order[swapIndex], order[index]];
  }
  return order;
}

function optionLetter(index) {
  let label = '';
  for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) {
    label = String.fromCharCode(65 + (number - 1) % 26) + label;
  }
  return label;
}

export function prepareRound(questions, random = Math.random) {
  return questions.map((question) => {
    const originalOptions = question.options.map((option, index) => ({ ...option, originalLetter: optionLetter(index) }));
    const order = question.preserveOrder ? originalOptions : shuffled(originalOptions, random);
    const options = order.map((option, index) => ({ ...option, letter: optionLetter(index) }));
    return { ...question, options };
  });
}

export function createRound(questions, size, random = Math.random) {
  const candidates = uniqueQuestions(shuffled(questions, random));
  if (!Number.isInteger(size) || size < 1 || size > candidates.length) {
    throw new RangeError('A quantidade precisa estar dentro do total do recorte.');
  }
  return prepareRound(candidates.slice(0, size), random);
}

export function gradeAnswer(question, optionId) {
  const selected = question.options.find((option) => option.id === optionId);
  if (!selected) return null;

  const correct = question.options.find((option) => option.id === question.correctOptionId);
  return { selected, correct, isCorrect: selected.id === correct.id };
}

export function summarize(answers) {
  const correct = answers.filter((answer) => answer.isCorrect).length;
  return {
    correct,
    wrong: answers.length - correct,
    percentage: answers.length ? correct / answers.length : 0,
  };
}
