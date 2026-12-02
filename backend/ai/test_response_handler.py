import unittest

from backend.ai.response_handler import extract_python_code, parse_diagnosis_response

COMMENTED_SOLUTION = """### CORRECTED COMPLETE CODE

```python
# Corrected solution
def add(a, b):
    # add the two numbers
    return a + b
```

### EXPLANATION
The return expression was wrong.
"""


class ResponseHandlerTests(unittest.TestCase):
    def test_column_zero_python_comments_stay_inside_the_code_fence(self):
        parsed = parse_diagnosis_response(COMMENTED_SOLUTION, "complete_answer")
        self.assertEqual(
            [section["title"] for section in parsed["sections"]],
            ["CORRECTED COMPLETE CODE", "EXPLANATION"],
        )
        code_section = parsed["sections"][0]["content"]
        self.assertIn("# Corrected solution", code_section)
        self.assertIn("def add(a, b):", code_section)
        self.assertEqual(
            parsed["extracted_code"],
            "# Corrected solution\ndef add(a, b):\n    # add the two numbers\n    return a + b",
        )
        self.assertTrue(parsed["has_corrected_code"])

    def test_python3_fence_and_leading_indent_are_preserved(self):
        self.assertEqual(
            extract_python_code("```python3\ndef add(a, b):\n    return a + b\n```"),
            "def add(a, b):\n    return a + b",
        )
        self.assertEqual(
            extract_python_code("```python\n    x = 1\n    print(x)\n```"),
            "    x = 1\n    print(x)",
        )

    def test_logic_mode_still_hides_extracted_python3_code(self):
        parsed = parse_diagnosis_response(
            "Look at the loop.\n```python3\n# sample\ndef add(a, b):\n    return a + b\n```",
            "logic_suggestion",
        )
        self.assertTrue(parsed["is_logic_mode"])
        self.assertFalse(parsed["has_corrected_code"])
        self.assertIsNone(parsed["extracted_code"])
        self.assertEqual([section["title"] for section in parsed["sections"]], ["Overview"])


if __name__ == "__main__":
    unittest.main()
