import csv, tempfile, unittest
from pathlib import Path
import pipeline as p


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
            p.main(["build", str(d / "c.csv"), "--ledger", str(d / "l.csv"), "--sender", "s", "-o", str(d / "o")])
            self.assertEqual([r["name"] for r in p.read_csv(d / "o/drafts.csv")], ["새곳"])
            self.assertEqual(len(p.read_csv(d / "o/skipped.csv")), 4)
            self.assertEqual(len(p.read_csv(d / "o/hooks_needed.csv")), 1)


if __name__ == "__main__":
    unittest.main()
