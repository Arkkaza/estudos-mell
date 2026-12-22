import {questionKey, shuffled} from './game.js?v=10';

export const leafKey = ({discipline,topic = '',subtopic = ''}) => JSON.stringify([discipline,topic,subtopic]);

// Alternate high-error subjects and untouched subjects. Within each queue,
// take one item per subtopic before repeating it. Deduplicate across queues.
export function prioritize(pool, levels, count, random = Math.random) {
  const buckets = new Map();
  for (const q of shuffled(pool,random)) {
    const key = leafKey(q);
    if (!buckets.has(key)) buckets.set(key,{...levels[2].get(key), items:[]});
    buckets.get(key).items.push(q);
  }
  const all = [...buckets.values()];
  const rate = g => g.wrong / (g.correct + g.wrong);
  const errors = all.filter(g => g.wrong).sort((a,b) => rate(b)-rate(a) || b.wrong-a.wrong);
  const fresh = all.filter(g => !g.wrong && !g.correct && !g.answered);
  const rest = all.filter(g => !g.wrong && (g.correct || g.answered));
  const used = new Set(), result = [];
  function take(queue) {
    while (queue.length) {
      const group = queue.shift();
      while (group.items.length) {
        const q = group.items.pop();
        const key = questionKey(q);
        if (used.has(key)) continue;
        used.add(key);
        result.push(q);
        if (group.items.length) queue.push(group);
        return;
      }
    }
  }
  while (result.length < count && (errors.length || fresh.length || rest.length)) {
    if (!errors.length && !fresh.length) take(rest);
    else {
      take(errors);
      if (result.length < count) take(fresh);
    }
  }
  return result;
}
