(() => {
  const main = document.querySelector('.layout main');
  if (!main || !window.SecomAlba) return;
  const GOAL_KEY = 'secom-alba-goal-v1';
  const clampGoal = value => Math.min(30, Math.max(1, Math.round(Number(value)) || 5));
  const esc = value => String(value || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  main.insertAdjacentHTML('afterbegin', `<section class="albaBoard" aria-label="알바 진행판">
    <div class="albaHead"><h2>알바 진행판</h2><label>이번 주 지원 목표 <input id="albaGoal" type="number" min="1" max="30"></label><button type="button" id="albaAdd">＋ 알바 공고</button></div>
    <div id="albaFunnel" class="albaFunnel"></div>
    <ul id="albaActions" class="albaActions"></ul>
  </section>`);
  const style = document.createElement('style');
  style.textContent = '.albaBoard{padding:12px;border-bottom:1px solid #dce5f0}.albaHead{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.albaHead h2{margin:0;font-size:16px;margin-right:auto}.albaHead input{width:64px}.albaFunnel{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.albaFunnel div{background:#f5f8fc;border:1px solid #dce5f0;border-radius:9px;padding:8px;text-align:center}.albaFunnel b{display:block;font-size:20px}.albaFunnel small{color:#64748b}.albaActions{list-style:none;margin:0;padding:0;display:grid;gap:6px}.albaActions button{width:100%;text-align:left}.albaActions .albaNote{color:#64748b;font-size:13px}';
  document.head.append(style);
  const goalInput = document.getElementById('albaGoal');
  goalInput.value = clampGoal(localStorage.getItem(GOAL_KEY) || 5);
  const render = () => {
    const data = window.SecomAlba.summarize(window.secomTrackerItems(), { goal: clampGoal(goalInput.value) });
    const steps = [['지원', data.funnel.applied], ['면접', data.funnel.interview], ['합격', data.funnel.offer], ['첫 출근', data.funnel.started]];
    document.getElementById('albaFunnel').innerHTML = steps.map(([name, n]) => `<div><b>${n}</b><small>${name}</small></div>`).join('');
    const rows = data.actions.slice(0, 5).map(a => `<li><button type="button" data-alba-open="${esc(a.id)}"><strong>${esc(a.text)}</strong><br>${esc(a.label)}</button></li>`);
    if (data.actions.length > 5) rows.push(`<li class="albaNote">그 밖에 ${data.actions.length - 5}건</li>`);
    if (!data.total) rows.push('<li class="albaNote">분야를 ‘알바’로 저장한 공고가 여기에 모여요.</li>');
    else rows.push(`<li class="albaNote">${data.remaining ? `이번 주 지원 ${data.week}/${data.goal}건, ${data.remaining}건 남았어요.` : `이번 주 목표 ${data.goal}건을 채웠어요.`}</li>`);
    document.getElementById('albaActions').innerHTML = rows.join('');
  };
  goalInput.onchange = () => { goalInput.value = clampGoal(goalInput.value); localStorage.setItem(GOAL_KEY, goalInput.value); render(); };
  document.getElementById('albaAdd').onclick = () => window.secomOpenTrackerForm({ genre: '알바', status: '관심', workspaceId: 'ws-part-time' });
  document.getElementById('albaActions').onclick = event => {
    const button = event.target.closest('[data-alba-open]');
    if (button) window.secomOpenTrackerForm(window.secomTrackerItems().find(item => item.id === button.dataset.albaOpen));
  };
  window.addEventListener('secom-tracker-rendered', render);
  render();
})();
