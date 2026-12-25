// AES-GCM for stored refresh tokens, HMAC for the session cookie. Web Crypto only (Workers and Node).
const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function key(secret, use) {
  const material = await crypto.subtle.digest('SHA-256', enc.encode(`${use}:${secret}`));
  return use === 'token'
    ? crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt'])
    : crypto.subtle.importKey('raw', material, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function seal(secret, userId, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(userId) }, await key(secret, 'token'), enc.encode(plain));
  return `${b64(iv)}.${b64(data)}`;
}

export async function open(secret, userId, sealed) {
  const [iv, data] = sealed.split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(userId) }, await key(secret, 'token'), unb64(data));
  return new TextDecoder().decode(plain);
}

export async function signSession(secret, userId, expiresAt) {
  const body = b64(enc.encode(JSON.stringify([userId, expiresAt])));
  return `${body}.${b64(await crypto.subtle.sign('HMAC', await key(secret, 'session'), enc.encode(body)))}`;
}

export async function readSession(secret, value, now) {
  const [body, mac] = String(value || '').split('.');
  if (!body || !mac) return null;
  try {
    if (!(await crypto.subtle.verify('HMAC', await key(secret, 'session'), unb64(mac), enc.encode(body)))) return null;
    const [userId, expiresAt] = JSON.parse(new TextDecoder().decode(unb64(body)));
    return expiresAt > now ? userId : null;
  } catch { return null; }
}
