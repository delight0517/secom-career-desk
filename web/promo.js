// 세콤 홍보 화면. 서버가 없고 아무것도 대신 올리지 않습니다.
'use strict';
const KEY = 'secom-promo-v1';
const $ = (id) => document.getElementById(id);
const say = (text) => { $('msg').textContent = text; };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
let readable = true;
let state = { items: [], custom: [] };
try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
catch { readable = false; say('저장된 기록을 읽지 못했어요. 덮어쓰지 않을게요.'); }
const save = () => {
  if (!readable) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { say('저장하지 못했어요. 비공개 모드인지 확인해 주세요.'); }
};
const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const set = (id, patch) => { state.items = state.items.map((i) => (i.id === id ? { ...i, ...patch } : i)); save(); render(); };

// 공유 창이 없는 브라우저에서는 복사합니다.
async function share(item, text) {
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); say('복사했어요. 올릴 곳에 붙여넣어 주세요.'); }
    set(item.id, { text, shared: true });
  } catch (error) { if (error.name !== 'AbortError') say('공유하지 못했어요. 글을 길게 눌러 복사해 주세요.'); }
}

const patchText = (id, text) => {
  const item = state.items.find((i) => i.id === id);
  if (!item || item.text === text) return;
  // 승인은 그 글 그대로에만 유효합니다. 고치면 다시 대기입니다.
  set(id, { text, state: '대기', shared: false });
};

function card(item) {
  const box = el('textarea', { rows: 5, value: item.text });
  box.addEventListener('change', () => patchText(item.id, box.value));
  const drop = el('button', { textContent: '버리기', onclick: () => set(item.id, { state: '버림' }) });
  if (item.state === '대기') {
    const pick = el('input', { type: 'checkbox', value: item.id, style: 'width:auto' });
    return el('div', { className: 'card' }, el('label', {}, pick, ` ${item.name}`), box, el('div', { className: 'btns' }, drop));
  }
  const share1 = el('button', { className: 'pri', textContent: '이 글 공유하기', onclick: () => share(item, item.text) });
  const threads = el('a', { className: 'btn', textContent: '스레드에 쓰기', target: '_blank', rel: 'noopener', href: `https://www.threads.net/intent/post?text=${encodeURIComponent(item.text)}` });
  threads.addEventListener('click', () => setTimeout(() => set(item.id, { shared: true })));
  const buttons = el('div', { className: 'btns' }, threads);
  if (item.shared) buttons.append(el('button', { textContent: '올렸어요', onclick: () => set(item.id, { state: '올림', postedDay: today() }) }));
  buttons.append(drop);
  return el('div', { className: 'card' }, el('b', { textContent: item.name }), box, share1, buttons);
}

function render() {
  const of = (name) => state.items.filter((i) => i.state === name).reverse();
  const fill = (id, rows, empty) => $(id).replaceChildren(...(rows.length ? rows : [el('p', { className: 'sub', textContent: empty })]));
  fill('list', of('대기').map(card), '기다리는 초안이 없어요.');
  fill('ready', of('승인').map(card), '아직 없어요.');
  fill('done', of('올림').map((i) => el('p', { className: 'sub', textContent: `${i.postedDay} · ${i.name}` })), '아직 없어요.');
  $('approve').hidden = !of('대기').length;
}

$('approve').onclick = () => {
  const ids = [...document.querySelectorAll('#list input:checked')].map((i) => i.value);
  if (!ids.length) return say('승인할 글에 표시해 주세요.');
  state.items = state.items.map((i) => (ids.includes(i.id) ? { ...i, state: '승인' } : i));
  save(); render(); say(`${ids.length}개를 승인했어요.`);
};
$('devlog').onclick = async () => {
  try {
    const response = await fetch(SecomPromo.commitsUrl('delight0517/secom-career-desk'));
    if (!response.ok) throw new Error(String(response.status));
    const commits = await response.json();
    const result = SecomPromo.addDevlog(state, today(), commits.map((c) => c.commit.message));
    state = result.state; save(); render();
    say(result.added ? '개발 일지 초안을 만들었어요. 읽고 다듬어 주세요.' : '새로 쓸 변경이 없어요.');
  } catch { say('GitHub에서 변경 내역을 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.'); }
};
$('more').onclick = () => { state = SecomPromo.addDaily(state, today(), { force: true }).state; save(); render(); };
$('add').onsubmit = (event) => {
  event.preventDefault();
  const target = { id: `my-${Date.now()}`, name: $('name').value.trim(), url: $('url').value.trim(), lines: [$('line').value.trim()] };
  state.custom = state.custom.concat(target);
  state = SecomPromo.addDaily(state, today(), { force: true, targetId: target.id }).state;
  save(); render(); event.target.reset(); say('대상을 추가하고 초안을 만들었어요.');
};
state = SecomPromo.addDaily(state, today()).state;
save(); render();
