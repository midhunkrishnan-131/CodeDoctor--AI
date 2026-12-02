import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPythonCode, parseAiDiagnosis } from './markdownParser';

const commentedSolution = `### CORRECTED COMPLETE CODE

\`\`\`python
# Corrected solution
def add(a, b):
    # add the two numbers
    return a + b
\`\`\`

### EXPLANATION
The return expression was wrong.
`;

test('parseAiDiagnosis keeps column-0 Python comments inside the code fence', () => {
  const parsed = parseAiDiagnosis(commentedSolution, 'complete_answer');
  assert.deepEqual(parsed.sections.map(section => section.title), [
    'CORRECTED COMPLETE CODE',
    'EXPLANATION'
  ]);

  const codeSection = parsed.sections[0].content;
  assert.match(codeSection, /# Corrected solution/);
  assert.match(codeSection, /def add\(a, b\):/);
  assert.match(codeSection, /# add the two numbers/);
  assert.equal(parsed.extractedCode, '# Corrected solution\ndef add(a, b):\n    # add the two numbers\n    return a + b');
});

test('extractPythonCode reads python3 fences and keeps leading indentation', () => {
  const fromPython3 = extractPythonCode('```python3\ndef add(a, b):\n    return a + b\n```');
  assert.equal(fromPython3, 'def add(a, b):\n    return a + b');

  const indented = extractPythonCode('```python\n    x = 1\n    print(x)\n```');
  assert.equal(indented, '    x = 1\n    print(x)');
});

test('parseAiDiagnosis still suppresses code extracted from a python3 fence in logic mode', () => {
  const parsed = parseAiDiagnosis(
    'Look at the loop.\n```python3\n# sample\ndef add(a, b):\n    return a + b\n```',
    'logic_suggestion'
  );
  assert.equal(parsed.isLogicMode, true);
  assert.equal(parsed.hasCorrectedCode, false);
  assert.equal(parsed.extractedCode, undefined);
  assert.deepEqual(parsed.sections.map(section => section.title), ['Overview']);
});
