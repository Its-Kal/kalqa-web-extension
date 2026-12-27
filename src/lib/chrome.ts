import type { ContentRequest, ContentResponse, ResponsiveCheck, ResponsivePreset } from '../types';

export const RESPONSIVE_PRESETS: ResponsivePreset[] = [
  { name: 'Mobile S', width: 320, height: 568, mobile: true, deviceScaleFactor: 2 },
  { name: 'Mobile M', width: 375, height: 667, mobile: true, deviceScaleFactor: 2 },
  { name: 'iPhone', width: 390, height: 844, mobile: true, deviceScaleFactor: 3 },
  { name: 'Mobile L', width: 425, height: 915, mobile: true, deviceScaleFactor: 2 },
  { name: 'Tablet', width: 768, height: 1024, mobile: true, deviceScaleFactor: 2 },
  { name: 'Laptop S', width: 1024, height: 768, mobile: false, deviceScaleFactor: 1 },
  { name: 'Laptop', width: 1280, height: 800, mobile: false, deviceScaleFactor: 1 },
  { name: 'Desktop', width: 1440, height: 900, mobile: false, deviceScaleFactor: 1 },
  { name: 'Full HD', width: 1920, height: 1080, mobile: false, deviceScaleFactor: 1 },
];

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms)),
  ]);
}

export function isExtensionContext(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
}

export async function getActiveTab(): Promise<chrome.tabs.Tab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('No active tab found. Open a website tab and try again.');
  return tab;
}

export function assertTestableTab(tab: chrome.tabs.Tab): void {
  const url = tab.url ?? '';
  if (!url) {
    throw new Error(
      'KalQA belum dapat akses ke tab ini. Klik ikon KalQA di toolbar saat website ini aktif, lalu coba lagi — atau klik Site access dan izinkan aksesnya.',
    );
  }
  if (/^(chrome|brave|edge|about|chrome-extension|brave-extension|edge-extension):/i.test(url)) {
    throw new Error('KalQA tidak bisa menguji halaman internal browser. Buka website http:// atau https:// dulu.');
  }
  if (url.startsWith('https://chromewebstore.google.com') || url.startsWith('https://chrome.google.com/webstore')) {
    throw new Error('Browser memblokir extension scripting di Chrome Web Store. Uji website lain ya.');
  }
}

export async function ensureContentScript(tabId: number): Promise<void> {
  try {
    const response = (await chrome.tabs.sendMessage(tabId, { type: 'KALQA_PING' } satisfies ContentRequest)) as ContentResponse;
    if (response?.ok) return;
  } catch {
    // Inject below.
  }
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  });
}

export async function sendToContent<T>(tabId: number, request: ContentRequest): Promise<T> {
  await ensureContentScript(tabId);
  const response = (await chrome.tabs.sendMessage(tabId, request)) as ContentResponse<T>;
  if (!response?.ok) throw new Error(response?.error || 'KalQA could not complete the page action.');
  return response.data as T;
}

export async function requestSiteAccess(tab: chrome.tabs.Tab): Promise<boolean> {
  // When the side panel was opened from another tab (e.g. the extensions page),
  // the browser hides tab.url until KalQA is invoked on this tab or granted
  // host access. In that case ask for the optional all-sites permission so the
  // Site access button still works instead of failing with a misleading error.
  if (!tab.url) return chrome.permissions.request({ origins: ['<all_urls>'] });
  const url = new URL(tab.url);
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  return chrome.permissions.request({ origins: [`${url.origin}/*`] });
}

export async function captureVisibleScreenshot(windowId?: number): Promise<string> {
  try {
    return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/activeTab|<all_urls>|permission/i.test(message)) {
      throw new Error('Screenshot needs active-tab access. Click the KalQA toolbar icon on this tab, then try again.');
    }
    throw error;
  }
}

export async function cropScreenshot(
  dataUrl: string,
  rect: { x: number; y: number; width: number; height: number; devicePixelRatio: number; viewportWidth: number; viewportHeight: number },
): Promise<string> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  const scaleX = bitmap.width / Math.max(1, rect.viewportWidth);
  const scaleY = bitmap.height / Math.max(1, rect.viewportHeight);
  const scale = Math.max(scaleX, scaleY);
  const sx = Math.max(0, Math.floor(rect.x * scale));
  const sy = Math.max(0, Math.floor(rect.y * scale));
  const sw = Math.min(bitmap.width - sx, Math.ceil(rect.width * scale));
  const sh = Math.min(bitmap.height - sy, Math.ceil(rect.height * scale));
  if (sw <= 0 || sh <= 0) throw new Error('Selected element is outside the visible viewport.');

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create screenshot canvas.');
  context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  bitmap.close();
  return canvas.toDataURL('image/png');
}

interface ResponsiveDomCheck {
  innerWidth: number;
  innerHeight: number;
  scrollWidth: number;
  horizontalOverflow: boolean;
  overflowingElements: string[];
  brokenImages: number;
  smallTouchTargets: number;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runResponsiveChecks(
  tab: chrome.tabs.Tab,
  presets: ResponsivePreset[],
  onProgress?: (message: string) => void,
): Promise<ResponsiveCheck[]> {
  if (!tab.id) throw new Error('No active tab found.');
  const target = { tabId: tab.id };
  const results: ResponsiveCheck[] = [];
  let attached = false;

  try {
    await chrome.debugger.attach(target, '1.3');
    attached = true;
    await chrome.debugger.sendCommand(target, 'Page.enable');

    for (const preset of presets) {
      onProgress?.(`Checking ${preset.name} ${preset.width}×${preset.height}…`);
      await chrome.debugger.sendCommand(target, 'Emulation.setDeviceMetricsOverride', {
        width: preset.width,
        height: preset.height,
        deviceScaleFactor: preset.deviceScaleFactor,
        // Keep mobile:false so Chrome applies the exact CSS layout viewport.
        // With mobile:true, wide content can expand innerWidth and hide overflow.
        mobile: false,
      });
      await wait(550);
      const dom = await withTimeout(
        sendToContent<ResponsiveDomCheck>(tab.id, { type: 'KALQA_RESPONSIVE_CHECK' }),
        15000,
        `Responsive DOM check ${preset.name}`,
      );
      // Some heavy/animated pages can stall Page.captureScreenshot. Never let a
      // screenshot hang the whole responsive run: keep the DOM result and move on.
      const shot = await withTimeout(
        chrome.debugger.sendCommand(target, 'Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: false,
        }) as Promise<{ data?: string }>,
        12000,
        `Responsive screenshot ${preset.name}`,
      ).catch(() => ({ data: undefined }));

      const failed = dom.horizontalOverflow || dom.brokenImages > 0;
      results.push({
        preset,
        innerWidth: dom.innerWidth,
        innerHeight: dom.innerHeight,
        scrollWidth: dom.scrollWidth,
        horizontalOverflow: dom.horizontalOverflow,
        overflowingElements: dom.overflowingElements,
        brokenImages: dom.brokenImages,
        smallTouchTargets: dom.smallTouchTargets,
        screenshot: shot.data ? `data:image/png;base64,${shot.data}` : undefined,
        status: failed ? 'failed' : 'passed',
        notes: dom.horizontalOverflow
          ? dom.scrollWidth > dom.innerWidth + 1
            ? `Horizontal overflow detected. Scroll width ${dom.scrollWidth}px vs viewport ${dom.innerWidth}px.`
            : `Elements extend past the ${dom.innerWidth}px viewport without clipping.`
          : 'No horizontal overflow detected.',
        checkedAt: new Date().toISOString(),
      });
    }
  } finally {
    if (attached) {
      await chrome.debugger.sendCommand(target, 'Emulation.clearDeviceMetricsOverride').catch(() => undefined);
      await chrome.debugger.detach(target).catch(() => undefined);
    }
  }

  return results;
}
