// Pre-post check of queued drafts. Plain text rules, no AI calls.
// block: cannot be approved until the text changes. hold: needs a person to confirm the facts first.
const clean = (value) => String(value ?? '').trim();

const BLOCK_RULES = [
  [/\d+(\.\d+)?\s*배(?![가-힣])|\d+(\.\d+)?\s*배\s*(빠|성장|향상|증가|절약|성공)|\b\d+x\b/i, '재지 않은 배수 표현'],
  [/100\s*%|무조건|보장|업계\s*1위|국내\s*1위|#1\b|guaranteed/i, '과장·보장 표현'],
  [/후회(해|하|할)|안\s*(하|쓰)면\s*손해|마지막\s*기회|아직도\s*(안|모르|못)|last chance/i, '죄책감·압박 표현'],
  [/검토용|미확정|\bTODO\b|\bHOLD\b|\{[^}\n]*\}|\[(링크|URL|이름|앱 이름)\]/, '작성 중 표시가 남아 있음'],
  [/[A-Za-z]:\\Users\\|\/Users\/|\/home\/|\.moasis\b|localhost|127\.0\.0\.1/, '내부 경로가 들어 있음'],
];

// catalog: apps from the Moasis list. Private repos and hidden app names must not reach public text.
function check(item, catalog = []) {
  const text = [item.subject, item.text].map(clean).join('\n');
  const reasons = BLOCK_RULES.filter(([rule]) => rule.test(text)).map(([, reason]) => ({ level: 'block', reason }));
  const lower = text.toLowerCase();
  const own = clean(item.app).toLowerCase();
  for (const app of catalog) {
    const name = clean(app.name);
    const isOwn = name.toLowerCase() === own;
    if (['private', 'hidden'].includes(app.visibility)) {
      // Matches "owner/repo" only when it is not the start of a longer public repo name.
      const leaked = (app.repos || []).some((repo) => new RegExp(`${repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(text));
      if (leaked) reasons.push({ level: 'block', reason: '비공개 저장소 주소가 들어 있음' });
      if (app.visibility === 'hidden' && name && lower.includes(name.toLowerCase())) reasons.push({ level: 'block', reason: '숨김 앱 이름이 들어 있음' });
    }
    // Product isolation: a draft must not carry another app's name.
    if (!isOwn && own && name.length >= 4 && !own.includes(name.toLowerCase()) && lower.includes(name.toLowerCase())) {
      reasons.push({ level: 'block', reason: `다른 앱 이름이 섞임: ${name}` });
    }
  }
  if (/열어\s*보지\s*않|미확인|확인\s*안/.test(clean(item.checked))) reasons.push({ level: 'hold', reason: '실제 화면·링크를 아직 확인하지 않음' });
  return reasons.filter((r, i) => reasons.findIndex((o) => o.reason === r.reason) === i);
}

module.exports = { check };
