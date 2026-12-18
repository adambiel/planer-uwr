import unittest
from urllib.error import URLError

from usos_probe.probe import collect_course_search, get_json, run_probe


class CourseSearchProbeTests(unittest.TestCase):
    def test_pagination_stops_at_api_limit_and_reports_duplicate_ids(self):
        starts = []

        def fake_search(start):
            starts.append(start)
            first_id = "course-0" if start == 20 else f"course-{start}"
            return {
                "items": [{"course_id": first_id}],
                "next_page": True,
            }

        result = collect_course_search(fake_search)

        self.assertEqual(starts, [0, 20, 40, 60, 80])
        self.assertEqual(result["result_count"], 5)
        self.assertEqual(result["unique_course_count"], 4)
        self.assertEqual(result["duplicate_course_ids"], ["course-0"])
        self.assertTrue(result["query_limit_reached"])

    def test_short_result_set_with_no_next_page_does_not_hit_limit(self):
        starts = []

        def fake_search(start):
            starts.append(start)
            return {"items": [{"course_id": "course-1"}], "next_page": False}

        result = collect_course_search(fake_search)

        self.assertEqual(starts, [0])
        self.assertFalse(result["query_limit_reached"])
        self.assertEqual(result["next_page"], False)

    def test_run_probe_is_bounded_and_keeps_completeness_unknown(self):
        calls = []

        def fake_request(base_url, path, params, timeout):
            calls.append((path, params))
            if path == "/services/fac/search":
                data = {
                    "items": [{"id": "FAC-1", "name": {"pl": params["query"]}}],
                    "next_page": False,
                }
            elif path == "/services/fac/faculty":
                data = {"id": "FAC-1", "stats": {"course_count": 1}}
            elif path == "/services/fac/subfaculties_deep":
                data = []
            elif path == "/services/courses/search":
                data = {"items": [{"course_id": "COURSE-1"}], "next_page": False}
            elif path == "/services/terms/terms_index":
                data = [{"id": "TERM-1"}]
            elif path == "/services/courses/course":
                data = {"id": "COURSE-1", "name": {"pl": "Kurs"}}
            else:
                data = {"course": {"id": "COURSE-1"}, "term": {"id": "TERM-1"}}
            return {"http_status": 200, "data": data}

        report = run_probe(
            request_fn=fake_request,
            sleep_fn=lambda _delay: None,
        )

        self.assertEqual(report["request_count"], 11)
        self.assertLessEqual(report["request_count"], 19)
        self.assertEqual(report["catalog_completeness"], "unknown")
        self.assertEqual(len(report["course_queries"]), 2)
        self.assertTrue(all(query["completeness"] == "unknown" for query in report["course_queries"]))
        self.assertTrue(all(
            not key.startswith("oauth_")
            for _path, params in calls for key in params
        ))

    def test_network_error_is_reported_without_an_http_status(self):
        def broken_opener(_request, timeout):
            raise URLError("DNS unavailable")

        result = get_json(
            "https://usosapps.uni.wroc.pl",
            "/services/fac/search",
            {"lang": "pl", "query": "Instytut Matematyczny"},
            opener=broken_opener,
        )

        self.assertIsNone(result["http_status"])
        self.assertIn("DNS unavailable", result["error"])

    def test_ambiguous_faculty_name_does_not_trigger_course_search(self):
        called_paths = []

        def fake_request(_base_url, path, params, timeout):
            called_paths.append(path)
            if path == "/services/fac/search":
                name = params["query"]
                return {"http_status": 200, "data": {
                    "items": [
                        {"id": "FAC-1", "name": {"pl": name}},
                        {"id": "FAC-2", "name": {"pl": name}},
                    ],
                    "next_page": False,
                }}
            return {"http_status": 200, "data": []}

        report = run_probe(
            request_fn=fake_request,
            sleep_fn=lambda _delay: None,
        )

        self.assertEqual(report["course_queries"], [])
        self.assertNotIn("/services/courses/search", called_paths)
        self.assertTrue(all(
            not result["candidate_is_unambiguous"]
            for result in report["faculty_searches"]
        ))


if __name__ == "__main__":
    unittest.main()
