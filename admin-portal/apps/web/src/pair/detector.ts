import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill';
import zxingReaderWasm from 'zxing-wasm/reader/zxing_reader.wasm?url';

// The decoder's .wasm ships in this app's own bundle. Its default is a CDN address, which a
// phone offline or behind a content security policy cannot reach, and a CDN is a third party in
// the sign-in path of a customer's camera.
prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) =>
      path.endsWith('.wasm') ? zxingReaderWasm : prefix + path,
  },
});

export function createQrDetector(): BarcodeDetector {
  return new BarcodeDetector({ formats: ['qr_code'] });
}
