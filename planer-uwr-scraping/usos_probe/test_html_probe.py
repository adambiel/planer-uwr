import unittest

from usos_probe.html_probe import MAX_PAGES, parse_catalog_page, run_probe


class HtmlProbeTests(unittest.TestCase):
    def test_parser_extracts_course_identity_and_pagination(self):
        html = """<table-nav-bar elements-count='2' next-page-url='/next'></table-nav-bar>
        <a href='https://usosweb.uwr.edu.pl/kontroler.php?_action=katalog2/przedmioty/pokazPrzedmiot&amp;prz_kod=ABC-1'>Course name</a>"""
        result = parse_catalog_page(html, "https://usosweb.uwr.edu.pl/list")
        self.assertEqual(result["elements_count"], 2)
        self.assertEqual(result["next_page_url"], "https://usosweb.uwr.edu.pl/next")
        self.assertEqual(result["courses"], [{"code": "ABC-1", "name": "Course name"}])

    def test_parser_collapses_secondary_link_for_same_course(self):
        html = """<a href='x?_action=katalog2/przedmioty/pokazPrzedmiot&amp;prz_kod=A'>Alpha</a>
        <a href='x?_action=katalog2/przedmioty/pokazPrzedmiot&amp;prz_kod=A'>Strona przedmiotu</a>"""
        result = parse_catalog_page(html, "https://usosweb.uwr.edu.pl/list")
        self.assertEqual(result["courses"], [{"code": "A", "name": "Alpha"}])
        self.assertEqual(result["duplicate_course_link_count"], 1)

    def test_probe_walks_pages_but_does_not_infer_completeness_from_html_count(self):
        pages = [
            "<table-nav-bar elements-count='2' next-page-url='/page2'></table-nav-bar>"
            "<a href='x?_action=katalog2/przedmioty/pokazPrzedmiot&amp;prz_kod=A'>Alpha</a>",
            "<table-nav-bar elements-count='2'></table-nav-bar>"
            "<a href='x?_action=katalog2/przedmioty/pokazPrzedmiot&amp;prz_kod=B'>Beta</a>",
        ]
        calls = []

        def fake_request(url, timeout):
            calls.append(url)
            return {"http_status": 200, "html": pages[len(calls) - 1]}

        report = run_probe(request_fn=fake_request, sleep_fn=lambda _delay: None)
        self.assertEqual(len(calls), 2)
        self.assertEqual(report["unique_course_count"], 2)
        self.assertEqual(report["catalog_completeness"], "unknown")

    def test_page_limit_is_bounded(self):
        with self.assertRaises(ValueError):
            run_probe(max_pages=MAX_PAGES + 1)


if __name__ == "__main__":
    unittest.main()
