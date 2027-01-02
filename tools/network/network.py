#!/usr/bin/env python3
"""인연 지도: 연락 기록(JSON) -> 연결 지도, AI용 요약, 휴대폰 화면.

  python network.py build records.json -o out
  python network.py find out/map.json 부산 가죽

아무것도 보내지 않고, 모델도 부르지 않습니다. records.json과 out/은 개인정보라 저장소에 올리지 않습니다.
"""
import argparse, hashlib, json, os, sys
from urllib.parse import urlparse

# 상태 -> (점수, 보이는 말). None은 추천에서 제외.
STATUS = {
    "request": (90, "답장: 자료를 요청함"), "question": (80, "답장: 질문함"), "replied": (70, "답장함"),
    "draft": (40, "초안만 있음"), "auto": (35, "자동 답장(부재)"), "sent": (25, "보냄, 답 없음"),
    "hold": (10, "보류"), "delayed": (5, "전달 지연"),
    "bounced": (None, "반송: 다시 보내지 않음"), "nocontact": (None, "추가 연락 안 함"),
}
WARM = ("request", "question", "replied")
NEXT = {
    "request": "요청한 것을 로그인 없이 열리는 링크로 주기",
    "question": "질문에 사실대로 답하고 지금 되는 것 한 가지 보여주기",
    "replied": "답에 맞춰 그쪽에 쓸모 있는 것 하나 건네기",
    "draft": "받는 곳에 맞는 링크를 확인한 뒤 보낼지 정하기",
    "auto": "돌아오는 날 이후에 답이 왔는지 확인하기",
    "sent": "기다리기. 재촉 메일은 보내지 않기",
    "hold": "보류 이유부터 풀기",
    "delayed": "전달되는지 지켜보기",
}


def own_domain(email, url):
    host = urlparse(url).netloc.lower().removeprefix("www.")
    return bool(host) and host.split(".")[0] in email.lower()


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def build(records):
    nodes = {"me": {"id": "me", "type": "me", "name": records.get("me", "나")}}
    edges = []
    seen = {}
    for c in records["contacts"]:
        key = (c.get("email") or c["name"]).strip().lower()
        if c["status"] not in STATUS:
            raise SystemExit(f"모르는 상태: {c['status']} ({c['name']})")
        old = seen.get(key)
        if old:  # 같은 곳: 제외 상태가 항상 이기고, 아니면 점수 높은 상태
            a, b = STATUS[old["status"]][0], STATUS[c["status"]][0]
            if a is not None and (b is None or b > a):
                old.update(c)
            continue
        seen[key] = dict(c)
    for key, c in seen.items():
        nid = "c-" + hashlib.sha1(key.encode()).hexdigest()[:8]
        hubs = [f"분야:{c['field']}"] if c.get("field") else []
        if c.get("region"):
            hubs.append(f"지역:{c['region']}")
        src = c.get("source", "")
        host = urlparse(src).netloc.lower().removeprefix("www.")
        if host and not own_domain(key, src):
            hubs.append(f"실린 곳:{host}")
        base, label = STATUS[c["status"]]
        nodes[nid] = {"id": nid, "type": c.get("type", "company"), "name": c["name"], "status": c["status"],
                      "label": label, "field": c.get("field", ""), "region": c.get("region", ""),
                      "date": c.get("date", ""), "evidence": c.get("evidence", ""), "note": c.get("note", ""),
                      "official": bool(c.get("official")), "signals": c.get("signals", []), "hubs": hubs, "base": base}
        edges.append({"from": "me", "to": nid, "rel": c["status"], "date": c.get("date", ""),
                      "evidence": c.get("evidence", "")})
        for h in hubs:
            nodes.setdefault(h, {"id": h, "type": "hub", "name": h.split(":", 1)[1], "kind": h.split(":")[0]})
            edges.append({"from": nid, "to": h, "rel": "속함"})
    return {"nodes": list(nodes.values()), "edges": edges}


def contacts(m):
    return [n for n in m["nodes"] if "status" in n]


def paths(node, m):
    """따뜻한 연결과 겹치는 고리. 서로 아는 사이라는 뜻이 아님."""
    rank = {"실린 곳": 0, "지역": 1, "분야": 2}
    out = []
    for w in contacts(m):
        if w["status"] in WARM and w["id"] != node["id"]:
            shared = sorted(set(w["hubs"]) & set(node["hubs"]), key=lambda h: rank[h.split(":")[0]])
            if shared:
                out.append((rank[shared[0].split(":")[0]], -w["base"], w["name"], shared[0]))
    return [{"via": n, "shared": h} for _, _, n, h in sorted(out)[:2]]


def opportunities(m):
    out = []
    for n in contacts(m):
        if n["base"] is None:
            continue
        p = paths(n, m)
        why = [n["label"]]
        score = n["base"]
        if n["official"]:
            score += 10
            why.append("공개 접수 창구")
        if p:
            score += 8 if p[0]["shared"].startswith("실린 곳") else 4
            why.append(f"답한 {p[0]['via']}와 {p[0]['shared']} 겹침")
        out.append({"name": n["name"], "score": score, "why": why, "next": n["note"] or NEXT[n["status"]],
                    "path": p, "signals": n["signals"], "field": n["field"], "region": n["region"], "date": n["date"]})
    return sorted(out, key=lambda o: (-o["score"], o["name"]))


# 같은 신호가 두 곳 이상이면 하나씩이 아니라 한 번에 처리
FIX = {
    "영어·일본어·설치판 요청": "언어와 설치판을 한 번 고쳐서 물어본 곳 모두에게 같이 알리기",
    "주소 없음 반송": "보내기 전에 주소를 공식 페이지에서 다시 확인하고, 반송 주소는 차단 목록에 넣기",
    "링크 문제": "보내기 전에 로그인 없이 모든 링크를 열어 보기",
    "전달 지연": "며칠 지켜보고 최종 실패면 차단 목록에 넣기",
    "시안 요청": "받는 곳에 맞춘 전시실 틀 하나로 만들어 주기",
}


def patterns(m):
    groups = {}
    for n in contacts(m):
        for s in n.get("signals", []):
            groups.setdefault(s, []).append(n["name"])
    return [{"pattern": k, "count": len(v), "who": v, "fix_once": FIX.get(k, "")}
            for k, v in sorted(groups.items(), key=lambda kv: -len(kv[1])) if len(v) >= 2]


def summary(m, top=10):
    counts = {}
    for n in contacts(m):
        counts[n["label"]] = counts.get(n["label"], 0) + 1
    excluded = [n["name"] for n in contacts(m) if n["base"] is None]
    return {"counts": counts, "patterns": patterns(m), "top": [{k: o[k] for k in ("name", "score", "why", "next")}
                                      for o in opportunities(m)[:top]],
            "do_not_contact": excluded,
            "note": "겹침은 같은 분야·지역·목록에 있다는 뜻이며 서로 아는 사이라는 근거가 아님"}


def find(m, words):
    return [o for o in opportunities(m)
            if all(w.lower() in f"{o['name']} {o['field']} {o['region']} {' '.join(o['why'] + o['signals'])}".lower() for w in words)]


def update(records, changes):
    """바뀐 것만 합칩니다. changes: [{"email" 또는 "name", "status", "signals", "note", "date", ...}]
    반송·연락 안 함으로 표시된 곳은 다른 상태로 되돌리지 않습니다."""
    key = lambda c: (c.get("email") or c.get("name", "")).strip().lower()
    index = {key(c): c for c in records["contacts"]}
    for ch in changes:
        if "status" in ch and ch["status"] not in STATUS:
            raise SystemExit(f"모르는 상태: {ch['status']}")
        old = index.get(key(ch))
        if not old:
            if not ("name" in ch and "status" in ch):
                raise SystemExit(f"새 연락처에는 name과 status가 필요합니다: {key(ch)}")
            records["contacts"].append(ch)
            index[key(ch)] = ch
            continue
        ch = dict(ch)
        if STATUS[old["status"]][0] is None and STATUS.get(ch.get("status"), (None,))[0] is not None:
            del ch["status"]
        old["signals"] = sorted(set(old.get("signals", []) + ch.pop("signals", [])))
        old.update(ch)
    return records


def render(m):
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "view.html"), encoding="utf-8") as f:
        page = f.read()
    data = {"nodes": [{k: v for k, v in n.items() if k not in ("evidence",)} for n in m["nodes"]],
            "opps": opportunities(m), "patterns": patterns(m)}
    return page.replace("__DATA__", json.dumps(data, ensure_ascii=False).replace("<", "\\u003c"))


def main(argv=None):
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build"); b.add_argument("records"); b.add_argument("-o", "--out", default="out")
    f = sub.add_parser("find"); f.add_argument("map"); f.add_argument("words", nargs="*")
    u = sub.add_parser("update"); u.add_argument("records"); u.add_argument("changes")
    u.add_argument("-o", "--out", default="out")
    a = ap.parse_args(argv)
    if a.cmd == "find":
        print(json.dumps(find(load(a.map), a.words)[:10], ensure_ascii=False, indent=1))
        return
    records = load(a.records)
    if a.cmd == "update":
        records = update(records, load(a.changes))
        with open(a.records, "w", encoding="utf-8") as fh:
            json.dump(records, fh, ensure_ascii=False)
    m = build(records)
    os.makedirs(a.out, exist_ok=True)
    for name, text in (("map.json", json.dumps(m, ensure_ascii=False, separators=(",", ":"))),
                       ("ai_view.json", json.dumps(summary(m), ensure_ascii=False, separators=(",", ":"))),
                       ("web.html", render(m))):
        with open(os.path.join(a.out, name), "w", encoding="utf-8") as fh:
            fh.write(text)
        print(name, len(text), "자")


if __name__ == "__main__":
    sys.exit(main())
