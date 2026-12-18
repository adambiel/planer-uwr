import json
import tempfile
import unittest
from pathlib import Path

from fixects import modify_ects_from_file


class ModifyEctsFromFileTests(unittest.TestCase):
    def test_updates_matching_course_and_preserves_unmatched_record(self):
        records = [
            {"name": "[IM] Algebra", "ects": "1", "hours": [], "exam": "No"},
            {"name": "Other course", "ects": "3", "hours": ["15"], "exam": "No"},
        ]

        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "courses.json"
            path.write_text(json.dumps(records), encoding="utf-8")

            modify_ects_from_file(
                str(path), [("Algebra", 8, ["30 (wyk.)"], True)]
            )

            updated = json.loads(path.read_text(encoding="utf-8"))

        self.assertEqual(updated[0]["ects"], "8")
        self.assertEqual(updated[0]["hours"], ["30 (wyk.)"])
        self.assertEqual(updated[0]["exam"], "Yes")
        self.assertEqual(updated[1], records[1])


if __name__ == "__main__":
    unittest.main()
