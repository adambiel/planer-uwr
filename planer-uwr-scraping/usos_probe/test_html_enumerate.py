import unittest
from urllib.error import HTTPError
from urllib.request import Request

from usos_probe.html_enumerate import MAX_PAGES, SameOriginRedirectHandler, run_enumeration


class HtmlEnumerationTests(unittest.TestCase):
    def test_walks_to_terminal_page_and_keeps_completeness_unknown(self):
        pages = [
            "<table-nav-bar elements-count='2' next-page-url='/kontroler.php?tab0350_offset=500&amp;tab0350_limit=500'></table-nav-bar>"
            "<a href='x?_action=katalog2/przedmioty/pokazPrzedmiot&amp;prz_kod=A'>Alpha</a>",
            "<table-nav-bar elements-count='2'></table-nav-bar>"
            "<a href='x?_action=katalog2/przedmioty/pokazPrzedmiot&amp;prz_kod=B'>Beta</a>",
        ]
        calls = []

        def fake_request(url, timeout):
            calls.append(url)
            return {"http_status": 200, "html": pages[len(calls) - 1]}

        report = run_enumeration(
            max_pages=2,
            delay_seconds=0.25,
            request_fn=fake_request,
            sleep_fn=lambda _delay: None,
        )
        self.assertEqual(len(calls), 2)
        self.assertEqual(report["enumeration_status"], "pagination_exhausted")
        self.assertTrue(report["unique_count_matches_declared_count"])
        self.assertEqual(report["catalog_completeness"], "unknown")

    def test_does_not_follow_external_pagination_url(self):
        calls = []

        def fake_request(url, timeout):
            calls.append(url)
            return {
                "http_status": 200,
                "html": "<table-nav-bar elements-count='1' next-page-url='https://example.com/steal'></table-nav-bar>",
            }

        report = run_enumeration(
            max_pages=2,
            delay_seconds=0.25,
            request_fn=fake_request,
            sleep_fn=lambda _delay: None,
        )
        self.assertEqual(len(calls), 1)
        self.assertEqual(report["failure"], "unexpected_pagination_url")
        self.assertEqual(report["catalog_completeness"], "unknown")

    def test_page_and_delay_limits_are_validated(self):
        with self.assertRaises(ValueError):
            run_enumeration(max_pages=MAX_PAGES + 1)
        with self.assertRaises(ValueError):
            run_enumeration(delay_seconds=0.1)

    def test_redirect_handler_blocks_cross_origin_and_http_redirects(self):
        handler = SameOriginRedirectHandler()
        request = Request("https://usosweb.uwr.edu.pl/kontroler.php")
        with self.assertRaises(HTTPError):
            handler.redirect_request(request, None, 302, "Found", {}, "https://example.com/")
        with self.assertRaises(HTTPError):
            handler.redirect_request(request, None, 302, "Found", {}, "http://usosweb.uwr.edu.pl/")


if __name__ == "__main__":
    unittest.main()
