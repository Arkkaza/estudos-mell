import {
  availableCount,
  createRound,
  filterLabels,
  filterQuestions,
  filterStudyQuestions,
  gradeAnswer,
  prepareRound,
  summarize,
} from './game.js?v=10';
import { exams, pgmEssentialExam, planExam } from './exams.js?v=13';
import { setProfileControlsLocked } from './performance.js?v=8';
import { onProfileProgressChange, profileState, recordPerformance, resetProfileProgress } from './profiles.js?v=7';

const byId = (id) => document.getElementById(id);
const setupView = byId('setup-view');
const quizView = byId('quiz-view');
const resultView = byId('result-view');
const setupForm = byId('setup-form');
const examForm = byId('exam-form');
const activity = byId('activity');
const examOrigin = byId('exam-origin');
const examFormat = byId('exam-format');
const startExam = byId('start-exam');
const questionKind = byId('question-kind');
const questionEducation = byId('question-education');
const discipline = byId('discipline');
const topicSearch = byId('topic-search');
const subtopicSearch = byId('subtopic-search');
const topicList = byId('topic-list');
const subtopicList = byId('subtopic-list');
const clearFilters = byId('clear-filters');
const quantity = byId('round-size');
const sizeMinus = byId('size-minus');
const sizePlus = byId('size-plus');
const presets = [...byId('size-presets').querySelectorAll('[data-size]')];
const startRound = byId('start-round');
const testMode = byId('test-mode');
const omitAnswered = byId('omit-answered');
const resetAnswered = byId('reset-answered-header');
const playAgain = byId('play-again');
const questionCard = byId('question-card');
const questionTitle = byId('question-title');
const roundProgress = byId('round-progress');
const quizTime = byId('quiz-time');
const optionsField = byId('options');
const optionList = byId('option-list');
const feedback = byId('feedback');
const confirmAnswer = byId('confirm-answer');
const nextQuestion = byId('next-question');
const integer = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const collator = new Intl.Collator('pt-BR');
const topics = new Set();
const subtopics = new Map();
let topicChoices = [];
let subtopicChoices = new Map();

let questions = [];
let eligibleQuestions = [];
let candidates = [];
let candidateCount = 0;
let preferredQuantity = Number(quantity.value);
let round = [];
let questionIndex = 0;
let answers = [];
let selectedId = '';
let activeProfileId = profileState().active.id;
let examStartedAt = null;
let examElapsed = null;
let examInterval;

function fillSelect(select, values, placeholder, preserve = false) {
  const previous = select.value;
  select.replaceChildren(new Option(placeholder, ''), ...values.map((value) => new Option(value, value)));
  if (preserve && values.includes(previous)) select.value = previous;
  select.disabled = values.length === 0;
}

function refreshQuantityButtons() {
  const value = quantity.valueAsNumber;
  const valid = Number.isInteger(value) && value >= 1 && value <= candidateCount;
  sizeMinus.disabled = !valid || value <= 1;
  sizePlus.disabled = !valid || value >= candidateCount;
  startRound.disabled = !valid;

  for (const preset of presets) {
    const size = Number(preset.dataset.size);
    preset.disabled = size > candidateCount;
    preset.setAttribute('aria-pressed', String(valid && value === size));
  }
}

function updateScope() {
  const scoped = filterQuestions(eligibleQuestions, { discipline: discipline.value });
  candidates = withoutAnswered(filterStudyQuestions(scoped, { topics, subtopics }));
  candidateCount = availableCount(candidates);
  byId('available-count').textContent = integer.format(candidateCount);
  byId('available-label').textContent = candidateCount === 1 ? 'questão disponível' : 'questões disponíveis';
  quantity.max = String(candidateCount);
  quantity.disabled = candidateCount === 0;
  quantity.value = String(Math.min(preferredQuantity, candidateCount));
  refreshQuantityButtons();
  updateExam();
}

function withoutAnswered(pool) {
  if (!omitAnswered.checked) return pool;
  const answered = profileState().answered;
  return pool.filter(({ id }) => !answered.has(id));
}

function updateAnsweredReset() {
  resetAnswered.disabled = profileState().answered.size === 0;
}

function updateFilterSummaries() {
  const subtopicCount = [...subtopics.values()].reduce((count, values) => count + values.size, 0);
  byId('topic-selection').textContent = topics.size ? integer.format(topics.size) : 'Todos';
  byId('subtopic-selection').textContent = subtopicCount ? integer.format(subtopicCount) : 'Todos';
}

function normalizeSearch(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

function filterMatch(search) {
  const terms = normalizeSearch(search.value).trim().split(/\s+/).filter(Boolean);
  return (value) => {
    const normalized = normalizeSearch(value);
    return terms.every((term) => normalized.includes(term));
  };
}

function makeCheck(value, checked, parentTopic) {
  const label = makeElement('label', 'filter-choice');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.value = value;
  input.checked = checked;
  if (parentTopic) input.dataset.topic = parentTopic;
  label.append(input, makeElement('span', '', value));
  return label;
}

function renderTopics() {
  const matches = topicChoices.filter(filterMatch(topicSearch));
  topicList.replaceChildren(...matches.map((value) => makeCheck(value, topics.has(value))));
  if (!matches.length) topicList.append(makeElement('p', 'filter-empty', 'Nenhum tema encontrado.'));
}

function renderSubtopics() {
  const matches = filterMatch(subtopicSearch);
  const content = [];
  for (const [name, values] of subtopicChoices) {
    const choices = [...values].filter(matches).sort(collator.compare);
    if (!choices.length) continue;
    if (subtopicChoices.size > 1) content.push(makeElement('p', 'filter-group', name));
    content.push(...choices.map((value) => makeCheck(value, subtopics.get(name)?.has(value), name)));
  }
  subtopicList.replaceChildren(...content);
  if (!content.length) {
    const message = topics.size ? 'Nenhum subtema encontrado.' : 'Marque um tema para ver os subtemas.';
    subtopicList.append(makeElement('p', 'filter-empty', message));
  }
}

function updateSubtopics() {
  subtopicChoices = new Map([...topics].sort(collator.compare).map((name) => [name, new Set()]));
  for (const question of filterQuestions(eligibleQuestions, { discipline: discipline.value })) {
    if (question.subtopic) subtopicChoices.get(question.topic)?.add(question.subtopic);
  }
  for (const [name, values] of subtopics) {
    const available = subtopicChoices.get(name);
    for (const value of values) {
      if (!available?.has(value)) values.delete(value);
    }
    if (!values.size) subtopics.delete(name);
  }
  subtopicSearch.disabled = ![...subtopicChoices.values()].some((values) => values.size);
  if (subtopicSearch.disabled) subtopicSearch.value = '';
  renderSubtopics();
  updateFilterSummaries();
  updateScope();
}

function updateTopics(preserve = false) {
  const scoped = filterQuestions(eligibleQuestions, { discipline: discipline.value });
  topicChoices = filterLabels(scoped, 'topic');
  for (const name of topics) {
    if (!preserve || !topicChoices.includes(name)) topics.delete(name);
  }
  topicSearch.disabled = topicChoices.length === 0;
  topicSearch.value = '';
  subtopicSearch.value = '';
  renderTopics();
  updateSubtopics();
}

function updateQuestionFilters() {
  eligibleQuestions = questions.filter((question) =>
    (!questionKind.value || question.kind === questionKind.value) &&
    (!questionEducation.value || question.education === questionEducation.value),
  );
  fillSelect(discipline, filterLabels(eligibleQuestions, 'discipline'), 'Todos', true);
  updateTopics(true);
}

function selectedExam() {
  if (activity.value === 'pgm' && examFormat.value === 'essential') return pgmEssentialExam;
  return exams[activity.value];
}

function updateExam() {
  const exam = selectedExam();
  const replayStatus = byId('replay-status');
  if (!exam) {
    playAgain.disabled = candidateCount === 0;
    replayStatus.hidden = candidateCount > 0;
    replayStatus.textContent = 'Não há mais questões disponíveis neste recorte.';
    return;
  }

  const { total, questions: selected, distribution } = planExam(exam, withoutAnswered(questions), examOrigin.value);
  const count = selected.length;
  const missing = total - count;
  startExam.disabled = playAgain.disabled = count === 0;

  const reference = byId('exam-reference');
  reference.href = exam.url;
  reference.textContent = exam.notice;
  byId('exam-distribution').replaceChildren(...distribution.map(({ name, quota, available, filled }) => {
    const row = document.createElement('tr');
    const subject = makeElement('th', '', name);
    subject.scope = 'row';
    const stock = makeElement('td', '', integer.format(available));
    const gap = quota - filled;
    if (gap > 0) stock.append(makeElement('small', 'exam-shortage', gap === 1 ? 'Falta 1' : `Faltam ${gap}`));
    row.append(subject, makeElement('td', '', integer.format(quota)), stock);
    return row;
  }));

  const countLabel = count === 1 ? '1 questão' : `${count} questões`;
  const shortage = missing === 1 ? 'Falta 1 questão' : `Faltam ${missing} questões`;
  const target = exam.format || 'edital';
  const distributionLabel = `${count} de ${total} questões do ${target}`;
  const summary = count
    ? `O simulado terá ${distributionLabel}.`
    : 'Nenhuma questão disponível neste recorte.';
  const notice = missing ? `${summary} ${shortage} para completar o ${target}.` : summary;
  byId('exam-status').textContent = notice;
  startExam.textContent = count ? `Iniciar simulado de ${countLabel}` : 'Iniciar simulado';
  replayStatus.hidden = missing === 0;
  replayStatus.textContent = count
    ? `O próximo simulado terá ${distributionLabel}. ${shortage}.`
    : notice;
}

function setQuantity(value) {
  quantity.value = String(value);
  preferredQuantity = value;
  refreshQuantityButtons();
}

questionKind.addEventListener('change', updateQuestionFilters);
questionEducation.addEventListener('change', updateQuestionFilters);
discipline.addEventListener('change', () => updateTopics());
topicList.addEventListener('change', ({ target }) => {
  if (target.checked) topics.add(target.value);
  else topics.delete(target.value);
  updateSubtopics();
});
subtopicList.addEventListener('change', ({ target }) => {
  const name = target.dataset.topic;
  const values = subtopics.get(name) ?? new Set();
  if (target.checked) values.add(target.value);
  else values.delete(target.value);
  if (values.size) subtopics.set(name, values);
  else subtopics.delete(name);
  updateFilterSummaries();
  updateScope();
});
for (const [search, list, render] of [
  [topicSearch, topicList, renderTopics], [subtopicSearch, subtopicList, renderSubtopics],
]) {
  search.addEventListener('input', render);
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== 'ArrowDown') return;
    const first = list.querySelector('input');
    if (event.key === 'Enter' || first) event.preventDefault();
    if (event.key === 'Enter') first?.click();
    else first?.focus();
  });
}
clearFilters.addEventListener('click', () => {
  questionKind.value = questionEducation.value = discipline.value = '';
  topics.clear();
  subtopics.clear();
  byId('topic-picker').open = byId('subtopic-picker').open = false;
  updateQuestionFilters();
});
omitAnswered.addEventListener('change', updateScope);
resetAnswered.addEventListener('click', async () => {
  const { active } = profileState();
  if (!window.confirm(`Resetar as questões respondidas do perfil “${active.name}”? Elas voltarão a aparecer nos sorteios e o placar será preservado.`)) return;
  resetAnswered.disabled = true;
  try {
    await resetProfileProgress({ answered: true });
  } finally {
    updateAnsweredReset();
  }
});
activity.addEventListener('change', () => {
  setupForm.hidden = Boolean(activity.value);
  examForm.hidden = !activity.value;
  byId('exam-format-field').hidden = activity.value !== 'pgm';
  updateExam();
});
examOrigin.addEventListener('change', updateExam);
examFormat.addEventListener('change', updateExam);
onProfileProgressChange(() => {
  const { active } = profileState();
  if (activeProfileId !== active.id && !resultView.hidden) showSetup();
  activeProfileId = active.id;
  updateAnsweredReset();
  updateScope();
});
updateAnsweredReset();
quantity.addEventListener('input', () => {
  const value = quantity.valueAsNumber;
  if (Number.isInteger(value) && value >= 1 && value <= candidateCount) preferredQuantity = value;
  refreshQuantityButtons();
});
sizeMinus.addEventListener('click', () => setQuantity(quantity.valueAsNumber - 1));
sizePlus.addEventListener('click', () => setQuantity(quantity.valueAsNumber + 1));
for (const preset of presets) {
  preset.addEventListener('click', () => setQuantity(Number(preset.dataset.size)));
}

function showView(view, heading) {
  for (const element of [setupView, quizView, resultView]) element.hidden = element !== view;
  setProfileControlsLocked(view === quizView);
  window.scrollTo(0, 0);
  heading.focus({ preventScroll: true });
}

function showSetup() {
  stopExamTimer();
  round = [];
  answers = [];
  showView(setupView, byId('setup-title'));
}

function setOptionalText(element, content) {
  element.textContent = content;
  element.hidden = !content;
}

function formatDuration(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

function stopExamTimer() {
  window.clearInterval(examInterval);
  examStartedAt = null;
}

function compactLineBreaks(text) {
  return text.replace(/\r?\n(?:[^\S\r\n]*\r?\n){3,}/g, '\n\n');
}

function makeElement(tag, className, content) {
  const element = document.createElement(tag);
  element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}

function renderStatements(question) {
  const statements = byId('question-statements');
  const stem = question.stem.replace(/\s+/g, ' ').trim();
  const items = question.statements.filter(({ text }) =>
    !stem.includes(text.replace(/\s+/g, ' ').trim()),
  );
  statements.replaceChildren(...items.map(({ label, text }) => {
    const item = makeElement('div', 'statement-item');
    if (label) item.append(makeElement('span', 'statement-label', label));
    item.append(makeElement('span', 'statement-text', text));
    return item;
  }));
  statements.hidden = items.length === 0;
}

function renderOption(option) {
  const item = makeElement('div', 'option-item');
  const label = makeElement('label', 'option-row');
  const input = makeElement('input', 'option-input');
  input.type = 'radio';
  input.name = 'answer';
  input.value = option.id;
  input.setAttribute('aria-label', `${option.letter}. ${option.text}`);
  const indicator = makeElement('span', 'option-indicator');
  indicator.setAttribute('aria-hidden', 'true');
  label.append(input, makeElement('span', 'option-letter', option.letter), makeElement('span', 'option-text', option.text), indicator);

  const crossOut = makeElement('button', 'option-cross-out');
  const crossOutLabel = `Riscar alternativa ${option.letter}`;
  crossOut.type = 'button';
  crossOut.title = crossOutLabel;
  crossOut.setAttribute('aria-label', crossOutLabel);
  crossOut.setAttribute('aria-pressed', 'false');
  const scissors = makeElement('span', 'scissors-icon', '✂︎');
  scissors.setAttribute('aria-hidden', 'true');
  crossOut.append(scissors);
  crossOut.addEventListener('click', () => {
    const crossed = label.classList.toggle('is-crossed');
    crossOut.setAttribute('aria-pressed', String(crossed));
    crossOut.title = crossed ? `Restaurar alternativa ${option.letter}` : crossOutLabel;
  });

  item.append(label, crossOut);
  return item;
}

function renderQuestion() {
  const question = round[questionIndex];
  const { source = {} } = question;
  const exam = source.exam?.toLocaleLowerCase('pt-BR') ?? '';
  const details = [source.organization, source.year, source.role]
    .filter((value) => value && !exam.includes(value.toLocaleLowerCase('pt-BR')));
  const sourceLabel = [source.exam, ...new Set(details)].filter(Boolean).join(' · ');
  selectedId = '';
  questionCard.dataset.questionId = question.id;
  questionTitle.textContent = `Questão ${questionIndex + 1}`;
  byId('progress-text').textContent = `Questão ${questionIndex + 1} de ${round.length}`;
  roundProgress.max = round.length;
  roundProgress.value = answers.length;
  setOptionalText(byId('question-exam-subject'), question.examSubject || '');
  setOptionalText(byId('question-source'), sourceLabel);
  setOptionalText(byId('question-support'), compactLineBreaks(question.support || ''));
  byId('question-stem').textContent = compactLineBreaks(question.stem);
  renderStatements(question);
  optionList.replaceChildren(...question.options.map(renderOption));
  optionsField.disabled = false;
  feedback.hidden = true;
  confirmAnswer.disabled = true;
  nextQuestion.disabled = true;
  nextQuestion.textContent = questionIndex + 1 === round.length ? 'Ver resultado' : 'Próxima questão';
}

function beginRound(questionsInRound, scope, isExam = false) {
  examElapsed = null;
  round = questionsInRound;
  answers = [];
  questionIndex = 0;
  if (omitAnswered.checked) scope.add('Modo Sem Repetição');
  byId('quiz-scope').textContent = [...scope].join(' › ');
  byId('quiz-mode').textContent = isExam ? 'Simulado' : 'Modo estudo';
  byId('quiz-timer').hidden = !isExam;
  quizTime.textContent = formatDuration(0);
  renderQuestion();
  showView(quizView, questionTitle);
  if (isExam) {
    examStartedAt = performance.now();
    examInterval = window.setInterval(() => {
      const display = formatDuration(performance.now() - examStartedAt);
      if (quizTime.textContent !== display) quizTime.textContent = display;
    }, 250);
  }
}

function beginStudyRound(size) {
  const scope = new Set([discipline.value || 'Todos os ramos']);
  if (topics.size === 1) scope.add([...topics][0]);
  if (topics.size > 1) scope.add(`${topics.size} temas`);
  const selectedSubtopics = [...subtopics.values()].flatMap((values) => [...values]);
  if (selectedSubtopics.length === 1) scope.add(selectedSubtopics[0]);
  if (selectedSubtopics.length > 1) scope.add(`${selectedSubtopics.length} subtemas`);
  if (questionKind.value) scope.add(questionKind.selectedOptions[0].textContent);
  if (questionEducation.value) scope.add(`Nível ${questionEducation.selectedOptions[0].textContent}`);
  beginRound(createRound(candidates, size), scope);
}

function beginExam() {
  const exam = selectedExam();
  if (!exam || startExam.disabled) return;
  const plan = planExam(exam, withoutAnswered(questions), examOrigin.value, Math.random);
  if (plan.questions.length === 0) {
    updateExam();
    return;
  }
  const scope = new Set([exam.title, exam.notice]);
  if (exam.format) scope.add(exam.format);
  scope.add(examOrigin.selectedOptions[0].textContent);
  if (plan.questions.length < plan.total) scope.add(`${plan.questions.length} de ${plan.total} questões`);
  beginRound(prepareRound(plan.questions), scope, true);
}

setupForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!startRound.disabled) beginStudyRound(quantity.valueAsNumber);
});
examForm.addEventListener('submit', (event) => {
  event.preventDefault();
  beginExam();
});

function selectAnswer(input) {
  selectedId = input?.value ?? '';
  for (const row of optionList.querySelectorAll('.option-row')) {
    row.dataset.state = row.contains(input) ? 'selected' : '';
  }
  confirmAnswer.disabled = !selectedId;
}

optionList.addEventListener('change', (event) => {
  if (optionsField.disabled || !event.target.matches('.option-input') || !event.target.checked) return;
  selectAnswer(event.target);
});

optionList.addEventListener('click', (event) => {
  const input = event.target;
  if (optionsField.disabled || !input.matches('.option-input') || input.value !== selectedId || !input.checked) return;
  input.checked = false;
  selectAnswer(null);
});

function renderFeedbackExplanations(question) {
  const justification = question.justification || '';
  byId('feedback-justification').hidden = !justification;
  byId('feedback-justification-text').textContent = compactLineBreaks(justification);

  const explanation = question.teacherExplanation || '';
  byId('feedback-teacher').hidden = !explanation;
  byId('feedback-teacher-unavailable').hidden = Boolean(explanation);
  byId('feedback-teacher-text').textContent = compactLineBreaks(explanation);

  const citesLetters = /\b(?:[Aa]lternativa|[Oo]pção|[Ll]etra)\s+["“‘'(]?[A-Z]\b|^[A-Z][.)]\s/m.test(justification);
  const lettersMoved = (Boolean(explanation) || citesLetters)
    && question.options.some(({ letter, originalLetter }) => letter !== originalLetter);
  byId('feedback-letter-map').hidden = !lettersMoved;
  if (lettersMoved) {
    const originalOrder = [...question.options].sort((a, b) =>
      a.originalLetter.length - b.originalLetter.length || a.originalLetter.localeCompare(b.originalLetter),
    );
    byId('feedback-letter-pairs').textContent = originalOrder
      .map(({ originalLetter, letter }) => `${originalLetter} → ${letter}`)
      .join(' · ');
  }
}

confirmAnswer.addEventListener('click', async () => {
  if (confirmAnswer.disabled) return;
  const question = round[questionIndex];
  const answer = gradeAnswer(question, selectedId);
  if (!answer) return;

  answers.push(answer);
  if (examStartedAt !== null && answers.length === round.length) {
    examElapsed = performance.now() - examStartedAt;
    stopExamTimer();
    quizTime.textContent = formatDuration(examElapsed);
  }
  optionsField.disabled = true;
  confirmAnswer.disabled = true;
  const saved = testMode.checked ? null : recordPerformance(question, answer.isCorrect);
  roundProgress.value = answers.length;

  for (const row of optionList.querySelectorAll('.option-row')) {
    const { value } = row.querySelector('.option-input');
    const indicator = row.querySelector('.option-indicator');
    if (value === answer.correct.id) {
      row.dataset.state = 'correct';
      indicator.textContent = '✓';
    } else if (value === selectedId) {
      row.dataset.state = 'wrong';
      indicator.textContent = '×';
    }
  }

  feedback.dataset.state = answer.isCorrect ? 'correct' : 'wrong';
  byId('feedback-status').textContent = answer.isCorrect ? 'Você acertou!' : 'Você errou.';
  byId('feedback-key').textContent = `Gabarito da rodada — ${answer.correct.letter}`;
  byId('feedback-text').textContent = answer.correct.text;
  renderFeedbackExplanations(question);
  feedback.hidden = false;
  feedback.focus({ preventScroll: true });
  byId('feedback-status').scrollIntoView({ block: 'nearest' });
  await saved;
  if (round[questionIndex] === question) nextQuestion.disabled = false;
});

function showResult() {
  const result = summarize(answers);
  byId('result-title').textContent = activity.value ? 'Simulado concluído' : 'Rodada concluída';
  playAgain.textContent = activity.value ? 'Gerar outro simulado' : 'Jogar outra rodada';
  byId('result-correct').textContent = integer.format(result.correct);
  byId('result-wrong').textContent = integer.format(result.wrong);
  byId('result-percent').textContent = percent.format(result.percentage);
  const noun = answers.length === 1 ? 'questão' : 'questões';
  byId('result-total').textContent = `Você respondeu ${integer.format(answers.length)} ${noun}.`;
  byId('result-timer').hidden = examElapsed === null;
  byId('result-time').textContent = examElapsed === null ? '' : formatDuration(examElapsed);
  showView(resultView, byId('result-title'));
}

nextQuestion.addEventListener('click', () => {
  if (nextQuestion.disabled) return;
  nextQuestion.disabled = true;
  questionIndex += 1;
  if (questionIndex === round.length) {
    showResult();
  } else {
    renderQuestion();
    showView(quizView, questionTitle);
  }
});

byId('quiz-back').addEventListener('click', () => {
  const isUntouched = answers.length === 0 && !selectedId;
  if (isUntouched || window.confirm('Encerrar esta rodada e voltar aos filtros?')) {
    showSetup();
  }
});
byId('change-filters').addEventListener('click', showSetup);
playAgain.addEventListener('click', () => {
  if (activity.value) beginExam();
  else if (candidateCount) beginStudyRound(Math.min(round.length, candidateCount));
});

async function loadBank() {
  const status = byId('load-status');
  try {
    const response = await fetch('./data/questoes.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bank = await response.json();
    if (!Array.isArray(bank.questions)) throw new TypeError('Base sem lista de questões.');

    questions = bank.questions.map((question) => ({
      ...question,
      kind: question.kind ?? (/^questões inéditas\b/iu.test(question.source?.exam || '') ? 'unpublished' : 'original'),
    }));
    const disciplines = filterLabels(questions, 'discipline');
    activity.disabled = clearFilters.disabled = questionKind.disabled = questionEducation.disabled = questions.length === 0;
    updateQuestionFilters();
    byId('bank-count').textContent = integer.format(questions.length);
    if (Number.isSafeInteger(bank.catalogCount) && bank.catalogCount >= questions.length) {
      byId('catalog-count').textContent = integer.format(bank.catalogCount);
      byId('catalog-summary').hidden = false;
    }
    byId('branch-count').textContent = integer.format(disciplines.length);
    if (questions.length === 0) {
      status.textContent = 'A base local está vazia. Reimporte a planilha para adicionar questões.';
    } else {
      status.hidden = true;
    }
  } catch (error) {
    status.textContent = 'A base local não pôde ser carregada. Confira a importação da planilha e recarregue esta página.';
    console.error('Falha ao carregar a base de questões', error);
  }
}

loadBank();
