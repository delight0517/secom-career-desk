#!/usr/bin/env python3
"""맞춤 협업 제안 묶음 만들기. 아무것도 보내지 않는다. LLM 호출 없음.

  verify  후보의 공식 페이지에서 '협업 제안을 받는다'는 문구를 확인
  build   중복·무관 업체를 빼고 초안 묶음 생성. 체험 링크가 없으면 초안을 만들지 않음
  lint    대기 중인 메일의 체험 링크·받는 주소 검사
  bounce  반송·거부된 주소를 발송 금지 목록에 기록
"""
import argparse, csv, html, json, re, sys, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser
from pathlib import Path
from urllib.parse import urlsplit

UA = "secom-proposal-check/1.0"
HERE = Path(__file__).resolve().parent
# '제안을 받는다'는 뜻의 문구만. '문의'나 '고객센터'만 있는 페이지는 통과하지 않는다.
INVITE = re.compile(
    r"(협업\s*(제안|문의|을\s*기다|를\s*기다)|제휴\s*(제안|문의)|입점\s*(제안|문의)|"
    r"작가\s*(협업|공모|모집)|전시\s*(공모|제안|대관\s*및\s*협업)|콜라보\s*(제안|문의)|"
    r"partnership\s+(inquir|proposal)|collaborat\w*\s+(with us|inquir|proposal)|open\s*call|"
    r"協業.{0,6}(相談|提案)|コラボ.{0,6}(募集|相談))", re.I)
REFUSE = re.compile(
    r"(제안|제휴|광고|영업).{0,14}(받지\s*않|사절|거절|정중히\s*사양)|이메일\s*(주소)?\s*무단\s*수집\s*(거부|금지)|営業.{0,10}お断り")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
FREE_DOMAINS = {"naver.com", "gmail.com", "daum.net", "hanmail.net", "kakao.com", "nate.com", "outlook.com"}
OUT_FIELDS = ["name", "category", "official_url", "demo", "contact", "invite_status", "invite_quote", "checked_on", "hook", "fit"]


def read_csv(path):
    if not path or not Path(path).exists():
        return []
    with open(path, encoding="utf-8-sig", newline="") as f:
        return [{(k or "").strip(): (v or "").strip() for k, v in r.items() if k} for r in csv.DictReader(f)]


def write_csv(path, rows, fields):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        # 수식으로 실행되는 셀 방지
        w.writerows([{k: ("'" + v if str(v) and str(v)[0] in "=+-@" else v) for k, v in r.items()} for r in rows])


def page_text(raw):
    raw = re.sub(r"(?is)<(script|style).*?</\1>", " ", raw)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw)))


def classify(text):
    """(status, 근거 문구, 같은 페이지의 이메일)"""
    refuse = REFUSE.search(text)
    if refuse:
        return "refused", refuse.group(0), ""
    hit = INVITE.search(text)
    if not hit:
        return "no_invite", "", ""
    quote = text[max(0, hit.start() - 30): hit.end() + 50].strip()
    near = text[max(0, hit.start() - 300): hit.end() + 500]
    mail = EMAIL.search(near) or EMAIL.search(text)
    return "ok", quote, mail.group(0) if mail else ""


def allowed(url, cache):
    p = urlsplit(url)
    root = f"{p.scheme}://{p.netloc}"
    if root not in cache:
        rp = urllib.robotparser.RobotFileParser(root + "/robots.txt")
        try:
            rp.read()
        except Exception:
            rp = None  # 규칙을 못 읽으면 가져오지 않는다
        cache[root] = rp
    return bool(cache[root]) and cache[root].can_fetch(UA, url)


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15) as r:
        body = r.read(2_000_000)
        enc = r.headers.get_content_charset() or "utf-8"
    return body.decode(enc, errors="replace")


def verify(args):
    rows, cache = read_csv(args.candidates), {}
    today = time.strftime("%Y-%m-%d")
    for r in rows:
        url = r.get("official_url", "")
        try:
            if urlsplit(url).scheme not in ("http", "https"):
                status, quote, mail = "no_url", "", ""
            elif not allowed(url, cache):
                status, quote, mail = "robots_unavailable_or_blocked", "", ""
            else:
                status, quote, mail = classify(page_text(fetch(url)))
        except Exception as e:
            status, quote, mail = "fetch_failed", type(e).__name__, ""
        r.update(invite_status=status, invite_quote=quote, checked_on=today)
        r["contact"] = r.get("contact") or mail
        time.sleep(args.delay)
    write_csv(args.out, rows, OUT_FIELDS)
    print(json.dumps(count(r["invite_status"] for r in rows), ensure_ascii=False))


def count(items):
    out = {}
    for i in items:
        out[i] = out.get(i, 0) + 1
    return out


def keys(name, contact, url):
    """중복 판단 키: 업체명, 이메일, 자체 도메인."""
    k = set()
    n = re.sub(r"[\W_]+", "", name or "").lower()
    if n:
        k.add("n:" + n)
    for m in EMAIL.findall(contact or ""):
        m = m.lower()
        k.add("e:" + m)
        d = m.split("@")[1]
        if d not in FREE_DOMAINS:
            k.add("d:" + d)
    host = urlsplit(url or "").netloc.lower().removeprefix("www.")
    # 협회·모음 사이트 주소는 서로 다른 업체가 함께 쓰므로 키로 쓰지 않는다
    if host and not host.endswith((".or.kr", ".go.kr")):
        k.add("d:" + host)
    return k


# 만든 사람만 열 수 있는 일이 잦은 곳. 로그아웃 상태를 자동으로 확인할 수 없어 항상 막는다.
PRIVATE_HOSTS = ("chatgpt.site", "claude.ai", "chatgpt.com", "docs.google.com", "drive.google.com")
GATE = re.compile(r"(no access|access denied|you don.t have access|sign in to continue|log ?in to continue|"
                  r"로그인(이|을)? ?(필요|해 ?주세요|후 이용)|접근 권한이 없|권한이 필요|ログインが必要|アクセス権限がありません)", re.I)
URL = re.compile(r"https?://[^\s<>\"'()\]]+[^\s<>\"'()\].,;:。、]")


def link_status(url):
    """ok: 로그인 없이 열림 / login: 로그인·권한 필요 / broken: 오류 / unchecked: 여기서 접속 못 함. ok만 보낼 수 있다."""
    host = (urlsplit(url).hostname or "").lower()
    if any(host == h or host.endswith("." + h) for h in PRIVATE_HOSTS):
        return "login"
    try:
        # 쿠키 없이 요청하므로 로그아웃 상태와 같다
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=15) as r:
            final, body = r.geturl(), r.read(500_000).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            return "login"
        return "broken" if e.code in (404, 410) or e.code >= 500 else "unchecked"
    except Exception:
        return "unchecked"
    if re.search(r"/(log-?in|sign-?in|auth)\b", urlsplit(final).path, re.I) or GATE.search(page_text(body)):
        return "login"
    return "ok"


def blocked_emails(block, ledgers):
    """발송 금지 주소: 금지 목록 + 장부에서 상태가 bounced인 줄"""
    out = {}
    for r in read_csv(block):
        out[r.get("email", "").lower()] = r.get("reason") or "발송 금지"
    for path in ledgers or []:
        for r in read_csv(path):
            if (r.get("상태") or r.get("status", "")).lower() == "bounced":
                for m in EMAIL.findall(r.get("업무 이메일") or r.get("contact", "")):
                    out[m.lower()] = "반송 이력"
    out.pop("", None)
    return out


def bounce(args):
    """실수 기록: 다음 실행부터 이 주소는 초안도 대기열도 통과하지 못한다."""
    m = EMAIL.fullmatch(args.email.strip())
    if not m:
        sys.exit("이메일 주소가 아닙니다")
    rows = read_csv(args.block)
    if m.group(0).lower() not in {r.get("email", "").lower() for r in rows}:
        rows.append({"email": m.group(0).lower(), "reason": args.reason, "date": time.strftime("%Y-%m-%d")})
        write_csv(args.block, rows, ["email", "reason", "date"])
    print(json.dumps({"blocked": len(rows)}))


def mail_status(domain):
    """ok: MX 있음 / none: 메일 서버 없음 / unchecked: 조회 실패 (DNS over HTTPS)"""
    try:
        q = urllib.parse.urlencode({"name": domain.encode("idna").decode(), "type": "MX"})
        req = urllib.request.Request("https://cloudflare-dns.com/dns-query?" + q,
                                     headers={"User-Agent": UA, "accept": "application/dns-json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            data = json.load(r)
    except Exception:
        return "unchecked"
    if data.get("Status") not in (0, 3):
        return "unchecked"
    # "0 ." 은 메일을 받지 않는다는 표시
    hosts = [a["data"].split()[-1] for a in data.get("Answer", []) if a.get("type") == 15]
    return "ok" if any(h != "." for h in hosts) else "none"


def address_problem(contact, blocked, checked):
    """받는 주소에 문제가 있으면 그 이유, 없으면 빈 문자열. 양식 접수(주소 없음)는 통과."""
    for m in EMAIL.findall(contact or ""):
        m = m.lower()
        if m in blocked:
            return "발송 금지 주소: " + blocked[m]
        domain = m.split("@")[1]
        if domain not in checked:
            checked[domain] = mail_status(domain)
        if checked[domain] == "none":
            return "받는 도메인에 메일 서버 없음"
        if checked[domain] == "unchecked":
            return "메일 서버 확인 못 함"
    return ""


def fitted(template, row):
    """받는 곳 전용 데모(candidates의 demo 칸)가 있으면 업종 기본 데모 대신 쓴다."""
    return {**template, "demo": row["demo"]} if row.get("demo") else template


def localized(template, lang):
    """받는 곳 언어의 (체험 링크, 제목, 본문). 없으면 (None, 고쳐야 할 이유)."""
    if lang in ("", "ko"):
        return (template.get("demo"), template["subject"], template["body"]), ""
    link = template.get("links", {}).get(lang)
    if not link:
        return None, f"체험 화면이 {lang} 언어를 지원하지 않음"
    if f"subject_{lang}" not in template or f"body_{lang}" not in template:
        return None, f"{lang} 메일 틀 없음"
    return (link, template[f"subject_{lang}"], template[f"body_{lang}"]), ""


def lint(args):
    """메일 본문에 등록된 체험 링크가 없는 줄을 찾는다. 업체 홈페이지 주소는 치지 않는다."""
    templates = json.loads(Path(args.templates).read_text(encoding="utf-8")).values()
    demos = [t["demo"] for t in templates if t.get("demo")]
    by_lang = {}
    for t in templates:
        for lang, link in t.get("links", {}).items():
            by_lang.setdefault(lang, []).append(link)
    rows = [r for r in read_csv(args.queue) if (r.get("상태") or r.get("status", "")).lower() not in ("hold", "sent")]
    bad, wrong_lang = [], []
    for r in rows:
        name, body = r.get("업체") or r.get("name"), r.get("메일 본문") or r.get("body") or ""
        lang = (r.get("언어") or r.get("lang") or "ko").lower()
        if lang != "ko":
            if not any(x in body for x in by_lang.get(lang, [])):
                wrong_lang.append(name)
        elif not any(d in body for d in demos):
            bad.append(name)
    blocked, checked, address = blocked_emails(args.block, args.ledger), {}, {}
    opened, status, closed = set(args.opened), {}, {}
    for r in rows:
        for url in URL.findall(r.get("메일 본문") or r.get("body") or ""):
            if url in opened:
                continue
            if url not in status:
                status[url] = link_status(url)
            if status[url] != "ok":
                closed.setdefault(r.get("업체") or r.get("name"), []).append(f"{url} ({status[url]})")
        why = address_problem(r.get("업무 이메일") or r.get("contact"), blocked, checked)
        if why:
            address[r.get("업체") or r.get("name")] = why
    print(json.dumps({"no_demo_link": bad, "wrong_language": wrong_lang, "closed_link": closed, "bad_address": address}, ensure_ascii=False))
    if bad or wrong_lang or closed or address:
        sys.exit(1)


def build(args):
    templates = json.loads(Path(args.templates).read_text(encoding="utf-8"))
    seen = set()
    for path in args.ledger:
        for r in read_csv(path):
            seen |= keys(r.get("업체") or r.get("name"), r.get("업무 이메일") or r.get("contact"),
                         r.get("공식 출처") or r.get("official_url"))
    hooks = {r.get("name"): r.get("hook") for r in read_csv(args.hooks)}
    ready, need_hook, skipped, checked = [], [], [], {}
    blocked, domains = blocked_emails(args.block, args.ledger), {}
    fix_first = {}
    for r in read_csv(args.candidates):
        lang = (r.get("lang") or "ko").lower()
        k = keys(r.get("name"), r.get("contact"), r.get("official_url"))
        reason = ""
        if r.get("invite_status") != "ok" or not r.get("invite_quote"):
            reason = "협업 제안 창구 근거 없음"
        elif r.get("fit", "").lower() == "no":
            reason = "창구가 받는 제안 대상이 다름"
        elif any(m.lower() in blocked for m in EMAIL.findall(r.get("contact", ""))):
            reason = address_problem(r.get("contact"), blocked, domains)
        elif k & seen:
            reason = "이미 연락했거나 중복"
        elif r.get("category") not in templates:
            reason = "맞는 제안이 없는 업종"
        elif not fitted(templates[r["category"]], r).get("demo"):
            reason = "맞는 데모 없음: " + templates[r["category"]].get("demo_needed", "이 업종에 맞는 체험 화면")
            fix_first.setdefault(reason, []).append(r.get("name"))
        elif localized(fitted(templates[r["category"]], r), lang)[1]:
            reason = localized(fitted(templates[r["category"]], r), lang)[1]
            fix_first.setdefault(reason, []).append(r.get("name"))
        else:
            demo = localized(fitted(templates[r["category"]], r), lang)[0][0]
            if demo not in checked:
                checked[demo] = "ok" if demo in args.opened else link_status(demo)
            if checked[demo] != "ok":
                reason = f"체험 링크를 로그인 없이 열 수 있는지 확인 안 됨 ({checked[demo]})"
        reason = reason or address_problem(r.get("contact"), blocked, domains)
        if reason:
            skipped.append({**r, "reason": reason})
            continue
        seen |= k
        r["hook"] = hooks.get(r.get("name")) or r.get("hook", "")
        (ready if r["hook"] else need_hook).append(r)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    for r in ready:
        t = templates[r["category"]]
        (link, subject, body), _ = localized(fitted(t, r), (r.get("lang") or "ko").lower())
        fill = {"name": r["name"], "hook": r["hook"].rstrip(), "sender": args.sender, "url": r["official_url"], "link": link}
        r["subject"], r["body"] = subject.format(**fill), body.format(**fill)
        r["demo_url"], r["demo_check"] = link, checked[link]
        for url in URL.findall(r["body"]):
            # 업체 자신의 공식 페이지는 초안의 근거 인용이라 제외
            if url in (link, r["official_url"]) or url in args.opened:
                continue
            if link_status(url) != "ok":
                sys.exit(f"{r['name']}: 로그인 없이 안 열리는 링크 {url}")
        if link not in r["body"]:
            sys.exit(f"초안에 체험 링크가 없습니다: {r['category']} 틀의 본문에 {{link}}가 필요합니다")
    write_csv(out / "drafts.csv", ready, OUT_FIELDS + ["subject", "body", "demo_url", "demo_check"])
    write_csv(out / "hooks_needed.csv", need_hook, ["name", "category", "official_url", "invite_quote", "hook"])
    write_csv(out / "skipped.csv", skipped, OUT_FIELDS + ["reason"])
    # 고치면 보낼 수 있는 문제: 다음 묶음 전에 먼저 고친다
    (out / "fix_first.md").write_text("# 다음 묶음 전에 고칠 것\n\n" + ("".join(
        f"- {why}: {len(names)}곳 ({', '.join(names)})\n" for why, names in fix_first.items()) or "- 없음\n"), encoding="utf-8")
    for old in out.glob("review*.md"):
        old.unlink()
    size = max(1, min(args.batch, 10))
    chunks = [ready[i:i + size] for i in range(0, len(ready), size)]
    for n, chunk in enumerate(chunks, 1):
        md = [f"# 검토 묶음 {n}/{len(chunks)}: 초안 {len(chunk)}건 (보낸 것 없음)\n"]
        for i, r in enumerate(chunk, 1):
            md.append(f"## {i}. {r['name']}\n- 근거: {r['invite_quote']}\n- 출처: {r['official_url']} ({r['checked_on']})\n"
                  f"- 접수: {r['contact'] or '사이트 양식'}\n- 체험 링크: {r['demo_url']} (로그인 없이 열림 확인)\n- 제목: {r['subject']}\n\n{r['body']}\n")
        (out / f"review-{n:02d}.md").write_text("\n".join(md), encoding="utf-8")
    print(json.dumps({"batches": len(chunks), "drafts": len(ready), "need_hook": len(need_hook), "skipped": len(skipped), "fix_first": {k: len(v) for k, v in fix_first.items()}}, ensure_ascii=False))


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    s = p.add_subparsers(dest="cmd", required=True)
    v = s.add_parser("verify")
    v.add_argument("candidates")
    v.add_argument("-o", "--out", default="verified.csv")
    v.add_argument("--delay", type=float, default=1.0)
    v.set_defaults(fn=verify)
    b = s.add_parser("build")
    b.add_argument("candidates", help="verify가 만든 파일")
    b.add_argument("--ledger", action="append", default=[], help="연락 장부 CSV (여러 번 가능)")
    b.add_argument("--hooks", help="name,hook CSV")
    b.add_argument("--templates", default=str(HERE / "templates.json"))
    b.add_argument("--sender", required=True)
    b.add_argument("-o", "--out", default="batch")
    b.add_argument("--block", help="발송 금지 목록 CSV (bounce 명령이 만듦)")
    b.add_argument("--batch", type=int, default=10, help="묶음당 초안 수 (최대 10)")
    b.add_argument("--opened", action="append", default=[], help="로그아웃 브라우저로 직접 열어 확인한 주소")
    b.set_defaults(fn=build)
    n = s.add_parser("lint")
    n.add_argument("queue", help="'발송 큐' 탭을 CSV로 받은 파일")
    n.add_argument("--templates", default=str(HERE / "templates.json"))
    n.add_argument("--block", help="발송 금지 목록 CSV")
    n.add_argument("--ledger", action="append", default=[])
    n.add_argument("--opened", action="append", default=[], help="로그아웃 브라우저로 직접 열어 확인한 주소")
    n.set_defaults(fn=lint)
    x = s.add_parser("bounce")
    x.add_argument("block")
    x.add_argument("email")
    x.add_argument("--reason", default="반송")
    x.set_defaults(fn=bounce)
    a = p.parse_args(argv)
    if a.cmd == "build" and not a.ledger:
        sys.exit("--ledger가 필요합니다 (중복 발송 방지)")
    a.fn(a)


if __name__ == "__main__":
    main()
