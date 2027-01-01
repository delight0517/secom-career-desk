(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SecomCreatorCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const rules = {
    hook: '제목과 썸네일에 구체적인 질문과 실제 결과물을 제시한다.',
    wide: '장소와 사람이 함께 보이는 와이드 샷을 먼저 확보한다.',
    life: '먹고 보고 듣는 실제 생활과 선택 이유를 담는다.',
    script: '장면마다 말할 대사와 영어 자막 초안을 작성한다.',
    app: '앱은 실제 사용 장면에만 넣고 제작자 관계를 밝힌다.',
    sound: '장소별 현장 소리를 별도로 녹음한다.',
    privacy: '촬영 허락을 확인하고 타인과 주소 노출을 피한다.'
  };
  const patterns = {
    hook: /후킹|썸네일|제목|흥미|주제|클릭/,
    wide: /와이드|드론|구도|공간|카메라|답답/,
    life: /생활|음식|먹|듣|일상|사람/,
    script: /대본|콘티|자막|대사/,
    app: /앱|광고|홍보|상품/,
    sound: /소리|음악|녹음/,
    privacy: /허락|개인정보|초상/
  };
  function classify(text) {
    return Object.keys(patterns).filter(k => patterns[k].test(String(text || '')));
  }
  function normalizeRules(keys) {
    return [...new Set((Array.isArray(keys) ? keys : []).filter(k => Object.hasOwn(rules, k)))];
  }
  function plan(input, feedback) {
    const topic = String(input.topic || '').trim().slice(0, 100) || '부산 골목을 게임 마을로 그리기';
    const place = String(input.place || '').trim().slice(0, 80) || '부산';
    const payoff = String(input.payoff || '').trim().slice(0, 100) || '현장에서 관찰한 공간을 바탕으로 만든 스케치';
    const priority = normalizeRules((feedback || []).flatMap(f => f.keys || []));
    const active = normalizeRules(priority.concat(Object.keys(rules)));
    const reviewNotes = (feedback || []).map(f => String(f.text || '').slice(0, 300)).filter(Boolean);
    const result = {
      topic, place, payoff, reviewNotes, rules: active.map(k => rules[k]),
      title: 'Can I turn ' + place + ' into a game world? — ' + topic,
      thumbnail: '실제 장소와 완성 결과물을 나란히 배치. 결과물은 실제 완성 후 사용.',
      scenes: [
        {time:'0:00–0:15', shot:'장소 와이드와 결과물 일부', ko:'오늘은 ' + place + '에서 ' + topic + '에 도전해 봅니다. 마지막에 ' + payoff + '를 보여드릴게요.', en:'Today in ' + place + ', I am working on ' + topic + '. I will share the result at the end.'},
        {time:'0:15–1:20', shot:'안전한 높은 지점의 전경, 걷는 뒷모습', ko:'이곳에서 길과 건물이 어떻게 이어지는지 살펴볼게요. 제가 눈여겨본 건 [현장에서 확인한 특징]이에요.', en:'I am looking at how the paths and buildings connect. What caught my eye was [observed detail].'},
        {time:'1:20–2:30', shot:'식탁 와이드, 음식과 메뉴 가격, 현장 소리', ko:'걷다 보니 배가 고파졌어요. 오늘 고른 건 [메뉴]이고 실제 가격은 [가격]원이에요. 이걸 고른 이유는 [실제 이유]예요.', en:'I got hungry on the walk. I chose [meal] for [price] won because [reason].'},
        {time:'2:30–3:40', shot:'카페 또는 작업 공간 와이드, 손과 메모', ko:'아까 본 것 중에서 [특징]이 기억에 남아요. 이걸 작업에 써보려고 간단히 기록해 둡니다.', en:'I keep thinking about [detail]. I am making a note so I can use it in my work.'},
        {time:'3:40–5:00', shot:'작업 과정, 실제 결과와 원본 비교', ko:'이렇게 [특징]을 작업에 반영했어요. 여기에서 실제 장소와 달라진 부분은 [차이]예요.', en:'I used [detail] in the design. Here is what I changed from the real place.'},
        {time:'5:00–5:20', shot:'거리 고정 와이드', ko:'오늘은 익숙한 장소에서 새로운 걸 발견했어요. 다음에는 [다음 소재]를 살펴보려고 해요.', en:'I found something new in a familiar place. Next time, I will explore [next topic].'}
      ],
      checks: [...reviewNotes.map(n => '이전 피드백 반영 확인 · ' + n), '결과물과 제목의 약속이 일치하는가', '실제 가격·장소·대사를 확인했는가', '와이드·현장 소리·반응을 확보했는가', '앱이 실제로 필요했는가', '촬영 동의와 개인정보를 확인했는가']
    };
    if (input.mode === 'food' || input.mode === 'life') {
      const food = input.mode === 'food';
      result.title = food ? 'What Can I Eat in ' + place + ' on My Budget?' : 'A Day in ' + place + ' — ' + topic;
      result.thumbnail = food ? '실제 식탁과 가격표를 함께 보여준다. 가격은 결제 후 확인한다.' : '주인공이 행동하는 공간과 오늘의 목표를 한눈에 보여준다.';
      result.scenes[0].ko = food ? '오늘은 ' + place + '에서 [예산]원 안에 점심을 골라볼게요. 무엇을 먹게 될까요?' : '오늘은 ' + place + '에서 ' + topic + '을 해보려고 해요. 끝나고 ' + payoff + '를 보여드릴게요.';
      result.scenes[0].en = food ? 'Today I am looking for lunch within my budget in ' + place + '.' : 'Today in ' + place + ', I am exploring ' + topic + '.';
      result.scenes[2].ko = food ? '메뉴를 비교해 봤어요. 오늘 고른 건 [메뉴]이고 가격은 [실제 가격]원이에요. 이유는 [실제 이유]예요.' : '오늘 이곳에 온 이유는 [실제 이유]예요. 주변에는 [관찰한 특징]이 보여요.';
      result.scenes[2].en = food ? 'I chose [dish] for [actual price] won because [reason].' : 'I came here because [reason]. I noticed [detail].';
      result.scenes[3] = {time:'2:30–3:40',shot:'생활 공간 와이드, 행동과 현장 소리',ko:'지금은 [실제 행동]을 하고 있어요. 특히 [실제로 느낀 점]이 기억에 남아요.',en:'I am [action] now. What stays with me is [observation].'};
      result.scenes[4] = {time:'3:40–5:00',shot:'오늘의 결과와 선택 과정 비교',ko:'오늘의 결과는 [실제 결과]예요. 처음 기대했던 점과 비교하면 [실제 차이]가 있었어요.',en:'Here is the result. Compared with what I expected, [actual difference].'};
    }
    result.imageBrief = place + '에서 ' + topic + '을 다루는 16:9 썸네일. 왼쪽에 실제 장소와 인물, 오른쪽에 ' + payoff + '를 배치한다. 별도 6컷 보드에는 전경, 이동, 식사, 작업, 세부, 결과를 보여준다. 실제 인물 얼굴은 제공한 참조 사진이 있을 때만 반영한다.';
    return result;
  }
  function audit(p) {
    const issues = [];
    if (!p || !p.title || !p.thumbnail) issues.push('제목과 썸네일을 작성하세요.');
    const scenes = Array.isArray(p && p.scenes) ? p.scenes : [];
    if (!scenes.length || scenes.some(s => !s.ko || !s.en || !s.shot)) issues.push('장면별 구도와 한영 대사를 채우세요.');
    if (!scenes.some(s => /와이드|전경/.test(s.shot))) issues.push('공간을 보여주는 와이드 샷을 추가하세요.');
    if (!scenes.some(s => /결과|비교/.test(s.shot))) issues.push('영상이 약속한 결과 공개 장면을 추가하세요.');
    return issues;
  }
  return { rules, classify, normalizeRules, plan, audit };
});
