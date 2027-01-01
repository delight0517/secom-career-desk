#!/usr/bin/env python3
"""맞춤 협업 제안 묶음 만들기. 아무것도 보내지 않는다. LLM 호출 없음.

  verify  후보의 공식 페이지에서 '협업 제안을 받는다'는 문구를 확인
  build   중복·무관 업체를 빼고 초안 묶음 생성. 체험 링크가 없으면 초안을 만들지 않음
  lint    대기 중인 메일 본문에 체험 링크가 있는지 검사
"""
import argparse, csv, html, json, re, sys, time, urllib.error, urllib.request, urllib.robotparser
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
OUT_FIELDS = ["name", "category", "official_url", "contact", "invite_status", "invite_quote", "checked_on", "hook", "fit"]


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


def link_status(url):
    """ok: 열림 / broken: 사이트가 오류 응답 / unchecked: 여기서 접속 못 함"""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=15):
            return "ok"
    except urllib.error.HTTPError as e:
        return "broken" if e.code in (404, 410) or e.code >= 500 else "unchecked"
    except Exception:
        return "unchecked"


def lint(args):
    """메일 본문에 등록된 체험 링크가 없는 줄을 찾는다. 업체 홈페이지 주소는 치지 않는다."""
    demos = [t["demo"] for t in json.loads(Path(args.templates).read_text(encoding="utf-8")).values() if t.get("demo")]
    bad = [r.get("업체") or r.get("name") for r in read_csv(args.queue)
           if not any(d in (r.get("메일 본문") or r.get("body") or "") for d in demos)]
    print(json.dumps({"no_demo_link": bad}, ensure_ascii=False))
    if bad:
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
    for r in read_csv(args.candidates):
        k = keys(r.get("name"), r.get("contact"), r.get("official_url"))
        reason = ""
        if r.get("invite_status") != "ok" or not r.get("invite_quote"):
            reason = "협업 제안 창구 근거 없음"
        elif r.get("fit", "").lower() == "no":
            reason = "창구가 받는 제안 대상이 다름"
        elif k & seen:
            reason = "이미 연락했거나 중복"
        elif r.get("category") not in templates:
            reason = "맞는 제안이 없는 업종"
        elif not templates[r["category"]].get("demo"):
            reason = "체험 링크 없음"
        else:
            demo = templates[r["category"]]["demo"]
            if demo not in checked:
                checked[demo] = link_status(demo)
            if checked[demo] == "broken":
                reason = "체험 링크가 열리지 않음"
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
        fill = {"name": r["name"], "hook": r["hook"].rstrip(), "sender": args.sender, "url": r["official_url"], "link": t["demo"]}
        r["subject"], r["body"] = t["subject"].format(**fill), t["body"].format(**fill)
        r["demo_url"], r["demo_check"] = t["demo"], checked[t["demo"]]
        if t["demo"] not in r["body"]:
            sys.exit(f"초안에 체험 링크가 없습니다: {r['category']} 틀의 본문에 {{link}}가 필요합니다")
    write_csv(out / "drafts.csv", ready, OUT_FIELDS + ["subject", "body", "demo_url", "demo_check"])
    write_csv(out / "hooks_needed.csv", need_hook, ["name", "category", "official_url", "invite_quote", "hook"])
    write_csv(out / "skipped.csv", skipped, OUT_FIELDS + ["reason"])
    md = [f"# 검토할 초안 {len(ready)}건 (보낸 것 없음)\n"]
    for i, r in enumerate(ready, 1):
        md.append(f"## {i}. {r['name']}\n- 근거: {r['invite_quote']}\n- 출처: {r['official_url']} ({r['checked_on']})\n"
                  f"- 접수: {r['contact'] or '사이트 양식'}\n- 체험 링크: {r['demo_url']} ({'열림 확인' if r['demo_check'] == 'ok' else '열림 미확인'})\n- 제목: {r['subject']}\n\n{r['body']}\n")
    (out / "review.md").write_text("\n".join(md), encoding="utf-8")
    print(json.dumps({"drafts": len(ready), "need_hook": len(need_hook), "skipped": len(skipped)}, ensure_ascii=False))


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
    b.set_defaults(fn=build)
    n = s.add_parser("lint")
    n.add_argument("queue", help="'발송 큐' 탭을 CSV로 받은 파일")
    n.add_argument("--templates", default=str(HERE / "templates.json"))
    n.set_defaults(fn=lint)
    a = p.parse_args(argv)
    if a.cmd == "build" and not a.ledger:
        sys.exit("--ledger가 필요합니다 (중복 발송 방지)")
    a.fn(a)


if __name__ == "__main__":
    main()
