(() => {
  'use strict';

  const contract = Object.freeze({
    id: 'secom.creator-coach',
    version: '1.0.0',
    apiVersion: 1,
    stateSchemaVersion: 1,
  });
  const memoryKey = 'secom-creator-coach-profile-v1';
  const promptPrefix = '[SECOM_CREATOR_COACH_TEAM:v1]';

  function create(options = {}) {
    if (options.apiVersion !== undefined && options.apiVersion !== contract.apiVersion) {
      throw new Error(`Unsupported ${contract.id} host API: ${options.apiVersion}`);
    }
    const root = document.createElement('section');
    root.id = 'creatorCoachView';
    root.className = 'creatorCoachView';
    root.hidden = true;
    root.innerHTML = `<div class="creatorHero"><div><span class="creatorEyebrow">SECOM CREATOR COACH</span><h2>유튜브, 내 속도로 키워가기</h2><p>먼저 당신의 이유와 현실적인 시간을 듣고, 함께 다음 한 걸음을 정해요.</p></div><span class="creatorIcon" aria-hidden="true">▶</span></div>
      <div class="creatorGrid"><section class="creatorPanel"><h3>지금 시작할 수 있는 것</h3><p>목표를 고르면 저장된 프로필을 포함한 상담 초안이 채팅창에 들어갑니다. 보내기 전 내용을 확인하고 바꿀 수 있어요.</p><div class="creatorGoals"><button type="button" data-creator-goal="유튜브를 시작하고 싶은 이유와 내가 꾸준히 이야기할 수 있는 주제를 찾고 싶어. 내 생각을 먼저 묻고 내가 검토해 채팅에 포함한 경험만 활용해줘. 한 번에 질문은 두 개 이하로 해줘.">나만의 주제 찾기</button><button type="button" data-creator-goal="내 시간과 현재 상황을 먼저 물어보고, 부담 없는 유튜브 4주 시작 계획을 함께 만들어줘. 주당 가능한 시간과 촬영 환경을 확인하고, 확인되지 않은 구독자·수익 목표는 정하지 마.">4주 시작 계획</button><button type="button" data-creator-goal="내 관심 분야와 경험을 먼저 확인하고 이번 주에 시험해볼 영상 아이디어 5개를 같이 생각해줘. 각 아이디어는 시청자, 제목 초안, 첫 15초 훅, 내가 확인할 사실을 구분해줘.">영상 아이디어 상담</button><button type="button" data-creator-goal="내가 붙여 넣을 영상 대본이나 아이디어를 유튜브 크리에이터 관점에서 검토해줘. 잘 되는 점, 시청자가 이탈할 수 있는 지점, 한 가지 구체적인 개선안을 근거와 함께 알려줘.">대본·아이디어 피드백</button></div></section>
      <section class="creatorPanel creatorPromise"><h3>함께 키우는 코칭 팀</h3><p>하나의 AI가 전략 코치(방향·시청자), 스토리 코치(영상 구성), 실험 코치(작은 측정·회고)의 세 관점으로 답해요.</p><ul><li>확인된 자료와 내 관찰을 구분해요.</li><li>큰 계획보다 이번 주에 해볼 작은 실험부터 정해요.</li><li>조회수·성장률을 보장하거나 만들어내지 않아요.</li><li>공개 게시, 계정 연결, 영상 업로드는 직접 확인을 거쳐요.</li></ul><label for="creatorTopic">내가 다루고 싶은 주제</label><textarea id="creatorTopic" data-creator-field="주제" rows="2" placeholder="예: 만드는 과정과 배운 점"></textarea><label for="creatorAudience">떠올리는 시청자</label><textarea id="creatorAudience" data-creator-field="시청자" rows="2" placeholder="아직 모르면 비워두세요"></textarea><label for="creatorWeeklyTime">일주일에 가능한 시간</label><input id="creatorWeeklyTime" data-creator-field="가능 시간" placeholder="예: 주 2시간"><label for="creatorCurrentGoal">현재 목표</label><textarea id="creatorCurrentGoal" data-creator-field="목표" rows="2" placeholder="예: 한 달간 영상 2개 실험"></textarea><label for="creatorExperiment">이번 주 실험</label><textarea id="creatorExperiment" data-creator-field="이번 주 실험" rows="2" placeholder="작게 해볼 행동 하나"></textarea><label for="creatorReview">결과와 다음 회고</label><textarea id="creatorReview" data-creator-field="결과·회고" rows="3" placeholder="무슨 일이 있었고 다음엔 무엇을 바꿔볼까요?"></textarea><label for="creatorNotes">추가 메모</label><textarea id="creatorNotes" data-creator-field="메모" rows="3" placeholder="상담에 기억해둘 내용을 적으세요"></textarea><div class="creatorPrivacyHint">이 프로필은 이 기기의 Secom 브라우저 저장소에 저장되며 별도 암호화되지 않습니다. AI에는 상담 버튼은 이 프로필이 들어간 초안만 채팅창에 넣어요. AI에는 내용을 직접 검토하고 보내기를 누를 때만 전달됩니다. 비밀번호나 인증 정보는 적지 마세요.</div><button type="button" class="creatorAttachButton" id="creatorAttachContext">프로필을 상담 초안에 붙이기</button><div class="creatorSaveStatus" id="creatorSaveStatus" role="status">저장 위치: 이 기기의 Secom 프로필</div></section></div>`;

    const style = document.createElement('style');
    style.dataset.secomModule = contract.id;
    style.textContent = `.creatorCoachView{padding:22px;overflow:auto;background:linear-gradient(145deg,#f6f9ff,#fff 48%,#f4fbf8)}.creatorHero{display:flex;justify-content:space-between;align-items:center;gap:18px;padding:25px;border-radius:18px;background:linear-gradient(120deg,#17304b,#245e68);color:#fff}.creatorEyebrow{font-size:10px;letter-spacing:.16em;color:#a9d8d0;font-weight:700}.creatorHero h2{margin:7px 0;font-size:24px}.creatorHero p{margin:0;color:#d7e7ef}.creatorIcon{display:grid;place-items:center;width:64px;height:64px;border-radius:20px;background:#ffffff20;color:#bdeee0;font-size:25px}.creatorGrid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(260px,.85fr);gap:14px;margin-top:14px}.creatorPanel{padding:18px;border:1px solid #dce5f0;border-radius:14px;background:#fff}.creatorPanel h3{margin:0 0 8px;font-size:15px}.creatorPanel p,.creatorPromise li{color:#586b7d;font-size:12px;line-height:1.6}.creatorGoals{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:14px}.creatorGoals button{min-height:58px;text-align:left;background:#f4f8fd;border-color:#d6e2ef;color:#27425f;font-weight:600}.creatorPromise ul{padding-left:18px}.creatorPromise label{display:block;margin:10px 0 5px;font-size:12px;font-weight:600}.creatorPromise textarea,.creatorPromise input{width:100%;resize:vertical}.creatorPrivacyHint{margin:10px 0;color:#795c20;font-size:11px;line-height:1.5}.creatorAttachButton{width:100%;background:#eaf3ff;border-color:#b9cee8;color:#234d7c;font-weight:650}.creatorSaveStatus{margin-top:5px;color:#64748b;font-size:11px}@media(max-width:760px){.creatorCoachView{padding:12px}.creatorGrid{grid-template-columns:1fr}.creatorHero{padding:18px}.creatorHero h2{font-size:20px}}@media(max-width:480px){.creatorGoals{grid-template-columns:1fr}}`;
    const fields = [...root.querySelectorAll('[data-creator-field]')];
    const status = root.querySelector('#creatorSaveStatus');
    let controller = null;
    let initialized = false;
    const read = () => Object.fromEntries(fields.map((field) => [field.dataset.creatorField, String(field.value || '').slice(0, 4000)]));
    const restore = (snapshot) => {
      if (!snapshot || snapshot.schemaVersion !== contract.stateSchemaVersion || !snapshot.fields || typeof snapshot.fields !== 'object') return false;
      for (const field of fields) field.value = typeof snapshot.fields[field.dataset.creatorField] === 'string' ? snapshot.fields[field.dataset.creatorField].slice(0, 4000) : '';
      return true;
    };
    const snapshot = () => ({ schemaVersion: contract.stateSchemaVersion, fields: read() });

    return {
      contract,
      element: root,
      initialize() {
        if (initialized) return snapshot();
        initialized = true;
        controller = new AbortController();
        if (!style.isConnected) document.head.append(style);
        try {
          const saved = JSON.parse(localStorage.getItem(memoryKey) || '{}');
          restore(saved);
        } catch {}
        for (const field of fields) field.addEventListener('input', () => {
          status.textContent = '저장 중…';
          try {
            localStorage.setItem(memoryKey, JSON.stringify({ schemaVersion: contract.stateSchemaVersion, fields: read(), updatedAt: new Date().toISOString() }));
            status.textContent = '저장했습니다 · 이 기기의 Secom 프로필';
          } catch { status.textContent = '저장할 수 없습니다. 메모를 복사해 두세요.'; }
        }, { signal: controller.signal });
        root.addEventListener('click', (event) => {
          const profileText = Object.entries(read()).filter(([, value]) => value.trim()).map(([key, value]) => `- ${key}: ${value}`).join('\n');
          const profileBlock = profileText ? `\n\n[사용자가 검토할 프로필 초안]\n${profileText}` : '';
          const goal = event.target.closest('[data-creator-goal]');
          if (goal) { options.onDraft?.({ text: `${promptPrefix}\n${goal.dataset.creatorGoal}${profileBlock}`, title: '크리에이터 성장 상담' }); return; }
          if (!event.target.closest('#creatorAttachContext')) return;
          if (!profileText) { status.textContent = '먼저 상담에 참고할 내용을 입력하세요.'; fields[0]?.focus(); return; }
          options.onDraft?.({ text: `${promptPrefix}\n내 크리에이터 프로필과 이번 주 계획을 읽고 상담해줘. 확인되지 않은 내용은 사실처럼 말하지 말고, 먼저 필요한 질문을 최대 두 개만 해줘. 이번 주 실험 결과가 있으면 이전 목표와 비교해 다음 작은 행동을 제안해줘.\n\n[사용자가 검토할 상담 참고 초안]\n${profileText}`, title: '크리에이터 성장 상담' });
        }, { signal: controller.signal });
        return snapshot();
      },
      dispose() {
        if (controller) controller.abort();
        style.remove();
        controller = null;
        initialized = false;
      },
      snapshot,
      restore,
    };
  }

  window.SecomCreatorCoachModule = Object.freeze({ ...contract, create });
})();
