import { errorReasons, nextReview, readErrorReasons, readReviewSchedule } from './study-tools.js?v=1';

const backupFormat = 'fafipa-juridico.perfil';
const questionLists = ['answered', 'errors', 'doubts', 'reviewMarks', 'readequationMarks'];
const registryKey = 'fafipa-juridico.perfis.v1';
const activeKey = 'fafipa-juridico.perfil-ativo.v1';
const legacyKey = 'fafipa-juridico.desempenho.v1';
const progressKey = (id) => `${registryKey}.progresso.${id}`;
const defaultProfile = { id: 'principal', name: 'Principal' };
const updates = new EventTarget();
const sessionProgress = new Map();
const unsavedProgress = new Set();
let registrySaved = true;

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readProfiles() {
  const saved = read(registryKey);
  if (!Array.isArray(saved)) return [defaultProfile];
  const others = saved.filter((profile) => profile && typeof profile.id === 'string' &&
    profile.id !== defaultProfile.id && typeof profile.name === 'string' && profile.name.trim());
  return [defaultProfile, ...others];
}

function readScores(entries) {
  const scores = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!Array.isArray(entry)) continue;
    const [scope, stats] = entry;
    const path = typeof scope === 'string' ? [scope, '', ''] : scope;
    if (!Array.isArray(path) || path.length !== 3 || !path.every((label) => typeof label === 'string')) continue;
    if (!stats || ![stats.correct, stats.wrong].every((count) => Number.isSafeInteger(count) && count >= 0)
      || stats.correct + stats.wrong === 0) continue;
    const { correct, wrong, uncertain } = stats;
    const marked = Number.isSafeInteger(uncertain) && uncertain >= 0 && uncertain <= correct ? uncertain : 0;
    scores.set(JSON.stringify(path), { correct, wrong, uncertain: marked });
  }
  return scores;
}

// Older profiles contain a single score history. FGV and supplemental
// exercises now have their own recorded totals, while the overall history
// continues to support the existing performance screen and backup format.
function readBoardScores(saved) {
  return new Map(['FGV', 'Lex'].map(board => [board, readScores(saved?.[board])]));
}

export function scoresForBoard(state, board) {
  if (!board) return state.scores;
  if (board === 'FGV') return state.boardScores.get('FGV');
  const scores = new Map();
  for (const [key, total] of state.scores) {
    const residual = {...total};
    for (const map of state.boardScores.values()) {
      const entry = map.get(key);
      if (!entry) continue;
      for (const field of ['correct', 'wrong', 'uncertain']) residual[field] = Math.max(0, residual[field] - entry[field]);
    }
    if (residual.correct + residual.wrong) scores.set(key, residual);
  }
  return scores;
}

function readQuestionIds(values) {
  return new Set(Array.isArray(values) ? values.filter((key) => typeof key === 'string') : []);
}

function readProgress(id) {
  if (unsavedProgress.has(id)) return sessionProgress.get(id);
  const saved = read(progressKey(id));
  const scores = saved?.scores ?? (id === defaultProfile.id ? read(legacyKey) : []);
  return {
    scores: readScores(scores),
    boardScores: readBoardScores(saved?.boardScores),
    reviewSchedule: readReviewSchedule(saved?.reviewSchedule),
    errorReasons: readErrorReasons(saved?.errorReasons),
    answered: readQuestionIds(saved?.answered),
    errors: readQuestionIds(saved?.errors),
    doubts: readQuestionIds(saved?.doubts),
    reviewMarks: readQuestionIds(saved?.reviewMarks),
    readequationMarks: readQuestionIds(saved?.readequationMarks),
  };
}

let profiles = readProfiles();
let activeId = read(activeKey);
if (!profiles.some(({ id }) => id === activeId)) activeId = defaultProfile.id;
let progress = readProgress(activeId);

function notify() {
  updates.dispatchEvent(new Event('change'));
}

function withStorageLock(key, operation) {
  return navigator.locks ? navigator.locks.request(key, operation) : operation();
}

export function onProfileProgressChange(listener) {
  updates.addEventListener('change', listener);
}

export function profileState() {
  return {
    profiles,
    active: profiles.find(({ id }) => id === activeId),
    ...progress,
    savedLocally: registrySaved && !unsavedProgress.has(activeId),
  };
}

export function selectProfile(id) {
  if (!profiles.some((profile) => profile.id === id) || id === activeId) return;
  activeId = id;
  progress = readProgress(id);
  write(activeKey, activeId);
  notify();
}

export async function createProfile(name) {
  return withStorageLock(registryKey, () => {
    if (registrySaved) profiles = readProfiles();
    const label = name.trim();
    if (!label || profiles.some((profile) => profile.name.toLocaleLowerCase('pt-BR') === label.toLocaleLowerCase('pt-BR'))) {
      return false;
    }
    const id = crypto.randomUUID();
    profiles.push({ id, name: label });
    registrySaved = write(registryKey, profiles);
    selectProfile(id);
    return true;
  });
}

function serializeProgress(progress) {
  return {
    ...(progress.reviewSchedule.size ? { reviewSchedule: [...progress.reviewSchedule] } : {}),
    ...(progress.errorReasons.size ? { errorReasons: [...progress.errorReasons] } : {}),
    scores: [...progress.scores].map(([path, stats]) => [JSON.parse(path), stats]),
    boardScores: Object.fromEntries([...progress.boardScores].map(([board, scores]) =>
      [board, [...scores].map(([path, stats]) => [JSON.parse(path), stats])])),
    ...Object.fromEntries(questionLists.map((key) => [key, [...progress[key]]])),
  };
}

export function exportProfile() {
  const { name } = profiles.find(({ id }) => id === activeId);
  return { format: backupFormat, version: 1, name, progress: serializeProgress(readProgress(activeId)) };
}

function validateBackup(backup) {
  if (backup?.format !== backupFormat || backup.version !== 1 ||
      typeof backup.name !== 'string' || !backup.name.trim() || backup.name.length > 48) {
    throw new Error('Selecione um arquivo de perfil exportado pelo simulado em um formato compatível.');
  }

  const saved = backup.progress;
  if (!Array.isArray(saved?.scores) || questionLists.some((key) =>
    !Array.isArray(saved[key]) || saved[key].some((id) => typeof id !== 'string'))) {
    throw new Error('O arquivo de perfil está incompleto ou foi alterado.');
  }

  const scores = readScores(saved.scores);
  if (scores.size !== saved.scores.length || saved.scores.some(([path, { correct, wrong, uncertain }]) =>
    !Array.isArray(path) || !Number.isSafeInteger(correct + wrong) ||
    !Number.isSafeInteger(uncertain) || uncertain < 0 || uncertain > correct)) {
    throw new Error('O arquivo contém dados de desempenho inválidos.');
  }

  const boardScores = readBoardScores(saved.boardScores);
  if (saved.boardScores !== undefined && (!saved.boardScores || typeof saved.boardScores !== 'object' ||
      Object.keys(saved.boardScores).some(board => !boardScores.has(board)) ||
      [...boardScores].some(([board, entries]) => {
        const raw = saved.boardScores[board];
        return raw !== undefined && (!Array.isArray(raw) || raw.length !== entries.size);
      }))) {
    throw new Error('O arquivo contém dados por banca inválidos.');
  }
  for (const [key, totals] of scores) {
    for (const field of ['correct','wrong','uncertain']) {
      const sum = [...boardScores.values()].reduce((n, map) => n + (map.get(key)?.[field] ?? 0), 0);
      if (sum > totals[field]) throw new Error('O arquivo contém totais por banca inconsistentes.');
    }
  }
  if ([...boardScores.values()].some(map => [...map.keys()].some(key => !scores.has(key)))) {
    throw new Error('O arquivo contém temas de desempenho inválidos.');
  }

  const reviewSchedule = readReviewSchedule(saved.reviewSchedule);
  const reasons = readErrorReasons(saved.errorReasons);
  if ([['reviewSchedule', reviewSchedule], ['errorReasons', reasons]].some(([key, map]) =>
    saved[key] !== undefined && (!Array.isArray(saved[key]) || saved[key].length !== map.size))) {
    throw new Error('O arquivo contém dados de revisão inválidos.');
  }

  return serializeProgress({
    scores,
    boardScores,
    reviewSchedule,
    errorReasons: reasons,
    ...Object.fromEntries(questionLists.map((key) => [key, readQuestionIds(saved[key])])),
  });
}

export async function importProfile(backup, canActivate) {
  const saved = validateBackup(backup);
  return withStorageLock(registryKey, () => {
    if (!canActivate()) throw new Error('Encerre a rodada para importar um perfil.');
    const current = registrySaved ? readProfiles() : profiles;
    const names = new Set(current.map(({ name }) => name.toLocaleLowerCase('pt-BR')));
    const base = backup.name.trim();
    let name = base;
    for (let number = 2; names.has(name.toLocaleLowerCase('pt-BR')); number += 1) {
      const suffix = ` (${number})`;
      name = base.slice(0, 48 - suffix.length).trimEnd() + suffix;
    }

    const id = crypto.randomUUID();
    const updated = [...current, { id, name }];
    const key = progressKey(id);
    const storageError = 'O navegador não conseguiu salvar o perfil importado.';
    if (!write(key, saved)) throw new Error(storageError);
    if (!write(registryKey, updated)) {
      localStorage.removeItem(key);
      throw new Error(storageError);
    }
    profiles = updated;
    registrySaved = true;
    selectProfile(id);
    return name;
  });
}

function updateProgress(change) {
  const id = activeId;
  return withStorageLock(progressKey(id), () => {
    const updated = readProgress(id);
    change(updated);
    const stored = write(progressKey(id), serializeProgress(updated));
    if (stored) {
      unsavedProgress.delete(id);
      sessionProgress.delete(id);
    } else {
      unsavedProgress.add(id);
      sessionProgress.set(id, updated);
    }
    if (activeId === id) {
      progress = updated;
      notify();
    }
  });
}

export function recordPerformance({ id, discipline, topic = '', subtopic = '', reviewAnchor, board }, isCorrect, inDoubt = false, schedule = false) {
  return updateProgress(({ scores, boardScores, answered, errors, doubts, reviewSchedule }) => {
    if (schedule) {
      const anchor = reviewAnchor ?? id;
      reviewSchedule.set(anchor, nextReview(reviewSchedule.get(anchor), isCorrect && !inDoubt));
      // A variante tem seu próprio histórico, mas a revisão continua vinculada à questão de origem.
      if (reviewAnchor && !isCorrect) reviewSchedule.set(id, nextReview(reviewSchedule.get(id), false));
    }
    const key = JSON.stringify([discipline, topic, subtopic]);
    const stats = scores.get(key) ?? { correct: 0, wrong: 0, uncertain: 0 };
    stats[isCorrect ? 'correct' : 'wrong'] += 1;
    if (isCorrect && inDoubt) {
      stats.uncertain += 1;
      doubts.add(id);
    } else {
      doubts.delete(id);
    }
    if (isCorrect) errors.delete(id);
    else errors.add(id);
    scores.set(key, stats);
    const separate = boardScores.get(board ?? (id.startsWith('LEX-') ? 'Lex' : 'FAFIPA'));
    if (separate) {
      const entry = separate.get(key) ?? { correct: 0, wrong: 0, uncertain: 0 };
      entry[isCorrect ? 'correct' : 'wrong'] += 1;
      if (isCorrect && inDoubt) entry.uncertain += 1;
      separate.set(key, entry);
    }
    answered.add(id);
  });
}

export function setErrorReason(id, reason) {
  return updateProgress((progress) => {
    if (errorReasons.has(reason)) progress.errorReasons.set(id, reason);
    else progress.errorReasons.delete(id);
  });
}

export function setReviewMark(id, marked) {
  return updateProgress(({ reviewMarks, reviewSchedule }) => {
    if (marked) {
      reviewMarks.add(id);
      const scheduled = reviewSchedule.get(id);
      if (scheduled) reviewSchedule.set(id, { ...scheduled, due: Date.now() });
    }
    else reviewMarks.delete(id);
  });
}

export function toggleReadequationMark(id) {
  return updateProgress(({ readequationMarks }) => {
    if (!readequationMarks.delete(id)) readequationMarks.add(id);
  });
}

export function reactivateQuestions(ids) {
  return updateProgress(({ answered }) => {
    for (const id of ids) answered.delete(id);
  });
}

export function resetProfileProgress({ score, answered, review }) {
  return updateProgress((progress) => {
    if (score) {
      progress.scores.clear();
      for (const entries of progress.boardScores.values()) entries.clear();
    }
    if (answered) progress.answered.clear();
    if (review) {
      progress.errors.clear();
      progress.doubts.clear();
      progress.reviewMarks.clear();
      progress.reviewSchedule.clear();
      progress.errorReasons.clear();
    }
  });
}

window.addEventListener('storage', (event) => {
  if (event.key === registryKey || event.key === null) {
    if (registrySaved) profiles = readProfiles();
    if (!profiles.some(({ id }) => id === activeId)) activeId = defaultProfile.id;
  } else if (event.key !== progressKey(activeId) && event.key !== legacyKey) {
    return;
  }
  progress = readProgress(activeId);
  notify();
});
