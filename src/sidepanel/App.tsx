import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bug,
  Camera,
  CheckCircle2,
  ClipboardList,
  Crosshair,
  Download,
  FileText,
  FlaskConical,
  Gauge,
  ListChecks,
  MonitorSmartphone,
  MousePointerClick,
  Play,
  Plus,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  Square,
  Trash2,
  Video,
  XCircle,
} from 'lucide-react';
import {
  RESPONSIVE_PRESETS,
  assertTestableTab,
  captureVisibleScreenshot,
  cropScreenshot,
  getActiveTab,
  isExtensionContext,
  requestSiteAccess,
  runResponsiveChecks,
  sendToContent,
} from '../lib/chrome';
import { buildFillInstructions, describeFill, generateCases, maskValue } from '../lib/generators';
import { buildFlows, groupActions, type AutoFlow } from '../lib/flows';
import { reportToCsv, reportToHtml, reportToMarkdown, summarize } from '../lib/report';
import { deleteRecording, downloadBlob, downloadDataUrl, downloadText, getRecording, listRecordings } from '../lib/storage';
import type {
  ActionInfo,
  AssertionRequest,
  AssertionResult,
  EvidenceItem,
  FieldInfo,
  FillResultItem,
  RecordedAction,
  ReportData,
  ResponsiveCheck,
  ScanResult,
  Severity,
  TestCase,
  TestMode,
  TestStatus,
  TimelineEvent,
} from '../types';

type UiTab = 'guide' | 'test' | 'responsive' | 'evidence' | 'report';

interface TabState {
  id?: number;
  windowId?: number;
  title: string;
  url: string;
}

interface RecordingMeta {
  id: string;
  fileName: string;
  createdAt: string;
  durationMs: number;
  size: number;
}

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const nowIso = () => new Date().toISOString();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

const mockScan: ScanResult = {
  page: {
    title: 'KalQA Demo — Register',
    url: 'http://127.0.0.1:5174/',
    viewportWidth: 1280,
    viewportHeight: 800,
    devicePixelRatio: 1,
    language: 'id',
    userAgent: 'Preview',
  },
  fields: [
    { id: 'f1', selector: '#fullName', tagName: 'INPUT', type: 'text', label: 'Nama lengkap', name: 'fullName', placeholder: 'Nama lengkap', autocomplete: 'name', required: true, disabled: false, readOnly: false, visible: true, value: '', minLength: 3, maxLength: 60 },
    { id: 'f2', selector: '#email', tagName: 'INPUT', type: 'email', label: 'Email', name: 'email', placeholder: 'nama@email.com', autocomplete: 'email', required: true, disabled: false, readOnly: false, visible: true, value: '' },
    { id: 'f3', selector: '#age', tagName: 'INPUT', type: 'number', label: 'Umur', name: 'age', placeholder: '17–60', autocomplete: '', required: true, disabled: false, readOnly: false, visible: true, value: '', min: '17', max: '60' },
    { id: 'f4', selector: '#password', tagName: 'INPUT', type: 'password', label: 'Password', name: 'password', placeholder: 'Minimal 8 karakter', autocomplete: 'new-password', required: true, disabled: false, readOnly: false, visible: true, value: '', minLength: 8 },
  ],
  actions: [
    { id: 'a1', selector: '#registerButton', tagName: 'BUTTON', type: 'submit', label: 'Daftar sekarang', disabled: false, visible: true, dangerous: false },
    { id: 'a2', selector: '#deleteButton', tagName: 'BUTTON', type: 'button', label: 'Hapus akun', disabled: false, visible: true, dangerous: true },
  ],
  issues: [
    { id: 'i1', severity: 'medium', category: 'image', title: 'Image without alt text', detail: 'Hero image has no alt attribute.', selector: 'img.hero' },
    { id: 'i2', severity: 'low', category: 'seo', title: 'Missing meta description', detail: 'No meta description was found.' },
  ],
  scannedAt: nowIso(),
};

export default function App() {
  const extension = isExtensionContext();
  const [uiTab, setUiTab] = useState<UiTab>('guide');
  const [tab, setTab] = useState<TabState>({ title: extension ? 'No tab scanned yet' : mockScan.page.title, url: extension ? '' : mockScan.page.url });
  const [scan, setScan] = useState<ScanResult | null>(extension ? null : mockScan);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(extension ? '' : 'Preview mode: install the built extension to test a real tab.');
  const [error, setError] = useState('');
  const [safeMode, setSafeMode] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(false);
  const [selected, setSelected] = useState<{ selector: string; label: string } | null>(null);
  const [fillResults, setFillResults] = useState<FillResultItem[]>([]);
  const [assertions, setAssertions] = useState<AssertionResult[]>([]);
  const [assertionKind, setAssertionKind] = useState<AssertionRequest['kind']>('validation-message');
  const [assertionExpected, setAssertionExpected] = useState('');
  const [assertionSelector, setAssertionSelector] = useState('');
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [responsive, setResponsive] = useState<ResponsiveCheck[]>([]);
  const [selectedPresets, setSelectedPresets] = useState<string[]>(['iPhone', 'Tablet', 'Laptop', 'Full HD']);
  const [recording, setRecording] = useState(false);
  const [recordingStartedAt, setRecordingStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [recordings, setRecordings] = useState<RecordingMeta[]>([]);
  const [actionRecording, setActionRecording] = useState(false);
  const [recordedActions, setRecordedActions] = useState<RecordedAction[]>([]);
  const [manualTitle, setManualTitle] = useState('');
  const [manualType, setManualType] = useState<TestCase['type']>('Exploratory');
  const [manualStatus, setManualStatus] = useState<TestStatus>('not-run');
  const [manualSeverity, setManualSeverity] = useState<Severity>('medium');
  const [manualExpected, setManualExpected] = useState('');
  const [manualActual, setManualActual] = useState('');
  const loadedRef = useRef(false);

  const summary = useMemo(() => summarize(testCases), [testCases]);
  const visibleFields = useMemo(() => scan?.fields.filter((field) => field.visible) ?? [], [scan]);
  const visibleActions = useMemo(() => scan?.actions.filter((action) => action.visible) ?? [], [scan]);
  const actionGroups = useMemo(() => (scan ? groupActions(scan.actions) : []), [scan]);
  const autoFlows = useMemo(() => (scan ? buildFlows(scan) : []), [scan]);

  const addTimeline = useCallback(
    (type: TimelineEvent['type'], title: string, detail: string, status?: TestStatus) => {
      setTimeline((current) => [
        ...current,
        {
          id: uid('event'),
          at: nowIso(),
          offsetMs: recordingStartedAt ? Date.now() - recordingStartedAt : undefined,
          type,
          title,
          detail,
          status,
        },
      ]);
    },
    [recordingStartedAt],
  );

  const addTestCase = useCallback((testCase: Omit<TestCase, 'id' | 'createdAt' | 'updatedAt'>) => {
    const created = nowIso();
    setTestCases((current) => [
      ...current,
      {
        ...testCase,
        id: `TC-${String(current.reduce((max, item) => Math.max(max, Number(item.id.replace('TC-', '')) || 0), 0) + 1).padStart(3, '0')}`,
        createdAt: created,
        updatedAt: created,
      },
    ]);
  }, []);

  const refreshRecordings = useCallback(async () => {
    if (!extension) return;
    try {
      setRecordings(await listRecordings());
    } catch {
      // IndexedDB may be unavailable in some preview contexts.
    }
  }, [extension]);

  useEffect(() => {
    if (!extension) return;
    chrome.storage.local.get(['kalqaTestCases', 'kalqaTimeline']).then((stored) => {
      if (Array.isArray(stored.kalqaTestCases)) setTestCases(stored.kalqaTestCases as TestCase[]);
      if (Array.isArray(stored.kalqaTimeline)) setTimeline(stored.kalqaTimeline as TimelineEvent[]);
      loadedRef.current = true;
    });
    refreshRecordings();
    chrome.runtime.sendMessage({ type: 'KALQA_RECORDING_STATUS' }).then((response) => {
      if (response?.ok && response.data?.recording) {
        setRecording(true);
        setRecordingStartedAt(response.data.startedAt ? new Date(response.data.startedAt).getTime() : Date.now());
      }
    }).catch(() => undefined);
  }, [extension, refreshRecordings]);

  useEffect(() => {
    if (!extension || !loadedRef.current) return;
    chrome.storage.local.set({ kalqaTestCases: testCases, kalqaTimeline: timeline }).catch(() => undefined);
  }, [extension, testCases, timeline]);

  useEffect(() => {
    if (!recording || !recordingStartedAt) return;
    const timer = window.setInterval(() => setElapsed(Date.now() - recordingStartedAt), 500);
    return () => window.clearInterval(timer);
  }, [recording, recordingStartedAt]);

  useEffect(() => {
    if (!extension) return;
    const listener = (message: { type?: string; selector?: string; label?: string; recording?: RecordingMeta; error?: string }) => {
      if (message.type === 'KALQA_ELEMENT_PICKED' && message.selector) {
        setSelected({ selector: message.selector, label: message.label || message.selector });
        setAssertionSelector(message.selector);
        setNotice(`Element selected: ${message.label || message.selector}`);
        addTimeline('note', 'Element picked', `${message.label || 'Element'} (${message.selector})`);
      }
      if (message.type === 'KALQA_PICKER_CANCELLED') setNotice('Element picker cancelled.');
      if (message.type === 'KALQA_RECORDING_SAVED' && message.recording) {
        setRecording(false);
        setRecordingStartedAt(null);
        setElapsed(0);
        setNotice(`Recording saved: ${message.recording.fileName}`);
        setEvidence((current) => [
          {
            id: message.recording!.id,
            kind: 'recording',
            title: 'Tab recording',
            createdAt: message.recording!.createdAt,
            fileName: message.recording!.fileName,
            size: message.recording!.size,
            durationMs: message.recording!.durationMs,
          },
          ...current,
        ]);
        addTimeline('recording', 'Recording saved', `${message.recording.fileName} · ${formatDuration(message.recording.durationMs)} · ${formatBytes(message.recording.size)}`, 'passed');
        refreshRecordings();
      }
      if (message.type === 'KALQA_RECORDING_ERROR') {
        setRecording(false);
        setRecordingStartedAt(null);
        setError(message.error || 'Recording failed.');
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [addTimeline, extension, refreshRecordings]);

  async function runTask(label: string, task: () => Promise<void>): Promise<void> {
    setBusy(label);
    setError('');
    try {
      await task();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong.');
    } finally {
      setBusy('');
    }
  }

  async function activeTabOrThrow(): Promise<chrome.tabs.Tab> {
    if (!extension) throw new Error('Preview mode cannot access a browser tab. Load the extension in Chrome first.');
    let active = await getActiveTab();
    if (!active.url) {
      // The panel was probably opened from the extensions page or another tab,
      // so the browser has not granted KalQA access to this tab yet. Ask for
      // site access (this runs from a button click) and check the tab again.
      const granted = await requestSiteAccess(active).catch(() => false);
      if (granted) active = await getActiveTab();
    }
    assertTestableTab(active);
    setTab({ id: active.id, windowId: active.windowId, title: active.title || 'Untitled tab', url: active.url || '' });
    return active;
  }

  async function scanPage(): Promise<void> {
    await runTask('Scanning page…', async () => {
      const active = await activeTabOrThrow();
      const result = await sendToContent<ScanResult>(active.id!, { type: 'KALQA_SCAN' });
      setScan(result);
      setTab({ id: active.id, windowId: active.windowId, title: result.page.title, url: result.page.url });
      setNotice(`Scan complete: ${result.fields.length} fields, ${result.actions.length} actions, ${result.issues.length} audit issues.`);
      addTimeline('scan', 'Page scanned', `${result.fields.length} fields · ${result.actions.length} actions · ${result.issues.length} issues`, 'passed');
    });
  }

  async function grantAccess(): Promise<void> {
    await runTask('Requesting site access…', async () => {
      if (!extension) throw new Error('Preview mode cannot access a browser tab. Load the extension in Chrome first.');
      const active = await getActiveTab();
      const granted = await requestSiteAccess(active);
      setNotice(granted ? 'Site access granted. You can scan this page now.' : 'Site access was not granted.');
    });
  }

  async function fillForm(mode: TestMode): Promise<void> {
    if (!scan) return;
    await runTask(`Filling ${mode} data…`, async () => {
      const active = await activeTabOrThrow();
      const instructions = buildFillInstructions(scan.fields, mode);
      if (!instructions.length) throw new Error('No visible fillable fields were found. Scan the page first.');
      const results = await sendToContent<FillResultItem[]>(active.id!, { type: 'KALQA_FILL', instructions });
      setFillResults(results);
      const okCount = results.filter((result) => result.ok).length;
      const title = `${mode[0].toUpperCase()}${mode.slice(1)} form data`;
      addTestCase({
        title,
        type: mode === 'positive' ? 'Positive' : mode === 'negative' ? 'Negative' : 'Boundary',
        status: okCount === results.length ? 'not-run' : 'blocked',
        severity: 'medium',
        preconditions: `Open ${scan.page.url} and scan the form with KalQA.`,
        steps: [`Fill ${instructions.length} visible fields with ${mode} test data.`, 'Review the generated values.', 'Submit only after confirming the action is safe.'],
        testData: describeFill(scan.fields, mode),
        expected:
          mode === 'positive'
            ? 'Valid values are accepted and the flow can continue.'
            : mode === 'negative'
              ? 'Invalid values are rejected with clear validation messages and no crash.'
              : 'Boundary values behave according to each field constraint.',
        actual: `${okCount}/${results.length} fields filled. Submit/assertion still needs to be checked.`,
      });
      setNotice(`${title} filled: ${okCount}/${results.length} fields. Review values before submitting.`);
      addTimeline('fill', title, `${okCount}/${results.length} fields filled`, okCount === results.length ? 'passed' : 'blocked');
    });
  }

  async function clickSelector(selector: string, label: string, dangerous = false, type = ''): Promise<void> {
    if (safeMode && (dangerous || type === 'submit')) {
      const confirmed = window.confirm(`Safe Mode: click “${label}”?\n\nThis may submit data or trigger an important action.`);
      if (!confirmed) return;
    }
    await runTask(`Clicking ${label}…`, async () => {
      const active = await activeTabOrThrow();
      await sendToContent(active.id!, { type: 'KALQA_CLICK', selector });
      await wait(650);
      setNotice(`Clicked: ${label}. Scan again if the page changed.`);
      addTimeline('click', 'Element clicked', `${label} (${selector})`, 'passed');
    });
  }

  async function runFlow(flow: AutoFlow): Promise<void> {
    const stepList = flow.steps.map((step, index) => `${index + 1}. ${step.label}${step.dangerous ? ' (dilewati: eksternal/berbahaya)' : ''}`).join('\n');
    if (safeMode && !window.confirm(`Jalankan ${flow.title}?\n\n${stepList}\n\nKalQA tidak submit form dan melewati link eksternal/berbahaya.`)) return;
    await runTask(`Menjalankan ${flow.title}…`, async () => {
      const active = await activeTabOrThrow();
      const results: string[] = [];
      let failures = 0;
      let skipped = 0;
      const freshScan = async () => {
        const result = await sendToContent<ScanResult>(active.id!, { type: 'KALQA_SCAN' });
        setScan(result);
        setTab({ id: active.id, windowId: active.windowId, title: result.page.title, url: result.page.url });
        return result;
      };
      for (const step of flow.steps) {
        if (step.dangerous) { skipped += 1; results.push(`SKIP ${step.label} — eksternal/berbahaya`); continue; }
        try {
          setNotice(`${flow.title}: ${step.label}…`);
          if (step.kind === 'scan') {
            const result = await freshScan();
            results.push(`OK ${step.label} — ${result.fields.filter((f) => f.visible).length} field terlihat`);
          } else if (step.kind === 'fill-negative' || step.kind === 'fill-positive') {
            const current = await freshScan();
            const mode = step.kind === 'fill-negative' ? 'negative' : 'positive';
            const instructions = buildFillInstructions(current.fields, mode);
            if (!instructions.length) throw new Error('tidak ada field terlihat');
            const filled = await sendToContent<FillResultItem[]>(active.id!, { type: 'KALQA_FILL', instructions });
            const ok = filled.filter((item) => item.ok).length;
            if (ok !== filled.length) failures += 1;
            results.push(`${ok === filled.length ? 'OK' : 'FAIL'} ${step.label} — ${ok}/${filled.length} field`);
          } else {
            const current = await freshScan();
            const action = current.actions.find((item) => item.visible && (item.selector === step.selector || item.label === step.label));
            if (!action) throw new Error('elemen tidak ditemukan setelah scan ulang');
            await sendToContent(active.id!, { type: 'KALQA_CLICK', selector: action.selector });
            await wait(1100);
            const after = await freshScan();
            results.push(`OK Klik ${step.label} — sekarang: ${after.page.title} (${after.page.url})`);
          }
        } catch (caught) {
          failures += 1;
          results.push(`FAIL ${step.label} — ${caught instanceof Error ? caught.message : 'gagal'}`);
        }
      }
      const status = failures ? 'failed' : 'passed';
      addTestCase({
        title: flow.title,
        type: 'Regression',
        status,
        severity: failures ? 'high' : 'low',
        preconditions: `Open ${scan?.page.url || tab.url} and scan the page with KalQA.`,
        steps: flow.steps.map((step) => step.label),
        testData: flow.steps.map((step) => step.href || step.selector || step.kind).join('\n'),
        expected: 'Semua langkah flow berjalan tanpa error; link eksternal/berbahaya dilewati.',
        actual: results.join(' | '),
      });
      addTimeline('click', flow.title, results.join(' · '), status);
      setNotice(`${flow.title} selesai: ${results.filter((r) => r.startsWith('OK')).length} OK, ${failures} gagal, ${skipped} dilewati. Hasil masuk tab Report.`);
    });
  }

  async function pickElement(): Promise<void> {
    await runTask('Opening element picker…', async () => {
      const active = await activeTabOrThrow();
      await sendToContent(active.id!, { type: 'KALQA_PICK_ELEMENT' });
      setNotice('Picker active on the page. Click an element or press Esc to cancel.');
    });
  }

  async function runAssertion(): Promise<void> {
    await runTask('Running assertion…', async () => {
      const active = await activeTabOrThrow();
      const result = await sendToContent<AssertionResult>(active.id!, {
        type: 'KALQA_ASSERT',
        assertion: { kind: assertionKind, expected: assertionExpected, selector: assertionSelector || undefined },
      });
      setAssertions((current) => [result, ...current]);
      addTestCase({
        title: `Assertion: ${assertionKind.replaceAll('-', ' ')}`,
        type: 'Regression',
        status: result.passed ? 'passed' : 'failed',
        severity: result.passed ? 'low' : 'high',
        preconditions: `Open ${tab.url || scan?.page.url || 'the tested page'}.`,
        steps: [`Check ${assertionKind} against “${assertionExpected || assertionSelector}”.`],
        testData: assertionSelector ? `Selector: ${assertionSelector}` : '',
        expected: assertionExpected || assertionSelector,
        actual: result.actual,
      });
      addTimeline('assertion', result.passed ? 'Assertion passed' : 'Assertion failed', result.message, result.passed ? 'passed' : 'failed');
      setNotice(result.message);
    });
  }

  async function runResponsive(): Promise<void> {
    await runTask('Running responsive checks…', async () => {
      const active = await activeTabOrThrow();
      const presets = RESPONSIVE_PRESETS.filter((preset) => selectedPresets.includes(preset.name));
      if (!presets.length) throw new Error('Select at least one responsive preset.');
      setNotice('Chrome may show a debugger banner while KalQA emulates viewports. It will be removed automatically.');
      const results = await runResponsiveChecks(active, presets, setNotice);
      setResponsive(results);
      setEvidence((current) => [
        ...results
          .filter((result) => result.screenshot)
          .map((result) => ({
            id: uid('responsive'),
            kind: 'responsive' as const,
            title: `${result.preset.name} ${result.preset.width}×${result.preset.height}`,
            createdAt: result.checkedAt,
            dataUrl: result.screenshot,
          })),
        ...current,
      ]);
      for (const result of results) {
        addTestCase({
          title: `Responsive ${result.preset.name} ${result.preset.width}×${result.preset.height}`,
          type: 'Responsive',
          status: result.status,
          severity: result.status === 'failed' ? 'high' : 'low',
          preconditions: `Open ${scan?.page.url || tab.url}.`,
          steps: [`Emulate ${result.preset.width}×${result.preset.height}.`, 'Check horizontal overflow, broken images, and touch target size.', 'Capture screenshot evidence.'],
          testData: `Viewport ${result.preset.width}×${result.preset.height}, DPR ${result.preset.deviceScaleFactor}`,
          expected: 'Layout fits the viewport without horizontal overflow or broken images.',
          actual: `${result.notes} Broken images: ${result.brokenImages}. Small touch targets: ${result.smallTouchTargets}.`,
        });
      }
      const failed = results.filter((result) => result.status === 'failed').length;
      setNotice(`Responsive check complete: ${results.length - failed} passed, ${failed} failed.`);
      addTimeline('responsive', 'Responsive checks complete', `${results.length} presets · ${failed} failed`, failed ? 'failed' : 'passed');
    });
  }

  async function takeScreenshot(): Promise<void> {
    await runTask('Taking screenshot…', async () => {
      const active = await activeTabOrThrow();
      const dataUrl = await captureVisibleScreenshot(active.windowId);
      const item: EvidenceItem = { id: uid('shot'), kind: 'screenshot', title: `Screenshot ${new Date().toLocaleTimeString()}`, createdAt: nowIso(), dataUrl };
      setEvidence((current) => [item, ...current]);
      setNotice('Screenshot saved to Evidence.');
      addTimeline('screenshot', 'Screenshot captured', item.title, 'passed');
    });
  }

  async function screenshotSelected(): Promise<void> {
    if (!selected) return;
    await runTask('Capturing selected element…', async () => {
      const active = await activeTabOrThrow();
      const rect = await sendToContent<{ x: number; y: number; width: number; height: number; devicePixelRatio: number; viewportWidth: number; viewportHeight: number; label: string }>(active.id!, {
        type: 'KALQA_ELEMENT_RECT',
        selector: selected.selector,
      });
      const full = await captureVisibleScreenshot(active.windowId);
      const dataUrl = await cropScreenshot(full, rect);
      const item: EvidenceItem = { id: uid('element-shot'), kind: 'element-screenshot', title: `Element: ${rect.label}`, createdAt: nowIso(), dataUrl };
      setEvidence((current) => [item, ...current]);
      setNotice('Element screenshot saved to Evidence.');
      addTimeline('screenshot', 'Element screenshot captured', rect.label, 'passed');
    });
  }

  async function toggleRecording(): Promise<void> {
    await runTask(recording ? 'Stopping recording…' : 'Starting recording…', async () => {
      if (!extension) throw new Error('Preview mode cannot record a tab.');
      if (recording) {
        const response = await chrome.runtime.sendMessage({ type: 'KALQA_STOP_RECORDING' });
        if (!response?.ok) throw new Error(response?.error || 'Could not stop recording.');
        setNotice('Stopping recording and saving WebM evidence…');
        return;
      }
      const active = await activeTabOrThrow();
      const response = await chrome.runtime.sendMessage({ type: 'KALQA_START_RECORDING', tabId: active.id, includeAudio });
      if (!response?.ok) throw new Error(response?.error || 'Could not start recording. Click the KalQA toolbar icon on this tab, then try again.');
      setRecording(true);
      setRecordingStartedAt(Date.now());
      setElapsed(0);
      setNotice('Recording active tab. Add markers when you find a bug.');
      addTimeline('recording', 'Recording started', active.url || 'Active tab', 'passed');
    });
  }

  function addMarker(): void {
    const offset = recordingStartedAt ? Date.now() - recordingStartedAt : 0;
    addTimeline('marker', 'Bug marker', `Marked at ${formatDuration(offset)} in the recording.`, 'failed');
    setNotice(`Bug marker added at ${formatDuration(offset)}.`);
  }

  async function downloadRecording(id: string): Promise<void> {
    await runTask('Preparing recording download…', async () => {
      const stored = await getRecording(id);
      if (!stored) throw new Error('Recording was not found in local storage.');
      downloadBlob(stored.blob, stored.fileName);
    });
  }

  async function removeRecording(id: string): Promise<void> {
    await deleteRecording(id);
    await refreshRecordings();
    setEvidence((current) => current.filter((item) => item.id !== id));
  }

  async function toggleActionRecording(): Promise<void> {
    await runTask(actionRecording ? 'Stopping action recorder…' : 'Starting action recorder…', async () => {
      const active = await activeTabOrThrow();
      if (actionRecording) {
        const actions = await sendToContent<RecordedAction[]>(active.id!, { type: 'KALQA_STOP_ACTION_RECORDING' });
        setRecordedActions(actions);
        setActionRecording(false);
        setNotice(`Action recorder stopped: ${actions.length} actions captured.`);
        addTimeline('note', 'Actions recorded', `${actions.length} actions captured for replay.`, 'passed');
      } else {
        await sendToContent(active.id!, { type: 'KALQA_START_ACTION_RECORDING' });
        setRecordedActions([]);
        setActionRecording(true);
        setNotice('Action recorder active. Click and type on the page, then stop recording.');
      }
    });
  }

  async function replayActions(): Promise<void> {
    if (!recordedActions.length) return;
    if (safeMode && !window.confirm(`Replay ${recordedActions.length} recorded actions?\n\nReview the list first. Password values are masked and will not be replayed as real credentials.`)) return;
    await runTask('Replaying actions…', async () => {
      const active = await activeTabOrThrow();
      for (const action of recordedActions) {
        if (action.value === '••••••••') continue;
        await sendToContent(active.id!, { type: 'KALQA_REPLAY_ACTION', action });
        await wait(550);
      }
      setNotice('Replay complete. Run an assertion to verify the result.');
      addTimeline('click', 'Recorded actions replayed', `${recordedActions.length} actions`, 'passed');
    });
  }

  function buildReport(): ReportData {
    return {
      generatedAt: nowIso(),
      page: scan?.page ?? null,
      summary,
      testCases,
      timeline,
      responsive,
      issues: scan?.issues ?? [],
      evidence,
      assertions,
    };
  }

  function exportReport(format: 'html' | 'md' | 'json' | 'csv'): void {
    const report = buildReport();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (format === 'html') downloadText(reportToHtml(report), `kalqa-report-${stamp}.html`, 'text/html;charset=utf-8');
    if (format === 'md') downloadText(reportToMarkdown(report), `kalqa-report-${stamp}.md`, 'text/markdown;charset=utf-8');
    if (format === 'json') downloadText(JSON.stringify(report, null, 2), `kalqa-report-${stamp}.json`, 'application/json;charset=utf-8');
    if (format === 'csv') downloadText(reportToCsv(report), `kalqa-test-cases-${stamp}.csv`, 'text/csv;charset=utf-8');
    addTimeline('note', 'Report exported', format.toUpperCase(), 'passed');
  }

  function addManualTestCase(): void {
    if (!manualTitle.trim()) {
      setError('Give the manual test case a title first.');
      return;
    }
    addTestCase({
      title: manualTitle.trim(),
      type: manualType,
      status: manualStatus,
      severity: manualSeverity,
      preconditions: scan ? `Open ${scan.page.url}.` : '',
      steps: timeline.slice(-5).map((event) => `${event.title}: ${event.detail}`),
      testData: '',
      expected: manualExpected,
      actual: manualActual,
    });
    setManualTitle('');
    setManualExpected('');
    setManualActual('');
    setNotice('Manual test case added.');
  }

  function clearSession(): void {
    if (!window.confirm('Clear test cases, timeline, assertions, responsive results, and screenshot evidence from this session? Recordings stay in local storage.')) return;
    setTestCases([]);
    setTimeline([]);
    setAssertions([]);
    setResponsive([]);
    setEvidence((current) => current.filter((item) => item.kind === 'recording'));
    setFillResults([]);
    setNotice('Session cleared.');
  }

  const fieldPreview = (field: FieldInfo) => {
    const cases = generateCases(field);
    return (
      <div className="row small muted" style={{ marginTop: 7 }}>
        <span className="badge positive">Positive</span><span>{maskValue(field, cases.positive.value)}</span>
        <span className="badge negative">Negative</span><span>{maskValue(field, cases.negative.value)}</span>
      </div>
    );
  };

  return (
    <main className="app">
      <header className="brand">
        <div className="logo">K</div>
        <div>
          <h1>KalQA</h1>
          <p>Web QA Assistant · local-first</p>
        </div>
        <span className="pill">{extension ? 'Extension ready' : 'Preview'}</span>
      </header>

      <section className="card">
        <div className="page-title">{tab.title}</div>
        <div className="url">{tab.url || 'Open a website, click KalQA, then scan the page.'}</div>
        <div className="grid2">
          <button className="btn primary" onClick={scanPage} disabled={Boolean(busy)}>
            <ScanSearch size={17} /> Scan page
          </button>
          <button className="btn" onClick={grantAccess} disabled={Boolean(busy) || !extension}>
            <ShieldCheck size={17} /> Site access
          </button>
        </div>
        {scan && (
          <p className="small muted" style={{ marginBottom: 0 }}>
            {scan.fields.length} fields · {scan.actions.length} actions · {scan.issues.length} audit issues · viewport {scan.page.viewportWidth}×{scan.page.viewportHeight}
          </p>
        )}
      </section>

      {busy && <div className="notice"><RefreshCw size={15} /> {busy}</div>}
      {notice && !busy && <div className="notice">{notice}</div>}
      {error && <div className="error"><AlertTriangle size={15} /> {error}</div>}

      <nav className="tabs" aria-label="KalQA sections">
        <button className={`tab ${uiTab === 'guide' ? 'active' : ''}`} onClick={() => setUiTab('guide')}><BookOpen size={17} />Panduan</button>
        <button className={`tab ${uiTab === 'test' ? 'active' : ''}`} onClick={() => setUiTab('test')}><FlaskConical size={17} />Test</button>
        <button className={`tab ${uiTab === 'responsive' ? 'active' : ''}`} onClick={() => setUiTab('responsive')}><MonitorSmartphone size={17} />Responsive</button>
        <button className={`tab ${uiTab === 'evidence' ? 'active' : ''}`} onClick={() => setUiTab('evidence')}><Video size={17} />Evidence</button>
        <button className={`tab ${uiTab === 'report' ? 'active' : ''}`} onClick={() => setUiTab('report')}><ClipboardList size={17} />Report</button>
      </nav>

      {uiTab === 'guide' && (
        <>
          <section className="card">
            <h2><BookOpen size={18} /> Mulai di sini — panduan pemula</h2>
            <p className="guide-note">
              KalQA adalah asisten QA di samping website yang sedang kamu buka. Tugasnya membantu menguji form, tombol, tampilan HP/desktop,
              mengambil bukti screenshot/video, lalu membuat laporan bug. Kamu tidak perlu coding.
            </p>
            <ol className="guide-steps">
              <li><div><strong>Buka website yang mau diuji</strong><span>Pastikan tab website itu yang aktif, lalu klik ikon KalQA di toolbar browser.</span></div></li>
              <li><div><strong>Klik Scan page</strong><span>KalQA membaca halaman: mencari field form, tombol/link, dan masalah cepat seperti gambar rusak atau link kosong.</span></div></li>
              <li><div><strong>Baca hasil scan</strong><span><b>Fields</b> = kolom isian. <b>Actions</b> = tombol/link yang bisa diklik. <b>Audit issues</b> = dugaan masalah yang perlu dicek.</span></div></li>
              <li><div><strong>Uji form di tab Test</strong><span><b>Positive</b> mengisi data benar. <b>Negative</b> mengisi data salah untuk melihat validasi. <b>Boundary</b> mengisi batas minimum/maksimum.</span></div></li>
              <li><div><strong>Jalankan Flow test otomatis</strong><span>Di tab Test, KalQA mengelompokkan tombol/link dan membuat flow seperti Navigasi, CTA, Carousel, Form/Modal, dan Footer. Satu klik Run menjalankan langkahnya berurutan dan hasilnya masuk Report. Klik manual tetap ada per kelompok.</span></div></li>
              <li><div><strong>Cek hasil dengan Assertion</strong><span>Assertion adalah pemeriksaan otomatis, misalnya pesan validasi muncul, teks tertentu ada, atau URL berubah.</span></div></li>
              <li><div><strong>Cek tampilan di tab Responsive</strong><span>Pilih ukuran HP/tablet/desktop, lalu Run. KalQA mengecek apakah tampilan melebar keluar layar dan mengambil screenshot tiap ukuran.</span></div></li>
              <li><div><strong>Simpan bukti di tab Evidence</strong><span>Ambil screenshot atau rekam tab sebagai video WebM. Saat menemukan bug, tekan Bug marker agar waktunya tercatat.</span></div></li>
              <li><div><strong>Buat laporan di tab Report</strong><span>Export HTML untuk dibagikan, Markdown untuk GitHub Issue, JSON untuk data lengkap, atau CSV untuk spreadsheet.</span></div></li>
            </ol>
            <button className="btn primary full" style={{ marginTop: 14 }} onClick={() => { setUiTab('test'); void scanPage(); }} disabled={Boolean(busy)}>
              <ScanSearch size={17} /> Mulai: Scan halaman ini
            </button>
          </section>

          <section className="card">
            <h2>Fungsi tiap tab</h2>
            <div className="guide-grid">
              <article className="item"><strong>Test</strong><p>Isi form otomatis, klik tombol, pilih elemen, assertion, rekam urutan aksi, dan lihat audit issues.</p></article>
              <article className="item"><strong>Responsive</strong><p>Simulasi ukuran layar. <b>Failed</b> berarti ada masalah, misalnya konten keluar layar, gambar rusak, atau tombol terlalu kecil.</p></article>
              <article className="item"><strong>Evidence</strong><p>Bukti pengujian: screenshot, rekaman video tab, dan bug marker.</p></article>
              <article className="item"><strong>Report</strong><p>Ringkasan test case dan hasil pengujian yang bisa diunduh/dibagikan ke developer atau tim.</p></article>
            </div>
            <p className="guide-note" style={{ marginTop: 12 }}>
              Kalau hasil scan bilang field ada tetapi “tidak terlihat”, field itu mungkin berada di bagian bawah halaman, footer, atau popup/modal.
              Scroll/buka form-nya dulu, lalu klik Scan page lagi.
            </p>
          </section>
        </>
      )}

      {uiTab === 'test' && (
        <>
          <section className="card">
            <h2><FlaskConical size={18} /> Positive & negative form testing</h2>
            <p className="small muted">KalQA generates valid, invalid, and boundary data from each field type and constraint. Sensitive values are masked in reports.</p>
            <label className="check" style={{ margin: '10px 0' }}>
              <input type="checkbox" checked={safeMode} onChange={(event) => setSafeMode(event.target.checked)} />
              Safe Mode — confirm submit and dangerous clicks
            </label>
            <div className="grid3">
              <button className="btn primary" disabled={!visibleFields.length || Boolean(busy)} onClick={() => fillForm('positive')}><CheckCircle2 size={16} /> Positive</button>
              <button className="btn danger" disabled={!visibleFields.length || Boolean(busy)} onClick={() => fillForm('negative')}><XCircle size={16} /> Negative</button>
              <button className="btn cyan" disabled={!visibleFields.length || Boolean(busy)} onClick={() => fillForm('boundary')}><Gauge size={16} /> Boundary</button>
            </div>
            <div className="list">
              {visibleFields.length ? visibleFields.map((field) => (
                <article className="item" key={field.id}>
                  <div className="item-head">
                    <div>
                      <div className="item-title">{field.label || field.name || field.selector}</div>
                      <div className="selector">{field.selector}</div>
                    </div>
                    <span className="badge">{field.type}{field.required ? ' · required' : ''}</span>
                  </div>
                  {fieldPreview(field)}
                </article>
              )) : (
                <p className="muted small">
                  {scan && scan.fields.length > 0
                    ? `${scan.fields.length} field terdeteksi, tetapi belum terlihat di layar saat ini. Field mungkin ada di bagian bawah halaman, footer, atau popup/modal. Scroll/buka form-nya, lalu Scan page lagi.`
                    : 'Belum ada field yang terlihat. Buka halaman/form yang mau diuji, lalu klik Scan page.'}
                </p>
              )}
            </div>
            {fillResults.length > 0 && (
              <div className="list">
                {fillResults.map((result) => (
                  <div className="item small" key={result.selector}>
                    <strong>{result.ok ? '✓' : '✗'} {result.label}</strong> — {result.message}
                  </div>
                ))}
              </div>
            )}
          </section>


          <section className="card">
            <h2><Play size={18} /> Flow test otomatis</h2>
            <p className="small muted">KalQA mengelompokkan tombol/link dan membuat test case flow. Satu klik Run menjalankan langkahnya berurutan, scan ulang tiap langkah, dan hasilnya masuk tab Report. Link eksternal/WhatsApp dan aksi berbahaya dilewati.</p>
            <div className="list">
              {autoFlows.map((flow) => (
                <article className="item" key={flow.id}>
                  <div className="item-title">{flow.title}</div>
                  <p className="small muted" style={{ margin: '4px 0' }}>{flow.description}</p>
                  <p className="small" style={{ margin: '4px 0' }}>{flow.steps.map((step) => step.label).join(' → ')}</p>
                  <button className="btn primary full" style={{ marginTop: 9 }} disabled={Boolean(busy)} onClick={() => runFlow(flow)}>
                    <Play size={15} /> Run flow ({flow.steps.length} langkah)
                  </button>
                </article>
              ))}
              {!autoFlows.length && <p className="muted small">Scan halaman dulu — flow otomatis dibuat dari tombol/link yang ditemukan.</p>}
            </div>
          </section>
          <section className="card">
            <h2><MousePointerClick size={18} /> Click actions per kelompok</h2>
            <p className="small muted">{visibleActions.length} tombol/link terlihat, dikelompokkan biar tidak jadi daftar panjang. Buka kelompok untuk klik manual satu per satu.</p>
            <div className="grid2">
              <button className="btn cyan" onClick={pickElement} disabled={Boolean(busy)}><Crosshair size={16} /> Pick element</button>
              <button className="btn" onClick={() => selected && clickSelector(selected.selector, selected.label)} disabled={!selected || Boolean(busy)}><Play size={16} /> Click selected</button>
            </div>
            {selected && (
              <div className="item" style={{ marginTop: 10 }}>
                <div className="item-title">{selected.label}</div>
                <div className="selector">{selected.selector}</div>
                <button className="btn full" style={{ marginTop: 9 }} onClick={screenshotSelected} disabled={Boolean(busy)}><Camera size={16} /> Screenshot element</button>
              </div>
            )}
            <div className="list">
              {actionGroups.map((group) => (
                <details className="item" key={group.id}>
                  <summary style={{ cursor: 'pointer', fontWeight: 850 }}>{group.title} ({group.actions.length})</summary>
                  <p className="small muted" style={{ margin: '6px 0' }}>{group.description}</p>
                  <div className="list">
                    {group.actions.slice(0, 20).map((action: ActionInfo) => (
                      <article className="item" key={action.id}>
                        <div className="item-head">
                          <div>
                            <div className="item-title">{action.label}</div>
                            <div className="selector">{action.selector}</div>
                          </div>
                          {action.dangerous && <span className="badge high">Danger</span>}
                        </div>
                        <button className="btn full" style={{ marginTop: 9 }} disabled={action.disabled || Boolean(busy)} onClick={() => clickSelector(action.selector, action.label, action.dangerous, action.type)}>
                          <MousePointerClick size={15} /> Click
                        </button>
                      </article>
                    ))}
                    {group.actions.length > 20 && <p className="muted small">+{group.actions.length - 20} lainnya di kelompok ini.</p>}
                  </div>
                </details>
              ))}
              {!visibleActions.length && <p className="muted small">Belum ada tombol/link terlihat. Scan halaman dulu.</p>}
            </div>
          </section>

          <section className="card">
            <h2><ListChecks size={18} /> Assertion</h2>
            <div className="list">
              <label className="field">Check type
                <select value={assertionKind} onChange={(event) => setAssertionKind(event.target.value as AssertionRequest['kind'])}>
                  <option value="validation-message">Validation message appears</option>
                  <option value="text-contains">Page text contains</option>
                  <option value="url-contains">URL contains</option>
                  <option value="element-visible">Element is visible</option>
                  <option value="element-hidden">Element is hidden</option>
                  <option value="field-value">Field value equals</option>
                </select>
              </label>
              <label className="field">Expected text / value
                <input value={assertionExpected} onChange={(event) => setAssertionExpected(event.target.value)} placeholder="e.g. Email tidak valid" />
              </label>
              <label className="field">Selector (optional)
                <input value={assertionSelector} onChange={(event) => setAssertionSelector(event.target.value)} placeholder="#errorMessage" />
              </label>
              <button className="btn primary full" onClick={runAssertion} disabled={Boolean(busy)}><ListChecks size={16} /> Run assertion</button>
            </div>
            <div className="list">
              {assertions.slice(0, 6).map((result, index) => (
                <article className="item" key={`${result.checkedAt}-${index}`}>
                  <div className="item-head"><strong>{result.message}</strong><span className={`badge ${result.passed ? 'passed' : 'failed'}`}>{result.passed ? 'Passed' : 'Failed'}</span></div>
                  <p className="small muted" style={{ marginBottom: 0 }}>Actual: {result.actual}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="card">
            <h2><Activity size={18} /> Action recorder & replay</h2>
            <p className="small muted">Record clicks and typing on the page, then replay the same flow for regression testing.</p>
            <div className="grid2">
              <button className={`btn ${actionRecording ? 'danger' : 'cyan'}`} onClick={toggleActionRecording} disabled={Boolean(busy)}>
                {actionRecording ? <Square size={16} /> : <Play size={16} />} {actionRecording ? 'Stop recording' : 'Record actions'}
              </button>
              <button className="btn primary" onClick={replayActions} disabled={!recordedActions.length || Boolean(busy)}><RefreshCw size={16} /> Replay {recordedActions.length || ''}</button>
            </div>
            <div className="list">
              {recordedActions.slice(0, 12).map((action, index) => (
                <div className="item small" key={action.id}><strong>{index + 1}. {action.type}</strong> — {action.label}{action.value ? ` = ${action.value}` : ''}</div>
              ))}
            </div>
          </section>

          <section className="card">
            <h2><Bug size={18} /> Quick audit</h2>
            <div className="list">
              {scan?.issues.length ? scan.issues.slice(0, 30).map((issue) => (
                <article className="item" key={issue.id}>
                  <div className="item-head"><strong>{issue.title}</strong><span className={`badge ${issue.severity}`}>{issue.severity}</span></div>
                  <p className="small muted" style={{ marginBottom: 0 }}>{issue.detail}</p>
                  {issue.selector && <div className="selector">{issue.selector}</div>}
                </article>
              )) : <p className="muted small">No audit issues found in the latest scan.</p>}
            </div>
          </section>
        </>
      )}

      {uiTab === 'responsive' && (
        <section className="card">
          <h2><MonitorSmartphone size={18} /> Responsive checker</h2>
          <p className="small muted">Emulates real CSS viewports, captures a screenshot per preset, and checks overflow, broken images, and small touch targets.</p>
          <div className="list">
            {RESPONSIVE_PRESETS.map((preset) => (
              <label className="item preset" key={preset.name}>
                <span><strong>{preset.name}</strong><br /><span className="small muted">{preset.width}×{preset.height} · DPR {preset.deviceScaleFactor}{preset.mobile ? ' · mobile' : ''}</span></span>
                <input
                  type="checkbox"
                  checked={selectedPresets.includes(preset.name)}
                  onChange={(event) => setSelectedPresets((current) => event.target.checked ? [...current, preset.name] : current.filter((name) => name !== preset.name))}
                />
              </label>
            ))}
          </div>
          <button className="btn primary full" style={{ marginTop: 12 }} onClick={runResponsive} disabled={Boolean(busy)}>
            <MonitorSmartphone size={17} /> Run responsive checks
          </button>
          <div className="list">
            {responsive.map((result) => (
              <article className="item" key={result.preset.name}>
                <div className="item-head">
                  <strong>{result.preset.name} · {result.preset.width}×{result.preset.height}</strong>
                  <span className={`badge ${result.status}`}>{result.status}</span>
                </div>
                <p className="small muted">{result.notes}<br />Broken images: {result.brokenImages} · Small touch targets: {result.smallTouchTargets}</p>
                {result.overflowingElements.length > 0 && <div className="selector">{result.overflowingElements.join('\n')}</div>}
                {result.screenshot && <img className="thumb" src={result.screenshot} alt={`${result.preset.name} responsive screenshot`} />}
              </article>
            ))}
          </div>
        </section>
      )}

      {uiTab === 'evidence' && (
        <>
          <section className="card">
            <h2><Video size={18} /> Recording & screenshots</h2>
            <p className="small muted">Recording captures only the active tab after you press Record. Video stays in local IndexedDB until you download it.</p>
            <label className="check" style={{ margin: '10px 0' }}>
              <input type="checkbox" checked={includeAudio} onChange={(event) => setIncludeAudio(event.target.checked)} />
              Include tab audio
            </label>
            <div className="row" style={{ marginBottom: 10 }}>
              {recording && <span className="recording-dot" />}
              <strong>{recording ? `Recording ${formatDuration(elapsed)}` : 'Not recording'}</strong>
            </div>
            <div className="grid2">
              <button className={`btn ${recording ? 'danger' : 'primary'}`} onClick={toggleRecording} disabled={Boolean(busy)}>
                {recording ? <Square size={16} /> : <Video size={16} />} {recording ? 'Stop & save' : 'Record tab'}
              </button>
              <button className="btn cyan" onClick={addMarker} disabled={!recording}><Bug size={16} /> Bug marker</button>
              <button className="btn" onClick={takeScreenshot} disabled={Boolean(busy)}><Camera size={16} /> Screenshot</button>
              <button className="btn" onClick={refreshRecordings}><RefreshCw size={16} /> Refresh files</button>
            </div>
          </section>

          <section className="card">
            <h2><Download size={18} /> Saved recordings</h2>
            <div className="list">
              {recordings.length ? recordings.map((item) => (
                <article className="item" key={item.id}>
                  <div className="item-title">{item.fileName}</div>
                  <p className="small muted">{new Date(item.createdAt).toLocaleString()} · {formatDuration(item.durationMs)} · {formatBytes(item.size)}</p>
                  <div className="grid2">
                    <button className="btn primary" onClick={() => downloadRecording(item.id)}><Download size={15} /> Download WebM</button>
                    <button className="btn danger" onClick={() => removeRecording(item.id)}><Trash2 size={15} /> Delete</button>
                  </div>
                </article>
              )) : <p className="muted small">No saved recordings yet.</p>}
            </div>
          </section>

          <section className="card">
            <h2><Camera size={18} /> Screenshot evidence</h2>
            <div className="list">
              {evidence.filter((item) => item.dataUrl).length ? evidence.filter((item) => item.dataUrl).map((item) => (
                <article className="item" key={item.id}>
                  <div className="item-head"><strong>{item.title}</strong><span className="badge">{item.kind}</span></div>
                  <img className="thumb" src={item.dataUrl} alt={item.title} />
                  <button className="btn full" style={{ marginTop: 9 }} onClick={() => item.dataUrl && downloadDataUrl(item.dataUrl, `${item.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`)}>
                    <Download size={15} /> Download PNG
                  </button>
                </article>
              )) : <p className="muted small">No screenshots yet.</p>}
            </div>
          </section>
        </>
      )}

      {uiTab === 'report' && (
        <>
          <section className="card">
            <h2><ClipboardList size={18} /> Test summary</h2>
            <div className="stats">
              <div className="stat"><strong>{summary.passed}</strong><span>Passed</span></div>
              <div className="stat"><strong>{summary.failed}</strong><span>Failed</span></div>
              <div className="stat"><strong>{summary.blocked}</strong><span>Blocked</span></div>
              <div className="stat"><strong>{summary['not-run']}</strong><span>Not run</span></div>
            </div>
            <div className="grid2" style={{ marginTop: 12 }}>
              <button className="btn primary" onClick={() => exportReport('html')}><FileText size={16} /> HTML report</button>
              <button className="btn cyan" onClick={() => exportReport('md')}><FileText size={16} /> Markdown</button>
              <button className="btn" onClick={() => exportReport('json')}><Download size={16} /> JSON</button>
              <button className="btn" onClick={() => exportReport('csv')}><Download size={16} /> CSV</button>
            </div>
          </section>

          <section className="card">
            <h2><Plus size={18} /> Add manual test case / bug</h2>
            <div className="list">
              <label className="field">Title<input value={manualTitle} onChange={(event) => setManualTitle(event.target.value)} placeholder="Login rejects wrong password" /></label>
              <div className="grid3">
                <label className="field">Type
                  <select value={manualType} onChange={(event) => setManualType(event.target.value as TestCase['type'])}>
                    <option>Positive</option><option>Negative</option><option>Boundary</option><option>Responsive</option><option>Regression</option><option>Exploratory</option><option>Accessibility</option>
                  </select>
                </label>
                <label className="field">Status
                  <select value={manualStatus} onChange={(event) => setManualStatus(event.target.value as TestStatus)}>
                    <option value="not-run">Not run</option><option value="passed">Passed</option><option value="failed">Failed</option><option value="blocked">Blocked</option><option value="skipped">Skipped</option>
                  </select>
                </label>
                <label className="field">Severity
                  <select value={manualSeverity} onChange={(event) => setManualSeverity(event.target.value as Severity)}>
                    <option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option><option value="info">Info</option>
                  </select>
                </label>
              </div>
              <label className="field">Expected result<textarea rows={2} value={manualExpected} onChange={(event) => setManualExpected(event.target.value)} /></label>
              <label className="field">Actual result<textarea rows={2} value={manualActual} onChange={(event) => setManualActual(event.target.value)} /></label>
              <button className="btn primary full" onClick={addManualTestCase}><Plus size={16} /> Add test case</button>
            </div>
          </section>

          <section className="card">
            <h2><ListChecks size={18} /> Test cases</h2>
            <div className="list">
              {testCases.length ? testCases.map((testCase) => (
                <article className="item" key={testCase.id}>
                  <div className="item-head">
                    <div><div className="item-title">{testCase.id} — {testCase.title}</div><div className="small muted">{testCase.type} · {testCase.severity}</div></div>
                    <span className={`badge ${testCase.status}`}>{testCase.status}</span>
                  </div>
                  <p className="small muted"><strong>Expected:</strong> {testCase.expected || '-'}<br /><strong>Actual:</strong> {testCase.actual || '-'}</p>
                  <div className="grid2">
                    <select
                      value={testCase.status}
                      onChange={(event) => setTestCases((current) => current.map((item) => item.id === testCase.id ? { ...item, status: event.target.value as TestStatus, updatedAt: nowIso() } : item))}
                      aria-label={`Status for ${testCase.id}`}
                    >
                      <option value="not-run">Not run</option><option value="passed">Passed</option><option value="failed">Failed</option><option value="blocked">Blocked</option><option value="skipped">Skipped</option>
                    </select>
                    <button className="btn danger" onClick={() => setTestCases((current) => current.filter((item) => item.id !== testCase.id))}><Trash2 size={15} /> Delete</button>
                  </div>
                </article>
              )) : <p className="muted small">No test cases yet. Fill a form, run an assertion, or check responsive presets.</p>}
            </div>
            <button className="btn danger full" style={{ marginTop: 12 }} onClick={clearSession}><Trash2 size={16} /> Clear session</button>
          </section>

          <section className="card">
            <h2><Activity size={18} /> Timeline</h2>
            <div className="timeline">
              {timeline.length ? [...timeline].reverse().slice(0, 40).map((event) => (
                <div className="timeline-item" key={event.id}>
                  <strong>{event.title}</strong>
                  <div className="small muted">{new Date(event.at).toLocaleTimeString()}{event.offsetMs !== undefined ? ` · video ${formatDuration(event.offsetMs)}` : ''}</div>
                  <div className="small">{event.detail}</div>
                </div>
              )) : <p className="muted small">Actions you run will appear here and in exported reports.</p>}
            </div>
          </section>
        </>
      )}

      <footer className="footer">KalQA processes page data locally in your browser. It does not send test data, screenshots, or recordings to a server.</footer>
    </main>
  );
}
