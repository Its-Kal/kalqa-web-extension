import { describe, expect, it } from 'vitest';
import { buildFillInstructions, describeFill, generateValue, maskValue } from '../src/lib/generators';
import type { FieldInfo } from '../src/types';

function field(overrides: Partial<FieldInfo>): FieldInfo {
  return {
    id: 'field-1',
    selector: '#field',
    tagName: 'INPUT',
    type: 'text',
    label: 'Field',
    name: 'field',
    placeholder: '',
    autocomplete: '',
    required: true,
    disabled: false,
    readOnly: false,
    visible: true,
    value: '',
    ...overrides,
  };
}

describe('KalQA test data generators', () => {
  it('generates positive and negative email values', () => {
    const email = field({ type: 'email', label: 'Email', name: 'email' });
    expect(generateValue(email, 'positive')).toBe('qa.kalqa@example.com');
    expect(generateValue(email, 'negative')).toBe('bukan-email');
  });

  it('uses numeric constraints for boundary and negative values', () => {
    const age = field({ type: 'number', label: 'Umur', name: 'age', min: '17', max: '60' });
    expect(generateValue(age, 'positive')).toBe('39');
    expect(generateValue(age, 'boundary')).toBe('17');
    expect(generateValue(age, 'negative')).toBe('16');
  });

  it('respects text length constraints', () => {
    const name = field({ label: 'Nama lengkap', name: 'fullName', minLength: 3, maxLength: 10 });
    expect(String(generateValue(name, 'positive')).length).toBeLessThanOrEqual(10);
    expect(generateValue(name, 'negative')).toBe('aa');
    expect(generateValue(name, 'boundary')).toBe('AAAAAAAAAA');
  });

  it('masks sensitive values in descriptions', () => {
    const password = field({ type: 'password', label: 'Password', name: 'password', minLength: 8 });
    expect(maskValue(password, generateValue(password, 'positive'))).toBe('••••••••');
    expect(describeFill([password], 'positive')).not.toContain('KalQA!2026Test');
  });

  it('skips hidden, disabled, read-only, and file fields when filling', () => {
    const fields = [
      field({ selector: '#visible', label: 'Visible' }),
      field({ selector: '#hidden', label: 'Hidden', visible: false }),
      field({ selector: '#disabled', label: 'Disabled', disabled: true }),
      field({ selector: '#readonly', label: 'Read only', readOnly: true }),
      field({ selector: '#file', label: 'File', type: 'file' }),
    ];
    expect(buildFillInstructions(fields, 'positive')).toHaveLength(1);
  });
});
