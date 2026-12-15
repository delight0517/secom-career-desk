'use strict';

function headerMap(headers = []) {
  const result = new Map();
  for (const item of headers) {
    const name = String(item?.name || '').trim().toLowerCase();
    if (!name || result.has(name)) continue;
    result.set(name, String(item?.value || '').replace(/[\r\n\u0000-\u001f]+/g, ' ').trim());
  }
  return result;
}

function isGoogleQuotaResponse(message) {
  const headers = headerMap(message?.payload?.headers || []);
  const from = headers.get('from') || '';
  const subject = headers.get('subject') || '';
  const addressText = from.match(/<\s*([^<>]+)\s*>/)?.[1] || from;
  const sender = addressText.match(/[A-Z0-9._%+-]+@([A-Z0-9.-]+)/i)?.[1]?.toLowerCase() || '';
  const googleSender = sender === 'google.com' || sender.endsWith('.google.com');
  return googleSender && /\bquota\b/i.test(subject);
}

function quotaResponseSummary(message) {
  const headers = headerMap(message?.payload?.headers || []);
  return {
    id: String(message?.id || '').slice(0, 256),
    from: (headers.get('from') || '').slice(0, 320),
    subject: (headers.get('subject') || '').slice(0, 300),
    date: (headers.get('date') || '').slice(0, 120),
    internalDate: String(message?.internalDate || '').slice(0, 20),
  };
}

module.exports = { headerMap, isGoogleQuotaResponse, quotaResponseSummary };
