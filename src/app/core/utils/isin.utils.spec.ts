import { computeIsinCheckDigit, isValidIsin, normalizeIsin, validateIsin } from './isin.utils';

describe('isin.utils (F12)', () => {
  it('should normalize whitespace and lowercase characters', () => {
    expect(normalizeIsin('  ie00b4l5y983  ')).toBe('IE00B4L5Y983');
  });

  it('should validate all seed ISINs and well-known international ISINs', () => {
    const validIsins = [
      'IE00B4L5Y983',
      'IE00B5BMR087',
      'IE00BKM4GZ66',
      'IE00B4ND3602',
      'US0378331005',
      'GB0002634946',
      'US4642882249',
      '  ie00b4l5y983 ',
    ];

    for (const isin of validIsins) {
      const result = validateIsin(isin);
      expect(result.valid).toBe(true);
      expect(isValidIsin(isin)).toBe(true);
    }
  });

  it('should compute ISO 6166 check digits correctly', () => {
    expect(computeIsinCheckDigit('IE00B4L5Y98')).toBe(3);
    expect(computeIsinCheckDigit('US037833100')).toBe(5);
    expect(computeIsinCheckDigit('GB000263494')).toBe(6);
    expect(computeIsinCheckDigit('INVALID')).toBeNull();
  });

  it('should reject empty, malformed, and wrong-checksum ISINs', () => {
    const emptyResult = validateIsin('   ');
    expect(emptyResult.valid).toBe(false);
    if (!emptyResult.valid) {
      expect(emptyResult.reason).toBe('empty');
    }

    for (const badFormat of ['IE00B4L5Y98', 'IE00B4L5Y9830', '1200B4L5Y983', 'IE00B4L5Y98A']) {
      const result = validateIsin(badFormat);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.reason).toBe('format');
      }
    }

    const badChecksum = validateIsin('IE00B4L5Y984');
    expect(badChecksum.valid).toBe(false);
    if (!badChecksum.valid) {
      expect(badChecksum.reason).toBe('checksum');
      expect(badChecksum.expectedCheckDigit).toBe(3);
    }
  });
});
