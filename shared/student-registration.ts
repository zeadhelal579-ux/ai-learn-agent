export function normalizeContactPhone(value: string) {
  return value.trim()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[\s()-]/g, '');
}

export function validContactPhone(value: unknown) {
  return typeof value === 'string' && value.length <= 30 && /^\+?\d{7,15}$/.test(normalizeContactPhone(value));
}
