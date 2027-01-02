"""초안 재고 점검: queue.md 표를 읽어 바로 보낼 수 있는 수와 막힌 수를 알려준다. 아무것도 보내지 않는다.

표 머리글: | email | status | checked | source | note |
status: ready(보낼 수 있음) / blocked(이유는 note) / sent / bounced / delayed
"""
import argparse
import datetime as dt
import pathlib
import sys


def read_queue(path):
    rows, head = [], None
    for line in pathlib.Path(path).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line.startswith("|"):
            head = None
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if head is None:
            head = [c.lower() for c in cells]
        elif not set(line) <= set("|-: "):
            rows.append(dict(zip(head, cells)))
    return [r for r in rows if "email" in r and "status" in r]


def check(rows, minimum=20, max_age_days=7, today=None):
    today = today or dt.date.today()
    ready, stale, blocked, seen, dup = [], [], [], set(), []
    closed = {r["email"].lower() for r in rows if r["status"] in ("sent", "bounced", "delayed")}
    for r in rows:
        email = r["email"].lower()
        if r["status"] == "blocked":
            blocked.append(r)
        if r["status"] != "ready":
            continue
        if email in closed or email in seen:
            dup.append(email)
            continue
        seen.add(email)
        try:
            old = (today - dt.date.fromisoformat(r.get("checked", ""))).days > max_age_days
        except ValueError:
            old = True
        (stale if old else ready).append(r)
    return {"ready": len(ready), "stale": len(stale), "blocked": len(blocked),
            "duplicates": dup, "low": len(ready) < minimum}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("queue")
    p.add_argument("--min", type=int, default=20)
    p.add_argument("--max-age-days", type=int, default=7)
    a = p.parse_args(argv)
    r = check(read_queue(a.queue), a.min, a.max_age_days)
    print(f"바로 보낼 수 있음 {r['ready']} / 목표 {a.min}, 다시 확인 필요 {r['stale']}, 막힘 {r['blocked']}")
    if r["duplicates"]:
        print("이미 처리된 주소가 ready에 있음: " + ", ".join(r["duplicates"]))
    if r["low"]:
        print("재고 부족: 새 접수처를 찾거나 막힌 항목을 풀어야 함")
    return 1 if r["low"] or r["duplicates"] else 0


if __name__ == "__main__":
    sys.exit(main())
