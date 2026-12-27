import { describe, expect, it } from 'vitest';
import { buildFlows, groupActions } from '../src/lib/flows';
import type { ActionInfo, ScanResult } from '../src/types';

const action = (partial: Partial<ActionInfo>): ActionInfo => ({
  id: Math.random().toString(36).slice(2),
  selector: 'main > a',
  tagName: 'A',
  type: '',
  label: 'Link',
  disabled: false,
  visible: true,
  dangerous: false,
  ...partial,
});

const scan: ScanResult = {
  page: { title: 'Batavia', url: 'https://batavia17.my.id/', viewportWidth: 1280, viewportHeight: 900, devicePixelRatio: 1, language: 'id', userAgent: 'test' },
  fields: [],
  issues: [],
  scannedAt: new Date().toISOString(),
  actions: [
    action({ label: 'Beranda', selector: 'header > nav > a:nth-of-type(1)', href: 'https://batavia17.my.id/' }),
    action({ label: 'Berita & Edukasi', selector: 'header > nav > a:nth-of-type(2)', href: 'https://batavia17.my.id/berita' }),
    action({ label: 'Hubungi Batavia 17', selector: 'header > a:nth-of-type(2)', href: 'https://wa.me/628123' }),
    action({ label: 'cerita ke kami yuk gratiss', selector: 'section:nth-of-type(1) > a', href: 'https://wa.me/628123' }),
    action({ label: 'Lihat bidang layanan', selector: 'section:nth-of-type(1) > a:nth-of-type(2)', href: '#services' }),
    action({ label: 'Konsultasi Sekarang', selector: '#services-grid > div:nth-of-type(1) a', href: 'https://wa.me/628123' }),
    action({ label: 'Konsultasi Sekarang', selector: '#services-grid > div:nth-of-type(2) a', href: 'https://wa.me/628123' }),
    action({ label: 'Konsultasi Sekarang', selector: '#services-grid > div:nth-of-type(3) a', href: 'https://wa.me/628123' }),
    action({ label: 'Previous', selector: 'main > section:nth-of-type(3) button[aria-label="Previous"]', tagName: 'BUTTON' }),
    action({ label: 'Next', selector: 'main > section:nth-of-type(3) button[aria-label="Next"]', tagName: 'BUTTON' }),
    action({ label: 'Beri Penilaian', selector: 'main > button', tagName: 'BUTTON' }),
    action({ label: 'Kebijakan Privasi', selector: 'footer > a:nth-of-type(1)', href: '#' }),
    action({ label: 'Syarat & Ketentuan', selector: 'footer > a:nth-of-type(2)', href: '#' }),
  ],
};

describe('groupActions', () => {
  it('groups header, repeated cards, carousel, and footer', () => {
    const groups = groupActions(scan.actions);
    expect(groups.find((g) => g.id === 'header')?.actions).toHaveLength(3);
    expect(groups.find((g) => g.id === 'repeated')?.actions).toHaveLength(3);
    expect(groups.find((g) => g.id === 'footer')?.actions).toHaveLength(2);
  });
});

describe('buildFlows', () => {
  it('builds navigation, CTA, carousel, form, and footer flows', () => {
    const flows = buildFlows(scan);
    expect(flows.map((f) => f.id)).toEqual(['flow-navigasi', 'flow-cta', 'flow-carousel', 'flow-form', 'flow-footer']);
    const nav = flows[0];
    expect(nav.steps.map((s) => s.label)).toEqual(['Beranda', 'Berita & Edukasi']);
    const cta = flows[1];
    expect(cta.steps.find((s) => s.label.includes('cerita'))?.dangerous).toBe(true);
    const form = flows[3];
    expect(form.steps.map((s) => s.kind)).toEqual(['click', 'scan', 'fill-negative', 'fill-positive']);
    const footer = flows[4];
    expect(footer.steps.every((s) => s.dangerous)).toBe(true);
  });
});
