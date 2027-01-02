import csv, tempfile, unittest
from pathlib import Path
import pipeline as p

p.real_link_status = p.link_status
p.link_status = lambda url: "ok"
p.mail_status = lambda domain: "none" if domain == "nomail.kr" else "ok"


class T(unittest.TestCase):
    def test_classify(self):
        self.assertEqual(p.classify("다양한 공간과의 협업을 기다립니다. a@b.co.kr")[::2], ("ok", "a@b.co.kr"))
        self.assertEqual(p.classify("고객센터 문의 help@b.co.kr")[0], "no_invite")
        self.assertEqual(p.classify("제휴 제안은 정중히 사양합니다")[0], "refused")
        self.assertEqual(p.classify("이메일 무단수집 거부. 제휴 문의")[0], "refused")

    def test_build_dedupes_and_requires_evidence(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            ok = {"category": "gallery", "invite_status": "ok", "invite_quote": "협업 문의", "checked_on": "x", "hook": "한 줄"}
            p.write_csv(d / "c.csv", [
                {**ok, "name": "새곳", "contact": "a@new.co.kr", "official_url": "https://new.co.kr"},
                {**ok, "name": "비 백", "contact": "x@naver.com", "official_url": ""},
                {**ok, "name": "새곳2", "contact": "b@new.co.kr", "official_url": ""},
                {**ok, "name": "근거없음", "invite_status": "no_invite", "contact": "c@c.kr", "official_url": ""},
                {**ok, "name": "무관", "category": "bank", "contact": "d@d.kr", "official_url": ""},
                {**ok, "name": "한줄필요", "hook": "", "contact": "e@e.kr", "official_url": ""},
            ], p.OUT_FIELDS)
            p.write_csv(d / "l.csv", [{"업체": "비백"}], ["업체"])
            p.link_status = lambda url: "ok"
            p.main(["build", str(d / "c.csv"), "--ledger", str(d / "l.csv"), "--sender", "s", "-o", str(d / "o")])
            self.assertEqual([r["name"] for r in p.read_csv(d / "o/drafts.csv")], ["새곳"])
            self.assertEqual(len(p.read_csv(d / "o/skipped.csv")), 4)
            self.assertEqual(len(p.read_csv(d / "o/hooks_needed.csv")), 1)


    def test_no_demo_link_no_draft(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            row = {"name": "가게", "category": "workshop", "invite_status": "ok", "invite_quote": "협업 문의", "hook": "한 줄", "contact": "a@a.kr"}
            p.write_csv(d / "c.csv", [row, {**row, "name": "갤러리", "category": "gallery", "contact": "g@g.kr"}], p.OUT_FIELDS)
            p.write_csv(d / "l.csv", [], ["업체"])
            p.link_status = lambda url: "broken"
            p.main(["build", str(d / "c.csv"), "--ledger", str(d / "l.csv"), "--sender", "s", "-o", str(d / "o")])
            self.assertEqual(p.read_csv(d / "o/drafts.csv"), [])
            self.assertEqual(len(p.read_csv(d / "o/skipped.csv")), 2)
            p.write_csv(d / "q.csv", [{"업체": "a", "메일 본문": "https://own.example 만 있음"}], ["업체", "메일 본문"])
            with self.assertRaises(SystemExit):
                p.main(["lint", str(d / "q.csv")])

    def test_bounce_mx_and_batches(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            ok = {"category": "gallery", "invite_status": "ok", "invite_quote": "협업 문의", "hook": "한 줄"}
            rows = [{**ok, "name": f"곳{i}", "contact": f"a@s{i}.kr"} for i in range(12)]
            rows += [{**ok, "name": "반송", "contact": "Dead@gone.kr"}, {**ok, "name": "서버없음", "contact": "a@nomail.kr"}]
            p.write_csv(d / "c.csv", rows, p.OUT_FIELDS)
            p.write_csv(d / "l.csv", [], ["업체"])
            p.main(["bounce", str(d / "b.csv"), "dead@gone.kr", "--reason", "550"])
            p.main(["bounce", str(d / "b.csv"), "DEAD@gone.kr"])
            self.assertEqual(len(p.read_csv(d / "b.csv")), 1)
            p.link_status = lambda url: "ok"
            p.main(["build", str(d / "c.csv"), "--ledger", str(d / "l.csv"), "--block", str(d / "b.csv"),
                    "--sender", "s", "-o", str(d / "o")])
            self.assertEqual(len(p.read_csv(d / "o/drafts.csv")), 12)
            self.assertEqual(sorted(x.name for x in (d / "o").glob("review*.md")), ["review-01.md", "review-02.md"])
            self.assertEqual((d / "o/review-01.md").read_text(encoding="utf-8").count("\n## "), 10)
            self.assertEqual({r["name"] for r in p.read_csv(d / "o/skipped.csv")}, {"반송", "서버없음"})
            p.write_csv(d / "q.csv", [{"업체": "반송", "업무 이메일": "dead@gone.kr", "메일 본문": p.json.loads((p.HERE / "templates.json").read_text(encoding="utf-8"))["gallery"]["demo"]}],
                        ["업체", "업무 이메일", "메일 본문"])
            with self.assertRaises(SystemExit):
                p.main(["lint", str(d / "q.csv"), "--block", str(d / "b.csv")])

    def test_language_must_match(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            tpl = {"g": {"subject": "제목", "body": "{link}", "demo": "https://x.dev/", "links": {"ja": "https://x.dev/?lang=ja"},
                         "subject_ja": "件名", "body_ja": "{link}"}}
            (d / "t.json").write_text(p.json.dumps(tpl), encoding="utf-8")
            ok = {"category": "g", "invite_status": "ok", "invite_quote": "q", "hook": "h"}
            p.write_csv(d / "c.csv", [{**ok, "name": "jp", "lang": "ja", "contact": "a@a.jp"},
                                      {**ok, "name": "us", "lang": "en", "contact": "a@b.com"}], p.OUT_FIELDS + ["lang"])
            p.write_csv(d / "l.csv", [], ["업체"])
            p.link_status = lambda url: "ok"
            p.main(["build", str(d / "c.csv"), "--templates", str(d / "t.json"), "--ledger", str(d / "l.csv"),
                    "--sender", "s", "-o", str(d / "o")])
            self.assertEqual([r["body"] for r in p.read_csv(d / "o/drafts.csv")], ["https://x.dev/?lang=ja"])
            self.assertIn("en 언어", (d / "o/fix_first.md").read_text(encoding="utf-8"))
            p.write_csv(d / "q.csv", [{"업체": "us", "언어": "en", "메일 본문": "https://x.dev/"}], ["업체", "언어", "메일 본문"])
            with self.assertRaises(SystemExit):
                p.main(["lint", str(d / "q.csv"), "--templates", str(d / "t.json")])

    def test_closed_links_are_blocked(self):
        for url in ("https://x.chatgpt.site/a", "https://claude.ai/artifact/1"):
            self.assertEqual(p.real_link_status(url), "login")
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            p.write_csv(d / "q.csv", [{"업체": "a", "메일 본문": "https://brainwire-games-edge.rogan2534.workers.dev/games/expo/ https://x.chatgpt.site/p."}], ["업체", "메일 본문"])
            p.link_status = p.real_link_status
            try:
                with self.assertRaises(SystemExit):
                    p.main(["lint", str(d / "q.csv"), "--opened", "https://brainwire-games-edge.rogan2534.workers.dev/games/expo/"])
            finally:
                p.link_status = lambda url: "ok"

    def test_demo_fits_recipient(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            ok = {"category": "workshop", "invite_status": "ok", "invite_quote": "q", "hook": "h"}
            p.write_csv(d / "c.csv", [{**ok, "name": "가죽", "contact": "a@a.kr"},
                                      {**ok, "name": "전용", "contact": "b@b.kr", "demo": "https://x.dev/leather/"}], p.OUT_FIELDS)
            p.write_csv(d / "l.csv", [], ["업체"])
            p.link_status = lambda url: "ok"
            p.main(["build", str(d / "c.csv"), "--ledger", str(d / "l.csv"), "--sender", "s", "-o", str(d / "o")])
            rows = p.read_csv(d / "o/drafts.csv")
            self.assertEqual([r["name"] for r in rows], ["전용"])
            self.assertIn("https://x.dev/leather/", rows[0]["body"])
            self.assertIn("맞는 데모 없음", (d / "o/fix_first.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
