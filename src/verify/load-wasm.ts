/**
 * Lädt zxing_reader.wasm vom eigenen Server – mit Subresource Integrity.
 *
 * Der SHA-384-Hash wird beim Build aus der Datei in node_modules berechnet
 * (vite.config.ts → __ZXING_WASM_SRI__). Stimmt die ausgelieferte Datei nicht
 * damit überein, verweigert fetch() die Antwort. CSP: connect-src 'self'
 * (fetch) und script-src 'wasm-unsafe-eval' (Kompilieren der WebAssembly).
 */
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { initReader, isReaderInitialized } from './readback.ts';

let loading: Promise<void> | null = null;

export function ensureReader(): Promise<void> {
  if (isReaderInitialized()) return Promise.resolve();
  loading ??= (async () => {
    const response = await fetch(wasmUrl, {
      integrity: __ZXING_WASM_SRI__,
      credentials: 'same-origin',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await initReader(await response.arrayBuffer());
  })().finally(() => {
    loading = null;
  });
  return loading;
}
