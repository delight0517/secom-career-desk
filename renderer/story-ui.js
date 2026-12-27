(() => {
  const actions = document.querySelector('.head .actions');
  if (!actions || !window.secomDesktop?.getStories) return;
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  };
  const button = (label, run) => { const b = el('button', '', label); b.onclick = run; return b; };
  const style = el('style', '', '.storyBox{width:min(760px,92vw);max-height:86vh;border:1px solid #dce5f0;border-radius:14px;padding:18px;color:#26364a}.storyBox input,.storyBox select,.storyBox textarea{margin:4px 0 10px;width:100%}.storyBox pre{white-space:pre-wrap;font:inherit;border-top:1px solid #dce5f0;padding-top:10px}');
  document.head.append(style);
  const dialog = el('dialog', 'storyBox');
  const status = el('div', 'appCatalogMeta');
  const picker = el('select');
  const form = el('div');
  const output = el('div');
  let view = { questions: [], people: [] };
  let current = '';
  const run = async (task, done) => {
    try { view = await task(); render(); status.textContent = done || ''; } catch (error) { status.textContent = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
  };
  const render = () => {
    const person = view.people.find((p) => p.id === current);
    picker.replaceChildren(new Option('새 인터뷰', ''), ...view.people.map((p) => new Option(`${p.name} · ${p.answers.title || '제목 없음'}`, p.id, false, p.id === current)));
    const name = el('input', 'field');
    name.value = person?.name || '';
    const fields = Object.fromEntries(view.questions.map((q) => {
      const field = el(q.max > 100 ? 'textarea' : 'input', 'field');
      field.maxLength = q.max;
      field.value = person?.answers[q.id] || '';
      return [q.id, field];
    }));
    const save = button('답 저장', () => run(async () => {
      const next = await window.secomDesktop.answerStory({ id: current, name: name.value, answers: Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.value])) });
      current = next.savedId;
      return next;
    }, '저장했어요.'));
    form.replaceChildren(el('label', '', '누구의 이야기인가요?'), name, ...view.questions.flatMap((q) => [el('label', '', q.required ? `${q.ask} *` : q.ask), fields[q.id]]), save);
    output.replaceChildren();
    if (!person) return;
    if (person.missing.length) { output.append(el('div', 'appCatalogMeta', `남은 질문: ${person.missing.join(', ')}`)); }
    else {
      output.append(el('h3', '', '이야기 초안 (답한 말 그대로)'), el('pre', '', person.story.map((b) => `${b.label}\n${b.text}`).join('\n\n')));
      output.append(el('h3', '', '홍보 글 초안'), ...person.promos.map((p) => el('pre', '', `[${p.label}]\n${p.text}`)));
      if (person.agreed) {
        output.append(
          el('div', 'appCatalogMeta', `동의 기록: ${person.consent.how}. 홍보 대기열에 '승인 대기'로 들어갔어요.`),
          button('개발 일지 형식 복사', () => run(() => window.secomDesktop.copyStoryDiary(person.id), '복사했어요. 일지에 붙여 넣으면 됩니다.')),
        );
      } else {
        const how = el('input', 'field');
        how.placeholder = '예: 본인이 직접 입력하고 확인함';
        output.append(el('label', '', '위 글을 본인이 읽고 소개에 써도 된다고 했나요? 어떻게 받았는지 적어 주세요.'), how,
          button('동의 기록하고 대기열에 넣기', () => run(() => window.secomDesktop.agreeStory(person.id, how.value), '홍보 대기열에 넣었어요.')));
      }
    }
    output.append(button('이 인터뷰 삭제', () => { if (window.confirm(`${person.name}의 인터뷰를 삭제할까요?`)) run(() => window.secomDesktop.removeStory(person.id).then((next) => { current = ''; return next; })); }));
  };
  picker.onchange = () => { current = picker.value; status.textContent = ''; render(); };
  dialog.append(
    el('h2', '', '이야기 인터뷰'),
    el('div', 'appCatalogMeta', '답한 말만으로 이야기와 홍보 글을 만들어요. 자동으로 올리지 않고, 동의한 글도 대기열에서 한 번 더 승인해야 해요.'),
    status, picker, form, output, button('닫기', () => dialog.close()),
  );
  document.body.append(dialog);
  actions.prepend(button('🎙 이야기', () => { dialog.showModal(); run(() => window.secomDesktop.getStories()); }));
})();
