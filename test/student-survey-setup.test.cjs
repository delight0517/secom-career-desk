'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeElement(tag = 'div') {
  const listeners = new Map();
  const children = [];
  let _innerHTML = '';
  const el = {
    tagName: tag.toUpperCase(),
    id: '',
    className: '',
    hidden: false,
    value: '',
    checked: false,
    textContent: '',
    dataset: {},
    style: {},
    children,
    setAttribute() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      for (const fn of listeners.get('click') || []) fn({ target: el });
    },
    append(...nodes) { children.push(...nodes); },
    appendChild(node) { children.push(node); return node; },
    prepend(node) { children.unshift(node); },
    insertBefore(node) { children.unshift(node); return node; },
    remove() {},
    closest() { return null; },
    querySelector(sel) {
      return el._subMap?.get(sel) || null;
    },
    querySelectorAll(sel) {
      const one = el._subMap?.get(sel);
      return one ? [one] : [];
    },
    get innerHTML() { return _innerHTML; },
    set innerHTML(val) {
      _innerHTML = String(val || '');
      el._subMap = new Map();
      if (_innerHTML.includes('id="secomSurveyYes"')) {
        const yesBtn = makeElement('button');
        yesBtn.dataset = { svRole: '대학생' };
        el._subMap.set('#secomSurveyYes', yesBtn);
        el._subMap.set('[data-sv-role]', yesBtn);
      }
      if (_innerHTML.includes('id="secomSurveyChatInput"')) {
        const chatInp = makeElement('input');
        chatInp.value = '석사 대학원생이고 학회 CFP, 연구실 세미나만 화·금 체크해줘';
        el._subMap.set('#secomSurveyChatInput', chatInp);
      }
      if (_innerHTML.includes('id="secomSurveyChatGo"')) el._subMap.set('#secomSurveyChatGo', makeElement('button'));
      if (_innerHTML.includes('id="secomSurveyOk"')) el._subMap.set('#secomSurveyOk', makeElement('button'));
      if (_innerHTML.includes('id="secomSurveySchool"')) {
        const inp = makeElement('input');
        inp.value = '홍익대학교';
        el._subMap.set('#secomSurveySchool', inp);
      }
      if (_innerHTML.includes('id="secomSurveyRefine"')) {
        const refInp = makeElement('input');
        refInp.value = '';
        el._subMap.set('#secomSurveyRefine', refInp);
      }
      if (_innerHTML.includes('data-sv-no')) el._subMap.set('[data-sv-no]', makeElement('button'));
      if (_innerHTML.includes('data-sv-close')) el._subMap.set('[data-sv-close]', makeElement('button'));
      if (_innerHTML.includes('data-sv-later')) el._subMap.set('[data-sv-later]', makeElement('button'));
      if (_innerHTML.includes('data-sv-hide')) el._subMap.set('[data-sv-hide]', makeElement('button'));
      if (_innerHTML.includes('data-sv-view-schedule')) el._subMap.set('[data-sv-view-schedule]', makeElement('button'));
    }
  };
  return el;
}

test('student survey proposes setup and runs background sync + completion notification on OK', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'school-investigator-ui.js'), 'utf8');
  const storage = new Map();
  const elementsById = new Map();
  const head = makeElement('head');
  const body = makeElement('body');
  const wb = makeElement('section');
  wb.id = 'secomWorkbench';
  const nav = makeElement('nav');
  nav.className = 'workbenchNav';
  wb._subMap = new Map([['.workbenchNav', nav]]);
  elementsById.set('secomWorkbench', wb);
  elementsById.set('agentActivityLog', makeElement('ol'));

  const calls = {
    savedProfile: null,
    read3f: [],
    scans: [],
    notifications: [],
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Promise,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    CustomEvent: class CustomEvent { constructor(t, d) { this.type = t; this.detail = d?.detail; } },
    setTimeout: (fn) => { fn(); return 1; },
    setInterval: () => 1,
    addEventListener() {},
    dispatchEvent() {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    document: {
      readyState: 'complete',
      head,
      body,
      createElement: (tag) => makeElement(tag),
      getElementById: (id) => {
        if (elementsById.has(id)) return elementsById.get(id);
        return body.children.find((c) => c.id === id) || null;
      },
      addEventListener() {},
    },
    window: null,
    secomDesktop: {
      getScholarshipProfile: async () => ({ profile: {} }),
      saveScholarshipProfile: async (p) => { calls.savedProfile = p; return { ok: true }; },
      read3FUrl: async (url) => {
        calls.read3f.push(url);
        return { ok: true, url, title: '홍익대학교 공지사항', text: '중간 과제 안내 2026-12-10' };
      },
      runSecomScholarshipScan: async (mode) => {
        calls.scans.push(mode);
        return { ok: true, report: { summary: '학교 스케줄 1건 동기화' } };
      },
      saveClassSchedule: async () => ({ ok: true }),
      notifyUser: async (payload) => { calls.notifications.push(payload); return { ok: true }; },
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(src, sandbox);

  const card = sandbox.document.getElementById('secomStudentSurveyCard');
  assert.ok(card, 'survey card should be mounted');
  assert.equal(card.hidden, false);
  assert.match(card.innerHTML, /나에게 맞게 세콤 셋업하기/);

  // Step 1: User enters conversational setup (e.g., graduate student requesting CFP & lab seminar on Tue/Fri)
  card.querySelector('#secomSurveyChatGo').click();
  assert.match(card.innerHTML, /대학원생 맞춤 자동 동기화 셋업/);
  assert.match(card.innerHTML, /학회·논문/);
  assert.ok(card.querySelector('#secomSurveyOk'));

  // Step 2: User clicks OK -> runs background sync and notifies upon completion
  card.querySelector('#secomSurveyOk').click();
  assert.match(card.innerHTML, /백그라운드 셋업 중/);

  // Wait for background promise microtasks to settle
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  assert.equal(calls.savedProfile?.university, '홍익대학교');
  assert.deepEqual([...(calls.savedProfile?.weeklySchoolCheckDays || [])], ['Tue', 'Fri']);
  assert.equal(calls.read3f.length, 1);
  assert.deepEqual(calls.scans, ['school_schedule']);
  assert.equal(calls.notifications.length, 1);
  assert.match(calls.notifications[0].title, /셋업 완료/);
  assert.match(card.innerHTML, /학교 일정·과제 셋업 완료/);

  // Step 3: Conversational guide & setup directly in Secom chat without external AI
  const guideReply = await sandbox.secomHandleAutomationChat('어떻게 쓰는지 기능 알려줘');
  assert.equal(guideReply?.handledBy, 'secom-guide');
  assert.match(guideReply?.text || '', /사용법과 주요 기능/);

  const customChatReply = await sandbox.secomHandleAutomationChat('나는 석사 대학원생이고 학회 CFP, 연구실 세미나만 화·금 체크해줘');
  assert.equal(customChatReply?.handledBy, 'secom-custom-setup');
  assert.match(customChatReply?.text || '', /대학원생/);
  assert.match(customChatReply?.text || '', /학회·논문/);
});
