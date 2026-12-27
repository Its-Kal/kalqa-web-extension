import { describe, expect, it } from 'vitest';
import { reportToCsv, reportToHtml, reportToMarkdown, summarize } from '../src/lib/report';
import type { ReportData, TestCase } from '../src/types';

const testCase: TestCase = {
  id: 'TC-001',
  title: 'Negative email validation',
  type: 'Negative',
  status: 'failed',
  severity: 'high',
  preconditions: 'Open register page',
  steps: ['Fill invalid email', 'Submit form'],
  testData: 'Email: bukan-email',
  expected: 'Validation message appears',
  actual: 'Form was accepted',
  createdAt: '2026-12-27T00:00:00.000Z',
  updatedAt: '2026-12-27T00:00:00.000Z',
};

const report: ReportData = {
  generatedAt: '2026-12-27T00:00:00.000Z',
  page: {
    title: 'Demo <Register>',
    url: 'https://example.com/register',
    viewportWidth: 390,
    viewportHeight: 844,
    devicePixelRatio: 3,
    language: 'id',
    userAgent: 'Test',
  },
  summary: summarize([testCase]),
  testCases: [testCase],
  timeline: [],
  responsive: [],
  issues: [],
  evidence: [],
  assertions: [],
};

describe('KalQA reports', () => {
  it('summarizes statuses', () => {
    expect(report.summary.failed).toBe(1);
    expect(report.summary.passed).toBe(0);
  });

  it('exports a GitHub-ready Markdown report', () => {
    const markdown = reportToMarkdown(report);
    expect(markdown).toContain('# KalQA Test Report');
    expect(markdown).toContain('TC-001 — Negative email validation');
    expect(markdown).toContain('Expected: Validation message appears');
  });

  it('escapes HTML in reports', () => {
    const html = reportToHtml(report);
    expect(html).toContain('Demo &lt;Register&gt;');
    expect(html).not.toContain('Demo <Register>');
  });

  it('exports CSV with quoted fields', () => {
    expect(reportToCsv(report)).toContain('"TC-001","Negative email validation"');
  });
});
