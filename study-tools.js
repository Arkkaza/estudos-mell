import { questionKey, shuffled } from './game.js?v=10';

export const errorReasons = new Map([
  ['prazo', 'Prazo ou termo inicial'],
  ['competencia', 'Competência ou legitimidade'],
  ['excecao', 'Exceção, condição ou vedação'],
  ['comando', 'Leitura do comando'],
  ['regra', 'Confusão entre regras ou conceitos'],
  ['conteudo', 'Conteúdo ainda não dominado'],
  ['outro', 'Outro motivo'],
]);

const intervals = [1, 3, 7, 14, 30];
const day = 86_400_000;

export function nextReview(previous, confident, now = Date.now()) {
  const step = confident ? Math.min((previous?.step ?? -1) + 1, intervals.length - 1) : 0;
  return { step, due: now + intervals[step] * day };
}

export function readReviewSchedule(entries) {
  return new Map((Array.isArray(entries) ? entries : []).filter((entry) =>
    Array.isArray(entry) && typeof entry[0] === 'string' &&
    Number.isSafeInteger(entry[1]?.due) && entry[1].due >= 0 && entry[1].due <= 8.64e15 &&
    Number.isInteger(entry[1].step) && entry[1].step >= 0 && entry[1].step < intervals.length,
  ));
}

export function readErrorReasons(entries) {
  return new Map((Array.isArray(entries) ? entries : []).filter((entry) =>
    Array.isArray(entry) && typeof entry[0] === 'string' && errorReasons.has(entry[1]),
  ));
}

const path = (q) => JSON.stringify([q.discipline, q.topic, q.subtopic]);

export function dueReviews(pool, state, now = Date.now()) {
  return pool.filter(({ id }) => {
    const scheduled = state.reviewSchedule.get(id);
    return scheduled ? scheduled.due <= now
      : state.reviewMarks.has(id) || state.errors.has(id) || state.doubts.has(id);
  }).sort((a, b) =>
    (state.reviewSchedule.get(a.id)?.due ?? 0) - (state.reviewSchedule.get(b.id)?.due ?? 0));
}

export function reviewRound(due, pool, answered, size) {
  const used = new Set(due.map(questionKey));
  const unseen = new Map();
  for (const question of shuffled(pool)) {
    if (!question.subtopic || answered.has(question.id) || used.has(questionKey(question))) continue;
    const key = path(question);
    if (!unseen.has(key)) unseen.set(key, []);
    unseen.get(key).push(question);
  }
  const selected = new Set();
  const round = [];
  for (const question of due) {
    const key = questionKey(question);
    if (selected.has(key)) continue;
    selected.add(key);
    const variants = unseen.get(path(question));
    let variant = variants?.pop();
    while (variant && used.has(questionKey(variant))) variant = variants.pop();
    if (variant) used.add(questionKey(variant));
    round.push(variant ? { ...variant, reviewAnchor: question.id } : question);
    if (round.length === size) break;
  }
  return round;
}

export function coverageTree(pool, answered) {
  const root = { total: 0, done: 0, children: new Map() };
  for (const question of pool) {
    let node = root;
    for (const label of [null, question.discipline || 'Sem matéria', question.topic || 'Sem tema', question.subtopic || 'Sem subtema']) {
      if (label !== null) {
        if (!node.children.has(label)) node.children.set(label, { total: 0, done: 0, children: new Map() });
        node = node.children.get(label);
      }
      node.total += 1;
      node.done += Number(answered.has(question.id));
    }
  }
  return root;
}
