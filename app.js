import {
  availableCount,
  createRound,
  filterLabels,
  filterQuestions,
  gradeAnswer,
  summarize,
} from './game.js';
import { setProfileControlsLocked } from './performance.js?v=8';
import { onProfileProgressChange, profileState, recordPerformance } from './profiles.js?v=7';

const byId = (id) => document.getElementById(id);
const setupView = byId('setup-view');
const quizView = byId('quiz-view');
const resultView = byId('result-view');
const setupForm = byId('setup-form');
const questionKind = byId('question-kind');
const questionEducation = byId('question-education');
const discipline = byId('discipline');
const topic = byId('topic');
const topicSearch = byId('topic-search');
const topicMatches = byId('topic-matches');
const subtopic = byId('subtopic');
const quantity = byId('round-size');
const sizeMinus = byId('size-minus');
const sizePlus = byId('size-plus');
const presets = [...byId('size-presets').querySelectorAll('[data-size]')];
const startRound = byId('start-round');
const testMode = byId('test-mode');
const omitAnswered = byId('omit-answered');
const playAgain = byId('play-again');
const questionCard = byId('question-card');
const questionTitle = byId('question-title');
const roundProgress = byId('round-progress');
const optionsField = byId('options');
const optionList = byId('option-list');
const feedback = byId('feedback');
const confirmAnswer = byId('confirm-answer');
const nextQuestion = byId('next-question');
const integer = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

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

function getFilters() {
  return { discipline: discipline.value, topic: topic.value, subtopic: subtopic.value };
}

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
  const scoped = filterQuestions(eligibleQuestions, getFilters());
  const answered = profileState().answered;
  candidates = omitAnswered.checked ? scoped.filter(({ id }) => !answered.has(id)) : scoped;
  candidateCount = availableCount(candidates);
  playAgain.disabled = candidateCount === 0;
  byId('replay-unavailable').hidden = candidateCount !== 0;
  byId('available-count').textContent = integer.format(candidateCount);
  byId('available-label').textContent = candidateCount === 1 ? 'questão disponível' : 'questões disponíveis';
  quantity.max = String(candidateCount);
  quantity.disabled = candidateCount === 0;
  quantity.value = String(Math.min(preferredQuantity, candidateCount));
  refreshQuantityButtons();
}

function updateSubtopics(preserve = false) {
  const scoped = filterQuestions(eligibleQuestions, { discipline: discipline.value, topic: topic.value });
  fillSelect(subtopic, topic.value ? filterLabels(scoped, 'subtopic') : [], 'Todos os subtemas', preserve);
  updateScope();
}

function updateTopics(preserve = false) {
  const scoped = filterQuestions(eligibleQuestions, { discipline: discipline.value });
  fillSelect(topic, filterLabels(scoped, 'topic'), 'Todos os temas', preserve);
  topicSearch.disabled = topic.disabled;
  topicSearch.value = '';
  renderTopicMatches();
  updateSubtopics(preserve);
}

function normalizeSearch(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

function renderTopicMatches() {
  const terms = normalizeSearch(topicSearch.value).trim().split(/\s+/).filter(Boolean);
  topicMatches.hidden = terms.length === 0;
  topicMatches.replaceChildren();
  if (!terms.length) return;
  const matches = [...topic.options].filter(({ value, text }) =>
    value && terms.every((term) => normalizeSearch(text).includes(term)),
  );
  if (!matches.length) {
    topicMatches.append(makeElement('p', 'topic-no-match', 'Nenhum tema encontrado.'));
    return;
  }
  topicMatches.append(...matches.map(({ value, text }) => {
    const option = makeElement('button', 'topic-match', text);
    option.type = 'button';
    option.value = value;
    return option;
  }));
}

function updateQuestionFilters() {
  eligibleQuestions = questions.filter((question) =>
    (!questionKind.value || question.kind === questionKind.value) &&
    (!questionEducation.value || question.education === questionEducation.value),
  );
  fillSelect(discipline, filterLabels(eligibleQuestions, 'discipline'), 'Todos', true);
  updateTopics(true);
}

function setQuantity(value) {
  quantity.value = String(value);
  preferredQuantity = value;
  refreshQuantityButtons();
}

questionKind.addEventListener('change', updateQuestionFilters);
questionEducation.addEventListener('change', updateQuestionFilters);
discipline.addEventListener('change', () => updateTopics());
topic.addEventListener('change', () => {
  topicSearch.value = '';
  renderTopicMatches();
  updateSubtopics();
});
topicSearch.addEventListener('input', renderTopicMatches);
topicSearch.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== 'ArrowDown') return;
  const first = topicMatches.querySelector('button');
  if (event.key === 'Enter' || first) event.preventDefault();
  if (event.key === 'Enter') first?.click();
  else first?.focus();
});
topicMatches.addEventListener('click', (event) => {
  const option = event.target.closest('button');
  if (!option) return;
  topic.value = option.value;
  topic.dispatchEvent(new Event('change'));
  topic.focus();
});
subtopic.addEventListener('change', updateScope);
omitAnswered.addEventListener('change', updateScope);
onProfileProgressChange(() => {
  const { active } = profileState();
  if (activeProfileId !== active.id && !resultView.hidden) showSetup();
  activeProfileId = active.id;
  updateScope();
});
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
  round = [];
  answers = [];
  showView(setupView, byId('setup-title'));
}

function setOptionalText(element, content) {
  element.textContent = content;
  element.hidden = !content;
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

function beginRound(size) {
  round = createRound(candidates, size);
  answers = [];
  questionIndex = 0;
  const scope = new Set([discipline.value || 'Todos os ramos', topic.value, subtopic.value].filter(Boolean));
  if (questionKind.value) scope.add(questionKind.selectedOptions[0].textContent);
  if (questionEducation.value) scope.add(`Nível ${questionEducation.selectedOptions[0].textContent}`);
  if (omitAnswered.checked) scope.add('Omitindo já respondidas');
  byId('quiz-scope').textContent = [...scope].join(' › ');
  renderQuestion();
  showView(quizView, questionTitle);
}

setupForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!startRound.disabled) beginRound(quantity.valueAsNumber);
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
  byId('result-correct').textContent = integer.format(result.correct);
  byId('result-wrong').textContent = integer.format(result.wrong);
  byId('result-percent').textContent = percent.format(result.percentage);
  const noun = answers.length === 1 ? 'questão' : 'questões';
  byId('result-total').textContent = `Você respondeu ${integer.format(answers.length)} ${noun}.`;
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
  if (candidateCount) beginRound(Math.min(round.length, candidateCount));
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
    questionKind.disabled = questionEducation.disabled = questions.length === 0;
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
