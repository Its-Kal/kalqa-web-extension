import type { ActionInfo, ScanResult } from '../types';

export interface ActionGroup {
  id: string;
  title: string;
  description: string;
  actions: ActionInfo[];
}

export type FlowStepKind = 'click' | 'scan' | 'fill-negative' | 'fill-positive';

export interface FlowStep {
  kind: FlowStepKind;
  label: string;
  selector?: string;
  href?: string;
  dangerous?: boolean;
}

export interface AutoFlow {
  id: string;
  title: string;
  description: string;
  steps: FlowStep[];
}

function isExternal(href: string | undefined, pageUrl: string): boolean {
  if (!href) return false;
  try {
    return new URL(href, pageUrl).origin !== new URL(pageUrl).origin;
  } catch {
    return false;
  }
}

export function groupActions(actions: ActionInfo[]): ActionGroup[] {
  const visible = actions.filter((action) => action.visible && !action.disabled);
  const labelCounts = new Map<string, number>();
  visible.forEach((action) => labelCounts.set(action.label, (labelCounts.get(action.label) ?? 0) + 1));

  const buckets = new Map<string, ActionGroup>();
  const add = (id: string, title: string, description: string, action: ActionInfo) => {
    const group = buckets.get(id) ?? { id, title, description, actions: [] };
    group.actions.push(action);
    buckets.set(id, group);
  };

  for (const action of visible) {
    const selector = action.selector.toLowerCase();
    const label = action.label.toLowerCase();
    if (selector.startsWith('header') || selector.includes('> nav')) {
      add('header', 'Navigasi header', 'Logo, menu utama, dan tombol kontak di bagian atas.', action);
    } else if (selector.startsWith('footer')) {
      add('footer', 'Footer', 'Link dan kontak di bagian bawah halaman.', action);
    } else if (action.formId || selector.includes('modal') || selector.includes('form')) {
      add('form', 'Form & modal', 'Tombol di dalam form atau popup/modal.', action);
    } else if (['previous', 'next'].includes(label) || selector.includes('carousel')) {
      add('carousel', 'Carousel / slider', 'Tombol geser dan indikator carousel.', action);
    } else if ((labelCounts.get(action.label) ?? 0) >= 3) {
      add('repeated', 'Kartu berulang', 'Tombol yang sama di banyak kartu, misalnya layanan/produk.', action);
    } else if (selector.startsWith('main') || selector.startsWith('section')) {
      add('content', 'Konten & CTA', 'Tombol ajakan dan link di isi halaman.', action);
    } else {
      add('other', 'Lainnya', 'Tombol/link lain yang terlihat.', action);
    }
  }

  const order = ['header', 'content', 'repeated', 'carousel', 'form', 'footer', 'other'];
  return order.flatMap((id) => (buckets.has(id) ? [buckets.get(id)!] : []));
}

function uniqueByLabel(actions: ActionInfo[]): ActionInfo[] {
  const seen = new Set<string>();
  return actions.filter((action) => {
    const key = action.label.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function clickSteps(actions: ActionInfo[], pageUrl: string): FlowStep[] {
  return actions.map((action) => ({
    kind: 'click' as const,
    label: action.label,
    selector: action.selector,
    href: action.href,
    dangerous: action.dangerous || isExternal(action.href, pageUrl),
  }));
}

export function buildFlows(scan: ScanResult): AutoFlow[] {
  const groups = groupActions(scan.actions);
  const byId = (id: string) => groups.find((group) => group.id === id)?.actions ?? [];
  const flows: AutoFlow[] = [];

  const nav = uniqueByLabel(byId('header')).filter((action) => !/hubungi|contact|whatsapp/i.test(action.label));
  if (nav.length >= 2) {
    flows.push({
      id: 'flow-navigasi',
      title: 'Flow Navigasi Header',
      description: 'Klik menu utama satu per satu dan pastikan tiap halaman/section terbuka.',
      steps: clickSteps(nav, scan.page.url),
    });
  }

  const cta = uniqueByLabel([...byId('content'), ...byId('repeated')]).slice(0, 6);
  if (cta.length >= 2) {
    flows.push({
      id: 'flow-cta',
      title: 'Flow CTA & Konten',
      description: 'Klik tombol ajakan utama. Link eksternal/WhatsApp dilewati otomatis demi keamanan.',
      steps: clickSteps(cta, scan.page.url),
    });
  }

  const carousel = byId('carousel');
  const next = carousel.find((action) => action.label.toLowerCase() === 'next');
  const previous = carousel.find((action) => action.label.toLowerCase() === 'previous');
  if (next && previous) {
    flows.push({
      id: 'flow-carousel',
      title: 'Flow Carousel',
      description: 'Geser carousel maju dua kali lalu mundur sekali.',
      steps: clickSteps([next, next, previous], scan.page.url),
    });
  }

  const openerCandidates = scan.actions.filter(
    (action) =>
      action.visible &&
      !isExternal(action.href, scan.page.url) &&
      /penilaian|feedback|ulasan|review|hubungi kami|contact us|daftar|register|login|masuk/i.test(action.label),
  );
  const opener =
    openerCandidates.find((action) => /penilaian|feedback|ulasan|review/i.test(action.label)) ??
    openerCandidates.find((action) => action.tagName === 'BUTTON') ??
    openerCandidates[0];
  const visibleFields = scan.fields.filter((field) => field.visible);
  if (opener || visibleFields.length) {
    flows.push({
      id: 'flow-form',
      title: 'Flow Form / Modal',
      description: 'Buka form, isi data Negative lalu Positive. Tidak submit.',
      steps: [
        ...(opener && !visibleFields.length ? clickSteps([opener], scan.page.url) : []),
        { kind: 'scan', label: 'Scan form yang terbuka' },
        { kind: 'fill-negative', label: 'Isi Negative (data salah)' },
        { kind: 'fill-positive', label: 'Isi Positive (data benar)' },
      ],
    });
  }

  const footer = uniqueByLabel(byId('footer')).filter((action) => !/whatsapp/i.test(action.label));
  if (footer.length >= 2) {
    flows.push({
      id: 'flow-footer',
      title: 'Flow Footer',
      description: 'Klik link footer satu per satu. Link placeholder/eksternal dilewati.',
      steps: clickSteps(footer, scan.page.url).map((step) => ({
        ...step,
        dangerous: step.dangerous || step.href === '#' || step.href?.endsWith('/#'),
      })),
    });
  }

  return flows;
}
