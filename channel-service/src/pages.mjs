const style = `<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:0 auto;padding:1rem}input,textarea,select,button{font:inherit;width:100%;box-sizing:border-box;padding:.6rem;margin:.25rem 0 .75rem}input[type=checkbox]{width:auto;margin-right:.4rem}progress{width:100%}</style>`;
const head = (title) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${style}</head><body>`;

export const page = `${head('세콤 채널')}
<h1>세콤 채널</h1>
<p>폰에서 영상을 올리고 공개 시각을 예약해요. 예약은 유튜브가 지켜서 컴퓨터가 꺼져 있어도 공개돼요.</p>
<div id="out" hidden>
  <p><a href="/auth/start">구글로 로그인해서 내 채널 연결하기</a></p>
</div>
<form id="form" hidden>
  <p id="who"></p>
  <label>영상<input id="file" type="file" accept="video/*" required></label>
  <label>제목<input id="title" maxlength="100" required></label>
  <label>설명<textarea id="description" rows="4"></textarea></label>
  <label>공개 방식<select id="mode"><option value="private">비공개 (나만 보기)</option><option value="scheduled">예약 공개</option><option value="unlisted">일부 공개</option><option value="public">바로 공개</option></select></label>
  <label id="whenBox" hidden>공개 시각<input id="when" type="datetime-local"></label>
  <label>아동용 영상인가요?<select id="kids" required><option value="">골라 주세요</option><option value="no">아니요, 아동용이 아니에요</option><option value="yes">네, 아동용이에요</option></select></label>
  <label id="okBox" hidden><input id="ok" type="checkbox">다른 사람에게 보이는 업로드인 것을 확인했어요</label>
  <button id="send">올리기</button>
  <progress id="bar" max="1" value="0" hidden></progress>
  <button type="button" id="bye">유튜브 연결 끊고 내 정보 지우기</button>
</form>
<section id="manage" hidden>
  <h2>답 안 한 댓글</h2>
  <button type="button" id="loadComments">댓글 불러오기</button>
  <ul id="comments"></ul>
  <h2>내 영상</h2>
  <button type="button" id="loadVideos">영상 불러오기</button>
  <ul id="videos"></ul>
</section>
<p id="msg" role="status"></p>
<p><a href="/privacy">개인정보 안내</a></p>
<script>
const $ = (id) => document.getElementById(id);
const say = (text) => { $('msg').textContent = text; };
fetch('/api/me').then(async (r) => {
  if (!r.ok) { $('out').hidden = false; return; }
  $('who').textContent = (await r.json()).email + ' 로 연결됨';
  $('form').hidden = false;
  $('manage').hidden = false;
});
if (location.search.includes('error=')) say('로그인이 끝나지 않았어요. 유튜브 업로드 권한까지 허용해야 해요.');
$('mode').onchange = () => { $('whenBox').hidden = $('mode').value !== 'scheduled'; $('okBox').hidden = $('mode').value === 'private'; $('ok').checked = false; };
$('form').onsubmit = async (event) => {
  event.preventDefault();
  const file = $('file').files[0];
  $('send').disabled = true; say('업로드를 준비해요.');
  try {
    const when = $('when').value;
    const res = await fetch('/api/uploads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
      title: $('title').value, description: $('description').value, size: file.size, type: file.type, mode: $('mode').value,
      publishAt: when ? new Date(when).toISOString() : null, madeForKids: $('kids').value === 'yes', confirmed: $('ok').checked }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    $('bar').hidden = false;
    await new Promise((done, fail) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', data.uploadUrl);
      xhr.upload.onprogress = (e) => { $('bar').value = e.loaded / e.total; };
      xhr.onload = () => (xhr.status < 300 ? done() : fail(new Error('업로드가 중간에 실패했어요. 유튜브 스튜디오를 확인해 주세요.')));
      xhr.onerror = () => fail(new Error('연결이 끊겼어요. 유튜브 스튜디오를 확인해 주세요.'));
      xhr.send(file);
    });
    say('올렸어요. 유튜브 스튜디오에서 확인할 수 있어요.');
  } catch (error) { say(error.message); }
  $('send').disabled = false;
};
const api = async (path, body) => {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
};
// Text from YouTube is only ever set as textContent / value, never as HTML.
const el = (tag, props, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const act = (button, work) => async () => { button.disabled = true; try { await work(); } catch (error) { say(error.message); button.disabled = false; } };
$('loadComments').onclick = async () => {
  try {
    const { comments } = await api('/api/comments');
    $('comments').replaceChildren(...comments.map((c) => {
      const text = el('textarea', { rows: 2, placeholder: '답글' });
      const button = el('button', { type: 'button', textContent: '답글 올리기' });
      button.onclick = act(button, async () => {
        if (!confirm('이 답글을 공개로 올릴까요?\\n\\n' + text.value)) { button.disabled = false; return; }
        await api('/api/replies', { parentId: c.id, text: text.value, confirmed: true });
        button.textContent = '올렸어요';
      });
      return el('li', {}, el('p', { textContent: c.author + ': ' + c.text }), text, button);
    }));
    say(comments.length ? '' : '답 안 한 댓글이 없어요 (최근 50개 기준).');
  } catch (error) { say(error.message); }
};
$('loadVideos').onclick = async () => {
  try {
    const { videos } = await api('/api/videos');
    $('videos').replaceChildren(...videos.map((v) => {
      const title = el('input', { value: v.title, maxLength: 100 });
      const description = el('textarea', { rows: 3, value: v.description });
      const button = el('button', { type: 'button', textContent: '제목·설명 저장' });
      button.onclick = act(button, async () => {
        if (!confirm('영상 정보를 바꿀까요? 공개 영상이면 바로 보여요.')) { button.disabled = false; return; }
        await api('/api/videos', { id: v.id, title: title.value, description: description.value, confirmed: true });
        say('바꿨어요.'); button.disabled = false;
      });
      return el('li', {}, el('p', { textContent: v.privacy + ' · 조회 ' + v.views }), title, description, button);
    }));
    say(videos.length ? '' : '영상이 없어요.');
  } catch (error) { say(error.message); }
};
$('bye').onclick = async () => { if (confirm('연결을 끊고 저장된 정보를 지울까요?')) { await fetch('/api/disconnect', { method: 'POST' }); location.href = '/'; } };
</script></body></html>`;

export const privacy = `${head('개인정보 안내 (초안)')}
<h1>개인정보 안내 (초안)</h1>
<ul>
<li>저장하는 것: 구글 계정 ID, 이메일, 암호화한 유튜브 연결 토큰, 하루 사용 횟수.</li>
<li>댓글과 영상 정보는 화면에 보여 줄 때만 가져오고 저장하지 않아요.</li>
<li>영상 파일은 이 서버를 거치지 않고 브라우저에서 유튜브로 바로 가요.</li>
<li>"연결 끊기"를 누르면 저장한 정보를 지우고 구글 권한도 취소해요.</li>
<li>이 서비스는 YouTube API Services를 써요. 사용하면 <a href="https://www.youtube.com/t/terms">YouTube 서비스 약관</a>에 동의하는 것이고, <a href="https://policies.google.com/privacy">Google 개인정보처리방침</a>이 적용돼요.</li>
<li>권한은 <a href="https://security.google.com/settings/security/permissions">구글 계정 보안 설정</a>에서도 취소할 수 있어요.</li>
</ul>
<p>문의 연락처: 공개 전에 넣어야 해요.</p>
</body></html>`;
