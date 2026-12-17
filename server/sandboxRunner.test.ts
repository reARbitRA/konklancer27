import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSandboxRelativePath, runProjectInSandbox } from './sandboxRunner';

test('normalizeSandboxRelativePath rejects traversal, absolute, and null-byte paths', () => {
  assert.equal(normalizeSandboxRelativePath('../secret.txt'), null);
  assert.equal(normalizeSandboxRelativePath('src/../../etc/passwd'), null);
  assert.equal(normalizeSandboxRelativePath('/etc/passwd'), null);
  assert.equal(normalizeSandboxRelativePath('C:\\Windows\\system32'), null);
  assert.equal(normalizeSandboxRelativePath('bad\0file.py'), null);
  assert.equal(normalizeSandboxRelativePath('./app/main.py'), 'app/main.py');
});

test('sandbox detects Python syntax error with file and line number', async () => {
  const res = await runProjectInSandbox({
    mode: 'syntax',
    files: {
      'main.py': 'def greet():\n    return "ok"\n\ndef broken(:\n    pass\n',
    },
  });

  assert.equal(res.passed, false);
  assert.ok(res.parsedErrors.length >= 1);
  assert.equal(res.parsedErrors[0].file, 'main.py');
  assert.equal(res.parsedErrors[0].line, 4);
});

test('sandbox executes passing Python unittest suite and computes testSummary', async () => {
  const res = await runProjectInSandbox({
    mode: 'auto',
    files: {
      'calc.py': 'def add(a: int, b: int) -> int:\n    return a + b\n',
      'test_calc.py': [
        'import unittest',
        'from calc import add',
        'class TestCalc(unittest.TestCase):',
        '    def test_add(self):',
        '        self.assertEqual(add(2, 3), 5)',
        'if __name__ == "__main__":',
        '    unittest.main()',
      ].join('\n'),
    },
  });

  assert.equal(res.passed, true);
  assert.equal(res.exitCode, 0);
  assert.equal(res.testSummary?.total, 1);
  assert.equal(res.testSummary?.passed, 1);
  assert.equal(res.testSummary?.failed, 0);
});

test('sandbox detects failing Python unit test with exact file and line pointer', async () => {
  const res = await runProjectInSandbox({
    mode: 'test',
    files: {
      'calc.py': 'def mul(a: int, b: int) -> int:\n    return a + b  # bug\n',
      'test_calc.py': [
        'import unittest',
        'from calc import mul',
        'class TestCalc(unittest.TestCase):',
        '    def test_mul(self):',
        '        self.assertEqual(mul(3, 4), 12)',
        'if __name__ == "__main__":',
        '    unittest.main()',
      ].join('\n'),
    },
  });

  assert.equal(res.passed, false);
  assert.equal(res.testSummary?.failed, 1);
  assert.ok(res.parsedErrors.some((e) => e.file === 'test_calc.py' && e.line === 5));
});

test('sandbox runs Node .mjs entrypoint with stdin and JSON validation', async () => {
  const res = await runProjectInSandbox({
    mode: 'run',
    entryFile: 'main.mjs',
    stdin: 'konklancer\n',
    files: {
      'package.json': JSON.stringify({ name: 'sample', type: 'module', version: '1.0.0' }),
      'main.mjs': [
        'import fs from "node:fs";',
        'const input = fs.readFileSync(0, "utf8").trim();',
        'console.log("HELLO:" + input.toUpperCase());',
      ].join('\n'),
    },
  });

  assert.equal(res.passed, true);
  assert.match(res.stdout, /HELLO:KONKLANCER/);
});

test('sandbox strips parent process secret env vars from child execution', async () => {
  const prevSecret = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'super-secret-do-not-leak';
  try {
    const res = await runProjectInSandbox({
      mode: 'run',
      entryFile: 'env_probe.py',
      files: {
        'env_probe.py': 'import os\nprint("LEAK=" + str(os.environ.get("GEMINI_API_KEY", "NONE")))\n',
      },
    });
    assert.equal(res.passed, true);
    assert.match(res.stdout, /LEAK=NONE/);
  } finally {
    if (prevSecret === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevSecret;
  }
});

test('sandbox terminates infinite loops at configured timeout', async () => {
  const res = await runProjectInSandbox({
    mode: 'run',
    entryFile: 'hang.py',
    timeoutMs: 1000,
    files: {
      'hang.py': 'while True:\n    pass\n',
    },
  });

  assert.equal(res.passed, false);
  assert.equal(res.timedOut, true);
});
