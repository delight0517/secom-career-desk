// Interview → story → promo drafts. No AI calls: every sentence is the person's own answer.
// Nothing here sends or posts. Drafts enter the approval queue only after the person
// agreed to the current answers; changing an answer withdraws that agreement.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const config = require('./assets/story-interview.json');

const clean = (value, max) => String(value ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const stamp = (person) => crypto.createHash('sha256').update(JSON.stringify([person.name, config.questions.map((q) => person.answers[q.id] || '')]), 'utf8').digest('hex');

function load(file) {
  if (!fs.existsSync(file)) return [];
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data?.people)) throw new Error('story file is broken');
  return data.people;
}

function save(file, people) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ people }, null, 2), 'utf8');
  fs.renameSync(`${file}.tmp`, file);
  return people;
}

// Adds a person, or replaces the answers of the one with the same id.
function answer(people, { id, name, answers } = {}) {
  const found = people.find((p) => p.id === id);
  const person = {
    ...found,
    id: found ? found.id : crypto.randomUUID(),
    name: clean(name, 40),
    answers: Object.fromEntries(config.questions.map((q) => [q.id, clean(answers?.[q.id], q.max)])),
    updatedAt: new Date().toISOString(),
  };
  if (!person.name) throw new Error('이름(또는 부를 이름)을 적어 주세요.');
  if (person.answers.link && !/^https:\/\/\S+$/.test(person.answers.link)) throw new Error('링크는 https:// 로 시작하는 주소만 넣을 수 있어요.');
  return found ? people.map((p) => (p === found ? person : p)) : [...people, person];
}

const missing = (person) => config.questions.filter((q) => q.required && !person.answers[q.id]).map((q) => q.label);

// The person's own yes to these exact words, with how it was received.
function agree(people, id, how) {
  return people.map((p) => {
    if (p.id !== id) return p;
    if (missing(p).length) throw new Error(`먼저 답해 주세요: ${missing(p).join(', ')}`);
    if (!clean(how, 200)) throw new Error('본인 동의를 어떻게 받았는지 적어 주세요.');
    return { ...p, consent: { hash: stamp(p), how: clean(how, 200), at: new Date().toISOString() } };
  });
}

const agreed = (person) => person.consent?.hash === stamp(person);
const remove = (people, id) => people.filter((p) => p.id !== id);

const story = (person) => config.questions.filter((q) => q.block && person.answers[q.id]).map((q) => ({ label: q.label, text: person.answers[q.id] }));

function promoText(person, channel) {
  const rule = config.channels[channel];
  const a = person.answers;
  const piece = {
    title: a.title,
    why: a.why && `"${a.why}"\n- ${person.name}`,
    how: a.how && `"${a.how}"`,
    result: a.result,
    who: a.who && `이런 분께: ${a.who}`,
    link: a.link,
  };
  let parts = rule.parts.filter((key) => piece[key]);
  const join = () => parts.map((key) => piece[key]).join('\n\n');
  // Over the limit: leave out whole optional parts first, then shorten the quote.
  for (const key of ['who', 'how', 'result']) if (join().length > rule.limit) parts = parts.filter((p) => p !== key);
  const over = join().length - rule.limit;
  if (over > 0 && piece.why) piece.why = `"${a.why.slice(0, Math.max(0, a.why.length - over - 1))}…"\n- ${person.name}`;
  return join();
}

const promos = (person) => Object.entries(config.channels).map(([channel, rule]) => ({ channel, label: rule.label, text: promoText(person, channel) }));

// Rows for promo-queue-core. Only agreed stories produce any.
const drafts = (people) => people.filter(agreed).flatMap((p) => promos(p).map(({ channel, text }) => ({ id: `story:${p.id}:${channel}`, kind: 'post', app: p.answers.what, channel, text })));

// Queue rows whose story was changed, withdrawn or deleted must not stay approved.
function prune(items, current) {
  const texts = new Map(current.map((d) => [d.id, d.text]));
  return items.filter((item) => !item.id.startsWith('story:') || item.state === '올림' || texts.get(item.id) === item.text);
}

// One entry in the public dev diary's log.json shape.
function diaryEntry(person, date = new Date().toISOString().slice(0, 10)) {
  if (!agreed(person)) throw new Error('본인 동의를 먼저 기록해 주세요.');
  return { date, app: person.answers.what, anchor: `story-${person.id.slice(0, 8)}`, title: person.answers.title, blocks: story(person), source: `${person.name} 인터뷰` };
}

// Bridge with For AI / Moasis on the same PC (the ~/.moasis folder).
// Out: agreed stories only. A story that is changed, withdrawn or deleted drops out, so agents must cancel its task.
function outbox(people) {
  return {
    items: people.filter(agreed).map((p) => ({
      taskId: `secom-story-${p.id.slice(0, 8)}-${p.consent.hash.slice(0, 8)}`,
      title: p.answers.title,
      agreedAt: p.consent.at,
      publish: '게시 전 글마다 사용자 확인 필요',
      diary: diaryEntry(p, p.consent.at.slice(0, 10)),
      promos: promos(p),
    })),
  };
}

function writeOutbox(file, people) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(outbox(people), null, 2), 'utf8');
  fs.renameSync(`${file}.tmp`, file);
}

// In: interview answers collected elsewhere. Added once per sourceId, never overwrites, never carries consent.
function importInbox(people, file) {
  let rows;
  try {
    if (!fs.existsSync(file) || fs.statSync(file).size > 1024 * 1024) return people;
    rows = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).items.slice(0, 100);
  } catch {
    return people;
  }
  return rows.reduce((list, row) => {
    const sourceId = clean(row?.sourceId, 120);
    if (!sourceId || list.some((p) => p.sourceId === sourceId)) return list;
    try {
      const next = answer(list, { name: row.name, answers: row.answers });
      next[next.length - 1].sourceId = sourceId;
      return next;
    } catch {
      return list;
    }
  }, people);
}

function view(people) {
  return {
    questions: config.questions,
    people: people.map((p) => ({ ...p, agreed: agreed(p), missing: missing(p), story: story(p), promos: missing(p).length ? [] : promos(p) })),
  };
}

module.exports = { load, save, outbox, writeOutbox, importInbox, answer, agree, remove, drafts, prune, diaryEntry, promoText, view };
