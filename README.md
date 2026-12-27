# KalQA — Web QA Assistant

KalQA is a local-first Chrome Extension for manual and semi-automated web QA. It helps testers generate positive, negative, and boundary form data; click elements safely; verify assertions; check responsive layouts; capture screenshots; record the active tab; and export structured test reports — without sending page data to a server.

![KalQA preview](docs/assets/kalqa-preview.svg)

## Why I built it

QA work often repeats the same loop: fill a form with valid data, try invalid data, resize the browser, take evidence, then write a report. KalQA puts that loop into one Chrome side panel so a tester can stay on the page being tested.

The project combines web development, browser APIs, QA test design, troubleshooting, and automation.

## Features

### Positive, negative, and boundary form testing

- Scans visible inputs, textareas, selects, checkboxes, radio buttons, and content-editable fields.
- Generates data from field type, label, autocomplete, and constraints such as `min`, `max`, `minlength`, `maxlength`, and `required`.
- Positive examples: valid email, Indonesian phone number, in-range age, strong test password.
- Negative examples: empty required fields, invalid email, below-minimum number, too-short password, invalid phone, unchecked terms.
- Boundary examples: minimum/maximum numbers and exact text-length limits.
- Masks password, token, OTP, CVV, and similar sensitive values in test data and reports.

### Click actions, picker, recorder, and replay

- Lists visible buttons and links.
- Element picker highlights any page element and captures a stable selector.
- Safe Mode asks for confirmation before submit or dangerous actions such as delete, payment, checkout, transfer, or logout.
- Action recorder captures clicks and typing for regression replay.
- Password values are masked in recorded actions and are not replayed as real credentials.

### Assertions

Verify:

- Validation message appears.
- Page text contains expected content.
- URL contains expected text.
- Element is visible or hidden.
- Field value equals an expected value.

Each assertion becomes a test case with expected vs. actual results.

### Responsive checker

- Presets from 320px mobile to 1920px Full HD.
- Uses Chrome DevTools Protocol device metrics emulation.
- Captures a screenshot for every selected preset.
- Detects horizontal overflow, overflowing elements, broken images, and small touch targets.
- Always clears the viewport override and detaches the debugger when finished.

### Screenshot and recording evidence

- Screenshot the visible tab or a selected element.
- Record the active tab as WebM with optional tab audio.
- Add bug markers synchronized to the recording timeline.
- Store recordings locally in IndexedDB and download them when needed.

### Quick audit

Finds common issues such as:

- Broken images and missing `alt` text.
- Empty or placeholder links.
- Fields and buttons without accessible names.
- Missing title, meta description, or viewport meta.
- Duplicate IDs and skipped heading levels.
- Runtime JavaScript errors observed after KalQA is injected.

### Reports

Export:

- **HTML** — shareable visual report with responsive screenshots and evidence.
- **Markdown** — ready to paste into a GitHub Issue.
- **JSON** — complete structured test-run data.
- **CSV** — test-case table for spreadsheets.

Reports include summary counts, test cases, steps, masked test data, expected vs. actual results, responsive checks, audit issues, timeline, bug markers, and evidence metadata.

## Demo page

The included demo is a QA playground with intentional bugs: a wide banner that overflows on mobile, a broken image without alt text, a placeholder link, and strict registration validation.

```bash
npm install
npm run demo
```

Open `http://127.0.0.1:5174/`, then open KalQA on that tab and try:

1. **Scan page**
2. **Negative** fill
3. Click **Daftar sekarang** and confirm in Safe Mode
4. Run a **Validation message appears** assertion
5. Run responsive checks for iPhone, Tablet, Laptop, and Full HD
6. Record the tab and add a bug marker
7. Export the HTML or Markdown report

## Install the extension locally

```bash
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the generated `dist/` folder.
5. Open a website and click the KalQA toolbar icon.

For development rebuilds:

```bash
npm run dev
```

After each rebuild, reload the extension from `chrome://extensions`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run build` | Generate icons, type-check, and build the extension into `dist/` |
| `npm run dev` | Rebuild on file changes |
| `npm run demo` | Serve the QA playground demo |
| `npm test` | Run Vitest unit tests |
| `npm run typecheck` | Run TypeScript checks |
| `npm run icons` | Regenerate extension PNG icons |

## Architecture

```text
Chrome side panel (React + TypeScript)
        │
        ├── Content script ── DOM scan, fill, click, picker, assertions, audit
        ├── Service worker ── side panel, tabCapture, offscreen coordination
        ├── Offscreen doc ─── MediaRecorder for WebM tab recording
        ├── Debugger/CDP ──── responsive viewport emulation + screenshots
        ├── chrome.storage ── test cases and timeline
        └── IndexedDB ─────── local recording files
```

More detail: [Architecture](docs/ARCHITECTURE.md) · [Permissions](docs/PERMISSIONS.md) · [Testing guide](docs/TESTING_GUIDE.md) · [Original blueprint](docs/BLUEPRINT.md)

## Permissions and privacy

KalQA is local-first. It does not include analytics, tracking, or a backend. Test data, screenshots, and recordings stay in the browser until the user downloads a report or file.

Some permissions are powerful because QA tooling needs them:

- `activeTab` and `scripting` inspect and interact with the tab the user activates.
- `debugger` emulates responsive viewports through Chrome DevTools Protocol.
- `tabCapture` and `offscreen` record the active tab after the user presses Record.
- Optional host access is requested only when the user clicks **Site access**.

See [docs/PERMISSIONS.md](docs/PERMISSIONS.md) for the full explanation.

## Limitations

- Chrome blocks extension scripting on `chrome://` pages and the Chrome Web Store.
- KalQA does not bypass CAPTCHA, OTP, payment confirmation, or third-party login.
- Cross-origin iframes and closed shadow DOM can limit element inspection.
- Responsive emulation is not a replacement for testing on physical devices.
- Recording requires the user to activate KalQA on the tab being recorded.

## Roadmap

- Console and network log capture through CDP.
- Import/export reusable test suites.
- Templates for login, register, search, checkout, and CRUD flows.
- Visual screenshot comparison.
- Create GitHub Issues directly from a failed test case.
- Export recorded flows as Playwright tests.

## Tech stack

React · TypeScript · Vite · Tailwind CSS · Chrome Manifest V3 · Chrome DevTools Protocol · IndexedDB · Vitest · Lucide icons

## Author

Built by [Alyasa Pradipta Haikal](https://github.com/Its-Kal) as a portfolio project connecting IT support, web development, workflow automation, and QA testing.

## License

MIT
