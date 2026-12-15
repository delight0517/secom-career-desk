const CATEGORIES = Object.freeze({
  game_design: { folder: '01_게임기획', label: '게임 기획', boardId: 'game-design' },
  art_2d: { folder: '02_게임2D아트', label: '게임 2D 아트', boardId: 'game-2d-art' },
  art_3d: { folder: '03_게임3D아트', label: '게임 3D 아트', boardId: 'game-3d-instructor' },
  ai_teaching: { folder: '04_AI강의', label: 'AI 강의', boardId: 'ai-instructor' },
  game_teaching: { folder: '05_게임강의', label: '게임 강의', boardId: 'game-instructor' },
  resume: { folder: '06_이력서_자기소개서', label: '이력서·자기소개서', boardId: 'resume-common' },
  teaching_materials: { folder: '07_강의자료', label: '강의 자료', boardId: 'game-instructor' },
  project: { folder: '08_프로젝트_포트폴리오', label: '프로젝트·포트폴리오', boardId: 'game-design' },
  other: { folder: '09_기타', label: '기타 커리어 자료', boardId: '' },
  unclassified: { folder: '00_분류대기', label: '분류 대기', boardId: '' },
});

const CATEGORY_IDS = Object.freeze(Object.keys(CATEGORIES));
function parseJson(value) {
  if (value && typeof value === 'object') return value;
  const text = String(value || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try { return JSON.parse(text); }
  catch {
    const first = text.indexOf('{'), last = text.lastIndexOf('}');
    if (first < 0 || last <= first) return null;
    try { return JSON.parse(text.slice(first, last + 1)); } catch { return null; }
  }
}

function normalizeAssignments(value, knownIds) {
  const parsed = parseJson(value);
  if (!parsed || !Array.isArray(parsed.items)) return [];
  const allowed = new Set(knownIds || []);
  const result = [];
  for (const item of parsed.items.slice(0, 80)) {
    if (!item || typeof item !== 'object' || !allowed.has(String(item.id || ''))) continue;
    const category = CATEGORY_IDS.includes(String(item.category)) ? String(item.category) : 'unclassified';
    const summary = String(item.summary || '').replace(/[A-Za-z]:[\\/]|\\\\/g, '[로컬 경로 제거]').trim().slice(0, 700);
    const tags = Array.isArray(item.tags) ? item.tags.map(tag => String(tag).trim().slice(0, 30)).filter(Boolean).slice(0, 8) : [];
    result.push({ id: String(item.id), category, summary, tags });
  }
  return result;
}

function classifyByTitle(value) {
  const title = String(value || '').toLowerCase();
  const has = pattern => pattern.test(title);
  if (has(/이력서|resume|cv|자기소개서|cover.?letter|경력기술/)) return 'resume';
  if (has(/강의안|교안|수업|강사|강의|lesson|lecture|teaching/)) return has(/ai|인공지능|llm|프롬프트/) ? 'ai_teaching' : 'game_teaching';
  if (has(/2d|원화|일러스트|캐릭터.?아트|concept.?art|clip.?studio|photoshop/)) return 'art_2d';
  if (has(/3d|모델링|블렌더|blender|unreal|언리얼|substance/)) return 'art_3d';
  if (has(/기획|gdd|시스템.?디자인|밸런스|퀘스트|level.?design|game.?design/)) return 'game_design';
  if (has(/ai|인공지능|llm|프롬프트/)) return 'ai_teaching';
  if (has(/포트폴리오|portfolio|프로젝트|project/)) return 'project';
  return 'unclassified';
}

function rankEntries(entries, request, limit = 5) {
  const query = String(request || '').toLowerCase();
  const words = new Set(query.match(/[\p{L}\p{N}]{2,}/gu) || []);
  if (!words.size) return [];
  return (entries || []).map(item => {
    const searchable = `${item.title || ''} ${item.categoryLabel || ''} ${(item.tags || []).join(' ')} ${item.summary || ''} ${item.previewText || ''}`.toLowerCase();
    let score = 0;
    for (const word of words) if (searchable.includes(word)) score += searchable.split(word).length - 1;
    if (/게임.?기획|기획/.test(query) && item.category === 'game_design') score += 4;
    if (/2d|원화|아트/.test(query) && item.category === 'art_2d') score += 4;
    if (/3d|모델링/.test(query) && item.category === 'art_3d') score += 4;
    if (/ai|인공지능/.test(query) && item.category === 'ai_teaching') score += 4;
    if (/강사|강의/.test(query) && /teaching/.test(item.category || '')) score += 3;
    return { item, score };
  }).filter(entry => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, Math.max(0, limit)).map(entry => entry.item);
}

function shouldLoadCareerLibraryContext(request) {
  return /(이력서|자기소개|경력|포트폴리오|게임.?기획|2d|3d|강사|강의|지원서|지원 준비|페르소나|persona|사용자 프로필|user.?profile|비전|vision|handoff|secom_(?:persona|user_profile|vision)|persona-handoff-protocol)/i.test(String(request || ''));
}

const SECOM_PERSONA_SOURCE_NAMES = Object.freeze(['Secom_Persona.md', 'Secom_User_Profile.md', 'Secom_Vision_Notion.md', 'persona-handoff-protocol.md']);
function requestedSecomPersonaSourceNames(request) {
  return /(페르소나|persona|사용자 프로필|user.?profile|비전|vision|handoff|secom_(?:persona|user_profile|vision)|persona-handoff-protocol)/i.test(String(request || ''))
    ? [...SECOM_PERSONA_SOURCE_NAMES]
    : [];
}

async function readRequestedSecomPersonaSources(request, library, { readFile, statFile, maxChars = 50000, redact = value => value } = {}) {
  const requested = requestedSecomPersonaSourceNames(request);
  if (!requested.length || !library || !Array.isArray(library.files) || !library.root || typeof readFile !== 'function' || typeof statFile !== 'function') return [];
  const path = require('node:path');
  const root = path.resolve(library.root, 'library');
  const byName = new Map();
  for (const file of library.files.filter(item => item && typeof item.name === 'string')) {
    const key = file.name.toLowerCase();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(file);
  }
  const output = [];
  let remaining = Math.max(0, Math.min(60000, Number(maxChars) || 0));
  for (const title of requested) {
    if (remaining < 500) break;
    let source = null;
    for (const file of byName.get(title.toLowerCase()) || []) {
      if (typeof file.localPath !== 'string') continue;
      const absolute = path.resolve(file.localPath);
      const relative = path.relative(root, absolute);
      if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) continue;
      if (!['.md', '.txt'].includes(path.extname(absolute).toLowerCase())) continue;
      let stat;
      try { stat = await statFile(absolute); } catch { continue; }
      if (!stat?.isFile?.() || stat.size <= 0 || stat.size > 512 * 1024) continue;
      source = { absolute, stat };
      break;
    }
    if (!source) continue;
    let text;
    try { text = String(await readFile(source.absolute, 'utf8')); } catch { continue; }
    const safeText = String(redact(text)).trim().slice(0, Math.min(24000, remaining));
    if (!safeText) continue;
    output.push({ title, categoryLabel: 'Secom 원본 지침', sourceLabel: 'Secom에 가져온 Google Drive 사본', summary: '', tags: [], text: safeText });
    remaining -= safeText.length;
  }
  return output;
}

function rankPermittedCareerEntries(entries, request, { allowLocal = false, limit = 5 } = {}) {
  const permitted = (entries || []).filter(item => item?.googleSourceId || allowLocal);
  return rankEntries(permitted, String(request || '').slice(0, 1000), limit);
}

module.exports = { CATEGORIES, CATEGORY_IDS, classifyByTitle, normalizeAssignments, rankEntries, shouldLoadCareerLibraryContext, requestedSecomPersonaSourceNames, readRequestedSecomPersonaSources, rankPermittedCareerEntries };
