// Keeps AI prompts short: caps old chat turns, and only sends the Google action guide when it can matter.
(() => {
  const TURN = 800;
  const TOTAL = 4000;
  const historyText = (turns) => {
    const lines = [];
    let size = 0;
    const recent = turns.slice(-12);
    for (let i = recent.length - 1; i >= 0; i -= 1) {
      // The latest two turns stay whole: the user may be asking to edit what was just written.
      const full = String(recent[i].text || '');
      const text = i >= recent.length - 2 || full.length <= TURN ? full : `${full.slice(0, TURN)}…(줄임)`;
      const line = `${recent[i].role === 'user' ? '사용자' : '비서'}: ${text}`;
      if (lines.length >= 2 && size + line.length > TOTAL) break;
      size += line.length;
      lines.unshift(line);
    }
    return lines.join('\n');
  };
  const needsGoogle = (request, googleContext) => Boolean(googleContext) || /메일|편지|이력서|자소서|자기소개|드라이브|구글|문서|첨부|mail|gmail|drive|resume|docs?/i.test(String(request));
  const api = { historyText, needsGoogle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.secomTokenSaver = api;
})();
