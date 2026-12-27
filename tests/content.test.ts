// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { AssertionResult, ContentRequest, ContentResponse, FillResultItem, ScanResult } from '../src/types';

type Listener = (request: ContentRequest, sender: unknown, sendResponse: (response: ContentResponse) => void) => boolean;
let listener: Listener;

function send<T>(request: ContentRequest): Promise<ContentResponse<T>> {
  return new Promise((resolve) => {
    listener(request, {}, (response) => resolve(response as ContentResponse<T>));
  });
}

beforeAll(async () => {
  document.title = 'KalQA Demo';
  document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1">';
  document.body.innerHTML = `
    <form id="registerForm">
      <label for="fullName">Nama lengkap</label>
      <input id="fullName" name="fullName" type="text" minlength="3" maxlength="60" required>
      <label for="email">Email</label>
      <input id="email" name="email" type="email" required>
      <label for="age">Umur</label>
      <input id="age" name="age" type="number" min="17" max="60" required>
      <label for="password">Password</label>
      <input id="password" name="password" type="password" minlength="8" required>
      <button id="registerButton" type="submit">Daftar sekarang</button>
      <button id="deleteButton" type="button">Hapus akun</button>
    </form>
    <img src="/missing.png">
    <a href="#">Placeholder</a>
    <div role="alert">Email tidak valid</div>
  `;

  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
  HTMLElement.prototype.getBoundingClientRect = function getRect() {
    return {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 320,
      bottom: 48,
      width: 320,
      height: 48,
      toJSON: () => ({}),
    } as DOMRect;
  };
  HTMLElement.prototype.scrollIntoView = vi.fn();
  if (!window.CSS) {
    Object.defineProperty(window, 'CSS', { value: { escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, '\\$&') } });
  }

  vi.stubGlobal('chrome', {
    runtime: {
      onMessage: {
        addListener: (next: Listener) => {
          listener = next;
        },
      },
      sendMessage: vi.fn(),
    },
  });

  await import('../src/content/index');
});

describe('KalQA content script', () => {
  it('scans fields, actions, and audit issues', async () => {
    const response = await send<ScanResult>({ type: 'KALQA_SCAN' });
    expect(response.ok).toBe(true);
    expect(response.data?.fields).toHaveLength(4);
    expect(response.data?.actions).toHaveLength(3);
    expect(response.data?.actions.find((action) => action.label === 'Hapus akun')?.dangerous).toBe(true);
    expect(response.data?.issues.some((issue) => issue.title === 'Image without alt text')).toBe(true);
    expect(response.data?.issues.some((issue) => issue.title === 'Empty or placeholder link')).toBe(true);
  });

  it('fills positive data and masks password results', async () => {
    const response = await send<FillResultItem[]>({
      type: 'KALQA_FILL',
      instructions: [
        { selector: '#fullName', label: 'Nama lengkap', value: 'Alyasa QA Tester' },
        { selector: '#email', label: 'Email', value: 'qa.kalqa@example.com' },
        { selector: '#age', label: 'Umur', value: '39' },
        { selector: '#password', label: 'Password', value: 'KalQA!2026Test', sensitive: true },
      ],
    });
    expect(response.ok).toBe(true);
    expect(response.data?.every((item) => item.ok)).toBe(true);
    expect(response.data?.find((item) => item.label === 'Password')?.actualValue).toBe('••••••••');
    expect((document.querySelector('#email') as HTMLInputElement).value).toBe('qa.kalqa@example.com');
  });

  it('runs validation and text assertions', async () => {
    const validation = await send<AssertionResult>({
      type: 'KALQA_ASSERT',
      assertion: { kind: 'validation-message', expected: 'Email tidak valid' },
    });
    expect(validation.data?.passed).toBe(true);

    const text = await send<AssertionResult>({
      type: 'KALQA_ASSERT',
      assertion: { kind: 'text-contains', expected: 'Daftar sekarang' },
    });
    expect(text.data?.passed).toBe(true);
  });

  it('reports responsive DOM metrics', async () => {
    const response = await send<{ innerWidth: number; horizontalOverflow: boolean; brokenImages: number }>({
      type: 'KALQA_RESPONSIVE_CHECK',
    });
    expect(response.ok).toBe(true);
    expect(response.data?.innerWidth).toBe(390);
    expect(typeof response.data?.horizontalOverflow).toBe('boolean');
  });
});
