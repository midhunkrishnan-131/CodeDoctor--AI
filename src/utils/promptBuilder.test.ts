import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUserPrompt } from './promptBuilder';

test('buildUserPrompt keeps the indentation of the submitted source', () => {
  const prompt = buildUserPrompt({
    problemDescription: 'print x',
    sourceCode: '    x = 1\n    print(x)\n',
    stdout: '',
    stderr: '',
    exitCode: 1,
    executionTimeMs: 4
  });

  assert.match(prompt, /```python\n {4}x = 1\n {4}print\(x\)\n```/);
  assert.equal(prompt.includes('```python\nx = 1\n'), false);
});

test('buildUserPrompt still removes blank lines around the source block', () => {
  const prompt = buildUserPrompt({
    problemDescription: 'add two numbers',
    sourceCode: '\n\ndef add(a, b):\n    return a + b\n\n',
    exitCode: 0,
    executionTimeMs: 1
  });

  assert.match(prompt, /```python\ndef add\(a, b\):\n {4}return a \+ b\n```/);
  assert.ok(prompt.includes('add two numbers'));
  assert.ok(prompt.includes('Exit Code: 0'));
});
