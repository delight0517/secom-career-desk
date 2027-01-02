(() => {
  if (window.secomClassCalendarUi) return;
  const byId = (id) => document.getElementById(id);
  const openButton = byId('classCalendarOpen');
  if (!openButton || !window.secomDesktop?.getClassCalendar) return;

  const style = document.createElement('style');
  style.textContent = '.classCalendarDialog{width:min(1120px,96vw);max-width:1120px;max-height:92vh;padding:0;border:1px solid #d5dfec;border-radius:18px;color:#1e293b;background:#fff;box-shadow:0 24px 80px #172b4733}.classCalendarDialog::backdrop{background:#172b4770}.classCalendarShell{padding:22px}.classCalendarHead,.classCalendarMonthHead,.classCalendarToolbar,.classScheduleItem,.classEventItem,.classCalendarFooter{display:flex;align-items:center;justify-content:space-between;gap:10px}.classCalendarHead h2{margin:0;font-size:21px}.classCalendarHead p{margin:4px 0;color:#64748b;font-size:13px}.classCalendarHead button{font-size:18px}.classCalendarStatus{min-height:22px;margin:8px 0;color:#40536c;font-size:13px}.classCalendarStatus[data-error=true]{color:#a8323f}.classCalendarToolbar{margin:12px 0}.classCalendarMonthHead{justify-content:flex-start}.classCalendarMonthHead strong{min-width:140px;text-align:center;font-size:17px}.classCalendarLayout{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(270px,.7fr);gap:16px}.classCalendarPane,.classSchedulePane{min-width:0;border:1px solid #dce5f0;border-radius:13px;padding:14px;background:#fbfdff}.classCalendarWeekdays,.classCalendarDays{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.classCalendarWeekdays{margin-bottom:5px;color:#64748b;text-align:center;font-size:12px}.classCalendarDay{min-height:62px;padding:7px 6px;text-align:left;background:#fff;border:1px solid #e3eaf2;border-radius:8px}.classCalendarDay.otherMonth{opacity:.48}.classCalendarDay.selected{border-color:#2f6fda;box-shadow:0 0 0 2px #2f6fda22}.classCalendarDay.today .dayNumber{color:#155bb9;font-weight:800}.classCalendarDay .dayCount{display:block;color:#0b7862;font-size:11px;margin-top:5px}.classCalendarEvents{display:grid;gap:8px;margin-top:14px}.classCalendarEvents h3,.classSchedulePane h3{margin:2px 0 8px;font-size:15px}.classEventItem{align-items:flex-start;padding:9px;border:1px solid #e3eaf2;border-radius:9px;background:#fff}.classEventItem p{margin:2px 0;color:#64748b;font-size:12px}.classEventItem .classEventActions,.classScheduleActions{display:flex;gap:5px;flex-wrap:wrap}.classEventItem button,.classScheduleItem button{padding:5px 8px;font-size:12px}.classScheduleList{display:grid;gap:8px;max-height:47vh;overflow:auto}.classScheduleItem{align-items:flex-start;padding:9px;border:1px solid #e3eaf2;border-radius:9px;background:#fff}.classScheduleItem p{margin:3px 0 0;color:#64748b;font-size:12px}.classCalendarForm{margin-top:14px;padding:14px;border:1px solid #cbd9ea;border-radius:12px;background:#f7faff}.classCalendarForm[hidden]{display:none}.classCalendarForm h3{margin:0 0 10px}.classCalendarFormGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.classCalendarForm label{display:grid;gap:5px;color:#52637b;font-size:12px}.classCalendarForm label.wide{grid-column:1/-1}.classCalendarForm input,.classCalendarForm select{min-width:0;padding:8px;border:1px solid #cbd6e4;border-radius:7px;background:#fff}.classWeekdayChoices{display:flex;gap:5px;flex-wrap:wrap}.classWeekdayChoices label{display:flex;align-items:center;gap:3px;padding:6px 8px;background:#fff;border:1px solid #d6dfec;border-radius:7px}.classPresetRow{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}.classPresetBtn{padding:5px 9px;font-size:12px;border:1px solid #cbd6e4;border-radius:999px;background:#fff;color:#315f9c}.classPresetBtn:hover{background:#edf4ff}.classCalendarFooter{justify-content:flex-end;margin-top:11px}.classCalendarHelp{margin-top:12px;color:#64748b;font-size:12px}.classExceptionForm{margin-top:10px;padding:12px;border:1px solid #e4d7b3;border-radius:10px;background:#fffaf0}.classExceptionForm[hidden]{display:none}.classCalendarEmpty{padding:20px;text-align:center;color:#64748b;border:1px dashed #cbd6e4;border-radius:9px}.classCalendarAlert{font-size:12px;color:#53657d}.classCalendarBadge{padding:3px 7px;background:#edf4ff;border-radius:999px;color:#315f9c;font-size:11px}@media(max-width:760px){.classCalendarLayout{grid-template-columns:1fr}.classCalendarDay{min-height:50px}.classScheduleList{max-height:none}.classCalendarShell{padding:14px}}@media(max-width:520px){.classCalendarFormGrid{grid-template-columns:1fr}.classCalendarForm label.wide{grid-column:auto}.classCalendarWeekdays,.classCalendarDays{gap:3px}.classCalendarDay{padding:5px 3px;font-size:12px}.classCalendarDay .dayCount{font-size:9px}}';
  document.head.append(style);

  const dialog = document.createElement('dialog');
  dialog.id = 'classCalendarDialog';
  dialog.className = 'classCalendarDialog';
  dialog.innerHTML = [
    '<div class="classCalendarShell">',
    '<div class="classCalendarHead"><div><h2>수업 알리미 · 캘린더</h2><p>수업 일정과 하루 전 리마인드가 같은 캘린더에서 관리됩니다.</p></div><button type="button" id="classCalendarClose" aria-label="닫기">×</button></div>',
    '<div id="classCalendarStatus" class="classCalendarStatus" role="status" aria-live="polite"></div>',
    '<div class="classCalendarToolbar"><div class="classCalendarMonthHead"><button type="button" id="classCalendarPrevious" aria-label="이전 달">‹</button><strong id="classCalendarMonth"></strong><button type="button" id="classCalendarNext" aria-label="다음 달">›</button></div><span id="classCalendarNotification" class="classCalendarBadge"></span></div>',
    '<div class="classCalendarLayout"><section class="classCalendarPane" aria-label="수업 달력"><div class="classCalendarWeekdays"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div><div id="classCalendarDays" class="classCalendarDays" role="grid"></div><div id="classCalendarEvents" class="classCalendarEvents"></div></section>',
    '<aside class="classSchedulePane"><div class="classCalendarMonthHead"><h3>등록된 수업</h3><button type="button" id="classCalendarScanExam">학교 시험 일정 가져오기</button><button type="button" id="classCalendarAdd" class="primary">＋ 일정 추가</button></div><div id="classScheduleList" class="classScheduleList"></div><p class="classCalendarHelp">하루 전 알림은 Career Desk가 실행 중일 때 전달됩니다. Windows 알림 권한과 소리 설정도 확인해 주세요.</p></aside></div>',
    '<form id="classExamScanForm" class="classCalendarForm" hidden><h3>학교 시험 일정 가져오기</h3><p class="classCalendarAlert">로그인 없이 열리는 학교 공식 공지(.ac.kr / .edu HTTPS)에서 표 형식 시험 일정을 자동으로 읽어와 등록합니다.</p><div class="classPresetRow"><button type="button" class="classPresetBtn" data-school="홍익대학교" data-campus="세종" data-url="https://www.hongik.ac.kr/kr/newscenter/notice.do">홍익대 (세종)</button><button type="button" class="classPresetBtn" data-school="서울대학교" data-campus="관악" data-url="https://www.snu.ac.kr/snunow/notice/generals">서울대</button><button type="button" class="classPresetBtn" data-school="연세대학교" data-campus="신촌" data-url="https://www.yonsei.ac.kr/sc/support/notice.jsp">연세대</button><button type="button" class="classPresetBtn" data-school="고려대학교" data-campus="안암" data-url="https://www.korea.ac.kr/">고려대</button></div><div class="classCalendarFormGrid"><label>학교 이름<input id="examScanSchool" maxlength="80" required placeholder="예: 홍익대학교"></label><label>캠퍼스 (선택)<input id="examScanCampus" maxlength="60" placeholder="예: 세종"></label><label>학기<input id="examScanTerm" maxlength="20" required placeholder="예: 2026-2"></label><label>공유 서버 주소 (선택, HTTPS)<input id="examScanSharedUrl" type="url" placeholder="비워두면 로컬에만 저장"></label><label class="wide">공식 시험 공지 URL (HTTPS .ac.kr/.edu)<input id="examScanUrl" type="url" required placeholder="https://www.hongik.ac.kr/..."></label></div><div class="classCalendarFooter"><button type="button" id="classExamScanCancel">취소</button><button type="submit" id="classExamScanSubmit" class="primary">공지 읽고 캘린더에 추가</button></div></form>',
    '<form id="classScheduleForm" class="classCalendarForm" hidden><h3 id="classScheduleFormTitle">수업 일정 추가</h3><input type="hidden" id="classScheduleId"><div class="classCalendarFormGrid">',
    '<label>수업 이름<input id="classScheduleTitle" maxlength="120" required></label><label>강사<input id="classScheduleInstructor" maxlength="100"></label>',
    '<label>장소<input id="classScheduleLocation" maxlength="160"></label><label>시작 날짜<input id="classScheduleStartDate" type="date" required></label>',
    '<label>시작 시간<input id="classScheduleStartTime" type="time" required></label><label>수업 시간 (분)<input id="classScheduleDuration" type="number" min="10" max="600" value="60" required></label>',
    '<label>반복<select id="classScheduleRecurrence"><option value="once">한 번</option><option value="weekly">매주</option></select></label><label id="classScheduleEndDateWrap">반복 종료일 (선택)<input id="classScheduleEndDate" type="date"></label>',
    '<div id="classScheduleWeekdaysWrap" class="wide" hidden><span class="classCalendarAlert">반복 요일</span><div class="classWeekdayChoices" id="classScheduleWeekdays">',
    '<label><input type="checkbox" value="0">일</label><label><input type="checkbox" value="1">월</label><label><input type="checkbox" value="2">화</label><label><input type="checkbox" value="3">수</label><label><input type="checkbox" value="4">목</label><label><input type="checkbox" value="5">금</label><label><input type="checkbox" value="6">토</label>',
    '</div></div></div><div class="classCalendarFooter"><button type="button" id="classScheduleCancel">취소</button><button type="submit" class="primary">저장</button></div></form>',
    '<form id="classExceptionForm" class="classExceptionForm" hidden><h3>이번 회차 예외</h3><p id="classExceptionBase" class="classCalendarAlert"></p><input type="hidden" id="classExceptionScheduleId"><input type="hidden" id="classExceptionOccurrenceDate">',
    '<div class="classCalendarFormGrid"><label>예외 종류<select id="classExceptionType"><option value="skip">이번 수업 취소</option><option value="move">날짜 또는 시간 변경</option></select></label><label>변경 날짜<input id="classExceptionDate" type="date"></label><label>변경 시간<input id="classExceptionTime" type="time"></label><label>변경 장소 (선택)<input id="classExceptionLocation" maxlength="160"></label></div>',
    '<div class="classCalendarFooter"><button type="button" id="classExceptionClear">예외 제거</button><button type="button" id="classExceptionCancel">닫기</button><button type="submit" class="primary">예외 저장</button></div></form>',
    '</div>'
  ].join('');
  document.body.append(dialog);

  const dateKey = (date) => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  let currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let selectedDate = dateKey(new Date());
  let snapshot = { schedules: [], occurrences: [], notificationSupported: false };
  const parseDate = (key) => {
    const parts = String(key || '').split('-').map(Number);
    return parts.length === 3 && parts.every(Number.isFinite) ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
  };
  const addDays = (key, amount) => {
    const date = parseDate(key);
    date.setDate(date.getDate() + amount);
    return dateKey(date);
  };
  const setStatus = (text, isError = false) => {
    const status = byId('classCalendarStatus');
    status.textContent = String(text || '');
    status.dataset.error = isError ? 'true' : 'false';
  };
  const api = window.secomDesktop;
  // The summary reads the existing calendar; it never creates or changes schedules.
  const nextPanel = document.createElement('section');
  nextPanel.className = 'panel';
  nextPanel.setAttribute('aria-label', '다가오는 수업');
  nextPanel.style.cssText = 'padding:16px;margin:12px 0';
  const nextTitle = document.createElement('h2');
  nextTitle.textContent = '세콤이 챙길 다음 수업';
  const nextText = document.createElement('p');
  nextText.setAttribute('role', 'status');
  nextText.textContent = '수업 일정을 확인하고 있어요.';
  const nextButton = document.createElement('button');
  nextButton.type = 'button';
  nextButton.textContent = '수업 캘린더 열기';
  nextButton.addEventListener('click', () => openButton.click());
  nextPanel.append(nextTitle, nextText, nextButton);
  const header = document.querySelector('header.head');
  header?.insertAdjacentElement('afterend', nextPanel);
  let nextRequest = 0;
  async function refreshNextClass() {
    const request = ++nextRequest;
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    try {
      const result = await api.getClassCalendar({ fromDate: dateKey(now), toDate: dateKey(tomorrow) });
      if (request !== nextRequest) return;
      if (!result || result.ok !== true || !Array.isArray(result.occurrences)) throw new Error('calendar unavailable');
      const next = window.SecomNextClass.nextClass(result.occurrences, now);
      if (!next) { nextText.textContent = '오늘과 내일 남은 수업이 없어요. 캘린더에서 다른 날짜를 확인할 수 있어요.'; return; }
      const when = next.date === dateKey(now) ? '오늘' : '내일';
      nextText.textContent = `${when} ${String(next.time || '').slice(0, 5)} · ${next.title || '수업'}${next.location ? ' · ' + next.location : ''} — 시간과 장소를 확인해 주세요.`;
    } catch {
      if (request === nextRequest) nextText.textContent = '일정을 불러오지 못했어요. 수업 캘린더를 열어 다시 확인해 주세요.';
    }
  }
  dialog.addEventListener('close', () => { void refreshNextClass(); });
  dialog.addEventListener('class-calendar-saved', () => { void refreshNextClass(); });
  window.addEventListener('focus', () => { void refreshNextClass(); });
  void refreshNextClass();
  const currentRange = () => {
    const first = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
    const start = new Date(first);
    start.setDate(start.getDate() - first.getDay());
    const end = new Date(start);
    end.setDate(end.getDate() + 41);
    return { fromDate: dateKey(start), toDate: dateKey(end) };
  };
  const readRange = async (fromDate, toDate) => {
    const response = await api.getClassCalendar({ fromDate, toDate });
    if (!response || response.ok !== true) throw new Error(response?.error || '캘린더를 읽지 못했습니다.');
    snapshot = response;
    byId('classCalendarNotification').textContent = response.notificationSupported ? '하루 전 알림 사용 가능' : 'Windows 알림 지원 상태 확인 필요';
    return response;
  };
  const safeButton = (label, className, action, dataset = {}) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = className || '';
    for (const [key, value] of Object.entries(dataset)) button.dataset[key] = value;
    button.addEventListener('click', action);
    return button;
  };
  const formatTime = (value) => String(value || '').slice(0, 5);
  function occurrenceForDate(date) {
    return (snapshot.occurrences || []).filter((item) => item.date === date);
  }
  function renderDays() {
    const range = currentRange();
    const base = parseDate(range.fromDate);
    const monthTitle = currentMonth.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long' });
    byId('classCalendarMonth').textContent = monthTitle;
    const days = byId('classCalendarDays');
    days.replaceChildren();
    for (let index = 0; index < 42; index += 1) {
      const date = new Date(base);
      date.setDate(base.getDate() + index);
      const key = dateKey(date);
      const items = occurrenceForDate(key);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'classCalendarDay' + (date.getMonth() !== currentMonth.getMonth() ? ' otherMonth' : '') + (key === selectedDate ? ' selected' : '') + (key === dateKey(new Date()) ? ' today' : '');
      button.setAttribute('role', 'gridcell');
      button.setAttribute('aria-label', key + (items.length ? ', 수업 ' + items.length + '개' : ', 수업 없음'));
      button.innerHTML = '<span class="dayNumber">' + String(date.getDate()) + '</span>' + (items.length ? '<span class="dayCount">' + items.length + '개 수업</span>' : '');
      button.addEventListener('click', () => { selectedDate = key; renderDays(); renderEvents(); });
      days.append(button);
    }
  }
  function renderEvents() {
    const host = byId('classCalendarEvents');
    host.replaceChildren();
    const heading = document.createElement('h3');
    heading.textContent = selectedDate + ' 수업 일정';
    host.append(heading);
    const items = occurrenceForDate(selectedDate);
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'classCalendarEmpty';
      empty.textContent = '이 날짜에 등록된 수업이 없습니다.';
      host.append(empty);
      return;
    }
    for (const occurrence of items) {
      const card = document.createElement('article');
      card.className = 'classEventItem';
      card.dataset.occurrenceKey = occurrence.occurrenceKey;
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = occurrence.title;
      const details = document.createElement('p');
      details.textContent = formatTime(occurrence.time) + (occurrence.location ? ' · ' + occurrence.location : '') + (occurrence.exceptionType ? ' · 예외 적용' : '') + (occurrence.source?.schoolName ? ' · ' + occurrence.source.schoolName + ' 공식 공지' : '');
      info.append(title, details);
      const actions = document.createElement('div');
      actions.className = 'classEventActions';
      actions.append(safeButton('예외', '', () => openException(occurrence), { exception: occurrence.occurrenceKey }));
      card.append(info, actions);
      host.append(card);
    }
  }
  function repeatLabel(schedule) {
    if (schedule.recurrence === 'once') return schedule.startDate + ' 한 번';
    const labels = ['일', '월', '화', '수', '목', '금', '토'];
    return '매주 ' + schedule.weekdays.map((day) => labels[day]).join('·') + ' · 시작 ' + schedule.startDate + (schedule.endDate ? ' · 종료 ' + schedule.endDate : '');
  }
  function renderSchedules() {
    const host = byId('classScheduleList');
    host.replaceChildren();
    if (!snapshot.schedules.length) {
      const empty = document.createElement('div');
      empty.className = 'classCalendarEmpty';
      empty.textContent = '등록된 수업이 없습니다.';
      host.append(empty);
      return;
    }
    for (const schedule of snapshot.schedules) {
      const row = document.createElement('article');
      row.className = 'classScheduleItem';
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = schedule.title;
      const details = document.createElement('p');
      details.textContent = repeatLabel(schedule) + ' · ' + schedule.startTime + (schedule.location ? ' · ' + schedule.location : '') + (schedule.source?.schoolName ? ' · ' + schedule.source.schoolName + ' ' + schedule.source.term + ' 공식 공지' : '');
      info.append(title, details);
      const actions = document.createElement('div');
      actions.className = 'classScheduleActions';
      actions.append(safeButton('편집', '', () => openScheduleForm(schedule), { editSchedule: schedule.id }));
      actions.append(safeButton('삭제', '', () => removeSchedule(schedule.id), { deleteSchedule: schedule.id }));
      row.append(info, actions);
      host.append(row);
    }
  }
  async function refresh() {
    try {
      const range = currentRange();
      await readRange(range.fromDate, range.toDate);
      renderDays();
      renderEvents();
      renderSchedules();
      if (!snapshot.notificationSupported) setStatus('일정은 저장됩니다. 현재 Windows 알림을 사용할 수 없거나 OS 알림 설정이 꺼져 있습니다.', false);
      else setStatus('수업 일정이 캘린더와 하루 전 알림에 함께 반영됩니다.');
      return snapshot;
    } catch (error) {
      setStatus(error.message || error, true);
      return null;
    }
  }
  function clearScheduleForm() {
    byId('classScheduleForm').reset();
    byId('classScheduleId').value = '';
    byId('classScheduleDuration').value = '60';
    byId('classScheduleFormTitle').textContent = '수업 일정 추가';
    byId('classScheduleWeekdaysWrap').hidden = true;
    byId('classScheduleEndDateWrap').hidden = true;
  }
  function openScheduleForm(schedule = null) {
    byId('classExamScanForm').hidden = true;
    const form = byId('classScheduleForm');
    clearScheduleForm();
    form.hidden = false;
    if (schedule) {
      byId('classScheduleId').value = schedule.id;
      byId('classScheduleTitle').value = schedule.title;
      byId('classScheduleInstructor').value = schedule.instructor || '';
      byId('classScheduleLocation').value = schedule.location || '';
      byId('classScheduleStartDate').value = schedule.startDate;
      byId('classScheduleStartTime').value = schedule.startTime;
      byId('classScheduleDuration').value = schedule.durationMinutes;
      byId('classScheduleRecurrence').value = schedule.recurrence;
      byId('classScheduleEndDate').value = schedule.endDate || '';
      for (const checkbox of byId('classScheduleWeekdays').querySelectorAll('input[type=checkbox]')) checkbox.checked = schedule.weekdays.includes(Number(checkbox.value));
      byId('classScheduleFormTitle').textContent = '수업 일정 편집';
    } else {
      byId('classScheduleStartDate').value = dateKey(new Date());
      byId('classScheduleStartTime').value = String(new Date().getHours()).padStart(2, '0') + ':' + String(new Date().getMinutes()).padStart(2, '0');
    }
    toggleRecurrence();
    byId('classScheduleTitle').focus();
  }
  function toggleRecurrence() {
    const weekly = byId('classScheduleRecurrence').value === 'weekly';
    byId('classScheduleWeekdaysWrap').hidden = !weekly;
    byId('classScheduleEndDateWrap').hidden = !weekly;
    if (weekly && !byId('classScheduleWeekdays').querySelector('input:checked')) {
      const weekday = parseDate(byId('classScheduleStartDate').value).getDay();
      const target = byId('classScheduleWeekdays').querySelector('input[value="' + weekday + '"]');
      if (target) target.checked = true;
    }
  }
  function openException(occurrence) {
    byId('classExceptionScheduleId').value = occurrence.scheduleId;
    byId('classExceptionOccurrenceDate').value = occurrence.baseDate;
    byId('classExceptionBase').textContent = occurrence.title + ' · 원래 수업 ' + occurrence.baseDate + ' ' + occurrence.time;
    byId('classExceptionType').value = 'skip';
    byId('classExceptionDate').value = occurrence.date;
    byId('classExceptionTime').value = occurrence.time;
    byId('classExceptionLocation').value = occurrence.location || '';
    byId('classExceptionForm').hidden = false;
    byId('classExceptionDate').disabled = true;
    byId('classExceptionTime').disabled = true;
    byId('classExceptionLocation').disabled = true;
  }
  function toggleExceptionFields() {
    const moving = byId('classExceptionType').value === 'move';
    byId('classExceptionDate').disabled = !moving;
    byId('classExceptionTime').disabled = !moving;
    byId('classExceptionLocation').disabled = !moving;
  }
  async function removeSchedule(id) {
    if (!window.confirm('이 수업 일정을 삭제할까요? 반복 일정이면 앞으로의 모든 회차도 삭제됩니다.')) return;
    const result = await api.deleteClassSchedule(id);
    if (!result?.ok) { setStatus(result?.error || '일정을 삭제하지 못했습니다.', true); return; }
    setStatus('수업 일정과 남은 알림을 삭제했습니다.');
    await refresh();
  }
  async function openExamScanForm() {
    byId('classScheduleForm').hidden = true;
    const form = byId('classExamScanForm');
    form.hidden = false;
    const profileResult = await api.getScholarshipProfile?.().catch(() => ({}));
    const profile = profileResult?.profile || profileResult || {};
    const now = new Date();
    const defaultTerm = now.getFullYear() + '-' + (now.getMonth() >= 7 ? '2' : '1');
    if (!byId('examScanSchool').value) byId('examScanSchool').value = profile.university || '';
    if (!byId('examScanCampus').value) byId('examScanCampus').value = profile.campus || '';
    if (!byId('examScanTerm').value) byId('examScanTerm').value = defaultTerm;
    if (!byId('examScanSharedUrl').value) byId('examScanSharedUrl').value = localStorage.getItem('careerDesk.sharedScheduleServer') || '';
    byId('examScanSchool').focus();
  }
  dialog.addEventListener('close', () => window.secomSyncBrowserBounds?.());
  byId('classCalendarClose').addEventListener('click', () => dialog.close());
  byId('classCalendarAdd').addEventListener('click', () => openScheduleForm());
  byId('classCalendarScanExam').addEventListener('click', () => void openExamScanForm());
  byId('classExamScanCancel').addEventListener('click', () => { byId('classExamScanForm').hidden = true; });
  for (const presetBtn of byId('classExamScanForm').querySelectorAll('.classPresetBtn')) {
    presetBtn.addEventListener('click', () => {
      byId('examScanSchool').value = presetBtn.dataset.school || '';
      byId('examScanCampus').value = presetBtn.dataset.campus || '';
      byId('examScanUrl').value = presetBtn.dataset.url || '';
    });
  }
  byId('classExamScanForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const schoolName = byId('examScanSchool').value.trim();
    const campus = byId('examScanCampus').value.trim();
    const term = byId('examScanTerm').value.trim();
    const sourceUrl = byId('examScanUrl').value.trim();
    const sharedServer = byId('examScanSharedUrl').value.trim();
    if (!schoolName || !term || !sourceUrl) return;
    const submitBtn = byId('classExamScanSubmit');
    submitBtn.disabled = true;
    setStatus('학교 공식 공지에서 표 형식의 시험 일정만 확인하고 있습니다.');
    try {
      const result = await api.scanOfficialExamNotice({
        sourceUrl,
        schoolId: schoolName.toLocaleLowerCase().replace(/\s+/g, ''),
        schoolName,
        campus,
        term,
      });
      if (!result?.ok) { setStatus(result?.error || '공식 시험 일정을 읽지 못했습니다.', true); return; }
      const calendarEvents = result.candidates.filter((item) => item?.date && item?.startTime && item?.course && item?.source?.url && item?.source?.hash);
      const imported = calendarEvents.length ? await api.importOfficialExamSchedules(calendarEvents) : { ok: true, imported: 0 };
      let shared = null;
      if (sharedServer) {
        localStorage.setItem('careerDesk.sharedScheduleServer', sharedServer);
        shared = await api.syncSharedExamCatalog({
          baseUrl: sharedServer, events: calendarEvents,
          schoolId: schoolName.toLocaleLowerCase().replace(/\s+/g, ''), campus, term,
        });
      }
      if (!imported.ok) { setStatus(imported.error || '확인된 일정의 캘린더 등록에 실패했습니다.', true); return; }
      let sharedImported = 0;
      const verifiedShared = Array.isArray(shared?.verifiedMatches) ? shared.verifiedMatches : [];
      if (verifiedShared.length) {
        const sharedImport = await api.importOfficialExamSchedules(verifiedShared);
        if (sharedImport?.ok) sharedImported = sharedImport.imported || 0;
      }
      byId('classExamScanForm').hidden = true;
      await refresh();
      const pending = result.candidates.filter((item) => item.requiresReview === true).length + result.skippedRows.length;
      const imageNote = result.unsupportedVisualContent ? ' 이미지로만 된 일정은 자동 등록하지 않았습니다.' : '';
      const sharedNote = shared?.ok ? ' 같은 학교 공유 목록 ' + shared.events.length + '개를 동기화했고, 원본 재확인된 ' + sharedImported + '개를 캘린더에 반영했습니다. 재확인 전인 ' + shared.unverifiedCount + '개는 보류했습니다.' : (shared ? ' 공유 실패: ' + shared.error : '');
      const venueNote = calendarEvents.some((item) => item.requiresReview === true) ? ' 고사장이 공개되지 않은 일정은 “고사장 확인 필요”로 캘린더 초안 등록했습니다.' : '';
      setStatus(imported.imported + '개 시험 일정을 공식 출처와 함께 캘린더에 등록했습니다. 확인이 더 필요한 항목 ' + pending + '개.' + venueNote + imageNote + (result.sourceUrl ? ' 출처: ' + result.sourceUrl : '') + sharedNote);
    } finally {
      submitBtn.disabled = false;
    }
  });
  byId('classScheduleCancel').addEventListener('click', () => { byId('classScheduleForm').hidden = true; clearScheduleForm(); });
  byId('classScheduleRecurrence').addEventListener('change', toggleRecurrence);
  byId('classScheduleStartDate').addEventListener('change', toggleRecurrence);
  byId('classCalendarPrevious').addEventListener('click', async () => { currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1); selectedDate = dateKey(currentMonth); await refresh(); });
  byId('classCalendarNext').addEventListener('click', async () => { currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1); selectedDate = dateKey(currentMonth); await refresh(); });
  byId('classScheduleForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = byId('classScheduleId').value;
    const payload = {
      id: id || undefined,
      title: byId('classScheduleTitle').value,
      instructor: byId('classScheduleInstructor').value,
      location: byId('classScheduleLocation').value,
      startDate: byId('classScheduleStartDate').value,
      startTime: byId('classScheduleStartTime').value,
      durationMinutes: Number(byId('classScheduleDuration').value),
      recurrence: byId('classScheduleRecurrence').value,
      endDate: byId('classScheduleEndDate').value,
      weekdays: byId('classScheduleRecurrence').value === 'weekly'
        ? [...byId('classScheduleWeekdays').querySelectorAll('input:checked')].map((input) => Number(input.value))
        : [],
      exceptions: snapshot.schedules.find((item) => item.id === id)?.exceptions || {},
      source: snapshot.schedules.find((item) => item.id === id)?.source || null,
    };
    const result = await api.saveClassSchedule(payload);
    if (!result?.ok) { setStatus(result?.error || '수업 일정을 저장하지 못했습니다.', true); return; }
    byId('classScheduleForm').hidden = true;
    clearScheduleForm();
    selectedDate = payload.startDate;
    currentMonth = new Date(parseDate(payload.startDate).getFullYear(), parseDate(payload.startDate).getMonth(), 1);
    setStatus('수업 일정이 캘린더에 저장되고 알림이 연결되었습니다.');
    dialog.dispatchEvent(new CustomEvent('class-calendar-saved'));
    await refresh();
  });
  byId('classExceptionType').addEventListener('change', toggleExceptionFields);
  byId('classExceptionCancel').addEventListener('click', () => { byId('classExceptionForm').hidden = true; });
  byId('classExceptionForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const type = byId('classExceptionType').value;
    const exception = type === 'skip'
      ? { type: 'skip' }
      : { type: 'move', date: byId('classExceptionDate').value, time: byId('classExceptionTime').value, location: byId('classExceptionLocation').value };
    const result = await api.setClassScheduleException({
      scheduleId: byId('classExceptionScheduleId').value,
      occurrenceDate: byId('classExceptionOccurrenceDate').value,
      exception,
    });
    if (!result?.ok) { setStatus(result?.error || '예외를 저장하지 못했습니다.', true); return; }
    byId('classExceptionForm').hidden = true;
    setStatus(type === 'skip' ? '선택한 회차를 캘린더와 알림에서 제외했습니다.' : '선택한 회차의 일정과 알림을 변경했습니다.');
    await refresh();
  });
  byId('classExceptionClear').addEventListener('click', async () => {
    const result = await api.clearClassScheduleException({
      scheduleId: byId('classExceptionScheduleId').value,
      occurrenceDate: byId('classExceptionOccurrenceDate').value,
    });
    if (!result?.ok) { setStatus(result?.error || '예외를 제거하지 못했습니다.', true); return; }
    byId('classExceptionForm').hidden = true;
    setStatus('예외를 제거하고 원래 반복 일정으로 복원했습니다.');
    await refresh();
  });
  function renderCurrentSnapshot() {
    renderDays(); renderEvents(); renderSchedules();
  }
  const ui = {
    version: '1.0.0',
    open: async () => {
      if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
      window.secomSyncBrowserBounds?.();
      return refresh();
    },
    close: () => dialog.close(),
    refresh,
    getSnapshot: () => snapshot,
    renderCurrentSnapshot,
    runSmoke: async () => {
      const originalConfirm = window.confirm;
      window.confirm = () => true;
      const now = new Date();
      const tomorrow = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      const time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      const weekday = parseDate(tomorrow).getDay();
      const title = 'Synthetic class calendar QA';
      try {
        await ui.open();
        byId('classCalendarAdd').click();
        byId('classScheduleTitle').value = title;
        byId('classScheduleInstructor').value = 'Synthetic instructor';
        byId('classScheduleLocation').value = 'QA room';
        byId('classScheduleStartDate').value = tomorrow;
        byId('classScheduleStartTime').value = time;
        byId('classScheduleDuration').value = '60';
        byId('classScheduleRecurrence').value = 'weekly';
        toggleRecurrence();
        for (const checkbox of byId('classScheduleWeekdays').querySelectorAll('input[type=checkbox]')) checkbox.checked = Number(checkbox.value) === weekday;
        await new Promise((resolve) => { dialog.addEventListener('class-calendar-saved', resolve, { once: true }); byId('classScheduleForm').requestSubmit(); });
        let saved = await api.getClassCalendar({ fromDate: tomorrow, toDate: addDays(tomorrow, 7) });
        const created = saved.schedules.find((item) => item.title === title);
        const firstOccurrence = saved.occurrences.find((item) => item.scheduleId === created?.id && item.baseDate === tomorrow);
        const addAndSync = Boolean(created && firstOccurrence && firstOccurrence.title === title);
        byId('classCalendarMonth').textContent;
        const editedTitle = title + ' edited';
        const editButton = document.querySelector('[data-edit-schedule="' + created.id + '"]');
        editButton?.click();
        byId('classScheduleTitle').value = editedTitle;
        await new Promise((resolve) => { dialog.addEventListener('class-calendar-saved', resolve, { once: true }); byId('classScheduleForm').requestSubmit(); });
        saved = await api.getClassCalendar({ fromDate: tomorrow, toDate: addDays(tomorrow, 7) });
        const edited = saved.schedules.find((item) => item.id === created.id);
        const editWorks = edited?.title === editedTitle;
        const movedDate = addDays(tomorrow, 1);
        const moved = await api.setClassScheduleException({ scheduleId: created.id, occurrenceDate: tomorrow, exception: { type: 'move', date: movedDate, time } });
        const moveRead = await api.getClassCalendar({ fromDate: tomorrow, toDate: addDays(tomorrow, 7) });
        const exceptionWorks = moved.ok && !moveRead.occurrences.some((item) => item.baseDate === tomorrow && item.scheduleId === created.id && item.date === tomorrow) && moveRead.occurrences.some((item) => item.baseDate === tomorrow && item.scheduleId === created.id && item.date === movedDate);
        await api.setClassScheduleException({ scheduleId: created.id, occurrenceDate: tomorrow, exception: { type: 'skip' } });
        const skipRead = await api.getClassCalendar({ fromDate: tomorrow, toDate: addDays(tomorrow, 7) });
        const cancelWorks = !skipRead.occurrences.some((item) => item.scheduleId === created.id && item.baseDate === tomorrow);
        await api.clearClassScheduleException({ scheduleId: created.id, occurrenceDate: tomorrow });
        const clearRead = await api.getClassCalendar({ fromDate: tomorrow, toDate: addDays(tomorrow, 7) });
        const clearWorks = clearRead.occurrences.some((item) => item.scheduleId === created.id && item.baseDate === tomorrow);
        const deleteResult = await api.deleteClassSchedule(created.id);
        const afterDelete = await api.getClassCalendar({ fromDate: tomorrow, toDate: addDays(tomorrow, 7) });
        const deleteWorks = deleteResult.ok && !afterDelete.schedules.some((item) => item.id === created.id);
        const dialogVisible = dialog.open && Boolean(byId('classCalendarDays') && byId('classScheduleList'));
        return {
          saved: Boolean(created && firstOccurrence),
          editWorks,
          exceptionWorks,
          cancelWorks,
          clearWorks,
          deleteWorks,
          dialogVisible,
        };
      } finally {
        window.confirm = originalConfirm;
        if (dialog.open) dialog.close();
      }
    },
  };
  window.secomClassCalendarUi = ui;
  openButton.addEventListener('click', () => ui.open().catch((error) => setStatus(error.message || '캘린더를 열지 못했습니다.', true)));
})();
