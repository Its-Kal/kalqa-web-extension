import type {
  ActionInfo,
  AssertionRequest,
  AssertionResult,
  AuditIssue,
  ContentRequest,
  ContentResponse,
  FieldInfo,
  FillInstruction,
  FillResultItem,
  RecordedAction,
  ScanResult,
} from '../types';

(() => {
  const globalWindow = window as Window & { __kalqaInjected?: boolean };
  if (globalWindow.__kalqaInjected) return;
  globalWindow.__kalqaInjected = true;

  const consoleIssues: AuditIssue[] = [];
  let recordedActions: RecordedAction[] = [];
  let actionRecording = false;
  let pickerCleanup: (() => void) | null = null;

  window.addEventListener('error', (event) => {
    consoleIssues.push({
      id: `console-${Date.now()}-${consoleIssues.length}`,
      severity: 'high',
      category: 'console',
      title: 'JavaScript error',
      detail: event.message || 'Unknown runtime error',
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    consoleIssues.push({
      id: `console-${Date.now()}-${consoleIssues.length}`,
      severity: 'high',
      category: 'console',
      title: 'Unhandled promise rejection',
      detail: String(event.reason ?? 'Unknown rejection'),
    });
  });

  function cleanText(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/g, ' ').trim();
  }

  function isVisible(element: Element): boolean {
    const html = element as HTMLElement;
    const rect = html.getBoundingClientRect();
    const style = window.getComputedStyle(html);
    return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
  }

  function cssEscape(value: string): string {
    return CSS.escape(value);
  }

  function selectorFor(element: Element): string {
    const testId = element.getAttribute('data-testid') || element.getAttribute('data-test') || element.getAttribute('data-cy');
    if (testId) return `[data-testid="${CSS.escape(testId)}"]`;
    if (element.id) return `#${cssEscape(element.id)}`;

    const name = element.getAttribute('name');
    if (name) {
      const selector = `${element.tagName.toLowerCase()}[name="${CSS.escape(name)}"]`;
      if (document.querySelectorAll(selector).length === 1) return selector;
    }

    const aria = element.getAttribute('aria-label');
    if (aria) {
      const selector = `${element.tagName.toLowerCase()}[aria-label="${CSS.escape(aria)}"]`;
      if (document.querySelectorAll(selector).length === 1) return selector;
    }

    const parts: string[] = [];
    let current: Element | null = element;
    while (current && current !== document.body && parts.length < 6) {
      const tag = current.tagName.toLowerCase();
      const parent: Element | null = current.parentElement;
      if (!parent) {
        parts.unshift(tag);
        break;
      }
      const siblings = Array.from(parent.children).filter((child) => child.tagName === current?.tagName);
      const index = siblings.indexOf(current) + 1;
      parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${index})` : tag);
      if (parent.id) {
        parts.unshift(`#${cssEscape(parent.id)}`);
        break;
      }
      current = parent;
    }
    return parts.join(' > ');
  }

  function labelFor(element: Element): string {
    const aria = cleanText(element.getAttribute('aria-label'));
    if (aria) return aria;

    const labelledBy = element.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map((id) => cleanText(document.getElementById(id)?.textContent))
        .filter(Boolean)
        .join(' ');
      if (text) return text;
    }

    if (element.id) {
      const label = document.querySelector(`label[for="${CSS.escape(element.id)}"]`);
      const text = cleanText(label?.textContent);
      if (text) return text;
    }

    const wrappingLabel = element.closest('label');
    const wrappingText = cleanText(wrappingLabel?.textContent);
    if (wrappingText) return wrappingText;

    return (
      cleanText(element.getAttribute('placeholder')) ||
      cleanText(element.getAttribute('title')) ||
      cleanText(element.getAttribute('name')) ||
      cleanText((element as HTMLElement).innerText || element.textContent).slice(0, 80) ||
      element.tagName.toLowerCase()
    );
  }

  function formIdFor(element: Element): string | undefined {
    const form = element.closest('form');
    if (!form) return undefined;
    return form.id || form.getAttribute('name') || selectorFor(form);
  }

  function scanFields(): FieldInfo[] {
    const elements = Array.from(
      document.querySelectorAll('input, textarea, select, [contenteditable="true"]'),
    ) as HTMLElement[];

    return elements
      .filter((element) => {
        const type = (element.getAttribute('type') || '').toLowerCase();
        return !['submit', 'button', 'reset', 'image'].includes(type);
      })
      .map((element, index) => {
        const input = element as HTMLInputElement;
        const select = element as HTMLSelectElement;
        const tagName = element.tagName;
        const type = tagName === 'TEXTAREA' ? 'textarea' : tagName === 'SELECT' ? 'select' : (input.type || 'text').toLowerCase();
        return {
          id: `field-${index + 1}`,
          selector: selectorFor(element),
          tagName,
          type,
          label: labelFor(element),
          name: element.getAttribute('name') || '',
          placeholder: element.getAttribute('placeholder') || '',
          autocomplete: element.getAttribute('autocomplete') || '',
          required: Boolean((element as HTMLInputElement).required || element.getAttribute('aria-required') === 'true'),
          disabled: Boolean((element as HTMLInputElement).disabled || element.getAttribute('aria-disabled') === 'true'),
          readOnly: Boolean((element as HTMLInputElement).readOnly),
          visible: isVisible(element),
          value: type === 'password' ? '' : 'value' in element ? String((element as HTMLInputElement).value ?? '') : cleanText(element.textContent),
          checked: type === 'checkbox' || type === 'radio' ? input.checked : undefined,
          min: element.getAttribute('min') || undefined,
          max: element.getAttribute('max') || undefined,
          minLength: input.minLength > 0 ? input.minLength : undefined,
          maxLength: input.maxLength > 0 ? input.maxLength : undefined,
          pattern: element.getAttribute('pattern') || undefined,
          options:
            tagName === 'SELECT'
              ? Array.from(select.options).map((option) => ({
                  label: cleanText(option.textContent) || option.value,
                  value: option.value,
                  disabled: option.disabled,
                }))
              : undefined,
          formId: formIdFor(element),
        } satisfies FieldInfo;
      });
  }

  function scanActions(): ActionInfo[] {
    const elements = Array.from(
      document.querySelectorAll('button, a[href], input[type="submit"], input[type="button"], input[type="reset"], [role="button"]'),
    ) as HTMLElement[];
    const dangerousPattern = /(delete|remove|hapus|bayar|pay|checkout|logout|keluar|transfer|kirim uang|destroy|reset password)/i;

    return elements.map((element, index) => {
      const label =
        labelFor(element) ||
        cleanText(element.getAttribute('value')) ||
        cleanText(element.textContent) ||
        element.tagName.toLowerCase();
      return {
        id: `action-${index + 1}`,
        selector: selectorFor(element),
        tagName: element.tagName,
        type: (element.getAttribute('type') || element.tagName).toLowerCase(),
        label,
        href: element instanceof HTMLAnchorElement ? element.href : undefined,
        disabled: Boolean((element as HTMLButtonElement).disabled || element.getAttribute('aria-disabled') === 'true'),
        visible: isVisible(element),
        dangerous: dangerousPattern.test(label),
        formId: formIdFor(element),
      } satisfies ActionInfo;
    });
  }

  function audit(fields: FieldInfo[], actions: ActionInfo[]): AuditIssue[] {
    const issues: AuditIssue[] = [...consoleIssues];
    const push = (issue: Omit<AuditIssue, 'id'>) => {
      if (issues.length < 120) issues.push({ ...issue, id: `issue-${issues.length + 1}` });
    };

    if (!cleanText(document.title)) {
      push({ severity: 'medium', category: 'seo', title: 'Missing page title', detail: 'The document has an empty <title>.' });
    }
    if (!document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim()) {
      push({ severity: 'low', category: 'seo', title: 'Missing meta description', detail: 'No meta description was found.' });
    }
    if (!document.querySelector('meta[name="viewport"]')) {
      push({ severity: 'medium', category: 'layout', title: 'Missing viewport meta', detail: 'Responsive behavior may be incorrect on mobile devices.' });
    }

    document.querySelectorAll('img').forEach((img) => {
      if (!img.hasAttribute('alt')) {
        push({ severity: 'medium', category: 'image', title: 'Image without alt text', detail: img.currentSrc || img.src || 'Image has no alt attribute.', selector: selectorFor(img) });
      }
      // Placeholder <img> in hidden modals often has src="" (which resolves to
      // the page URL) until JS fills it. That is not a broken image yet.
      const declaredSrc = img.getAttribute('src')?.trim() || img.getAttribute('srcset')?.trim();
      if (declaredSrc && img.complete && img.naturalWidth === 0) {
        push({ severity: 'high', category: 'image', title: 'Broken image', detail: img.currentSrc || img.src, selector: selectorFor(img) });
      }
    });

    document.querySelectorAll('a[href]').forEach((link) => {
      const href = link.getAttribute('href')?.trim() ?? '';
      if (!href || href === '#' || href.toLowerCase().startsWith('javascript:void')) {
        push({ severity: 'medium', category: 'link', title: 'Empty or placeholder link', detail: `${labelFor(link)} uses href="${href || '(empty)'}".`, selector: selectorFor(link) });
      }
      if (!cleanText(link.textContent) && !link.getAttribute('aria-label') && !link.querySelector('img[alt]:not([alt=""])')) {
        push({ severity: 'medium', category: 'accessibility', title: 'Link without accessible name', detail: 'Screen reader users may not know where this link goes.', selector: selectorFor(link) });
      }
    });

    for (const field of fields) {
      if (!field.label || field.label === field.tagName.toLowerCase()) {
        push({ severity: 'medium', category: 'form', title: 'Field without a clear label', detail: `${field.type} field has no accessible label.`, selector: field.selector });
      }
      if (field.visible && field.type === 'password' && !field.autocomplete) {
        push({ severity: 'low', category: 'form', title: 'Password field without autocomplete', detail: 'Add autocomplete="current-password" or "new-password".', selector: field.selector });
      }
    }

    for (const action of actions) {
      if (action.visible && (!action.label || action.label === action.tagName.toLowerCase())) {
        push({ severity: 'medium', category: 'accessibility', title: 'Button without accessible name', detail: 'Interactive element has no readable label.', selector: action.selector });
      }
    }

    let previousHeading = 0;
    document.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((heading) => {
      const level = Number(heading.tagName.slice(1));
      if (previousHeading && level > previousHeading + 1) {
        push({
          severity: 'low',
          category: 'accessibility',
          title: 'Heading level skipped',
          detail: `Heading jumps from h${previousHeading} to h${level}: ${cleanText(heading.textContent)}`,
          selector: selectorFor(heading),
        });
      }
      previousHeading = level;
    });

    const ids = new Map<string, number>();
    document.querySelectorAll('[id]').forEach((element) => ids.set(element.id, (ids.get(element.id) ?? 0) + 1));
    ids.forEach((count, id) => {
      if (count > 1) push({ severity: 'medium', category: 'accessibility', title: 'Duplicate element ID', detail: `ID "${id}" appears ${count} times.`, selector: `#${cssEscape(id)}` });
    });

    return issues;
  }

  function scan(): ScanResult {
    const fields = scanFields();
    const actions = scanActions();
    return {
      page: {
        title: document.title,
        url: location.href,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio,
        language: document.documentElement.lang || navigator.language,
        userAgent: navigator.userAgent,
      },
      fields,
      actions,
      issues: audit(fields, actions),
      scannedAt: new Date().toISOString(),
    };
  }

  function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : element instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
    if (descriptor?.set) descriptor.set.call(element, value);
    else element.value = value;
  }

  function dispatchFieldEvents(element: HTMLElement): void {
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'a' }));
  }

  function fill(instructions: FillInstruction[]): FillResultItem[] {
    return instructions.map((instruction) => {
      const element = document.querySelector(instruction.selector) as HTMLElement | null;
      if (!element) {
        return { selector: instruction.selector, label: instruction.label, ok: false, actualValue: '', message: 'Element not found.' };
      }
      try {
        element.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
        element.focus({ preventScroll: true });

        if (element instanceof HTMLInputElement && (element.type === 'checkbox' || element.type === 'radio')) {
          const checked = Boolean(instruction.value);
          if (element.checked !== checked) element.click();
          element.checked = checked;
          dispatchFieldEvents(element);
          return {
            selector: instruction.selector,
            label: instruction.label,
            ok: element.checked === checked,
            actualValue: element.checked ? 'checked' : 'unchecked',
            message: element.checked === checked ? 'Filled.' : 'Checked state did not change.',
          };
        }

        if (element.isContentEditable) {
          element.textContent = String(instruction.value);
          dispatchFieldEvents(element);
          return { selector: instruction.selector, label: instruction.label, ok: true, actualValue: cleanText(element.textContent), message: 'Filled.' };
        }

        if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
          setNativeValue(element, String(instruction.value));
          dispatchFieldEvents(element);
          const actual = element.value;
          const sensitive = instruction.sensitive || (element instanceof HTMLInputElement && element.type === 'password');
          return {
            selector: instruction.selector,
            label: instruction.label,
            ok: actual === String(instruction.value),
            actualValue: sensitive ? (actual ? '••••••••' : '') : actual,
            message: actual === String(instruction.value) ? 'Filled.' : `Browser or page normalized the value to "${sensitive ? '••••••••' : actual}".`,
          };
        }

        return { selector: instruction.selector, label: instruction.label, ok: false, actualValue: '', message: 'Element is not fillable.' };
      } catch (error) {
        return {
          selector: instruction.selector,
          label: instruction.label,
          ok: false,
          actualValue: '',
          message: error instanceof Error ? error.message : 'Fill failed.',
        };
      }
    });
  }

  function click(selector: string): { label: string; url: string } {
    const element = document.querySelector(selector) as HTMLElement | null;
    if (!element) throw new Error('Element not found.');
    if ((element as HTMLButtonElement).disabled) throw new Error('Element is disabled.');
    element.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
    element.focus({ preventScroll: true });
    element.click();
    return { label: labelFor(element), url: location.href };
  }

  function assert(request: AssertionRequest): AssertionResult {
    const expected = request.expected.trim();
    let actual = '';
    let passed = false;
    let message = '';

    if (request.kind === 'text-contains') {
      actual = cleanText(document.body?.innerText || document.body?.textContent).slice(0, 500);
      passed = actual.toLowerCase().includes(expected.toLowerCase());
      message = passed ? 'Expected text is visible on the page.' : 'Expected text was not found on the page.';
    } else if (request.kind === 'url-contains') {
      actual = location.href;
      passed = actual.includes(expected);
      message = passed ? 'URL contains the expected text.' : 'URL does not contain the expected text.';
    } else if (request.kind === 'element-visible' || request.kind === 'element-hidden') {
      const selector = request.selector || expected;
      const element = selector ? document.querySelector(selector) : null;
      const visible = element ? isVisible(element) : false;
      actual = element ? `${selector} is ${visible ? 'visible' : 'hidden'}` : `${selector} not found`;
      passed = request.kind === 'element-visible' ? visible : !visible;
      message = passed ? 'Element visibility matches the expectation.' : 'Element visibility does not match the expectation.';
    } else if (request.kind === 'field-value') {
      const element = request.selector ? (document.querySelector(request.selector) as HTMLInputElement | null) : null;
      actual = element?.type === 'password' ? '••••••••' : element?.value ?? '(not found)';
      passed = Boolean(element && element.value === expected);
      message = passed ? 'Field value matches.' : 'Field value does not match.';
    } else if (request.kind === 'validation-message') {
      const candidates = Array.from(
        document.querySelectorAll('[role="alert"], [aria-invalid="true"], .error, .invalid-feedback, .field-error, [data-error]'),
      ) as HTMLElement[];
      const messages = candidates
        .map((element) => cleanText(element.textContent) || (element as HTMLInputElement).validationMessage || '')
        .filter(Boolean);
      document.querySelectorAll('input, textarea, select').forEach((element) => {
        const field = element as HTMLInputElement;
        if (field.validationMessage && !field.validity.valid) messages.push(field.validationMessage);
      });
      actual = Array.from(new Set(messages)).join(' | ') || '(no validation message)';
      passed = expected ? actual.toLowerCase().includes(expected.toLowerCase()) : actual !== '(no validation message)';
      message = passed ? 'Validation message found.' : 'Validation message not found.';
    }

    return { kind: request.kind, expected, actual, passed, message, checkedAt: new Date().toISOString() };
  }

  function isClippedByAncestor(element: Element): boolean {
    // Marquee tracks, carousels, and decorative blobs intentionally extend past
    // the viewport inside an overflow-hidden/clip/auto ancestor. They do not
    // cause page-level horizontal scrolling, so they are not overflow bugs.
    let parent = element.parentElement;
    while (parent && parent !== document.body) {
      const overflowX = getComputedStyle(parent).overflowX;
      if (['hidden', 'clip', 'auto', 'scroll'].includes(overflowX)) return true;
      parent = parent.parentElement;
    }
    return false;
  }

  function responsiveCheck() {
    const viewportWidth = window.innerWidth;
    const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0);
    const overflowing: string[] = [];
    document.querySelectorAll('body *').forEach((element) => {
      if (overflowing.length >= 12 || !isVisible(element)) return;
      const rect = element.getBoundingClientRect();
      if ((rect.right > viewportWidth + 1 || rect.left < -1) && !isClippedByAncestor(element)) {
        overflowing.push(`${selectorFor(element)} (${Math.round(rect.left)}–${Math.round(rect.right)}px)`);
      }
    });

    const brokenImages = Array.from(document.images).filter(
      (img) => (img.getAttribute('src')?.trim() || img.getAttribute('srcset')?.trim()) && img.complete && img.naturalWidth === 0,
    ).length;
    const smallTouchTargets = Array.from(
      document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]'),
    ).filter((element) => {
      if (!isVisible(element)) return false;
      const rect = element.getBoundingClientRect();
      return rect.width < 40 || rect.height < 40;
    }).length;

    return {
      innerWidth: viewportWidth,
      innerHeight: window.innerHeight,
      scrollWidth,
      horizontalOverflow: scrollWidth > viewportWidth + 1 || overflowing.length > 0,
      overflowingElements: overflowing,
      brokenImages,
      smallTouchTargets,
    };
  }

  function startPicker(): void {
    pickerCleanup?.();
    const overlay = document.createElement('div');
    overlay.dataset.kalqaPicker = 'true';
    overlay.style.cssText =
      'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #f5c518;background:rgba(245,197,24,.14);border-radius:6px;box-shadow:0 0 0 9999px rgba(3,10,20,.18);transition:all .08s ease';
    const badge = document.createElement('div');
    badge.dataset.kalqaPicker = 'true';
    badge.textContent = 'KalQA picker — click an element, Esc to cancel';
    badge.style.cssText =
      'position:fixed;z-index:2147483647;left:16px;bottom:16px;background:#07111f;color:#f5c518;border:1px solid #f5c518;border-radius:999px;padding:8px 12px;font:700 12px system-ui;pointer-events:none';
    document.documentElement.append(overlay, badge);
    let current: Element | null = null;

    const move = (event: MouseEvent) => {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      if (!target || target === overlay || target === badge) return;
      current = target;
      const rect = target.getBoundingClientRect();
      overlay.style.left = `${rect.left}px`;
      overlay.style.top = `${rect.top}px`;
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
    };

    const cleanup = () => {
      document.removeEventListener('mousemove', move, true);
      document.removeEventListener('click', choose, true);
      document.removeEventListener('keydown', keydown, true);
      overlay.remove();
      badge.remove();
      pickerCleanup = null;
    };

    const choose = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const target = current ?? document.elementFromPoint(event.clientX, event.clientY);
      cleanup();
      if (!target) return;
      chrome.runtime.sendMessage({
        type: 'KALQA_ELEMENT_PICKED',
        selector: selectorFor(target),
        label: labelFor(target),
        tagName: target.tagName,
      });
    };

    const keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      cleanup();
      chrome.runtime.sendMessage({ type: 'KALQA_PICKER_CANCELLED' });
    };

    pickerCleanup = cleanup;
    document.addEventListener('mousemove', move, true);
    document.addEventListener('click', choose, true);
    document.addEventListener('keydown', keydown, true);
  }

  function recordAction(event: Event): void {
    if (!actionRecording) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.dataset.kalqaPicker) return;
    const type = event.type as RecordedAction['type'];
    if (!['click', 'input', 'change', 'submit'].includes(type)) return;

    const input = target as HTMLInputElement;
    const sensitive = input.type === 'password' || /token|secret|otp|cvv/i.test(`${labelFor(target)} ${target.getAttribute('name') ?? ''}`);
    const action: RecordedAction = {
      id: `recorded-${Date.now()}-${recordedActions.length + 1}`,
      type,
      selector: selectorFor(target),
      label: labelFor(target),
      value: 'value' in target ? (sensitive ? '••••••••' : String(input.value ?? '')) : undefined,
      checked: input.type === 'checkbox' || input.type === 'radio' ? input.checked : undefined,
      at: new Date().toISOString(),
    };

    const previous = recordedActions[recordedActions.length - 1];
    if (type === 'input' && previous?.type === 'input' && previous.selector === action.selector) {
      recordedActions[recordedActions.length - 1] = action;
    } else {
      recordedActions.push(action);
    }
  }

  ['click', 'input', 'change', 'submit'].forEach((eventName) => {
    document.addEventListener(eventName, recordAction, true);
  });

  function replay(action: RecordedAction): { label: string } {
    const element = document.querySelector(action.selector) as HTMLElement | null;
    if (!element) throw new Error(`Recorded element not found: ${action.label}`);
    if (action.type === 'click' || action.type === 'submit') {
      element.scrollIntoView({ block: 'center' });
      element.click();
      return { label: action.label };
    }
    const value = action.checked !== undefined ? action.checked : action.value ?? '';
    fill([{ selector: action.selector, label: action.label, value }]);
    return { label: action.label };
  }

  chrome.runtime.onMessage.addListener((request: ContentRequest, _sender, sendResponse) => {
    const respond = <T,>(data: T) => sendResponse({ ok: true, data } satisfies ContentResponse<T>);
    const fail = (error: unknown) =>
      sendResponse({ ok: false, error: error instanceof Error ? error.message : 'KalQA content script error.' } satisfies ContentResponse);

    try {
      switch (request.type) {
        case 'KALQA_PING':
          respond({ ready: true, url: location.href });
          break;
        case 'KALQA_SCAN':
          respond(scan());
          break;
        case 'KALQA_FILL':
          respond(fill(request.instructions));
          break;
        case 'KALQA_CLICK':
          respond(click(request.selector));
          break;
        case 'KALQA_ASSERT':
          respond(assert(request.assertion));
          break;
        case 'KALQA_PICK_ELEMENT':
          startPicker();
          respond({ picking: true });
          break;
        case 'KALQA_ELEMENT_RECT': {
          const element = document.querySelector(request.selector) as HTMLElement | null;
          if (!element) throw new Error('Element not found.');
          element.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
          window.setTimeout(() => {
            const rect = element.getBoundingClientRect();
            respond({
              x: rect.x,
              y: rect.y,
              width: rect.width,
              height: rect.height,
              devicePixelRatio: window.devicePixelRatio,
              viewportWidth: window.innerWidth,
              viewportHeight: window.innerHeight,
              label: labelFor(element),
            });
          }, 120);
          return true;
        }
        case 'KALQA_RESPONSIVE_CHECK':
          respond(responsiveCheck());
          break;
        case 'KALQA_START_ACTION_RECORDING':
          recordedActions = [];
          actionRecording = true;
          respond({ recording: true });
          break;
        case 'KALQA_STOP_ACTION_RECORDING':
          actionRecording = false;
          respond(recordedActions);
          break;
        case 'KALQA_GET_RECORDED_ACTIONS':
          respond(recordedActions);
          break;
        case 'KALQA_REPLAY_ACTION':
          respond(replay(request.action));
          break;
        default:
          fail(new Error('Unknown KalQA request.'));
      }
    } catch (error) {
      fail(error);
    }
    return true;
  });
})();
