import { PAIRING_CODE_ALPHABET, PAIRING_CODE_LENGTH } from './schemas/pairing-codes.js';

const PAIR_PATH = 'pair';
const CODE_PATTERN = new RegExp(`^[${PAIRING_CODE_ALPHABET}]{${PAIRING_CODE_LENGTH}}$`);

/**
 * The text a TV encodes in its pairing QR code: `https://<portal>/pair/<CODE>`. A phone's own
 * camera app opens it in the portal; the portal's scanner reads the same text.
 * `portal` is the portal's origin, with or without a trailing slash.
 */
export function pairingQrPayload(portal: string, code: string): string {
  if (!CODE_PATTERN.test(code)) throw new Error(`"${code}" is not a pairing code`);
  const url = new URL(portal);
  if (url.protocol !== 'https:' && !isLocalhost(url)) {
    throw new Error(`the portal address must be https, got ${url.protocol}`);
  }
  return `${url.origin}/${PAIR_PATH}/${code}`;
}

/**
 * The pairing code in a scanned or typed text, or null. Accepts the QR payload of any portal
 * (the server decides whether the code is good) and a bare code, in either case.
 * Anything else, such as a link to another path or a code with other characters, is null.
 */
export function parsePairingQr(text: string): string | null {
  const trimmed = text.trim();
  const bare = trimmed.toUpperCase();
  if (CODE_PATTERN.test(bare)) return bare;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && !isLocalhost(url)) return null;
  if (url.username !== '' || url.password !== '') return null;
  const match = new RegExp(`^/${PAIR_PATH}/([^/]+)/?$`).exec(url.pathname);
  const code = match?.[1]?.toUpperCase() ?? '';
  return CODE_PATTERN.test(code) ? code : null;
}

function isLocalhost(url: URL): boolean {
  return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
}
