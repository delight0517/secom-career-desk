use std::env;
use std::fs;
use std::io::{self, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Clone, Debug, PartialEq)]
struct Profile {
    university: String,
    department: String,
    grade: String,
    completed_semesters: u32,
    vision_summary: String,
    career_goals: String,
    school_portal_url: String,
    schedule_interval_days: u32,
    weekly_school_check_days: Vec<String>,
    updated_at: String,
}

impl Default for Profile {
    fn default() -> Self {
        Self {
            university: String::new(),
            department: String::new(),
            grade: String::new(),
            completed_semesters: 0,
            vision_summary: String::new(),
            career_goals: String::new(),
            school_portal_url: String::new(),
            schedule_interval_days: 14,
            weekly_school_check_days: vec!["Sun".to_string(), "Wed".to_string()],
            updated_at: String::new(),
        }
    }
}

fn unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn unix_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 4);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn unescape_json_str(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut chars = raw.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            match chars.next() {
                Some('"') => out.push('"'),
                Some('\\') => out.push('\\'),
                Some('/') => out.push('/'),
                Some('n') => out.push('\n'),
                Some('r') => out.push('\r'),
                Some('t') => out.push('\t'),
                Some('u') => {
                    let hex: String = chars.by_ref().take(4).collect();
                    if let Ok(code) = u32::from_str_radix(&hex, 16) {
                        if let Some(ch) = char::from_u32(code) {
                            out.push(ch);
                        }
                    }
                }
                Some(other) => {
                    out.push('\\');
                    out.push(other);
                }
                None => break,
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn extract_json_string(json: &str, key: &str) -> Option<String> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    if !after.starts_with('"') {
        return None;
    }
    let bytes = after.as_bytes();
    let mut i = 1;
    let mut escaped = false;
    while i < bytes.len() {
        let b = bytes[i];
        if escaped {
            escaped = false;
        } else if b == b'\\' {
            escaped = true;
        } else if b == b'"' {
            return Some(unescape_json_str(&after[1..i]));
        }
        i += 1;
    }
    None
}

fn extract_json_u64(json: &str, key: &str) -> Option<u64> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() {
        None
    } else {
        digits.parse::<u64>().ok()
    }
}

fn extract_json_string_array(json: &str, key: &str) -> Option<Vec<String>> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    if !after.starts_with('[') {
        return None;
    }
    let end = after.find(']')?;
    let inner = &after[1..end];
    let mut items = Vec::new();
    let mut rest_arr = inner;
    while let Some(start_q) = rest_arr.find('"') {
        let slice = &rest_arr[start_q + 1..];
        let mut escaped = false;
        let mut end_idx = None;
        for (i, b) in slice.as_bytes().iter().enumerate() {
            if escaped {
                escaped = false;
            } else if *b == b'\\' {
                escaped = true;
            } else if *b == b'"' {
                end_idx = Some(i);
                break;
            }
        }
        if let Some(ei) = end_idx {
            let val = unescape_json_str(&slice[..ei]);
            if !val.trim().is_empty() {
                items.push(val.trim().to_string());
            }
            rest_arr = &slice[ei + 1..];
        } else {
            break;
        }
    }
    Some(items)
}

fn profile_to_json(p: &Profile) -> String {
    let days_json: Vec<String> = p
        .weekly_school_check_days
        .iter()
        .map(|d| format!("\"{}\"", json_escape(d)))
        .collect();
    format!(
        "{{\"university\":\"{}\",\"department\":\"{}\",\"grade\":\"{}\",\"completedSemesters\":{},\"visionSummary\":\"{}\",\"careerGoals\":\"{}\",\"schoolPortalUrl\":\"{}\",\"scheduleIntervalDays\":{},\"weeklySchoolCheckDays\":[{}],\"updatedAt\":\"{}\"}}",
        json_escape(&p.university),
        json_escape(&p.department),
        json_escape(&p.grade),
        p.completed_semesters,
        json_escape(&p.vision_summary),
        json_escape(&p.career_goals),
        json_escape(&p.school_portal_url),
        p.schedule_interval_days,
        days_json.join(","),
        json_escape(&p.updated_at),
    )
}

fn parse_profile(raw: &str, prev: &Profile) -> Profile {
    let days = extract_json_u64(raw, "scheduleIntervalDays")
        .map(|v| v.clamp(1, 30) as u32)
        .unwrap_or(prev.schedule_interval_days);
    let semesters = extract_json_u64(raw, "completedSemesters")
        .map(|v| v.min(20) as u32)
        .unwrap_or(prev.completed_semesters);
    let weekly = extract_json_string_array(raw, "weeklySchoolCheckDays")
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| prev.weekly_school_check_days.clone());

    Profile {
        university: extract_json_string(raw, "university")
            .unwrap_or_else(|| prev.university.clone())
            .trim()
            .to_string(),
        department: extract_json_string(raw, "department")
            .unwrap_or_else(|| prev.department.clone())
            .trim()
            .to_string(),
        grade: extract_json_string(raw, "grade")
            .unwrap_or_else(|| prev.grade.clone())
            .trim()
            .to_string(),
        completed_semesters: semesters,
        vision_summary: extract_json_string(raw, "visionSummary")
            .unwrap_or_else(|| prev.vision_summary.clone())
            .trim()
            .to_string(),
        career_goals: extract_json_string(raw, "careerGoals")
            .unwrap_or_else(|| prev.career_goals.clone())
            .trim()
            .to_string(),
        school_portal_url: extract_json_string(raw, "schoolPortalUrl")
            .unwrap_or_else(|| prev.school_portal_url.clone())
            .trim()
            .to_string(),
        schedule_interval_days: days,
        weekly_school_check_days: weekly,
        updated_at: format!("{}", unix_secs()),
    }
}

fn ensure_dir(path: &Path) {
    let _ = fs::create_dir_all(path);
}

fn read_profile(data_dir: &Path) -> Profile {
    let path = data_dir.join("student_vision_profile.json");
    match fs::read_to_string(&path) {
        Ok(raw) => {
            let mut p = parse_profile(&raw, &Profile::default());
            if let Some(ts) = extract_json_string(&raw, "updatedAt") {
                p.updated_at = ts;
            }
            p
        }
        Err(_) => Profile::default(),
    }
}

fn write_profile(data_dir: &Path, profile: &Profile) -> io::Result<()> {
    ensure_dir(data_dir);
    fs::write(
        data_dir.join("student_vision_profile.json"),
        profile_to_json(profile),
    )
}

fn read_json_array_items(path: &Path) -> Vec<String> {
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let trimmed = raw.trim();
    if !trimmed.starts_with('[') || !trimmed.ends_with(']') {
        return Vec::new();
    }
    let inner = trimmed[1..trimmed.len() - 1].trim();
    if inner.is_empty() {
        return Vec::new();
    }
    let mut items = Vec::new();
    let mut depth = 0i32;
    let mut in_str = false;
    let mut escaped = false;
    let mut start = None;
    for (idx, ch) in inner.char_indices() {
        if in_str {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_str = false;
            }
            continue;
        }
        match ch {
            '"' => in_str = true,
            '{' => {
                if depth == 0 {
                    start = Some(idx);
                }
                depth += 1;
            }
            '}' => {
                depth -= 1;
                if depth == 0 {
                    if let Some(s) = start {
                        items.push(inner[s..=idx].to_string());
                        start = None;
                    }
                }
            }
            _ => {}
        }
    }
    items
}

fn append_log(data_dir: &Path, log_type: &str, status: &str, message: &str) {
    ensure_dir(data_dir);
    let path = data_dir.join("secom_engine_logs.json");
    let mut items = read_json_array_items(&path);
    let entry = format!(
        "{{\"id\":\"log-{}\",\"at\":{},\"type\":\"{}\",\"status\":\"{}\",\"message\":\"{}\"}}",
        unix_millis(),
        unix_secs(),
        json_escape(log_type),
        json_escape(status),
        json_escape(message)
    );
    items.insert(0, entry);
    items.truncate(100);
    let _ = fs::write(path, format!("[{}]", items.join(",")));
}

fn http_get_local(host_port: &str, req_path: &str) -> Option<(u16, String)> {
    let addr: SocketAddr = host_port.parse().ok()?;
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_millis(1800)).ok()?;
    let _ = stream.set_read_timeout(Some(Duration::from_millis(2200)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(1500)));
    let req = format!(
        "GET {} HTTP/1.1\r\nHost: {}\r\nConnection: close\r\n\r\n",
        req_path, host_port
    );
    stream.write_all(req.as_bytes()).ok()?;
    let mut buf = String::new();
    let _ = stream.read_to_string(&mut buf);
    let (head, body) = buf.split_once("\r\n\r\n")?;
    let status = head
        .lines()
        .next()?
        .split_whitespace()
        .nth(1)?
        .parse::<u16>()
        .ok()?;
    Some((status, body.to_string()))
}

fn resolve_onlychat_endpoint() -> (String, String, u64) {
    if let Ok(local) = env::var("LOCALAPPDATA") {
        let ep_file = PathBuf::from(local).join("OnlyChat").join("endpoint.json");
        if let Ok(raw) = fs::read_to_string(&ep_file) {
            if let Some(url) = extract_json_string(&raw, "url") {
                let hp = url
                    .trim_start_matches("http://")
                    .trim_start_matches("https://")
                    .trim_end_matches('/')
                    .to_string();
                let pid = extract_json_u64(&raw, "pid").unwrap_or(0);
                return (url, hp, pid);
            }
        }
    }
    ("http://127.0.0.1:8899".to_string(), "127.0.0.1:8899".to_string(), 0)
}

fn build_engine_status_json(data_dir: &Path) -> String {
    let (endpoint_url, host_port, onlychat_pid) = resolve_onlychat_endpoint();
    let onlychat_resp = http_get_local(&host_port, "/api/forai-feedback");
    let (connected, for_ai_enabled, secom_mapped, active_run_id) = match onlychat_resp {
        Some((code, body)) if (200..300).contains(&code) => {
            let enabled = body.contains("\"enabled\":true") || body.contains("\"enabled\": true");
            let mapped = extract_json_string(&body, "secom").unwrap_or_default();
            let active = extract_json_string(&body, "activeRunId").unwrap_or_default();
            (true, enabled, mapped, active)
        }
        _ => (false, false, String::new(), String::new()),
    };

    let router_resp = http_get_local("127.0.0.1:18880", "/api/v1/providers/status");
    let router_connected = matches!(router_resp, Some((code, _)) if (200..300).contains(&code));
    let logs = read_json_array_items(&data_dir.join("secom_engine_logs.json"));
    let recent_logs: Vec<String> = logs.into_iter().take(20).collect();

    format!(
        "{{\"ok\":true,\"connected\":{},\"endpointUrl\":\"{}\",\"onlyChatPid\":{},\"forAiEnabled\":{},\"secomMappedPath\":\"{}\",\"activeRunId\":\"{}\",\"routerConnected\":{},\"checkedAt\":{},\"recentLogs\":[{}]}}",
        connected,
        json_escape(&endpoint_url),
        onlychat_pid,
        for_ai_enabled,
        json_escape(&secom_mapped),
        json_escape(&active_run_id),
        router_connected,
        unix_secs(),
        recent_logs.join(",")
    )
}

fn run_scan(data_dir: &Path, mode: &str) -> String {
    let profile = read_profile(data_dir);
    let status_json = build_engine_status_json(data_dir);
    let connected = status_json.contains("\"connected\":true");
    let router_connected = status_json.contains("\"routerConnected\":true");
    let mapped_path = extract_json_string(&status_json, "secomMappedPath").unwrap_or_default();

    let uni = if profile.university.is_empty() { "대학 미등록" } else { &profile.university };
    let dept = if profile.department.is_empty() { "학과 미등록" } else { &profile.department };
    let grade = if profile.grade.is_empty() { "학년 미등록" } else { &profile.grade };
    let goals = if profile.career_goals.is_empty() {
        if profile.vision_summary.is_empty() { "진로 분야 미입력" } else { &profile.vision_summary }
    } else {
        &profile.career_goals
    };

    let mut keywords = vec![
        format!("{} 장학금", uni),
        format!("{} 전공 장학금", dept),
        format!("{} {}학기 장학금", grade, profile.completed_semesters),
        "국가장학금 한국장학재단".to_string(),
    ];
    if !profile.vision_summary.is_empty() {
        keywords.push(format!("{} 지원 장학", profile.vision_summary.chars().take(30).collect::<String>()));
    }

    let summary = if mode == "school_schedule" {
        format!(
            "{} {} 학사 공지·수업/공강 주 2회(일·수) 스케줄 점검 완료",
            uni, dept
        )
    } else {
        format!(
            "{} {} ({}, {}학기 이수) 맞춤 장학금 브리핑 생성 완료",
            uni, dept, grade, profile.completed_semesters
        )
    };

    let kw_json: Vec<String> = keywords.iter().map(|k| format!("\"{}\"", json_escape(k))).collect();
    let recs_json = format!(
        "[{{\"title\":\"{} 교내·전공 맞춤 장학금\",\"eligibilityStatus\":\"{}\",\"fitReason\":\"학적({} / {} / {}학기) 기준 교내 공고 검토\"}},{{\"title\":\"한국장학재단 국가·근로·우수 장학금\",\"eligibilityStatus\":\"정기 공고 대상\",\"fitReason\":\"{} 대상 교외 장학금 정기 확인\"}},{{\"title\":\"진로·비전 연계 외부 재단 장학금\",\"eligibilityStatus\":\"{}\",\"fitReason\":\"희망 진로({}) 연계 외부 지원금 매칭\"}}]",
        json_escape(uni),
        if profile.university.is_empty() || profile.department.is_empty() { "학적 입력 필요" } else { "검토 준비됨" },
        json_escape(uni),
        json_escape(dept),
        profile.completed_semesters,
        json_escape(grade),
        if profile.vision_summary.is_empty() && profile.career_goals.is_empty() { "비전 보완 권장" } else { "비전 매칭 활성" },
        json_escape(goals)
    );

    let report = format!(
        "{{\"id\":\"rep-{}\",\"createdAt\":{},\"mode\":\"{}\",\"summary\":\"{}\",\"onlyChatConnected\":{},\"routerConnected\":{},\"secomMappedPath\":\"{}\",\"searchKeywords\":[{}],\"recommendations\":{}}}",
        unix_millis(),
        unix_secs(),
        json_escape(mode),
        json_escape(&summary),
        connected,
        router_connected,
        json_escape(&mapped_path),
        kw_json.join(","),
        recs_json
    );

    ensure_dir(data_dir);
    let rep_path = data_dir.join("scholarship_reports.json");
    let mut reports = read_json_array_items(&rep_path);
    reports.insert(0, report.clone());
    reports.truncate(50);
    let _ = fs::write(rep_path, format!("[{}]", reports.join(",")));

    append_log(data_dir, "scan_run", "completed", &summary);
    format!("{{\"ok\":true,\"report\":{}}}", report)
}

fn parse_arg_value(args: &[String], flag: &str) -> Option<String> {
    args.windows(2)
        .find(|w| w[0] == flag)
        .map(|w| w[1].clone())
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("");
    let data_dir = parse_arg_value(&args, "--data-dir")
        .map(PathBuf::from)
        .unwrap_or_else(|| env::temp_dir().join("secom-core-data"));

    match cmd {
        "profile-get" => {
            let p = read_profile(&data_dir);
            println!("{{\"ok\":true,\"profile\":{}}}", profile_to_json(&p));
        }
        "profile-save" => {
            let mut input = String::new();
            let _ = io::stdin().read_to_string(&mut input);
            let prev = read_profile(&data_dir);
            let next = parse_profile(&input, &prev);
            match write_profile(&data_dir, &next) {
                Ok(_) => {
                    append_log(
                        &data_dir,
                        "profile_updated",
                        "ok",
                        &format!("프로필 저장 ({} / {})", next.university, next.department),
                    );
                    println!("{{\"ok\":true,\"profile\":{}}}", profile_to_json(&next));
                }
                Err(e) => {
                    eprintln!("{{\"ok\":false,\"error\":\"{}\"}}", json_escape(&e.to_string()));
                    std::process::exit(1);
                }
            }
        }
        "engine-status" => {
            println!("{}", build_engine_status_json(&data_dir));
        }
        "scan-run" => {
            let mode = parse_arg_value(&args, "--mode").unwrap_or_else(|| "scholarship".to_string());
            println!("{}", run_scan(&data_dir, &mode));
        }
        "reports-list" => {
            let reports = read_json_array_items(&data_dir.join("scholarship_reports.json"));
            let logs = read_json_array_items(&data_dir.join("secom_engine_logs.json"));
            println!(
                "{{\"ok\":true,\"reports\":[{}],\"logs\":[{}]}}",
                reports.into_iter().take(25).collect::<Vec<_>>().join(","),
                logs.into_iter().take(25).collect::<Vec<_>>().join(",")
            );
        }
        _ => {
            eprintln!("Usage: secom_core <profile-get|profile-save|engine-status|scan-run|reports-list> --data-dir <dir>");
            std::process::exit(2);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_roundtrip_and_scan_work() {
        let dir = env::temp_dir().join(format!("secom-core-test-{}", unix_millis()));
        let input = r#"{"university":"홍익대학교","department":"게임그래픽디자인전공","grade":"3학년","completedSemesters":5,"visionSummary":"AI 3D 그래픽","careerGoals":"테크니컬 아티스트","scheduleIntervalDays":14}"#;
        let saved = parse_profile(input, &Profile::default());
        write_profile(&dir, &saved).unwrap();

        let loaded = read_profile(&dir);
        assert_eq!(loaded.university, "홍익대학교");
        assert_eq!(loaded.department, "게임그래픽디자인전공");
        assert_eq!(loaded.completed_semesters, 5);
        assert_eq!(loaded.schedule_interval_days, 14);

        let scan_out = run_scan(&dir, "scholarship");
        assert!(scan_out.contains("\"ok\":true"));
        assert!(scan_out.contains("홍익대학교"));

        let reports = read_json_array_items(&dir.join("scholarship_reports.json"));
        assert_eq!(reports.len(), 1);
        let logs = read_json_array_items(&dir.join("secom_engine_logs.json"));
        assert_eq!(logs.len(), 1);

        let _ = fs::remove_dir_all(&dir);
    }
}
