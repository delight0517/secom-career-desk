import unittest
import network as n

R = {"contacts": [
    {"name": "가", "email": "a@x.kr", "status": "replied", "field": "공방", "region": "부산"},
    {"name": "나", "email": "b@y.kr", "status": "sent", "field": "공방", "region": "부산"},
    {"name": "다", "email": "c@z.kr", "status": "bounced", "field": "공방"},
    {"name": "다", "email": "C@z.kr", "status": "sent"},
    {"name": "<s>", "email": "d@z.kr", "status": "sent"},
]}


class T(unittest.TestCase):
    def test_bounce_wins_and_warm_first(self):
        m = n.build(R)
        self.assertEqual(len(n.contacts(m)), 4)
        names = [o["name"] for o in n.opportunities(m)]
        self.assertEqual(names[0], "가")
        self.assertNotIn("다", names)
        self.assertIn("다", n.summary(m)["do_not_contact"])

    def test_path_and_find(self):
        m = n.build(R)
        o = n.find(m, ["부산", "나"])
        self.assertEqual(o[0]["path"][0]["via"], "가")

    def test_patterns(self):
        r = {"contacts": [{"name": x, "email": f"{x}@q.kr", "status": "bounced", "signals": ["주소 없음 반송"]} for x in "ab"]}
        self.assertEqual(n.patterns(n.build(r))[0]["count"], 2)

    def test_update_keeps_bounce(self):
        r = {"contacts": [{"name": "가", "email": "a@x.kr", "status": "bounced"}, {"name": "나", "email": "b@x.kr", "status": "sent"}]}
        n.update(r, [{"email": "A@x.kr", "status": "replied"}, {"email": "b@x.kr", "status": "request", "signals": ["시안 요청"]}])
        self.assertEqual([c["status"] for c in r["contacts"]], ["bounced", "request"])

    def test_render_escapes(self):
        self.assertNotIn("<s>", n.render(n.build(R)))


if __name__ == "__main__":
    unittest.main()
