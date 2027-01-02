#!/usr/bin/env python3
"""순위 도구 ↔ 세콤 발송 대기 연결. 아무것도 보내지 않는다.

  queue    pipeline.py가 만든 drafts.csv를 세콤의 work_inbox.json에 넣는다.
           세콤은 '승인 대기'로 받는 주소와 글을 보여 주고, 승인과 보내기는 사람이 한다.
  results  세콤 대기 파일의 보낸 기록에서 rank.py용 results.csv를 만든다.
"""
import argparse, csv, json, os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_SEGMENT = {"club": "kr-campus", "bookstore": "kr-bookstore"}
INBOX = Path(os.environ.get("MOASIS_CATALOG_PATH", Path.home() / ".moasis" / "app_catalog.json")).parent / "work_inbox.json"


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def segments():
    return {r["id"] for r in read_csv(HERE / "audiences.csv")}


def item(row, app, known):
    segment = row.get("segment") or DEFAULT_SEGMENT.get(row.get("category", ""), "")
    if segment not in known:
        raise ValueError(f"{row.get('name')}: audiences.csv에 없는 segment '{segment}'")
    email, subject, body = (row.get(k, "").strip() for k in ("contact", "subject", "body"))
    link = row.get("demo_url", "").strip()
    if "@" not in email or " " in email:
        raise ValueError(f"{row.get('name')}: 받는 주소가 없습니다")
    if not link or link not in body:
        raise ValueError(f"{row.get('name')}: 본문에 열리는 링크가 없습니다")
    # 세콤이 읽을 때 잘리는 길이 (app-catalog-core.cjs)
    if len(body) > 2000 or len(subject) > 200:
        raise ValueError(f"{row.get('name')}: 글이 너무 깁니다")
    checked = "링크 열림 확인" if row.get("demo_check") == "ok" else "링크 미확인"
    return {"id": f"rank:{segment}:{email.lower()}"[:160], "kind": "mail", "app": app,
            "target": email, "subject": subject, "text": body, "checked": checked}


def queue(args):
    path = Path(args.inbox)
    inbox = json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else {"items": []}
    if not isinstance(inbox.get("items"), list):
        raise ValueError("work_inbox.json 형식이 달라 쓰지 않았습니다")
    known = segments()
    new = [item(r, args.app, known) for r in read_csv(args.drafts)]  # 하나라도 틀리면 아무것도 쓰지 않는다
    have = {i.get("id") for i in inbox["items"]}
    added = [i for i in new if i["id"] not in have]
    if len(inbox["items"]) + len(added) > 200:
        raise ValueError("세콤은 200건까지 읽습니다. 끝난 줄을 정리한 뒤 다시 넣으세요")
    inbox["items"] += added
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(inbox, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)
    print(json.dumps({"added": len(added), "already": len(new) - len(added)}))


def tally(items, replied=(), bounced=()):
    """segment별 (시도, 반응). 보낸 것(올림)만 세고 반송된 주소는 시도에서 뺀다."""
    replied, bounced = {e.lower() for e in replied}, {e.lower() for e in bounced}
    out = {}
    for i in items:
        parts = str(i.get("id", "")).split(":", 2)
        if len(parts) != 3 or parts[0] != "rank" or i.get("state") != "올림":
            continue
        _, segment, email = parts
        if email in bounced:
            continue
        tried, success = out.get(segment, (0, 0))
        out[segment] = (tried + 1, success + bool(email in replied or i.get("reaction")))
    return out


def results(args):
    items = json.loads(Path(args.queue).read_text(encoding="utf-8-sig"))["items"]
    emails = lambda p: [r["email"].strip() for r in read_csv(p)] if p else []
    got = tally(items, emails(args.replies), emails(args.block))
    with open(args.out, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "tried", "success"])
        w.writerows([k, t, s] for k, (t, s) in sorted(got.items()))
    print(json.dumps({"segments": len(got)}))


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="cmd", required=True)
    q = s.add_parser("queue")
    q.add_argument("drafts")
    q.add_argument("--inbox", default=str(INBOX))
    q.add_argument("--app", default="AIEB")
    q.set_defaults(fn=queue)
    r = s.add_parser("results")
    r.add_argument("queue", help="세콤 사용자 폴더의 secom-promo-queue.json")
    r.add_argument("--replies", help="답장 온 주소 CSV (email 칸)")
    r.add_argument("--block", help="반송 목록 CSV (pipeline.py bounce)")
    r.add_argument("-o", "--out", default="results.csv")
    r.set_defaults(fn=results)
    a = p.parse_args(argv)
    try:
        a.fn(a)
    except ValueError as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
