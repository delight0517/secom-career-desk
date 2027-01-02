import csv, json, tempfile, unittest
from pathlib import Path
import bridge as b


def drafts(path, **over):
    row = {"name": "가게", "category": "bookstore", "contact": "A@Shop.kr", "subject": "s",
           "body": "보기 https://x.example/ 끝", "demo_url": "https://x.example/", "demo_check": "ok", **over}
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(row))
        w.writeheader()
        w.writerow(row)


class T(unittest.TestCase):
    def test_queue_keeps_other_rows_and_does_not_duplicate(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            (d / "w.json").write_text(json.dumps({"items": [{"id": "other"}]}), encoding="utf-8")
            drafts(d / "d.csv")
            for _ in range(2):
                b.main(["queue", str(d / "d.csv"), "--inbox", str(d / "w.json")])
            items = json.loads((d / "w.json").read_text(encoding="utf-8"))["items"]
            self.assertEqual([i["id"] for i in items], ["other", "rank:kr-bookstore:a@shop.kr"])

    def test_no_link_writes_nothing(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            drafts(d / "d.csv", body="링크 없음")
            with self.assertRaises(SystemExit):
                b.main(["queue", str(d / "d.csv"), "--inbox", str(d / "w.json")])
            self.assertFalse((d / "w.json").exists())

    def test_tally_counts_sent_only_and_skips_bounces(self):
        items = [{"id": "rank:kr-campus:a@a.kr", "state": "올림"}, {"id": "rank:kr-campus:b@b.kr", "state": "올림"},
                 {"id": "rank:kr-campus:c@c.kr", "state": "승인 대기"}, {"id": "mail:x", "state": "올림"}]
        self.assertEqual(b.tally(items, replied=["A@A.kr"], bounced=["b@b.kr"]), {"kr-campus": (1, 1)})


if __name__ == "__main__":
    unittest.main()
