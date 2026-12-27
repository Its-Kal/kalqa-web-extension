import type { ReportData, TestCase, TestStatus } from '../types';

export function summarize(testCases: TestCase[]): Record<TestStatus, number> {
  const summary: Record<TestStatus, number> = {
    passed: 0,
    failed: 0,
    blocked: 0,
    skipped: 0,
    'not-run': 0,
  };
  for (const testCase of testCases) summary[testCase.status] += 1;
  return summary;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function statusLabel(status: TestStatus): string {
  return status.replace('-', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export function reportToMarkdown(report: ReportData): string {
  const lines: string[] = [];
  lines.push('# KalQA Test Report');
  lines.push('');
  lines.push(`- Generated: ${report.generatedAt}`);
  lines.push(`- Page: ${report.page?.title || '(unknown)'}`);
  lines.push(`- URL: ${report.page?.url || '(unknown)'}`);
  lines.push(`- Viewport: ${report.page ? `${report.page.viewportWidth}×${report.page.viewportHeight}` : '(unknown)'}`);
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push(`- Passed: ${report.summary.passed}`);
  lines.push(`- Failed: ${report.summary.failed}`);
  lines.push(`- Blocked: ${report.summary.blocked}`);
  lines.push(`- Skipped: ${report.summary.skipped}`);
  lines.push(`- Not run: ${report.summary['not-run']}`);
  lines.push('');

  lines.push('## Test Cases');
  lines.push('');
  if (!report.testCases.length) lines.push('_No test cases recorded._');
  for (const tc of report.testCases) {
    lines.push(`### ${tc.id} — ${tc.title}`);
    lines.push('');
    lines.push(`- Type: ${tc.type}`);
    lines.push(`- Status: **${statusLabel(tc.status)}**`);
    lines.push(`- Severity: ${tc.severity}`);
    if (tc.preconditions) lines.push(`- Preconditions: ${tc.preconditions}`);
    lines.push('- Steps:');
    tc.steps.forEach((step, index) => lines.push(`  ${index + 1}. ${step}`));
    if (tc.testData) {
      lines.push('- Test data:');
      tc.testData.split('\n').forEach((row) => lines.push(`  - ${row}`));
    }
    lines.push(`- Expected: ${tc.expected || '-'}`);
    lines.push(`- Actual: ${tc.actual || '-'}`);
    lines.push('');
  }

  if (report.responsive.length) {
    lines.push('## Responsive Checks');
    lines.push('');
    lines.push('| Preset | Viewport | Overflow | Broken images | Small touch targets | Status |');
    lines.push('| --- | ---: | --- | ---: | ---: | --- |');
    for (const item of report.responsive) {
      lines.push(
        `| ${item.preset.name} | ${item.preset.width}×${item.preset.height} | ${item.horizontalOverflow ? 'Yes' : 'No'} | ${item.brokenImages} | ${item.smallTouchTargets} | ${statusLabel(item.status)} |`,
      );
    }
    lines.push('');
  }

  if (report.issues.length) {
    lines.push('## Quick Audit Issues');
    lines.push('');
    for (const issue of report.issues) {
      lines.push(`- **${issue.severity.toUpperCase()} · ${issue.category}** — ${issue.title}: ${issue.detail}${issue.selector ? ` (\`${issue.selector}\`)` : ''}`);
    }
    lines.push('');
  }

  if (report.timeline.length) {
    lines.push('## Timeline');
    lines.push('');
    for (const event of report.timeline) {
      const offset = event.offsetMs !== undefined ? ` [${(event.offsetMs / 1000).toFixed(1)}s]` : '';
      lines.push(`- ${event.at}${offset} — **${event.title}**: ${event.detail}`);
    }
    lines.push('');
  }

  if (report.evidence.length) {
    lines.push('## Evidence');
    lines.push('');
    for (const item of report.evidence) {
      lines.push(`- ${item.kind}: ${item.title}${item.fileName ? ` (${item.fileName})` : ''}`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('Generated locally by KalQA — Web QA Assistant.');
  return lines.join('\n');
}

export function reportToCsv(report: ReportData): string {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const rows = [
    ['ID', 'Title', 'Type', 'Status', 'Severity', 'Expected', 'Actual', 'Created At'],
    ...report.testCases.map((tc) => [tc.id, tc.title, tc.type, tc.status, tc.severity, tc.expected, tc.actual, tc.createdAt]),
  ];
  return rows.map((row) => row.map(quote).join(',')).join('\n');
}

export function reportToHtml(report: ReportData): string {
  const testRows = report.testCases
    .map(
      (tc) => `<tr>
        <td>${escapeHtml(tc.id)}</td>
        <td><strong>${escapeHtml(tc.title)}</strong><br><small>${escapeHtml(tc.type)} · ${escapeHtml(tc.severity)}</small></td>
        <td><span class="badge ${tc.status}">${statusLabel(tc.status)}</span></td>
        <td>${escapeHtml(tc.expected || '-')}</td>
        <td>${escapeHtml(tc.actual || '-')}</td>
      </tr>`,
    )
    .join('');

  const responsiveCards = report.responsive
    .map(
      (item) => `<article class="card">
        <h3>${escapeHtml(item.preset.name)} · ${item.preset.width}×${item.preset.height}</h3>
        <p>Status: <strong>${statusLabel(item.status)}</strong> · Overflow: ${item.horizontalOverflow ? 'Yes' : 'No'} · Broken images: ${item.brokenImages} · Small touch targets: ${item.smallTouchTargets}</p>
        ${item.screenshot ? `<img src="${item.screenshot}" alt="Responsive screenshot ${escapeHtml(item.preset.name)}">` : ''}
      </article>`,
    )
    .join('');

  const evidenceCards = report.evidence
    .filter((item) => item.dataUrl)
    .map(
      (item) => `<article class="card"><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.createdAt)}</p><img src="${item.dataUrl}" alt="${escapeHtml(item.title)}"></article>`,
    )
    .join('');

  const issues = report.issues
    .map((issue) => `<li><strong>${escapeHtml(issue.severity.toUpperCase())} · ${escapeHtml(issue.category)}</strong> — ${escapeHtml(issue.title)}: ${escapeHtml(issue.detail)}</li>`)
    .join('');

  const timeline = report.timeline
    .map((event) => `<li><time>${escapeHtml(event.at)}</time> <strong>${escapeHtml(event.title)}</strong> — ${escapeHtml(event.detail)}</li>`)
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>KalQA Test Report</title>
<style>
  :root{color-scheme:dark;--bg:#07111f;--panel:#0d1b2e;--line:#223650;--text:#eef4ff;--muted:#9fb0c7;--yellow:#f5c518;--cyan:#35d3e6;--green:#38d98a;--red:#ff6473;--orange:#ffb020}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.55}
  main{max-width:1120px;margin:0 auto;padding:40px 22px 64px}header{border:1px solid var(--line);background:linear-gradient(135deg,#0d1b2e,#10263f);border-radius:24px;padding:28px}
  .kicker{color:var(--yellow);font-weight:800;letter-spacing:.14em;text-transform:uppercase;font-size:12px}h1{margin:6px 0 8px;font-size:42px;line-height:1.05}h2{margin-top:38px}.muted{color:var(--muted)}a{color:var(--cyan)}
  .summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:22px 0}.stat{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:18px}.stat strong{display:block;font-size:34px}.stat span{color:var(--muted)}
  table{width:100%;border-collapse:collapse;background:var(--panel);border:1px solid var(--line);border-radius:18px;overflow:hidden}th,td{padding:14px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.08em}
  .badge{display:inline-block;padding:4px 10px;border-radius:999px;font-weight:800;font-size:12px;background:#263b58}.badge.passed{background:#123d2a;color:var(--green)}.badge.failed{background:#45202a;color:var(--red)}.badge.blocked{background:#45351a;color:var(--orange)}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.card{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:16px}.card img{width:100%;height:auto;border-radius:12px;border:1px solid var(--line)}li{margin:8px 0}time{color:var(--muted)}footer{margin-top:44px;color:var(--muted)}
</style>
</head>
<body><main>
<header>
  <div class="kicker">KalQA · Web QA Assistant</div>
  <h1>Test Report</h1>
  <p class="muted">${escapeHtml(report.page?.title || 'Unknown page')}<br><a href="${escapeHtml(report.page?.url || '#')}">${escapeHtml(report.page?.url || 'Unknown URL')}</a><br>Generated ${escapeHtml(report.generatedAt)}</p>
</header>
<section class="summary">
  <div class="stat"><strong>${report.summary.passed}</strong><span>Passed</span></div>
  <div class="stat"><strong>${report.summary.failed}</strong><span>Failed</span></div>
  <div class="stat"><strong>${report.summary.blocked}</strong><span>Blocked</span></div>
  <div class="stat"><strong>${report.summary.skipped}</strong><span>Skipped</span></div>
  <div class="stat"><strong>${report.issues.length}</strong><span>Audit issues</span></div>
</section>
<h2>Test cases</h2>
${report.testCases.length ? `<table><thead><tr><th>ID</th><th>Test</th><th>Status</th><th>Expected</th><th>Actual</th></tr></thead><tbody>${testRows}</tbody></table>` : '<p class="muted">No test cases recorded.</p>'}
${report.responsive.length ? `<h2>Responsive checks</h2><section class="grid">${responsiveCards}</section>` : ''}
${report.issues.length ? `<h2>Quick audit issues</h2><ul>${issues}</ul>` : ''}
${evidenceCards ? `<h2>Evidence</h2><section class="grid">${evidenceCards}</section>` : ''}
${report.timeline.length ? `<h2>Timeline</h2><ul>${timeline}</ul>` : ''}
<footer>Generated locally by KalQA. Sensitive field values are masked in test data.</footer>
</main></body></html>`;
}
