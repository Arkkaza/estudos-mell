import {supplement} from './complemento.js?v=1';
import {positions,inProgram} from './cargos.js?v=2';
import {prioritize,leafKey} from './map-review.js?v=1';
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
import { exams, pgmEssentialExam, planExam } from './exams.js?v=17';
import { setProfileControlsLocked } from './performance.js?v=14';
import { onProfileProgressChange, profileState, scoresForBoard, reactivateQuestions, recordPerformance, resetProfileProgress, setErrorReason, setReviewMark, toggleReadequationMark } from './profiles.js?v=13';

import { accuracy, reviewGroups, reviewSuggestions, selectReviewQuestions } from './study-review.js?v=1';

import { coverageTree, dueReviews, errorReasons, reviewRound } from './study-tools.js?v=1';

const byId = (id) => document.getElementById(id);
const setupView = byId('setup-view');
const quizView = byId('quiz-view');
const resultView = byId('result-view');
const setupForm = byId('setup-form');
const examForm = byId('exam-form');
const activity = byId('activity');
const examOrigin = byId('exam-origin');
const examImportance = byId('exam-importance');
const examFormat = byId('exam-format');
const examOnlyErrors = byId('exam-only-errors');
const examCountdown = byId('exam-countdown');
const examLimitInput = byId('exam-limit');
const startExam = byId('start-exam');
const questionKind = byId('question-kind');
const questionBoard = byId('question-board');
const examBoard = byId('exam-board');
const questionEducation = byId('question-education');
const questionImportance = byId('question-importance');
const discipline = byId('discipline');
const topicSearch = byId('topic-search');
const subtopicSearch = byId('subtopic-search');
const topicList = byId('topic-list');
const subtopicList = byId('subtopic-list');
const clearFilters = byId('clear-filters');
const roundSelection = byId('round-selection');
const reasonFilter = byId('reason-filter');
const errorReason = byId('error-reason');
const coverageDialog = byId('coverage-dialog');
const coverageExam = byId('coverage-exam');
const revealOptions = byId('reveal-options');
for (const [code, label] of errorReasons) {
  reasonFilter.add(new Option(label, code));
  errorReason.add(new Option(label, code));
}
for (const [key, exam] of Object.entries(exams)) coverageExam.add(new Option(exam.title, key));
const reviewList = byId('review-suggestions');
const reviewStatus = byId('review-suggestion-status');
const reviewFilter = byId('review-filter');
const downloadReadequationIds = byId('download-readequation-ids');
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
const answerInDoubt = byId('answer-in-doubt');
const markForReview = byId('mark-for-review');
const markForReadequation = byId('mark-for-readequation');
const resultAnswerLinks = byId('result-answer-links');
const reviewDialog = byId('answer-review-dialog');
const integer = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const collator = new Intl.Collator('pt-BR');
const omitAnsweredKey = 'fafipa-juridico.sem-repeticao.v1';
const topics = new Set();
const subtopics = new Map();
let topicChoices = [];
let subtopicChoices = new Map();

let questions = [];
let eligibleQuestions = [];
let candidates = [];
let candidateCount = 0;
let reviewPool = [];
let roundStudyOptions = {};
let reviewLevels;
let preferredQuantity = Number(quantity.value);
let round = [];
let questionIndex = 0;
const answers = new Map();
const drafts = new Map();
const prevButton = byId('question-prev');
const forwardButton = byId('question-forward');
let selectedId = '';
let activeProfileId = profileState().active.id;
let fromMap = false;
let currentExam = null;
let examStartedAt = null;
let examElapsed = null;
let examLimit = null;
let examInterval;
const shortcutLetters = 'abcde';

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

const reactivateButton = byId('reactivate-selected');
const reactivateNote = byId('reactivate-note');
let selectedAnswered = [];
let reactivating = false;

function updateReactivation(pool, state) {
  const limited = discipline.value || topics.size || questionKind.value || questionBoard.value ||
    questionEducation.value || questionImportance.value || reviewFilter.value || reasonFilter.value;
  selectedAnswered = limited ? pool.filter(q => state.answered.has(q.id)) : [];
  const count = selectedAnswered.length;
  reactivateButton.disabled = reactivating || !count;
  reactivateNote.textContent = !limited
    ? 'Selecione uma matéria ou aplique um filtro para reativar questões no Modo Sem Repetição.'
    : count
      ? `${integer.format(count)} ${count === 1 ? 'questão respondida' : 'questões respondidas'} na seleção. O desempenho será preservado.`
      : 'Nenhuma questão respondida nesta seleção.';
}

reactivateButton.addEventListener('click', async () => {
  if (reactivating || !selectedAnswered.length) return;
  const ids = selectedAnswered.map(q => q.id);
  const subjects = [...new Set(selectedAnswered.map(q => q.discipline))];
  const scope = subjects.length <= 3 ? subjects.join(', ') : subjects.length + ' matérias';
  const { active } = profileState();
  const label = integer.format(ids.length) + (ids.length === 1 ? ' questão' : ' questões');
  if (!window.confirm(`Reativar ${label} no Modo Sem Repetição para “${active.name}”?

${scope}
Somente as questões respondidas dos filtros selecionados voltarão ao sorteio. O placar e as marcações serão preservados.`)) return;
  reactivating = true;
  reactivateButton.disabled = true;
  let message;
  try {
    await reactivateQuestions(ids);
    message = label + (ids.length === 1 ? ' reativada.' : ' reativadas.');
    if (!profileState().savedLocally) message += ' Alteração válida apenas nesta sessão.';
  } catch {
    message = 'Não foi possível reativar as questões. Tente novamente.';
  } finally {
    reactivating = false;
    updateScope();
    if (profileState().active.id === active.id) reactivateNote.textContent = message;
  }
});

function updateScope() {
  const scoped = filterQuestions(eligibleQuestions, { discipline: discipline.value });
  const filtered = filterStudyQuestions(scoped, { topics, subtopics });
  const state = profileState();
  const queue = state[reviewFilter.value];
  downloadReadequationIds.hidden = reviewFilter.value !== 'readequationMarks';
  downloadReadequationIds.disabled = state.readequationMarks.size === 0;
  const reason = reasonFilter.value;
  reviewPool = filtered.filter(({ id }) => (!queue || queue.has(id)) &&
    (!reason || state.errorReasons.get(id) === reason));
  updateReactivation(reviewPool, state);
  const spaced = roundSelection.value === 'spaced';
  candidates = spaced ? dueReviews(reviewPool, state) : (queue || reason ? reviewPool : filterByHistory(reviewPool));

  reviewLevels = reviewGroups(filtered, {...state, scores: scoresForBoard(state, questionBoard.value)});
  renderReviewSuggestions();
  byId('review-filter-note').hidden = !(queue || spaced || reason) || !omitAnswered.checked;
  const spacedStatus = byId('spaced-status');
  spacedStatus.hidden = !spaced;
  spacedStatus.textContent = candidates.length
    ? 'A rodada usa revisões já liberadas neste recorte.'
    : 'Nenhuma revisão liberada neste recorte. Você pode agendar revisões em uma rodada de estudo.';
  candidateCount = availableCount(candidates);
  byId('available-count').textContent = integer.format(candidateCount);
  byId('available-label').textContent = candidateCount === 1 ? 'questão disponível' : 'questões disponíveis';
  quantity.max = String(candidateCount);
  quantity.disabled = candidateCount === 0;
  quantity.value = String(Math.min(preferredQuantity, candidateCount));
  refreshQuantityButtons();
  updateExam();
}

function renderReviewSuggestions() {
  const labels = ['Matéria', 'Tema', 'Subtema'];
  const suggestions = reviewSuggestions(reviewLevels);
  reviewList.replaceChildren(...suggestions.flatMap((group, depth) => {
    if (!group) return [];
    const item = document.createElement('li');
    const { path, wrong } = group;
    const detail = wrong
      ? `${integer.format(wrong)} ${wrong === 1 ? 'erro' : 'erros'} · ${percent.format(accuracy(group))} de acerto`
      : 'Sem respostas';
    item.textContent = `${labels[depth]} · ${path.join(' › ')} · ${detail}`;
    return [item];
  }));
  reviewStatus.hidden = reviewList.childElementCount > 0;
  reviewStatus.textContent = reviewLevels[0].size
    ? 'Neste recorte, o histórico não aponta erros nem assuntos sem respostas.'
    : 'Nenhuma questão neste recorte.';
}

function filterByHistory(pool, reviewIds) {
  if (reviewIds) return pool.filter(({ id }) => reviewIds.has(id));
  if (!omitAnswered.checked) return pool;
  const answered = profileState().answered;
  return pool.filter(({ id }) => !answered.has(id));
}

function restoreOmitAnswered() {
  try {
    omitAnswered.checked = localStorage.getItem(omitAnsweredKey) === 'true';
  } catch {
    // A opção continua funcionando nesta página se o armazenamento estiver bloqueado.
  }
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

function matchesImportance(question, importance) {
  return !importance || normalizeSearch(question.importance || '') === importance;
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
    (!questionBoard.value || question.board === questionBoard.value) &&
    (!questionKind.value || question.kind === questionKind.value) &&
    (!questionEducation.value || question.education === questionEducation.value) &&
    matchesImportance(question, questionImportance.value),
  );
  fillSelect(discipline, filterLabels(eligibleQuestions, 'discipline'), 'Todos', true);
  updateTopics(true);
}

function selectedExam() {
  if (activity.value === 'pgm' && examFormat.value === 'essential') return pgmEssentialExam;
  return exams[activity.value];
}

function examBank(exam) {
  return exam.job && !examBoard.value && byId('exam-extra').checked ? questions.concat(supplement) : questions;
}

function planSelectedExam(exam, random) {
  const errors = examOnlyErrors.checked ? profileState().errors : null;
  const pool = examBank(exam).filter((question) => (!examBoard.value || question.board === examBoard.value) && matchesImportance(question, examImportance.value));
  return planExam(exam, filterByHistory(pool, errors), examOrigin.value, random);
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

  byId('exam-review-note').hidden = !examOnlyErrors.checked || !omitAnswered.checked;
  const { total, questions: selected, distribution } = planSelectedExam(exam);
  const count = selected.length;
  const missing = total - count;
  startExam.disabled = playAgain.disabled = count === 0;

  const reference = byId('exam-reference');
  byId('exam-info').textContent = exam.job
    ? exam.hours + ' · 240 minutos · ' + total + ' objetivas de peso ' + exam.weight +
      (exam.essays.length ? ' + ' + exam.essays.length + (exam.essays.length === 1 ? ' discursiva' : ' discursivas') + ' de 30 pontos cada, no mesmo turno.' : '.') +
      ' Treino com o acervo disponível. ' + (missing ? 'Simulado parcial. As vagas em falta não são transferidas para outras matérias.' : '')
    : 'Prova objetiva';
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
    : examOnlyErrors.checked ? 'Nenhuma questão errada neste recorte.' : 'Nenhuma questão disponível neste recorte.';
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

questionBoard.addEventListener('change', updateQuestionFilters);
questionKind.addEventListener('change', updateQuestionFilters);
questionEducation.addEventListener('change', updateQuestionFilters);
questionImportance.addEventListener('change', updateQuestionFilters);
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
  questionBoard.value = questionKind.value = questionEducation.value = questionImportance.value = discipline.value = reviewFilter.value = reasonFilter.value = '';
  roundSelection.value = 'random';
  topics.clear();
  subtopics.clear();
  byId('topic-picker').open = byId('subtopic-picker').open = false;
  updateQuestionFilters();
});
reviewFilter.addEventListener('change', updateScope);
roundSelection.addEventListener('change', updateScope);
reasonFilter.addEventListener('change', updateScope);

function renderCoverageNode(label, node) {
  const status = node.total === 0 ? 'sem questões na base'
    : node.done === 0 ? 'ainda sem respostas' : '';
  const summary = [label, `${integer.format(node.done)} de ${integer.format(node.total)} respondidas`, status]
    .filter(Boolean).join(' · ');
  if (!node.children.size) return makeElement('p', 'coverage-leaf', summary);
  const branch = makeElement('details', 'coverage-branch');
  branch.append(makeElement('summary', '', summary));
  for (const [child, stats] of [...node.children].sort(([a], [b]) => collator.compare(a, b))) {
    branch.append(renderCoverageNode(child, stats));
  }
  return branch;
}

function renderCoverage() {
  const exam = exams[coverageExam.value];
  const { active, answered } = profileState();
  const source = exam.job && byId('exam-extra').checked ? questions.concat(supplement) : questions;
  const pool = source.filter(q => exam.accepts(q) && exam.subjects.some(([, ,test]) => test(q)));
  byId('coverage-scope').textContent = `${exam.notice} · ${active.name} · Todas as questões aptas para este edital`;
  byId('coverage-list').replaceChildren(...exam.subjects.map(([name, , matches]) => {
    const tree = coverageTree(pool.filter(matches), answered);
    return renderCoverageNode(name, tree);
  }));
}

coverageExam.addEventListener('change', renderCoverage);
byId('open-coverage').addEventListener('click', () => {
  renderCoverage();
  coverageDialog.showModal();
});
downloadReadequationIds.addEventListener('click', () => {
  const ids = [...profileState().readequationMarks].sort();
  if (!ids.length) return;
  const file = new Blob([ids.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'questoes-para-readequacao.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
restoreOmitAnswered();
omitAnswered.addEventListener('change', () => {
  try {
    localStorage.setItem(omitAnsweredKey, String(omitAnswered.checked));
  } catch {
    // Mantém a escolha para a sessão atual.
  }
  updateScope();
});
window.addEventListener('storage', (event) => {
  if (event.key !== omitAnsweredKey && event.key !== null) return;
  restoreOmitAnswered();
  updateScope();
});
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
  const exam = selectedExam();
  byId('exam-extra-field').hidden = !exam?.job || Boolean(examBoard.value);
  if (exam?.job || activity.dataset.revenue === 'yes') {
    examCountdown.checked = Boolean(exam?.job);
    examCountdown.dispatchEvent(new Event('change'));
  }
  activity.dataset.revenue = exam?.job ? 'yes' : 'no';
  examLimitInput.value = exam?.minutes ?? '';
  byId('exam-limit-hint').textContent = exam
    ? `Padrão do edital: ${exam.minutes} min. Ao zerar, o simulado é encerrado.`
    : '';
  updateExam();
});
byId('exam-extra').addEventListener('change', updateExam);
examBoard.addEventListener('change', () => {
  byId('exam-extra-field').hidden = !selectedExam()?.job || Boolean(examBoard.value);
  updateExam();
});
examOrigin.addEventListener('change', updateExam);
examImportance.addEventListener('change', updateExam);
examFormat.addEventListener('change', updateExam);
examOnlyErrors.addEventListener('change', updateExam);
examCountdown.addEventListener('change', () => {
  examLimitInput.disabled = !examCountdown.checked;
  byId('exam-limit-field').hidden = !examCountdown.checked;
});
onProfileProgressChange(() => {
  const { active } = profileState();
  if (activeProfileId !== active.id && !resultView.hidden) showSetup();
  activeProfileId = active.id;
  if (coverageDialog.open) renderCoverage();
  updateAnsweredReset();
  updateQuestionMarks();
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
  fromMap = false;
  round = [];
  updateExam();
  answers.clear();
  drafts.clear();
  showView(setupView, byId('setup-title'));
}

function setOptionalText(element, content) {
  element.textContent = content;
  element.hidden = !content;
}

function formatDuration(milliseconds, rounding = Math.floor) {
  const seconds = rounding(milliseconds / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

function stopExamTimer() {
  window.clearInterval(examInterval);
  examStartedAt = null;
}

function examTimeElapsed() {
  return examStartedAt === null ? null : performance.now() - examStartedAt;
}

function updateExamTimerDisplay(elapsed) {
  const display = examLimit === null
    ? formatDuration(elapsed)
    : formatDuration(Math.max(0, examLimit - elapsed), Math.ceil);
  if (quizTime.textContent !== display) quizTime.textContent = display;
}

function finishExamTimer(elapsed) {
  examElapsed = elapsed;
  stopExamTimer();
  updateExamTimerDisplay(elapsed);
}

function finishExpiredExam(elapsed) {
  if (elapsed === null || examLimit === null || elapsed < examLimit) return false;
  finishExamTimer(examLimit);
  showResult();
  return true;
}

function tickExamTimer() {
  const elapsed = examTimeElapsed();
  if (elapsed !== null && !finishExpiredExam(elapsed)) updateExamTimerDisplay(elapsed);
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

function renderQuestionBody(question, prefix) {
  setOptionalText(byId(`${prefix}-support`), compactLineBreaks(question.support || ''));
  byId(`${prefix}-stem`).textContent = compactLineBreaks(question.stem);
  const statements = byId(`${prefix}-statements`);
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

function updateQuestionMarks() {
  const question = round[questionIndex];
  const { reviewMarks, readequationMarks } = profileState();
  markForReview.setAttribute('aria-pressed', String(Boolean(question && reviewMarks.has(question.id))));
  markForReadequation.setAttribute('aria-pressed', String(Boolean(question && readequationMarks.has(question.id))));
}

markForReview.addEventListener('click', async () => {
  const question = round[questionIndex];
  if (!question) return;
  markForReview.disabled = true;
  try {
    await setReviewMark(question.id, !profileState().reviewMarks.has(question.id));
  } finally {
    markForReview.disabled = false;
  }
});

markForReadequation.addEventListener('click', async () => {
  const question = round[questionIndex];
  if (!question) return;
  markForReadequation.disabled = true;
  try {
    await toggleReadequationMark(question.id);
  } finally {
    markForReadequation.disabled = false;
  }
});

function renderOption(option) {
  const item = makeElement('div', 'option-item');
  const label = makeElement('label', 'option-row');
  const input = makeElement('input', 'option-input');
  input.type = 'radio';
  input.name = 'answer';
  input.value = option.id;
  input.setAttribute('aria-label', `${option.letter}. ${option.text}`);
  const shortcutIndex = shortcutLetters.indexOf(option.letter.toLowerCase());
  if (option.letter.length === 1 && shortcutIndex >= 0) {
    input.setAttribute('aria-keyshortcuts', `${option.letter} ${shortcutIndex + 1}`);
  }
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
  const sourceLabel = [question.board || (question.id.startsWith('LEX-') ? 'Lex' : ''), source.exam, ...new Set(details)].filter(Boolean).join(' · ');
  const draft = drafts.get(questionIndex);
  const confirmed = answers.get(questionIndex);
  selectedId = confirmed?.selected.id ?? draft?.selectedId ?? '';
  prevButton.disabled = questionIndex === 0;
  forwardButton.disabled = questionIndex === round.length - 1;
  questionCard.dataset.questionId = question.id;
  questionTitle.textContent = `Questão ${questionIndex + 1}`;
  byId('progress-text').textContent = `Questão ${questionIndex + 1} de ${round.length}`;
  roundProgress.max = round.length;
  roundProgress.value = answers.size;
  setOptionalText(byId('question-exam-subject'), question.examSubject || '');
  setOptionalText(byId('question-source'), sourceLabel);
  renderQuestionBody(question, 'question');
  optionsField.disabled = false;
  optionList.replaceChildren(...question.options.map(renderOption));
  answerInDoubt.disabled = false;
  answerInDoubt.checked = draft?.doubt ?? false;
  for (const index of draft?.crossed ?? []) {
    optionList.children[index].querySelector('.option-cross-out').click();
  }
  updateQuestionMarks();
  setRecallHidden(!confirmed && (draft?.hidden ?? roundStudyOptions.recall));
  byId('error-reason-field').hidden = true;
  errorReason.value = '';
  feedback.hidden = true;
  const input = [...optionList.querySelectorAll('.option-input')].find(el => el.value === selectedId);
  if (input) input.checked = true;
  selectAnswer(input);
  nextQuestion.disabled = !confirmed;
  nextQuestion.textContent = answers.size === round.length ? 'Ver resultado'
    : forwardButton.disabled ? 'Ir à questão pendente' : 'Próxima questão';
  if (confirmed) renderConfirmed(question, confirmed);
}

function setRecallHidden(hidden) {
  optionsField.hidden = byId('answer-shortcuts').hidden = Boolean(hidden);
  revealOptions.hidden = !hidden;
}

revealOptions.addEventListener('click', () => {
  setRecallHidden(false);
  optionList.querySelector('.option-input')?.focus();
});

function setupEssays(prompts) {
  const panel = byId('essay-panel');
  panel.hidden = !prompts.length;
  panel.open = false;
  panel.querySelector('summary').textContent = 'Prova discursiva · ' + prompts.length + (prompts.length === 1 ? ' questão' : ' questões');
  byId('essay-fields').replaceChildren(...prompts.map(([name,prompt],i) => {
    const label = makeElement('label','',(i+1) + '. ' + name + ' — ' + prompt);
    const box = document.createElement('textarea');
    box.rows = 10;
    const count = makeElement('small','','0 linhas');
    box.oninput = () => {
      const n = box.value.trimEnd().split('\n').length;
      count.textContent = box.value.trim() ? n + ' linhas' + (n < 20 || n > 30 ? ' · fora do intervalo' : '') : '0 linhas';
    };
    label.append(box,count);
    return label;
  }));
}

function beginRound(questionsInRound, scope, timing = null) {
  const isExam = timing !== null;
  fromMap = Boolean(timing?.map);
  currentExam = timing?.exam ?? null;
  setupEssays(currentExam?.essays ?? []);
  roundStudyOptions = isExam ? {} : {
    schedule: roundSelection.value === 'spaced' || byId('schedule-reviews').checked,
    reasons: byId('track-error-reasons').checked,
    recall: byId('recall-mode').checked,
  };
  examElapsed = null;
  examLimit = timing?.limit ?? null;
  round = questionsInRound;
  answers.clear();
  drafts.clear();
  questionIndex = 0;
  const isReview = isExam ? !fromMap && examOnlyErrors.checked : Boolean(reviewFilter.value || reasonFilter.value || roundSelection.value === 'spaced');
  if (omitAnswered.checked && !isReview) scope.add('Modo Sem Repetição');
  byId('quiz-scope').textContent = [...scope].join(' › ');
  byId('quiz-mode').textContent = isExam ? 'Simulado' : 'Modo estudo';
  byId('quiz-timer').hidden = !isExam;
  byId('quiz-time-label').textContent = examLimit === null ? 'Tempo decorrido' : 'Tempo restante';
  updateExamTimerDisplay(0);
  renderQuestion();
  showView(quizView, questionTitle);
  if (isExam) {
    examStartedAt = performance.now();
    examInterval = window.setInterval(tickExamTimer, 250);
  }
}

function beginStudyRound(size) {
  const scope = new Set([discipline.value || 'Todos os ramos']);
  if (topics.size === 1) scope.add([...topics][0]);
  if (topics.size > 1) scope.add(`${topics.size} temas`);
  const selectedSubtopics = [...subtopics.values()].flatMap((values) => [...values]);
  if (selectedSubtopics.length === 1) scope.add(selectedSubtopics[0]);
  if (selectedSubtopics.length > 1) scope.add(`${selectedSubtopics.length} subtemas`);
  if (questionBoard.value) scope.add(questionBoard.value);
  if (questionKind.value) scope.add(questionKind.selectedOptions[0].textContent);
  if (questionEducation.value) scope.add(`Nível ${questionEducation.selectedOptions[0].textContent}`);
  if (questionImportance.value) scope.add(questionImportance.selectedOptions[0].textContent);
  if (reviewFilter.value) scope.add(reviewFilter.selectedOptions[0].textContent);
  if (reasonFilter.value) scope.add(errorReasons.get(reasonFilter.value));
  if (roundSelection.value === 'spaced') {
    scope.add('Revisões de hoje');
    beginRound(prepareRound(reviewRound(candidates, reviewPool, profileState().answered, size)), scope);
    return;
  }
  if (roundSelection.value === 'performance') {
    scope.add('Revisão por desempenho');
    beginRound(prepareRound(selectReviewQuestions(candidates, size, reviewLevels)), scope);
    return;
  }
  beginRound(createRound(candidates, size), scope);
}

function beginExam() {
  const exam = selectedExam();
  if (!exam || startExam.disabled || !examForm.reportValidity()) return;
  const plan = planSelectedExam(exam, Math.random);
  if (plan.questions.length === 0) {
    updateExam();
    return;
  }
  const scope = new Set([exam.title, exam.notice]);
  if (exam.format) scope.add(exam.format);
  if (examBoard.value) scope.add(examBoard.value);
  scope.add(examOrigin.selectedOptions[0].textContent);
  if (examImportance.value) scope.add(examImportance.selectedOptions[0].textContent);
  if (examOnlyErrors.checked) scope.add('Só erradas');
  if (plan.questions.length < plan.total) scope.add(`${plan.questions.length} de ${plan.total} questões`);
  const limit = examCountdown.checked ? examLimitInput.valueAsNumber * 60_000 : null;
  beginRound(prepareRound(plan.questions), scope, { limit, exam });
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
  byId('question-state').textContent = selectedId ? 'Não confirmada' : 'Sem resposta';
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

document.addEventListener('keydown', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (quizView.hidden || event.defaultPrevented || event.repeat || event.isComposing
    || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')
    || (target && target !== document.body && !quizView.contains(target))
    || target?.closest('textarea, select, input:not([type="radio"]), [contenteditable]')) return;

  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    (event.key === 'ArrowRight' ? forwardButton : prevButton).click();
    return;
  }
  if (optionsField.disabled || optionsField.hidden) return;
  if (event.key === 'Enter' && !confirmAnswer.disabled && !target?.closest('button, a[href], summary')) {
    event.preventDefault();
    confirmAnswer.click();
    return;
  }

  const index = /^[1-5]$/.test(event.key) ? Number(event.key) - 1 : shortcutLetters.indexOf(event.key.toLowerCase());
  if (event.key.length !== 1 || index < 0) return;
  const option = optionList.querySelectorAll('.option-input')[index];
  if (!option) return;
  event.preventDefault();
  if (!option.checked) option.click();
  option.focus({ preventScroll: true });
});

function renderResource(id, value) {
  const container = byId(id);
  byId(`${id}-section`).hidden = !value;
  container.replaceChildren();
  if (!value) return;

  const links = /\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)|(https?:\/\/[^\s<>]+[^\s<>.,;:!?)\]])/gi;
  let cursor = 0;
  for (const match of value.matchAll(links)) {
    container.append(value.slice(cursor, match.index));
    const link = document.createElement('a');
    link.href = match[2] ?? match[3];
    link.textContent = match[1] ?? match[3];
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    container.append(link);
    cursor = match.index + match[0].length;
  }
  container.append(value.slice(cursor));
}

byId('consult-material').addEventListener('click', () => {
  const question = round[questionIndex];
  if (!question) return;
  renderResource('legal-reference', question.legalReference);
  renderResource('pertinent-material', question.pertinentMaterial);
  byId('material-empty').hidden = Boolean(question.legalReference || question.pertinentMaterial);
  byId('material-dialog').showModal();
});

function renderFeedbackExplanations(question, prefix = 'feedback') {
  const element = (suffix) => byId(`${prefix}-${suffix}`);
  const justification = question.justification || '';
  element('justification').hidden = !justification;
  element('justification-text').textContent = compactLineBreaks(justification);

  const explanation = question.teacherExplanation || '';
  element('teacher').hidden = !explanation;
  element('teacher-unavailable').hidden = Boolean(explanation);
  element('teacher-text').textContent = compactLineBreaks(explanation);

  const citesLetters = /\b(?:[Aa]lternativa|[Oo]pção|[Ll]etra)\s+["“‘'(]?[A-Z]\b|^[A-Z](?:[.)]\s|\s+[–—]\s)/m.test(justification);
  const lettersMoved = (Boolean(explanation) || citesLetters)
    && question.options.some(({ letter, originalLetter }) => letter !== originalLetter);
  element('letter-map').hidden = !lettersMoved;
  if (lettersMoved) {
    const originalOrder = [...question.options].sort((a, b) =>
      a.originalLetter.length - b.originalLetter.length || a.originalLetter.localeCompare(b.originalLetter),
    );
    element('letter-pairs').textContent = originalOrder
      .map(({ originalLetter, letter }) => `${originalLetter} → ${letter}`)
      .join(' · ');
  }
}

confirmAnswer.addEventListener('click', async () => {
  if (confirmAnswer.disabled) return;
  const elapsed = examTimeElapsed();
  if (finishExpiredExam(elapsed)) return;
  const question = round[questionIndex];
  const answer = gradeAnswer(question, selectedId);
  if (!answer) return;

  answer.inDoubt = answer.isCorrect && answerInDoubt.checked;
  answers.set(questionIndex, answer);
  if (elapsed !== null && answers.size === round.length && !currentExam?.essays?.length) finishExamTimer(elapsed);
  renderConfirmed(question, answer);
  nextQuestion.textContent = answers.size === round.length ? 'Ver resultado'
    : forwardButton.disabled ? 'Ir à questão pendente' : 'Próxima questão';
  feedback.focus({ preventScroll: true });
  byId('feedback-status').scrollIntoView({ block: 'nearest' });
  if (!testMode.checked) await recordPerformance(question, answer.isCorrect, answer.inDoubt, roundStudyOptions.schedule);
  if (round[questionIndex] === question) nextQuestion.disabled = false;
});

function renderConfirmed(question, answer) {
  optionsField.disabled = true;
  confirmAnswer.disabled = true;
  answerInDoubt.disabled = true;
  byId('question-state').textContent = 'Confirmada';
  roundProgress.value = answers.size;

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

  byId('error-reason-field').hidden = answer.isCorrect || !roundStudyOptions.reasons || testMode.checked;
  if (!byId('error-reason-field').hidden) {
    errorReason.value = profileState().errorReasons.get(question.id) ?? '';
  }
  feedback.dataset.state = answer.isCorrect ? 'correct' : 'wrong';
  byId('feedback-status').textContent = answer.isCorrect ? 'Você acertou!' : 'Você errou.';
  byId('feedback-key').textContent = `Gabarito da rodada — ${answer.correct.letter}`;
  byId('feedback-text').textContent = answer.correct.text;
  renderFeedbackExplanations(question);
  feedback.hidden = false;
}

errorReason.addEventListener('change', () => {
  if (byId('error-reason-field').hidden || testMode.checked) return;
  setErrorReason(round[questionIndex].id, errorReason.value);
});

function renderResultAnswerLinks() {
  resultAnswerLinks.replaceChildren(...round.map((_, index) => {
    const answer = answers.get(index);
    const item = document.createElement('li');
    const symbol = answer ? (answer.isCorrect ? '✓' : '×') : '–';
    const outcome = !answer ? 'em branco' : answer.isCorrect ? (answer.inDoubt ? 'acerto na dúvida' : 'acerto') : 'erro';
    const button = makeElement('button', 'answer-key-button', `${index + 1} ${symbol}`);
    button.type = 'button';
    button.dataset.index = String(index);
    button.dataset.state = !answer ? 'unanswered' : answer.isCorrect ? 'correct' : 'wrong';
    button.setAttribute('aria-label', `Rever questão ${index + 1}, ${outcome}`);
    item.append(button);
    return item;
  }));
}

resultAnswerLinks.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-index]');
  if (!button) return;
  const index = Number(button.dataset.index);
  const question = round[index];
  const answer = answers.get(index);
  const correct = answer?.correct ?? question.options.find(({ id }) => id === question.correctOptionId);
  byId('review-title').textContent = `Questão ${index + 1}`;
  renderQuestionBody(question, 'review');
  byId('review-options').replaceChildren(...question.options.map(({ id, letter, text }) => {
    const item = makeElement('li', 'review-option');
    if (id === correct.id) item.dataset.state = 'correct';
    else if (id === answer?.selected.id) item.dataset.state = 'wrong';
    item.append(makeElement('span', 'option-letter', letter), makeElement('span', 'option-text', text));
    return item;
  }));
  byId('review-feedback').dataset.state = button.dataset.state;
  const outcome = !answer ? 'Em branco' : answer.inDoubt ? 'Acertou na dúvida' : answer.isCorrect ? 'Acertou' : 'Errou';
  const response = answer ? ` · Você marcou ${answer.selected.letter}` : '';
  byId('review-answer-summary').textContent = `${outcome}${response} · Gabarito da rodada — ${correct.letter}`;
  renderFeedbackExplanations(question, 'review');
  reviewDialog.showModal();
});

function showResult() {
  const result = summarize([...answers.values()]);
  const unanswered = round.length - answers.size;
  const expired = unanswered > 0 || (examLimit !== null && examElapsed === examLimit);
  if (fromMap) {
    playAgain.disabled = false;
    byId('replay-status').hidden = true;
  }
  const exam = currentExam;
  setOptionalText(byId('exam-points'),exam?.job
    ? 'Objetiva · ' + result.correct * exam.weight + ' de ' + round.length * exam.weight + ' pontos disponíveis neste treino. ' +
      'Valor do módulo completo no edital — ' + exam.subjects.reduce((n,[,quota]) => n + quota * exam.weight,0) + ' pontos.'
    : '');
  byId('essay-results').hidden = !exam?.essays?.length;
  byId('essay-copy').replaceChildren(...[...byId('essay-fields').querySelectorAll('textarea')].flatMap((box,i) =>
    [makeElement('p','',exam.essays[i].join(' — ')),makeElement('p','',box.value || 'Em branco')]));
  byId('result-title').textContent = expired ? 'Tempo esgotado' : fromMap || activity.value ? 'Simulado concluído' : 'Rodada concluída';
  playAgain.textContent = fromMap ? 'Voltar ao mapa' : activity.value ? 'Gerar outro simulado' : 'Jogar outra rodada';
  byId('result-correct').textContent = integer.format(result.correct);
  byId('result-wrong').textContent = integer.format(result.wrong);
  byId('result-percent').textContent = percent.format(expired ? result.correct / round.length : result.percentage);
  const noun = answers.size === 1 ? 'questão' : 'questões';
  byId('result-total').textContent = expired
    ? `${integer.format(answers.size)} de ${integer.format(round.length)} respondidas. Em branco: ${integer.format(unanswered)}.`
    : `Você respondeu ${integer.format(answers.size)} ${noun}.`;
  byId('result-timer').hidden = examElapsed === null;
  byId('result-time').textContent = examElapsed === null ? '' : formatDuration(examElapsed);
  byId('result-average-label').hidden = answers.size === 0;
  byId('result-average').textContent = examElapsed === null || answers.size === 0
    ? ''
    : formatDuration(examElapsed / answers.size, Math.round);
  renderResultAnswerLinks();
  showView(resultView, byId('result-title'));
}

function rememberSelection() {
  const crossed = [...optionList.children].flatMap((item, index) =>
    item.querySelector('.is-crossed') ? [index] : []);
  drafts.set(questionIndex, { selectedId, crossed, doubt: answerInDoubt.checked, hidden: optionsField.hidden });
}

function navigateQuestion(index) {
  if (index < 0 || index >= round.length || finishExpiredExam(examTimeElapsed())) return;
  rememberSelection();
  questionIndex = index;
  renderQuestion();
  showView(quizView, questionTitle);
}

prevButton.addEventListener('click', () => navigateQuestion(questionIndex - 1));
forwardButton.addEventListener('click', () => navigateQuestion(questionIndex + 1));
nextQuestion.addEventListener('click', () => {
  if (nextQuestion.disabled || finishExpiredExam(examTimeElapsed())) return;
  if (answers.size === round.length) {
    if (currentExam?.essays?.length) {
      if (!window.confirm('Finalizar o turno e entregar as respostas discursivas como estão?')) return;
      const elapsed = examTimeElapsed();
      if (elapsed === null || finishExpiredExam(elapsed)) return;
      finishExamTimer(elapsed);
    }
    return showResult();
  }
  navigateQuestion(forwardButton.disabled
    ? round.findIndex((_, index) => !answers.has(index)) : questionIndex + 1);
});

byId('quiz-back').addEventListener('click', () => {
  rememberSelection();
  const isUntouched = !answers.size && ![...drafts.values()].some(d => d.selectedId || d.doubt || d.crossed.length);
  if ((isUntouched && ![...byId('essay-fields').querySelectorAll('textarea')].some(t=>t.value)) || window.confirm('Encerrar esta rodada e voltar aos filtros?')) {
    showSetup();
  }
});
byId('change-filters').addEventListener('click', showSetup);
playAgain.addEventListener('click', () => {
  if (fromMap) {
    showSetup();
    byId('open-map').click();
  } else if (activity.value) beginExam();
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
      board: question.board ?? (question.id.startsWith('FGV-') ? 'FGV' : 'FAFIPA'),
      kind: question.kind ?? (/^questões inéditas\b/iu.test(question.source?.exam || '') ? 'unpublished' : 'original'),
    }));
    byId('open-map').disabled = !questions.length;
    const disciplines = filterLabels(questions, 'discipline');
    activity.disabled = clearFilters.disabled = questionBoard.disabled = questionKind.disabled = questionEducation.disabled = questionImportance.disabled =
      reviewFilter.disabled = questions.length === 0;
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

// Independent of the current round and its selection filters.
{
  const dialog = byId('study-map');
  const filters = ['branch', 'topic', 'sub'].map(key => byId('map-' + key));
  const level = byId('map-level');
  const status = byId('map-state');
  const order = byId('map-order');
  const attempts = row => row.correct + row.wrong;
  const unseen = row => !attempts(row) && !row.answered;
  const errorRate = row => attempts(row) ? row.wrong / attempts(row) : -1;
  const names = row => row.path.map(label => label || 'Sem classificação');
  const alphabetical = (a,b) => collator.compare(names(a).join(' › '), names(b).join(' › '));
  let levels;
  const job = byId('map-job');
  const board = byId('map-board');
  const size = byId('map-size');
  const start = byId('map-start');
  const selected = new Set();
  let bank, visible, profile, preferred = 10;
  function getPool() {
    return filterByHistory(bank.filter(q => selected.has(leafKey(q))));
  }
  function syncSize() {
    const count = availableCount(getPool());
    size.max = String(count);
    size.disabled = !count;
    size.value = count ? String(Math.min(preferred,count)) : '';
    start.disabled = !count || !quizView.hidden;
    byId('map-count').textContent = selected.size
      ? integer.format(selected.size) + (selected.size === 1 ? ' subtema · ' : ' subtemas · ') + integer.format(count) + (count === 1 ? ' disponível' : ' disponíveis')
      : 'Marque os assuntos para revisar';
    byId('map-none').disabled = !selected.size;
    byId('map-all').disabled = !visible.length;
    byId('map-help').textContent = !quizView.hidden ? 'Termine a rodada atual para iniciar outra.' :
      'O simulado alterna subtemas com maior taxa de erro e subtemas sem respostas. A seleção permanece ao filtrar. Mudar de cargo ou banca limpa a seleção.' +
      (omitAnswered.checked ? ' Sem Repetição ativo. Questões já respondidas ficam de fora.' : '');
  }
  size.addEventListener('input', () => {
    if (size.validity.valid) preferred = size.valueAsNumber;
  });
  byId('map-all').onclick = () => {
    for (const row of visible) for (const key of row.keys) selected.add(key);
    render();
  };
  byId('map-none').onclick = () => { selected.clear(); render(); };
  job.onchange = () => {
    selected.clear();
    for (const field of [...filters,level,status,order]) field.selectedIndex = 0;
    loadMap();
  };
  byId('map-extra').onchange = board.onchange = job.onchange;
  start.onclick = () => {
    if (!size.reportValidity() || !quizView.hidden) return;
    const pool = getPool();
    const list = prioritize(pool,levels,size.valueAsNumber);
    if (!list.length) return syncSize();
    const scope = new Set(['Mapa de estudos',positions[job.value] || 'Todos os cargos', ...(board.value ? [board.value] : []),selected.size + (selected.size === 1 ? ' subtema' : ' subtemas')]);
    dialog.close();
    beginRound(prepareRound(list),scope,{map:true});
  };


  function render() {
    const depth = Number(level.value);
    const groups = [...levels[depth].values()].filter(row =>
      filters.every((field,i) => !field.value || field.value === JSON.stringify(row.path.slice(0,i+1))));
    const matches = [() => true, r => r.wrong > 0, unseen, r => !unseen(r)][status.value];
    const rows = groups.filter(matches);
    visible = rows;
    syncSize();
    const byError = (a,b) => errorRate(b) - errorRate(a) || b.wrong - a.wrong;
    const sort = [byError, (a,b) => Number(unseen(b)) - Number(unseen(a)) || byError(a,b),
      (a,b) => b.answered - a.answered || attempts(b) - attempts(a), alphabetical][order.value];
    rows.sort((a,b) => sort(a,b) || alphabetical(a,b));
    byId('map-summary').textContent = rows.length
      ? integer.format(rows.length) + (rows.length === 1 ? ' assunto' : ' assuntos') + ' · ' +
        integer.format(rows.filter(unseen).length) + ' sem respostas'
      : 'Nenhum assunto para estes filtros.';
    const body = byId('map-rows');
    const headers = body.closest('table').tHead.rows[0].cells;
    const fragment = document.createDocumentFragment();
    for (const row of rows) {
      const tr = document.createElement('tr');
      tr.className = unseen(row) ? 'unseen' : row.wrong ? 'has-errors' : '';
      const title = document.createElement('th');
      title.scope = 'row';
      const path = names(row);
      const wrap = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      const n = row.keys.filter(key => selected.has(key)).length;
      check.checked = n === row.keys.length;
      check.indeterminate = n > 0 && !check.checked;
      check.onchange = () => {
        for (const key of row.keys) check.checked ? selected.add(key) : selected.delete(key);
        syncSize();
      };
      const caption = makeElement('span','',path.pop());
      wrap.append(check,caption);
      title.append(wrap);
      if (unseen(row)) path.push('Sem respostas');
      else if (!attempts(row)) path.push('Sem taxas registradas');
      if (path.length) {
        const detail = document.createElement('small');
        detail.textContent = path.join(' › ');
        caption.append(detail);
      }
      tr.append(title);
      const total = attempts(row);
      for (const value of [integer.format(row.answered), integer.format(total),
        total ? percent.format(accuracy(row)) : '—', total ? percent.format(errorRate(row)) : '—']) {
        const cell = tr.insertCell();
        cell.dataset.label = headers[cell.cellIndex].textContent;
        cell.textContent = value;
      }
      fragment.append(tr);
    }
    body.replaceChildren(fragment);
  }

  function refresh(changed = -1) {
    let prefix = [];
    filters.forEach((field,i) => {
      if (i > changed) {
        const options = [...levels[i].values()].filter(row => prefix.every((v,j) => row.path[j] === v))
          .sort(alphabetical).map(row => new Option(names(row).slice(prefix.length).join(' › '), JSON.stringify(row.path)));
        const previous = field.value;
        field.replaceChildren(new Option('Todos', ''), ...options);
        if (changed === -1 && options.some(option => option.value === previous)) field.value = previous;
      }
      if (field.value) prefix = JSON.parse(field.value);
    });
    for (const option of level.options) option.disabled = option.index < prefix.length - 1;
    if (changed >= 0 || level.selectedOptions[0].disabled) level.value = String(Math.min(prefix.length,2));
    render();
  }

  function loadMap() {
    const state = profileState();
    if (profile !== state.active.id) selected.clear();
    profile = state.active.id;
    byId('map-extra-field').hidden = job.value === 'pgm' || Boolean(board.value);
    const includeExtra = !board.value && job.value !== 'pgm' && byId('map-extra').checked;
    const source = includeExtra ? questions.concat(supplement) : questions;
    bank = source.filter(q => (!board.value || q.board === board.value) && inProgram(q,job.value,exams.pgm));
    const keys = new Set(bank.map(leafKey));
    // Historical scores are recorded by path, with no per-attempt ID.
    levels = reviewGroups(bank, {...state,scores:new Map([...scoresForBoard(state, board.value)].filter(([k]) => keys.has(k)))});
    for (const [key,leaf] of levels[2]) {
      leaf.path.forEach((_,i) => {
        const row = levels[i].get(JSON.stringify(leaf.path.slice(0,i+1)));
        (row.keys ??= []).push(key);
      });
    }
    byId('map-profile').textContent = 'Perfil de ' + state.active.name + ' · ' +
      (job.value ? 'Assuntos do edital com questões disponíveis' : 'Todo o histórico') + (board.value ? ' · ' + board.value : '');
    refresh();
  }
  byId('open-map').addEventListener('click', () => {
    loadMap();
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  onProfileProgressChange(() => { if (dialog.open) loadMap(); });
  filters.forEach((field,i) => field.addEventListener('change', () => refresh(i)));
  for (const field of [level, status, order]) field.addEventListener('change', render);
  byId('map-clear').addEventListener('click', () => {
    board.selectedIndex = 0;
    selected.clear();
    for (const field of [...filters,level,status,order]) field.selectedIndex = 0;
    loadMap();
  });
}
