import unittest
from pathlib import Path
import rank as r

A = r.read(Path(__file__).with_name("audiences.csv"))


class T(unittest.TestCase):
    def test_real_list_ranks_and_excludes(self):
        rows = r.rank(A)
        self.assertEqual(len(rows), len(A))
        self.assertEqual(rows[-1]["state"], "no")
        plan = r.allocate(rows, 20)
        self.assertTrue(plan)
        by_id = {x["id"]: x for x in rows}
        for key, n in plan.items():
            self.assertEqual(by_id[key]["state"], "ready")
            if by_id[key]["repeat"] == "no":
                self.assertEqual(n, 1)

    def test_results_change_the_rate(self):
        before = {x["id"]: x["rate"] for x in r.rank(A)}
        after = {x["id"]: x["rate"] for x in r.rank(A, [{"id": "kr-bookstore", "tried": "40", "success": "0"}])}
        self.assertLess(after["kr-bookstore"], before["kr-bookstore"])
        self.assertEqual(after["kr-campus"], before["kr-campus"])

    def test_bad_results_stop(self):
        for bad in ({"id": "nope", "tried": "1", "success": "0"}, {"id": "kr-blog", "tried": "1", "success": "2"}):
            with self.assertRaises(ValueError):
                r.rank(A, [bad])


if __name__ == "__main__":
    unittest.main()
