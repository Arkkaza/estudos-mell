import { questionKey, shuffled } from './game.js?v=10';

function paths({ discipline, topic = '', subtopic = '' }) {
  return [[discipline], [discipline, topic], [discipline, topic, subtopic]];
}

export function reviewGroups(questions, { scores, answered }) {
  const levels = [new Map(), new Map(), new Map()];
  for (const question of questions) {
    paths(question).forEach((path, depth) => {
      const key = JSON.stringify(path);
      if (!levels[depth].has(key)) {
        levels[depth].set(key, { path, answered: 0, correct: 0, wrong: 0 });
      }
      if (answered.has(question.id)) levels[depth].get(key).answered += 1;
    });
  }

  for (const [key, score] of scores) {
    const path = JSON.parse(key);
    path.forEach((_, depth) => {
      const group = levels[depth]?.get(JSON.stringify(path.slice(0, depth + 1)));
      if (!group) return;
      group.correct += score.correct;
      group.wrong += score.wrong;
    });
  }
  return levels;
}

export function accuracy(group) {
  return group.correct / (group.correct + group.wrong);
}

export function reviewSuggestions(levels) {
  return levels.map((level) => {
    const groups = [...level.values()].filter(({ path }) => path.at(-1));
    return groups.filter(({ wrong }) => wrong > 0)
      .sort((a, b) => b.wrong - a.wrong || accuracy(a) - accuracy(b))[0]
      ?? groups.find(({ answered, correct }) => !answered && !correct);
  });
}

export function selectReviewQuestions(questions, size, levels, random = Math.random) {
  const ranked = shuffled(questions, random).map((question) => {
    const [discipline, topic, subtopic] = paths(question)
      .map((path, depth) => levels[depth].get(JSON.stringify(path)));
    const measured = [subtopic, topic, discipline].find(({ correct, wrong }) => correct + wrong > 0);
    return {
      question,
      rate: measured ? accuracy(measured) : 1,
      unseen: !subtopic.answered && !subtopic.correct && !subtopic.wrong,
    };
  }).sort((a, b) => a.rate - b.rate || Number(b.unseen) - Number(a.unseen));

  const seen = new Set();
  const selected = [];
  for (const { question } of ranked) {
    const key = questionKey(question);
    if (seen.has(key)) continue;
    seen.add(key);
    selected.push(question);
    if (selected.length === size) break;
  }
  return shuffled(selected, random);
}
