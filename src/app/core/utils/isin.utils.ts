export const ISIN_FORMAT_REGEX = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const ISIN_PREFIX_REGEX = /^[A-Z]{2}[A-Z0-9]{9}$/;

export type IsinValidationResult =
  | { valid: true; isin: string }
  | {
      valid: false;
      reason: 'empty' | 'format' | 'checksum';
      expectedCheckDigit?: number;
      message: string;
    };

export function normalizeIsin(raw: string): string {
  return raw.trim().toUpperCase();
}

export function computeIsinCheckDigit(isinFirst11: string): number | null {
  const normalizedPrefix = normalizeIsin(isinFirst11);
  if (!ISIN_PREFIX_REGEX.test(normalizedPrefix)) {
    return null;
  }

  let digits = '';
  for (const char of normalizedPrefix) {
    if (char >= '0' && char <= '9') {
      digits += char;
    } else {
      digits += String(char.charCodeAt(0) - 55);
    }
  }

  // ISO 6166 Luhn mod-10: rightmost digit of the 11-char prefix carries weight 2
  let sum = 0;
  let weight = 2;
  for (let i = digits.length - 1; i >= 0; i--) {
    const product = Number(digits[i]) * weight;
    sum += product > 9 ? product - 9 : product;
    weight = weight === 2 ? 1 : 2;
  }

  return (10 - (sum % 10)) % 10;
}

export function validateIsin(raw: string): IsinValidationResult {
  const normalized = normalizeIsin(raw);
  if (!normalized) {
    return {
      valid: false,
      reason: 'empty',
      message: 'Introduce un código ISIN.',
    };
  }

  if (!ISIN_FORMAT_REGEX.test(normalized)) {
    return {
      valid: false,
      reason: 'format',
      message:
        'El ISIN debe tener 12 caracteres: 2 letras de país, 9 alfanuméricos y 1 dígito de control.',
    };
  }

  const expected = computeIsinCheckDigit(normalized.slice(0, 11));
  if (expected === null || Number(normalized[11]) !== expected) {
    return {
      valid: false,
      reason: 'checksum',
      expectedCheckDigit: expected ?? undefined,
      message: 'El código ISIN no es válido (dígito de control ISO 6166 incorrecto).',
    };
  }

  return { valid: true, isin: normalized };
}

export function isValidIsin(raw: string): boolean {
  return validateIsin(raw).valid;
}
