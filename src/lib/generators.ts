import type { FieldInfo, FillInstruction, TestMode } from '../types';

export interface GeneratedCase {
  label: string;
  value: string | boolean;
  expected: string;
}

const SENSITIVE_HINTS = ['password', 'token', 'secret', 'otp', 'pin', 'cvv', 'card'];

export function isSensitiveField(field: FieldInfo): boolean {
  const haystack = `${field.type} ${field.label} ${field.name} ${field.autocomplete}`.toLowerCase();
  return SENSITIVE_HINTS.some((hint) => haystack.includes(hint));
}

export function maskValue(field: FieldInfo, value: string | boolean): string {
  if (typeof value === 'boolean') return value ? 'checked' : 'unchecked';
  if (!value) return '(empty)';
  return isSensitiveField(field) ? '••••••••' : value;
}

function hint(field: FieldInfo): string {
  return `${field.label} ${field.name} ${field.placeholder} ${field.autocomplete}`.toLowerCase();
}

function clampLength(value: string, field: FieldInfo): string {
  let result = value;
  if (field.minLength && result.length < field.minLength) {
    result = result.padEnd(field.minLength, 'a');
  }
  if (field.maxLength && field.maxLength > 0 && result.length > field.maxLength) {
    result = result.slice(0, field.maxLength);
  }
  return result;
}

function numberValue(field: FieldInfo, mode: TestMode): string {
  const min = field.min !== undefined && field.min !== '' ? Number(field.min) : undefined;
  const max = field.max !== undefined && field.max !== '' ? Number(field.max) : undefined;
  if (mode === 'positive') {
    if (min !== undefined && max !== undefined) return String(Math.round((min + max) / 2));
    if (min !== undefined) return String(min + 1);
    if (max !== undefined) return String(Math.max(0, max - 1));
    return hint(field).includes('age') || hint(field).includes('umur') ? '25' : '10';
  }
  if (mode === 'boundary') {
    if (min !== undefined) return String(min);
    if (max !== undefined) return String(max);
    return '0';
  }
  if (min !== undefined) return String(min - 1);
  if (max !== undefined) return String(max + 1);
  return '-1';
}

function dateValue(field: FieldInfo, mode: TestMode): string {
  if (mode === 'positive') return field.min || '2026-12-27';
  if (mode === 'boundary') return field.max || field.min || '2026-12-31';
  if (field.min) {
    const date = new Date(`${field.min}T00:00:00`);
    date.setDate(date.getDate() - 1);
    return date.toISOString().slice(0, 10);
  }
  return '2026-02-31';
}

function textValue(field: FieldInfo, mode: TestMode): string {
  const h = hint(field);
  if (mode === 'negative') {
    if (field.required && !field.minLength) return '';
    if (field.minLength && field.minLength > 1) return 'a'.repeat(field.minLength - 1);
    if (field.maxLength && field.maxLength > 0) return 'A'.repeat(field.maxLength + 10);
    if (h.includes('email')) return 'bukan-email';
    if (h.includes('phone') || h.includes('telepon') || h.includes('whatsapp')) return '08abc';
    return '   ';
  }

  let value = 'KalQA Test';
  if (h.includes('email')) value = 'qa.kalqa@example.com';
  else if (h.includes('username') || h.includes('user name')) value = 'kalqa_tester';
  else if (h.includes('full name') || h.includes('nama lengkap') || h === 'name' || h.includes(' name')) value = 'Alyasa QA Tester';
  else if (h.includes('phone') || h.includes('telepon') || h.includes('whatsapp') || h.includes('mobile')) value = '+6281234567890';
  else if (h.includes('address') || h.includes('alamat')) value = 'Jl. Pengujian No. 27, Jakarta';
  else if (h.includes('city') || h.includes('kota')) value = 'Jakarta';
  else if (h.includes('postal') || h.includes('kode pos') || h.includes('zip')) value = '10110';
  else if (h.includes('company') || h.includes('perusahaan')) value = 'KalQA Labs';
  else if (h.includes('website') || h.includes('url')) value = 'https://example.com';
  else if (h.includes('search') || h.includes('cari')) value = 'quality assurance';
  else if (h.includes('message') || h.includes('pesan') || h.includes('description') || h.includes('deskripsi')) {
    value = 'Halo, ini data pengujian positif dari KalQA.';
  } else if (h.includes('title') || h.includes('judul')) value = 'Pengujian KalQA';
  else if (h.includes('code') || h.includes('kode')) value = 'KALQA27';

  if (mode === 'boundary') {
    if (field.maxLength && field.maxLength > 0) return 'A'.repeat(field.maxLength);
    if (field.minLength) return 'A'.repeat(field.minLength);
  }
  return clampLength(value, field);
}

export function generateValue(field: FieldInfo, mode: TestMode): string | boolean {
  const type = field.type.toLowerCase();

  if (type === 'checkbox' || type === 'radio') return mode !== 'negative';
  if (field.tagName === 'SELECT') {
    const options = field.options ?? [];
    if (mode === 'negative') return options.find((option) => option.value === '')?.value ?? '';
    return options.find((option) => option.value !== '' && !option.disabled)?.value ?? '';
  }
  if (type === 'email') return mode === 'negative' ? 'bukan-email' : 'qa.kalqa@example.com';
  if (type === 'password') return mode === 'negative' ? '123' : 'KalQA!2026Test';
  if (type === 'tel') return mode === 'negative' ? '08abc' : '+6281234567890';
  if (type === 'url') return mode === 'negative' ? 'example' : 'https://example.com';
  if (type === 'number' || type === 'range') return numberValue(field, mode);
  if (type === 'date') return dateValue(field, mode);
  if (type === 'time') return mode === 'negative' ? '25:99' : '09:30';
  if (type === 'month') return mode === 'negative' ? '2026-13' : '2026-12';
  if (type === 'week') return mode === 'negative' ? '2026-W99' : '2026-W52';
  if (type === 'datetime-local') return mode === 'negative' ? '2026-02-31T25:99' : '2026-12-27T09:30';
  if (type === 'color') return mode === 'negative' ? 'bukan-warna' : '#f5c518';
  return textValue(field, mode);
}

export function generateCases(field: FieldInfo): Record<TestMode, GeneratedCase> {
  return {
    positive: {
      label: 'Positive / valid data',
      value: generateValue(field, 'positive'),
      expected: 'Value is accepted without a validation error.',
    },
    negative: {
      label: 'Negative / invalid data',
      value: generateValue(field, 'negative'),
      expected: 'Value is rejected with a clear validation message and no crash.',
    },
    boundary: {
      label: 'Boundary value',
      value: generateValue(field, 'boundary'),
      expected: 'Boundary value behaves according to the field constraints.',
    },
  };
}

export function buildFillInstructions(fields: FieldInfo[], mode: TestMode): FillInstruction[] {
  return fields
    .filter((field) => field.visible && !field.disabled && !field.readOnly && field.type !== 'file' && field.type !== 'hidden')
    .map((field) => ({
      selector: field.selector,
      label: field.label || field.name || field.selector,
      value: generateValue(field, mode),
      sensitive: isSensitiveField(field),
    }));
}

export function describeFill(fields: FieldInfo[], mode: TestMode): string {
  return fields
    .filter((field) => field.visible && !field.disabled && !field.readOnly && field.type !== 'file' && field.type !== 'hidden')
    .map((field) => `${field.label || field.name || field.selector}: ${maskValue(field, generateValue(field, mode))}`)
    .join('\n');
}
