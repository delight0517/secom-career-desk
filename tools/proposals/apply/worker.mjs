// 업체가 직접 협업을 신청하는 페이지. 초안: 배포하지 않았습니다. 메일을 보내지 않습니다.
const TYPES = { gallery: '작품 온라인 전시 시안', workshop: '체험 과정 안내 시안', bookstore: '행사·모임 안내 시안', stay: '방문 안내 다국어 시안' };
const HEAD = { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" };

const page = (body, status = 200) => new Response(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>협업 신청</title>
<style>body{font:16px/1.6 system-ui;max-width:30rem;margin:0 auto;padding:1.5rem}label{display:block;margin-top:1rem}input:not([type=checkbox]),select,textarea{width:100%;box-sizing:border-box;padding:.6rem;font:inherit}button{margin-top:1.5rem;width:100%;padding:.8rem;font:inherit}.hp{position:absolute;left:-999em}</style>
${body}</html>`, { status, headers: HEAD });

const form = () => page(`<h1>협업 신청</h1><p>원하는 시안을 고르면 확인하고 답장드려요. 비용은 없습니다.</p>
<form method="post">
<label>업체명<input name="name" required maxlength="80"></label>
<label>원하는 것<select name="category">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
<label>홈페이지나 SNS 주소<input name="official_url" type="url" maxlength="200"></label>
<label>답장받을 업무용 이메일<input name="contact" type="email" required maxlength="120"></label>
<label>하고 싶은 말<textarea name="hook" rows="3" maxlength="500"></textarea></label>
<label class="hp" aria-hidden="true">비워 두세요<input name="website" tabindex="-1" autocomplete="off"></label>
<p>업체명·주소·이메일·내용은 이 신청에 답하는 데만 쓰고, 1년 뒤 지웁니다.</p>
<label><input type="checkbox" name="agree" value="yes" required> 위 내용의 수집·이용과 답장 받기에 동의합니다</label>
<button>신청하기</button></form>`);

export function parse(data) {
  const get = (k, max) => String(data.get(k) ?? '').trim().slice(0, max);
  const row = { name: get('name', 80), category: get('category', 20), official_url: get('official_url', 200), contact: get('contact', 120), hook: get('hook', 500) };
  if (get('website', 10)) return null;
  if (!row.name || data.get('agree') !== 'yes' || !Object.hasOwn(TYPES, row.category)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.contact)) return null;
  if (row.official_url && !/^https?:\/\//i.test(row.official_url)) return null;
  return row;
}

export default {
  async fetch(request, env) {
    if (request.method === 'GET') return form();
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    if (Number(request.headers.get('content-length') || 0) > 8000) return page('<p>내용이 너무 깁니다.</p>', 413);
    const row = parse(await request.formData());
    if (!row) return page('<p>입력을 확인해 주세요.</p>', 400);
    await env.DB.prepare('DELETE FROM applications WHERE created_at < datetime(\'now\',\'-1 year\')').run();
    await env.DB.prepare('INSERT INTO applications (name,category,official_url,contact,hook) VALUES (?,?,?,?,?)')
      .bind(row.name, row.category, row.official_url, row.contact, row.hook).run();
    return page('<h1>신청을 받았어요</h1><p>확인하고 이메일로 답장드릴게요.</p>');
  },
};
