export type TestMode = 'positive' | 'negative' | 'boundary';
export type TestStatus = 'passed' | 'failed' | 'blocked' | 'skipped' | 'not-run';
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface PageInfo {
  title: string;
  url: string;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  language: string;
  userAgent: string;
}

export interface FieldOption {
  label: string;
  value: string;
  disabled: boolean;
}

export interface FieldInfo {
  id: string;
  selector: string;
  tagName: string;
  type: string;
  label: string;
  name: string;
  placeholder: string;
  autocomplete: string;
  required: boolean;
  disabled: boolean;
  readOnly: boolean;
  visible: boolean;
  value: string;
  checked?: boolean;
  min?: string;
  max?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  options?: FieldOption[];
  formId?: string;
}

export interface ActionInfo {
  id: string;
  selector: string;
  tagName: string;
  type: string;
  label: string;
  href?: string;
  disabled: boolean;
  visible: boolean;
  dangerous: boolean;
  formId?: string;
}

export interface AuditIssue {
  id: string;
  severity: Severity;
  category: 'accessibility' | 'link' | 'image' | 'form' | 'seo' | 'layout' | 'console';
  title: string;
  detail: string;
  selector?: string;
}

export interface ScanResult {
  page: PageInfo;
  fields: FieldInfo[];
  actions: ActionInfo[];
  issues: AuditIssue[];
  scannedAt: string;
}

export interface FillInstruction {
  selector: string;
  label: string;
  value: string | boolean;
  sensitive?: boolean;
}

export interface FillResultItem {
  selector: string;
  label: string;
  ok: boolean;
  actualValue: string;
  message: string;
}

export interface AssertionRequest {
  kind: 'text-contains' | 'url-contains' | 'element-visible' | 'element-hidden' | 'field-value' | 'validation-message';
  expected: string;
  selector?: string;
}

export interface AssertionResult {
  kind: AssertionRequest['kind'];
  expected: string;
  actual: string;
  passed: boolean;
  message: string;
  checkedAt: string;
}

export interface ResponsivePreset {
  name: string;
  width: number;
  height: number;
  mobile: boolean;
  deviceScaleFactor: number;
}

export interface ResponsiveCheck {
  preset: ResponsivePreset;
  innerWidth: number;
  innerHeight: number;
  scrollWidth: number;
  horizontalOverflow: boolean;
  overflowingElements: string[];
  brokenImages: number;
  smallTouchTargets: number;
  screenshot?: string;
  status: TestStatus;
  notes: string;
  checkedAt: string;
}

export interface EvidenceItem {
  id: string;
  kind: 'screenshot' | 'element-screenshot' | 'responsive' | 'recording';
  title: string;
  createdAt: string;
  dataUrl?: string;
  fileName?: string;
  size?: number;
  durationMs?: number;
}

export interface TimelineEvent {
  id: string;
  at: string;
  offsetMs?: number;
  type: 'scan' | 'fill' | 'click' | 'assertion' | 'responsive' | 'screenshot' | 'recording' | 'marker' | 'audit' | 'note';
  title: string;
  detail: string;
  status?: TestStatus;
}

export interface TestCase {
  id: string;
  title: string;
  type: 'Positive' | 'Negative' | 'Boundary' | 'Responsive' | 'Regression' | 'Exploratory' | 'Accessibility';
  status: TestStatus;
  severity: Severity;
  preconditions: string;
  steps: string[];
  testData: string;
  expected: string;
  actual: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecordedAction {
  id: string;
  type: 'click' | 'input' | 'change' | 'submit';
  selector: string;
  label: string;
  value?: string;
  checked?: boolean;
  at: string;
}

export interface ReportData {
  generatedAt: string;
  page: PageInfo | null;
  summary: Record<TestStatus, number>;
  testCases: TestCase[];
  timeline: TimelineEvent[];
  responsive: ResponsiveCheck[];
  issues: AuditIssue[];
  evidence: EvidenceItem[];
  assertions: AssertionResult[];
}

export type ContentRequest =
  | { type: 'KALQA_SCAN' }
  | { type: 'KALQA_FILL'; instructions: FillInstruction[] }
  | { type: 'KALQA_CLICK'; selector: string }
  | { type: 'KALQA_ASSERT'; assertion: AssertionRequest }
  | { type: 'KALQA_PICK_ELEMENT' }
  | { type: 'KALQA_ELEMENT_RECT'; selector: string }
  | { type: 'KALQA_RESPONSIVE_CHECK' }
  | { type: 'KALQA_START_ACTION_RECORDING' }
  | { type: 'KALQA_STOP_ACTION_RECORDING' }
  | { type: 'KALQA_GET_RECORDED_ACTIONS' }
  | { type: 'KALQA_REPLAY_ACTION'; action: RecordedAction }
  | { type: 'KALQA_PING' };

export interface ContentResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}
