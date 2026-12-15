((root) => {
  const validPlatforms = {
    JobKorea: ['jobkorea.co.kr'],
    GameJob: ['gamejob.co.kr'],
    Saramin: ['saramin.co.kr'],
    Albamon: ['albamon.com'],
  };
  const validUrl = (value, platform) => {
    try {
      const url = new URL(String(value || ''));
      if (url.protocol !== 'https:') return false;
      const host = url.hostname.toLowerCase().replace(/^www\./, '');
      if (platform === 'Official') return Boolean(host && host.includes('.'));
      return Boolean(validPlatforms[platform]?.some(domain => host === domain || host.endsWith(`.${domain}`)));
    } catch { return false; }
  };
  const validEvidence = (entry, now) => {
    if (!entry || !validUrl(entry.url, entry.platform)) return false;
    if (String(entry.title || '').trim().length < 3 || String(entry.excerpt || '').trim().length < 24) return false;
    const checkedAt = Date.parse(entry.checkedAt);
    return Number.isFinite(checkedAt) && checkedAt <= now + 120000 && checkedAt >= now - 7 * 24 * 60 * 60 * 1000;
  };
  const normalize = (data, now = Date.now()) => {
    if (!data || !['completed', 'partial', 'needs_user_action', 'failed'].includes(data.status) || typeof data.reply !== 'string') {
      return { status: 'failed', reply: '채용 브라우저 응답의 결과 형식이 올바르지 않아 검색·지원 결과를 저장하지 않았습니다.', jobs: [], searchEvidence: [], userAction: '' };
    }
    const rawJobs = Array.isArray(data.jobs) ? data.jobs.slice(0, 20) : [];
    const rawSearchEvidence = Array.isArray(data.searchEvidence) ? data.searchEvidence.slice(0, 20) : [];
    const searchEvidence = rawSearchEvidence.filter(entry => validEvidence(entry, now)).map(entry => ({ ...entry }));
    const jobs = rawJobs.filter(job => {
      if (!job || !String(job.company || '').trim() || !String(job.role || '').trim()) return false;
      if (!['JobKorea', 'GameJob', 'Saramin', 'Albamon', 'Official'].includes(job.platform) || !validUrl(job.url, job.platform)) return false;
      return validEvidence({ url: job.url, platform: job.platform, title: job.sourceTitle, excerpt: job.evidenceExcerpt, checkedAt: job.checkedAt }, now);
    }).map(job => ({ ...job }));
    let status = data.status;
    let reply = String(data.reply).trim();
    if (['completed', 'partial'].includes(status) && jobs.length === 0 && searchEvidence.length === 0) {
      return { status: 'failed', reply: '브라우저 응답에 실제로 연 공고 페이지의 URL·제목·확인 시각 근거가 없어요. 이번 검색과 공고 열람은 확인되지 않아 지원현황을 변경하지 않았습니다.', jobs: [], searchEvidence: [], userAction: '' };
    }
    let unverifiedSubmission = rawJobs.some(job => job?.action === 'submitted' && !jobs.some(valid => valid.url === job.url && valid.action === 'submitted'));
    for (const job of jobs) {
      if (!['submitted', 'not_submitted', 'skipped'].includes(job.action)) job.action = 'not_submitted';
      if (job.action === 'submitted' && (!String(job.receipt || '').trim() || !validEvidence(job.receiptEvidence, now))) {
        job.action = 'not_submitted';
        job.reason = [String(job.reason || '').trim(), '접수증과 확인 화면 근거가 없어 제출 완료로 기록하지 않음'].filter(Boolean).join(' · ');
        unverifiedSubmission = true;
      }
    }
    if (jobs.length !== rawJobs.length) {
      status = status === 'completed' ? 'partial' : status;
      reply += '\n\n공고 상세 페이지 근거가 부족한 항목은 지원현황에 저장하지 않았습니다.';
    }
    if (unverifiedSubmission) {
      status = 'partial';
      reply = '에이전트가 제출 완료라고 응답했지만 접수증이나 완료 화면 근거가 없어 제출 여부를 확인할 수 없어요. 세콤에는 지원 완료로 기록하지 않았습니다.';
    }
    return { status, reply, jobs, searchEvidence, userAction: String(data.userAction || '') };
  };
  if (root) root.secomCareerSearchEvidence = { normalize };
})(typeof window === 'object' ? window : globalThis);
