import { describe, expect, it } from 'vitest';
import { pairingQrPayload, parsePairingQr, randomPairingCode } from '../src/index.js';

// Source: the customer-portal plan, "QR contents: https://<portal>/pair/<CODE>".
describe('pairing QR payload', () => {
  it('builds https://<portal>/pair/<CODE>', () => {
    expect(pairingQrPayload('https://qms.sousadax.cloud', 'K7M3QX')).toBe(
      'https://qms.sousadax.cloud/pair/K7M3QX',
    );
    expect(pairingQrPayload('https://qms.sousadax.cloud/', 'K7M3QX')).toBe(
      'https://qms.sousadax.cloud/pair/K7M3QX',
    );
  });

  it('refuses a code outside the alphabet and a plain-http portal', () => {
    expect(() => pairingQrPayload('https://p.test', 'K7M3Q0')).toThrow();
    expect(() => pairingQrPayload('https://p.test', 'K7M3Q')).toThrow();
    expect(() => pairingQrPayload('http://p.test', 'K7M3QX')).toThrow();
  });

  it('round-trips random codes', () => {
    for (let i = 0; i < 50; i++) {
      const code = randomPairingCode();
      expect(parsePairingQr(pairingQrPayload('https://p.test', code))).toBe(code);
    }
  });

  it('reads a payload, a typed code in any case, and a phone camera link', () => {
    expect(parsePairingQr('https://qms.sousadax.cloud/pair/K7M3QX')).toBe('K7M3QX');
    expect(parsePairingQr('https://qms.sousadax.cloud/pair/k7m3qx/')).toBe('K7M3QX');
    expect(parsePairingQr(' k7m3qx ')).toBe('K7M3QX');
    expect(parsePairingQr('http://localhost:5173/pair/K7M3QX')).toBe('K7M3QX');
  });

  it.each([
    ['another path', 'https://qms.sousadax.cloud/login/K7M3QX'],
    ['an extra segment', 'https://qms.sousadax.cloud/pair/K7M3QX/x'],
    ['a code with 0, O, 1 or I', 'https://qms.sousadax.cloud/pair/K0M1QX'],
    ['a short code', 'https://qms.sousadax.cloud/pair/K7M3Q'],
    ['plain http off localhost', 'http://qms.sousadax.cloud/pair/K7M3QX'],
    ['embedded credentials', 'https://evil@qms.sousadax.cloud/pair/K7M3QX'],
    ['a javascript url', 'javascript:alert(1)//pair/K7M3QX'],
    ['text', 'hello'],
    ['empty', ''],
  ])('rejects %s', (_what, text) => {
    expect(parsePairingQr(text)).toBeNull();
  });
});
