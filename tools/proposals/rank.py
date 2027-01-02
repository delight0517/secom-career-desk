#!/usr/bin/env python3
"""어느 나라의 누구에게 어떤 방식으로 먼저 알릴지 고르는 도구. 아무것도 보내지 않는다.

AI(모델)의 판단은 후보를 audiences.csv에 넣을 때 한 번만 씁니다(맞음·닿는 수와 근거).
그 뒤 순위와 학습은 아래 계산이 하므로 돌릴 때마다 토큰이 들지 않습니다.

점수 = 맞음(1~5) x 닿는 수(1~5) x 예상 반응률 / 드는 시간(시간)
예상 반응률 = (처음 추정 x 10 + 실제 반응 수) / (10 + 실제 시도 수)
"""
import argparse, csv, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PRIOR_WEIGHT = 10   # 처음 추정을 시도 10번만큼 믿는다
EXPLORE_UNDER = 10  # 이보다 적게 해 본 곳은 '시험 중'
STATE = {"ready": "지금 가능", "check": "먼저 확인", "no": "제외"}


def read(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def totals(rows, known):
    """results.csv(id,tried,success)를 id별로 합산. 모르는 id와 말이 안 되는 수는 멈춘다."""
    out = {}
    for r in rows:
        key, tried, success = r["id"].strip(), int(r["tried"]), int(r["success"])
        if key not in known:
            raise ValueError(f"audiences.csv에 없는 id: {key}")
        if not 0 <= success <= tried:
            raise ValueError(f"{key}: 반응 수는 0 이상, 시도 수 이하여야 합니다")
        t, s = out.get(key, (0, 0))
        out[key] = (t + tried, s + success)
    return out


def rank(audiences, results=()):
    done = totals(results, {a["id"] for a in audiences})
    rows = []
    for a in audiences:
        if a["state"] not in STATE:
            raise ValueError(f"{a['id']}: state는 ready/check/no 중 하나")
        tried, success = done.get(a["id"], (0, 0))
        rate = (float(a["prior"]) * PRIOR_WEIGHT + success) / (PRIOR_WEIGHT + tried)
        hours = float(a["minutes"]) / 60
        score = int(a["fit"]) * int(a["reach"]) * rate / hours
        rows.append({**a, "tried": tried, "success": success, "rate": rate, "score": score})
    order = {"ready": 0, "check": 1, "no": 2}
    return sorted(rows, key=lambda r: (order[r["state"]], -r["score"]))


def allocate(rows, budget):
    """이번에 할 횟수 나누기. 70%는 점수 높은 3곳, 30%는 덜 해 본 곳 시험. '지금 가능'만."""
    ready = [r for r in rows if r["state"] == "ready"]
    top = ready[:3]
    rest = [r for r in ready[3:] if r["tried"] < EXPLORE_UNDER] or ready[3:]
    plan = {}
    explore = round(budget * 0.3) if rest else 0
    for pool, n in ((top, budget - explore), (rest, explore)):
        for i in range(n if pool else 0):
            r = pool[i % len(pool)]
            # 글 한 번짜리 곳은 같은 곳에 반복해서 올리지 않는다
            if r["repeat"] == "no" and plan.get(r["id"]):
                continue
            plan[r["id"]] = plan.get(r["id"], 0) + 1
    return plan


def markdown(rows, plan):
    md = ["| 순위 | 상태 | 나라 | 누구에게 | 방법 | 점수 | 맞음 | 닿는 수 | 반응률 | 시간(분) | 이번 횟수 |",
          "|---|---|---|---|---|---|---|---|---|---|---|"]
    for i, r in enumerate(rows, 1):
        mark = f"{r['success']}/{r['tried']}" if r["tried"] else "추정"
        score = "-" if r["state"] == "no" else f"{r['score']:.1f}"
        md.append(f"| {i} | {STATE[r['state']]} | {r['country']} | {r['who']} | {r['method']} | {score} | {r['fit']} | "
                  f"{r['reach']} | {r['rate']:.0%} ({mark}) | {r['minutes']} | {plan.get(r['id'], '')} |")
    md += ["", "## 이유와 할 일", ""]
    md += [f"- **{r['who']} ({r['country']})** `{r['id']}`: {r['why']}" for r in rows]
    return "\n".join(md) + "\n"


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--audiences", default=str(HERE / "audiences.csv"))
    p.add_argument("--results", help="id,tried,success CSV (없으면 추정만 사용)")
    p.add_argument("--budget", type=int, default=20, help="이번에 할 수 있는 횟수")
    p.add_argument("-o", "--out", help="마크다운 저장 위치 (없으면 화면에 출력)")
    a = p.parse_args(argv)
    try:
        rows = rank(read(a.audiences), read(a.results) if a.results else ())
    except ValueError as e:
        sys.exit(str(e))
    text = markdown(rows, allocate(rows, a.budget))
    Path(a.out).write_text(text, encoding="utf-8") if a.out else print(text, end="")


if __name__ == "__main__":
    main()
