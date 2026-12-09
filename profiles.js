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
    if (stats && [stats.correct, stats.wrong].every((count) => Number.isSafeInteger(count) && count >= 0)
      && stats.correct + stats.wrong > 0) scores.set(JSON.stringify(path), stats);
  }
  return scores;
}

function readProgress(id) {
  if (unsavedProgress.has(id)) return sessionProgress.get(id);
  const saved = read(progressKey(id));
  const scores = saved?.scores ?? (id === defaultProfile.id ? read(legacyKey) : []);
  const answered = Array.isArray(saved?.answered) ? saved.answered.filter((key) => typeof key === 'string') : [];
  return { scores: readScores(scores), answered: new Set(answered) };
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
    scores: progress.scores,
    answered: progress.answered,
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

function updateProgress(change) {
  const id = activeId;
  return withStorageLock(progressKey(id), () => {
    const updated = readProgress(id);
    change(updated);
    const stored = write(progressKey(id), {
      scores: [...updated.scores].map(([path, stats]) => [JSON.parse(path), stats]),
      answered: [...updated.answered],
    });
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

export function recordPerformance({ id, discipline, topic = '', subtopic = '' }, isCorrect) {
  return updateProgress(({ scores, answered }) => {
    const key = JSON.stringify([discipline, topic, subtopic]);
    const stats = scores.get(key) ?? { correct: 0, wrong: 0 };
    stats[isCorrect ? 'correct' : 'wrong'] += 1;
    scores.set(key, stats);
    answered.add(id);
  });
}

export function resetProfileProgress({ score, answered }) {
  return updateProgress((progress) => {
    if (score) progress.scores.clear();
    if (answered) progress.answered.clear();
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
