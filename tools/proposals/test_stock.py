import datetime as dt
import pathlib
import tempfile
import unittest

import stock

TABLE = """# q
| email | status | checked | source | note |
|---|---|---|---|---|
| a@x.kr | ready | 2027-01-02 | s | |
| b@x.kr | ready | 2026-12-01 | s | |
| c@x.kr | sent | 2027-01-02 | s | |
| C@x.kr | ready | 2027-01-02 | s | |
| d@x.jp | blocked | 2027-01-02 | s | 화면 미확인 |
"""


class StockTest(unittest.TestCase):
    def test_counts_and_flags(self):
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d) / "queue.md"
            p.write_text(TABLE, encoding="utf-8")
            r = stock.check(stock.read_queue(p), minimum=2, today=dt.date(2027, 1, 3))
        self.assertEqual((r["ready"], r["stale"], r["blocked"]), (1, 1, 1))
        self.assertEqual(r["duplicates"], ["c@x.kr"])
        self.assertTrue(r["low"])


if __name__ == "__main__":
    unittest.main()
