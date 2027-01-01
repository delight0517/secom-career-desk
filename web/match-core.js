// 관심 키워드 맞추기. secom-kr-jobfinder의 키워드 매칭을 세콤 알바로 옮긴 것. 화면과 테스트가 같이 씁니다.
(root => {
  const words = s => [...new Set(String(s || '').split(/[,\n]/).map(w => w.trim()).filter(Boolean))].slice(0, 30);

  // 짧은 영문(AD, PD, AI)은 낱말로만 맞춥니다. 그냥 포함으로 보면 "road", "detail"에도 걸립니다.
  function has(text, word) {
    const w = word.toLowerCase();
    if (!/^[a-z0-9 .+#-]+$/.test(w)) return text.includes(w);
    const safe = w.replace(/[.+]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${safe}($|[^a-z0-9])`).test(text);
  }

  function match(item, keywords) {
    const text = [item.company, item.role, item.memo].filter(Boolean).join(' ').replace(/https?:\/\/\S+/g, ' ').toLowerCase();
    return words(keywords).filter(w => has(text, w));
  }

  const api = { words, match };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SecomMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
