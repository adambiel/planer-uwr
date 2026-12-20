import copy
import json
import unittest
from pathlib import Path

from catalog_adapter import adapt_json_files, adapt_records


FIXTURES = Path(__file__).parent / "fixtures"
OBSERVED_AT = "2026-12-20T12:00:00+00:00"


def load_json(path):
    with path.open(encoding="utf-8") as source:
        return json.load(source)


class CatalogAdapterTests(unittest.TestCase):
    def test_maps_both_real_scraper_source_shapes_and_preserves_legacy_layers(self):
        bundle = adapt_json_files(
            FIXTURES / "courses.json",
            FIXTURES / "offer.json",
            observed_at=OBSERVED_AT,
        )
        snapshot = bundle["snapshot"]
        by_id = {course["externalId"]: course for course in snapshot["courses"]}
        editions = {edition["externalId"]: edition for edition in snapshot["courseEditions"]}

        self.assertEqual(snapshot["manifest"]["completeness"], "unknown")
        self.assertEqual(snapshot["manifest"]["recordCounts"], {
            "courses": 2,
            "courseEditions": 2,
            "academicTerms": 0,
        })
        self.assertEqual(by_id["4496"]["name"], "AI i społeczeństwo")
        self.assertEqual(by_id["2500"]["name"], "Advanced Data Mining")
        self.assertEqual(editions["courses:4496:2026%2F27%20zimowy"]["termLabel"], "2026/27 zimowy")
        self.assertEqual(editions["offer:2500:l"]["termLabel"], "l")
        self.assertEqual(editions["courses:4496:2026%2F27%20zimowy"]["ects"], {"status": "reported", "value": 1})
        self.assertEqual(editions["offer:2500:l"]["ects"], {"status": "reported", "value": 6})
        self.assertIsNone(editions["courses:4496:2026%2F27%20zimowy"]["academicTermUid"])
        self.assertEqual(bundle["localClassifications"][0]["courseType"], 14)
        self.assertEqual(bundle["localClassifications"][0]["tags"], [22])
        self.assertEqual(bundle["localClassifications"][1]["courseType"], 39)
        self.assertEqual(bundle["localClassifications"][1]["tags"], [8, 21, 7])
        self.assertEqual(bundle["legacyMetadata"][0]["exam"], False)
        self.assertEqual(bundle["legacyMetadata"][1]["exam"], True)
        self.assertEqual(bundle["legacyMetadata"][1]["status"], "IN_VOTE")
        self.assertEqual(bundle["legacyMetadata"][0]["hours"], ["15 (sem.)"])
        self.assertIsNone(bundle["legacyMetadata"][0]["description"])
        self.assertEqual(bundle["legacyMetadata"][1]["sourceUrl"], "/offer/2500-advanced-data-mining/")

    def test_missing_ects_is_unknown_not_zero_and_does_not_add_fake_value(self):
        courses = load_json(FIXTURES / "courses.json")
        offers = load_json(FIXTURES / "offer.json")
        courses[0].pop("ects")

        bundle = adapt_records(courses, offers, observed_at=OBSERVED_AT)
        edition = next(
            record for record in bundle["snapshot"]["courseEditions"]
            if record["externalId"] == "courses:4496:2026%2F27%20zimowy"
        )

        self.assertEqual(edition["ects"], {"status": "unknown", "value": None})
        self.assertEqual(bundle["snapshot"]["manifest"]["errors"], [])

    def test_malformed_rows_are_reported_and_do_not_create_records(self):
        courses = load_json(FIXTURES / "courses.json")
        offers = load_json(FIXTURES / "offer.json")
        invalid = load_json(FIXTURES / "invalid_rows.json")

        bundle = adapt_records(
            courses + invalid["courses"],
            offers + invalid["offer"],
            observed_at=OBSERVED_AT,
        )

        self.assertEqual(len(bundle["snapshot"]["courses"]), 2)
        self.assertEqual(len(bundle["snapshot"]["courseEditions"]), 2)
        self.assertEqual(len(bundle["snapshot"]["manifest"]["errors"]), 2)
        self.assertIn("courses[1]", bundle["snapshot"]["manifest"]["errors"][0])
        self.assertIn("offer[1]", bundle["snapshot"]["manifest"]["errors"][1])

    def test_input_order_and_content_produce_deterministic_snapshot_id(self):
        courses = load_json(FIXTURES / "courses.json")
        offers = load_json(FIXTURES / "offer.json")
        first = adapt_records(courses, offers, observed_at=OBSERVED_AT)
        second = adapt_records(copy.deepcopy(courses), copy.deepcopy(offers), observed_at=OBSERVED_AT)

        self.assertEqual(
            first["snapshot"]["manifest"]["snapshotId"],
            second["snapshot"]["manifest"]["snapshotId"],
        )


if __name__ == "__main__":
    unittest.main()
