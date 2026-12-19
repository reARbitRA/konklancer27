import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFindingsFromVerificationEvidence,
  evaluateDeterministicVerdict,
  runLocalStaticInspection,
} from '../src/services/arbiterEngine';

test('runLocalStaticInspection: flags lazy stubs and placeholders (TODO, pass)', () => {
  const filesWithStubs = {
    'main.py': `
import os

def calculate_analytics(data):
    # TODO: implement this logic later
    pass
`
  };

  const findings = runLocalStaticInspection(filesWithStubs);
  const stubFindings = findings.filter(f => f.issue.includes('Lazy Stub'));
  assert.ok(stubFindings.length >= 1, 'Should detect lazy stub in code');
});

test('runLocalStaticInspection: flags phantom imports missing from requirements.txt', () => {
  const filesWithPhantomImports = {
    'scraper.py': `
import httpx
from bs4 import BeautifulSoup

def run():
    print("scraping")
`,
    'requirements.txt': `
requests>=2.31.0
`
  };

  const findings = runLocalStaticInspection(filesWithPhantomImports);
  const phantomFindings = findings.filter(f => f.issue.includes('Phantom Import') || f.issue.includes('عدم ثبت پکیج'));
  assert.ok(phantomFindings.length >= 1, 'Should detect phantom imports httpx or beautifulsoup4');
});

test('runLocalStaticInspection: recognizes common Python import-to-package aliases', () => {
  const aliasedPackage = {
    'parser.py': `
from bs4 import BeautifulSoup
import yaml
import cv2
`,
    'requirements.txt': `
beautifulsoup4>=4.12.0
PyYAML>=6.0
opencv-python>=4.8.0
`,
    'README.md': '# Guide',
  };

  const findings = runLocalStaticInspection(aliasedPackage);
  const phantomFindings = findings.filter(f => f.issue.includes('Phantom Import'));
  assert.equal(phantomFindings.length, 0, 'Aliased packages should match requirements.txt');
});

test('runLocalStaticInspection: flags missing requirements.txt when external packages are used', () => {
  const filesMissingReqs = {
    'bot.py': `
import telegram
from telegram.ext import Application
`
  };

  const findings = runLocalStaticInspection(filesMissingReqs);
  const reqFindings = findings.filter(f => f.file === 'requirements.txt');
  assert.ok(reqFindings.length >= 1, 'Should flag missing requirements.txt');
});

test('runLocalStaticInspection: approves clean, well-formed package with guide and complete requirements', () => {
  const cleanPackage = {
    'main.py': `
import sys
import httpx

def main():
    res = httpx.get("https://example.com", timeout=5.0)
    print("Status:", res.status_code)

if __name__ == "__main__":
    main()
`,
    'requirements.txt': 'httpx>=0.25.0\n',
    '99-Client-Handover-Guide.md': '# Complete Setup & Execution Guide'
  };

  const findings = runLocalStaticInspection(cleanPackage);
  assert.equal(findings.filter(f => f.severity === 'CRITICAL').length, 0);
});

test('evaluateDeterministicVerdict: never manufactures a 95 score or passes skipped checks', () => {
  const result = evaluateDeterministicVerdict({
    verificationEvidence: { status: 'skipped', reason: 'Server offline' },
    findings: buildFindingsFromVerificationEvidence({ status: 'skipped', reason: 'Server offline' }),
    patchedFilesList: [],
  });

  assert.equal(result.verdict, 'ADVISORY_ONLY');
  assert.equal(result.evidenceScore, null);
  assert.equal(result.scoreBasis, 'not_scored');
});

test('evaluateDeterministicVerdict: returns CHECKS_FAILED when server verification fails', () => {
  const evidence = {
    status: 'failed' as const,
    command: 'python3 -m unittest',
    exitCode: 1,
    checks: [{ name: 'unit tests', ok: false, detail: '1 assertion failed' }],
    testSummary: { total: 4, passed: 3, failed: 1 },
  };
  const result = evaluateDeterministicVerdict({
    verificationEvidence: evidence,
    findings: buildFindingsFromVerificationEvidence(evidence),
    patchedFilesList: [],
  });

  assert.equal(result.verdict, 'CHECKS_FAILED');
  assert.ok(result.evidenceScore !== null && result.evidenceScore < 80);
});

test('evaluateDeterministicVerdict: requires re-running checks after patches are produced', () => {
  const evidence = {
    status: 'passed' as const,
    command: 'node --test',
    exitCode: 0,
    checks: [{ name: 'syntax', ok: true, detail: 'ok' }],
  };
  const clean = evaluateDeterministicVerdict({
    verificationEvidence: evidence,
    findings: [],
    patchedFilesList: [],
  });
  assert.equal(clean.verdict, 'VERIFIED_WITH_CHECKS');
  assert.equal(clean.evidenceScore, 100);

  const patched = evaluateDeterministicVerdict({
    verificationEvidence: evidence,
    findings: [],
    patchedFilesList: ['main.py'],
  });
  assert.equal(patched.verdict, 'NEEDS_REMEDIATION');
});

