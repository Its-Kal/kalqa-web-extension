# KalQA Architecture

KalQA is a Manifest V3 Chrome Extension with four runtime contexts.

## Side panel

`src/sidepanel/` contains the React + TypeScript interface. It owns the QA session state: scan results, generated test cases, assertions, responsive results, evidence metadata, timeline events, and report export.

The side panel calls Chrome APIs for the active tab, screenshots, optional host permission, responsive emulation, and recording control.

## Content script

`src/content/index.ts` is injected into the active tab with `chrome.scripting.executeScript`. It is self-contained so it can run as a classic content script.

Responsibilities:

- Scan fields and clickable actions.
- Generate stable selectors from `data-testid`, `id`, `name`, `aria-label`, or DOM path.
- Fill fields using native value setters so React/Vue-style controlled inputs receive `input` and `change` events.
- Click selected elements.
- Run assertions.
- Highlight elements in picker mode.
- Record and replay user actions.
- Run DOM-based responsive and quick-audit checks.

## Service worker

`src/background/index.ts` opens the side panel, coordinates recording state, creates the offscreen document, obtains a `tabCapture` stream ID, and forwards start/stop commands.

## Offscreen document

Manifest V3 service workers cannot use `MediaRecorder`. `src/offscreen/index.ts` receives the tab stream ID, creates a `MediaStream`, records WebM chunks, saves the finished blob to IndexedDB, and notifies the side panel.

## Responsive emulation

The side panel attaches `chrome.debugger` to the active tab and sends Chrome DevTools Protocol commands:

1. `Page.enable`
2. `Emulation.setDeviceMetricsOverride`
3. Content-script DOM check
4. `Page.captureScreenshot`
5. `Emulation.clearDeviceMetricsOverride`
6. `chrome.debugger.detach`

Cleanup runs in a `finally` block so the page is not left emulated after an error.

## Storage

- `chrome.storage.local`: test cases and timeline.
- `chrome.storage.session`: current recording state.
- IndexedDB (`kalqa-evidence`): WebM recording blobs and metadata.
- In-memory session state: screenshots and responsive evidence until exported or downloaded.

## Report generation

`src/lib/report.ts` converts one `ReportData` object into HTML, Markdown, JSON, and CSV. HTML output escapes page/test text before embedding it. Sensitive generated values are masked before they enter test-case data.
