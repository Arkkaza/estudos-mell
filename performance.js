import { filterLabels, filterQuestions } from './game.js';
import { createProfile, exportProfile, importProfile, onProfileProgressChange, profileState, resetProfileProgress, selectProfile } from './profiles.js?v=11';

const byId = (id) => document.getElementById(id);
const dialog = byId('performance-dialog');
const meter = byId('accuracy-meter');
const rows = byId('performance-rows');
const selects = ['discipline', 'topic', 'subtopic'].map((key) => byId(`performance-${key}`));
const [discipline, topic, subtopic] = selects;
const integerFormat = new Intl.NumberFormat('pt-BR');
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

const profileSelects = [byId('setup-profile'), byId('performance-profile')];
const createProfileButtons = [byId('create-profile-from-setup'), byId('create-profile-from-performance')];
const profileDialog = byId('profile-create-dialog');
const profileForm = byId('new-profile-form');
const profileName = byId('new-profile-name');
const submitProfile = profileForm.querySelector('button[type=submit]');
const importButton = byId('import-profile');
const importFile = byId('profile-backup-file');
const transferStatus = byId('profile-transfer-status');
const profileLock = byId('profile-lock');
const resetPrompt = byId('reset-score-options');
const confirmReset = byId('confirm-reset-score');
const resetActions = [
  {
    button: byId('reset-score'),
    score: true,
    message: (name) => `Zerar acertos e erros de “${name}”? As questões respondidas e as listas de revisão serão mantidas.`,
  },
  {
    button: byId('reset-answered'),
    answered: true,
    message: (name) => `Limpar a lista de questões respondidas de “${name}”? Elas voltarão a aparecer no filtro, e o placar será mantido.`,
  },
  {
    button: byId('reset-all-progress'),
    score: true,
    answered: true,
    review: true,
    message: (name) => `Zerar o placar e limpar as questões respondidas e as listas de revisão de “${name}”?`,
  },
];
let pendingReset = null;
let previousProfileId = '';
let roundActive = false;
let importingProfile = false;

export function setProfileControlsLocked(locked) {
  roundActive = locked;
  for (const control of [...profileSelects, ...createProfileButtons]) control.disabled = roundActive;
  importButton.disabled = roundActive || importingProfile;
  profileLock.hidden = !roundActive;
}

function rate(count, total) {
  return total ? count / total : 0;
}

function summarize(records) {
  return records.reduce((total, stats) => ({
    correct: total.correct + stats.correct,
    wrong: total.wrong + stats.wrong,
    uncertain: total.uncertain + stats.uncertain,
  }), { correct: 0, wrong: 0, uncertain: 0 });
}

function groupStats(records, key, missing) {
  const grouped = new Map();
  for (const record of records) {
    const label = record[key] || missing;
    const total = grouped.get(label) ?? { correct: 0, wrong: 0 };
    total.correct += record.correct;
    total.wrong += record.wrong;
    grouped.set(label, total);
  }
  return [...grouped].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'));
}

function fillFilter(select, labels, placeholder) {
  const selected = select.value;
  select.replaceChildren(new Option(placeholder, ''), ...labels.map((label) => new Option(label, label)));
  select.value = labels.includes(selected) ? selected : '';
  select.disabled = labels.length === 0;
}

function renderRadar(branches) {
  byId('performance-radar-section').hidden = branches.length === 0;
  const legend = byId('performance-radar-legend');
  legend.replaceChildren(...branches.map(([name, stats]) => {
    const item = document.createElement('li');
    const value = percentFormat.format(rate(stats.correct, stats.correct + stats.wrong));
    item.textContent = `${name} · ${value}`;
    return item;
  }));
  const canvas = byId('performance-radar');
  const context = canvas.getContext('2d');
  if (!context) return;
  const center = canvas.width / 2;
  const radius = center - 54;
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!branches.length) return;

  context.lineWidth = 2;
  context.strokeStyle = '#d4dfd6';
  for (const scale of [.25, .5, .75, 1]) {
    context.beginPath();
    context.arc(center, center, radius * scale, 0, Math.PI * 2);
    context.stroke();
  }
  const points = branches.map(([, stats], index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / branches.length;
    const point = (fraction) => [
      center + Math.cos(angle) * radius * fraction,
      center + Math.sin(angle) * radius * fraction,
    ];
    context.beginPath();
    context.moveTo(center, center);
    context.lineTo(...point(1));
    context.stroke();
    context.fillStyle = '#224b3b';
    context.font = 'bold 19px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(index + 1), ...point(1.17));
    return point(rate(stats.correct, stats.correct + stats.wrong));
  });
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  if (points.length > 2) {
    context.closePath();
    context.fillStyle = '#3a805541';
    context.fill();
  }
  context.strokeStyle = '#246047';
  context.lineWidth = 4;
  context.stroke();
  context.fillStyle = '#246047';
  for (const point of points) {
    context.beginPath();
    context.arc(...point, 5, 0, Math.PI * 2);
    context.fill();
  }
}

function renderTable(grouped) {
  rows.replaceChildren();
  for (const [name, stats] of grouped) {
    const row = rows.insertRow();
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = name;
    row.append(label);
    row.insertCell().textContent = integerFormat.format(stats.correct);
    row.insertCell().textContent = integerFormat.format(stats.wrong);
    row.insertCell().textContent = percentFormat.format(rate(stats.correct, stats.correct + stats.wrong));
  }
}

function renderPerformance() {
  const { active, profiles, scores, answered, errors, doubts, reviewMarks, savedLocally } = profileState();
  if (active.id !== previousProfileId) {
    for (const select of selects) select.value = '';
    resetPrompt.hidden = true;
    pendingReset = null;
    previousProfileId = active.id;
  }
  for (const select of profileSelects) {
    select.replaceChildren(...profiles.map(({ id, name }) => new Option(name, id)));
    select.value = active.id;
  }
  for (const action of resetActions) {
    action.button.disabled = !(action.score && scores.size || action.answered && answered.size
      || action.review && (errors.size || doubts.size || reviewMarks.size));
  }

  const records = [...scores].map(([key, stats]) => {
    const [discipline, topic, subtopic] = JSON.parse(key);
    return { discipline, topic, subtopic, ...stats };
  });
  const all = summarize(records);
  const total = all.correct + all.wrong;
  const accuracy = rate(all.correct, total);
  const percent = percentFormat.format(accuracy);
  byId('accuracy-value').textContent = percent;
  meter.style.setProperty('--accuracy', `${accuracy * 100}%`);
  meter.setAttribute('aria-valuenow', String(accuracy * 100));
  meter.setAttribute('aria-valuetext', total ? `${percent} de acerto` : 'Sem respostas confirmadas');

  fillFilter(discipline, filterLabels(records, 'discipline'), 'Todos os ramos');
  const inDiscipline = filterQuestions(records, { discipline: discipline.value });
  fillFilter(topic, discipline.value ? filterLabels(inDiscipline, 'topic') : [], 'Todos os temas');
  const inTopic = filterQuestions(inDiscipline, { topic: topic.value });
  fillFilter(subtopic, topic.value ? filterLabels(inTopic, 'subtopic') : [], 'Todos os subtemas');
  const scoped = filterQuestions(inTopic, { subtopic: subtopic.value });
  const { correct, wrong, uncertain } = summarize(scoped);
  const scopeTotal = correct + wrong;

  byId('performance-correct').textContent = integerFormat.format(correct);
  byId('performance-wrong').textContent = integerFormat.format(wrong);
  byId('performance-rate').textContent = percentFormat.format(rate(correct, scopeTotal));
  byId('performance-error-rate').textContent = percentFormat.format(rate(wrong, scopeTotal));
  byId('performance-count').textContent = scopeTotal
    ? `${integerFormat.format(scopeTotal)} ${scopeTotal === 1 ? 'resposta confirmada' : 'respostas confirmadas'}`
    : 'Nenhuma resposta confirmada.';
  byId('performance-storage').hidden = savedLocally;
  const uncertainSummary = byId('performance-uncertain');
  uncertainSummary.hidden = uncertain === 0;
  uncertainSummary.textContent = uncertain === 1
    ? '1 acerto na dúvida. O radar exclui esse acerto.'
    : `${integerFormat.format(uncertain)} acertos na dúvida. O radar exclui esses acertos.`;

  const dimension = topic.value ? 'subtopic' : discipline.value ? 'topic' : 'discipline';
  const [title, label, missing] = {
    discipline: ['Por ramo do Direito', 'Ramo', 'Sem ramo registrado'],
    topic: ['Por tema', 'Tema', 'Tema não registrado'],
    subtopic: ['Por subtema', 'Subtema', 'Subtema não registrado'],
  }[dimension];
  byId('performance-disciplines').hidden = !scopeTotal || Boolean(subtopic.value);
  byId('performance-disciplines-title').textContent = title;
  byId('performance-group-label').textContent = label;
  renderTable(groupStats(scoped, dimension, missing));
  const radarRecords = records
    .map((record) => ({ ...record, correct: record.correct - record.uncertain }))
    .filter(({ correct, wrong }) => correct + wrong > 0);
  renderRadar(groupStats(radarRecords, 'discipline', 'Sem ramo registrado'));
}

for (const [index, select] of selects.entries()) {
  select.addEventListener('change', () => {
    for (const child of selects.slice(index + 1)) child.value = '';
    renderPerformance();
  });
}

byId('export-profile').addEventListener('click', () => {
  const backup = exportProfile();
  const file = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  const filename = backup.name.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '');
  link.download = `fafipa-perfil-${filename || 'backup'}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

importButton.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const [file] = importFile.files;
  importFile.value = '';
  if (!file || roundActive || importingProfile) return;
  importingProfile = true;
  importButton.disabled = true;
  transferStatus.textContent = '';
  try {
    const backup = JSON.parse(await file.text());
    const name = await importProfile(backup, () => !roundActive);
    transferStatus.textContent = `Perfil “${name}” importado e selecionado.`;
  } catch (error) {
    transferStatus.textContent = error instanceof SyntaxError
      ? 'O arquivo selecionado não contém um perfil JSON válido.'
      : error.message;
  } finally {
    importingProfile = false;
    importButton.disabled = roundActive;
  }
});

for (const select of profileSelects) {
  select.addEventListener('change', () => selectProfile(select.value));
}
for (const button of createProfileButtons) {
  button.addEventListener('click', () => {
    profileForm.reset();
    profileName.setCustomValidity('');
    profileDialog.showModal();
  });
}
byId('cancel-create-profile').addEventListener('click', () => profileDialog.close());
profileName.addEventListener('input', () => profileName.setCustomValidity(''));
profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (roundActive) return;
  submitProfile.disabled = true;
  try {
    if (await createProfile(profileName.value)) {
      profileDialog.close();
      const activeSelect = dialog.open ? byId('performance-profile') : byId('setup-profile');
      activeSelect.focus();
    } else {
      profileName.setCustomValidity(profileName.value.trim() ? 'Já existe um perfil com esse nome.' : 'Digite um nome para o perfil.');
      profileName.reportValidity();
    }
  } finally {
    submitProfile.disabled = false;
  }
});

for (const action of resetActions) {
  action.button.addEventListener('click', () => {
    pendingReset = action;
    byId('reset-progress-message').textContent = action.message(profileState().active.name);
    resetPrompt.hidden = false;
    byId('cancel-reset-score').focus();
  });
}
byId('cancel-reset-score').addEventListener('click', () => {
  const action = pendingReset;
  pendingReset = null;
  resetPrompt.hidden = true;
  action?.button.focus();
});
confirmReset.addEventListener('click', async () => {
  const action = pendingReset;
  if (!action) return;
  confirmReset.disabled = true;
  try {
    await resetProfileProgress(action);
    if (pendingReset !== action) return;
    pendingReset = null;
    resetPrompt.hidden = true;
    byId('performance-count').focus();
  } finally {
    confirmReset.disabled = false;
  }
});

byId('open-performance').addEventListener('click', () => dialog.showModal());
dialog.addEventListener('close', () => {
  resetPrompt.hidden = true;
  pendingReset = null;
});
onProfileProgressChange(renderPerformance);
renderPerformance();
