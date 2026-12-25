// What a user may ask YouTube to do. Nothing goes public unless the user picked it.
export const FREE_DAILY_UPLOADS = 3;
export const PROJECT_DAILY_UPLOADS = 100; // YouTube's default videos.insert bucket, shared by every user
// Replies and edits cost 50 units each out of YouTube's shared 10,000; reads cost 1.
export const LIMITS = { upload: [FREE_DAILY_UPLOADS, PROJECT_DAILY_UPLOADS], reply: [20, 140], edit: [10, 40], read: [200, 1000] };
export const MAX_BYTES = 2 * 1024 ** 3;

const bad = (message) => Object.assign(new Error(message), { status: 400 });

export function buildUpload(input, now) {
  const title = String(input?.title || '').trim();
  const description = String(input?.description || '');
  if (!title || title.length > 100 || /[<>]/.test(title)) throw bad('제목은 1~100자이고 < > 는 못 써요.');
  if (new TextEncoder().encode(description).length > 5000 || /[<>]/.test(description)) throw bad('설명이 너무 길거나 < > 가 있어요.');
  const size = Number(input.size);
  if (!Number.isInteger(size) || size <= 0 || size > MAX_BYTES) throw bad('영상은 2GB까지예요.');
  const type = String(input.type || '');
  if (!/^video\/[\w.+-]+$/.test(type)) throw bad('영상 파일만 올릴 수 있어요.');
  if (typeof input.madeForKids !== 'boolean') throw bad('아동용인지 직접 골라 주세요.');

  const mode = input.mode;
  const status = { privacyStatus: 'private', selfDeclaredMadeForKids: input.madeForKids };
  if (mode === 'scheduled') {
    const at = Date.parse(input.publishAt);
    if (!Number.isFinite(at) || at < now + 15 * 60 * 1000) throw bad('예약 시각은 지금부터 15분 뒤 이후로 골라 주세요.');
    status.publishAt = new Date(at).toISOString();
  } else if (mode === 'public' || mode === 'unlisted') {
    status.privacyStatus = mode;
  } else if (mode !== 'private') throw bad('공개 방식을 골라 주세요.');
  if (mode !== 'private' && input.confirmed !== true) throw bad('다른 사람에게 보이는 업로드라 확인 체크가 필요해요.');

  return { size, type, body: { snippet: { title, description }, status } };
}
