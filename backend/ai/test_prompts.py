import unittest

from backend.ai.prompts import build_user_prompt


class BuildUserPromptTests(unittest.TestCase):
    def test_keeps_indentation_of_submitted_source(self):
        prompt = build_user_prompt(
            problem_description="print x",
            source_code="    x = 1\n    print(x)\n",
            stdout="",
            stderr="",
            exit_code=1,
            execution_time_ms=4,
        )
        self.assertIn("```python\n    x = 1\n    print(x)\n```", prompt)
        self.assertNotIn("```python\nx = 1\n", prompt)

    def test_still_removes_blank_lines_around_the_source_block(self):
        prompt = build_user_prompt(
            problem_description="add two numbers",
            source_code="\n\ndef add(a, b):\n    return a + b\n\n",
        )
        self.assertIn("```python\ndef add(a, b):\n    return a + b\n```", prompt)
        self.assertIn("add two numbers", prompt)
        self.assertIn("Exit Code: 0", prompt)


if __name__ == "__main__":
    unittest.main()
