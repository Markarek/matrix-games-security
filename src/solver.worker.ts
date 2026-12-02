import loadHighs from 'highs';
import wasmBase64 from 'virtual:highs-wasm';
import { optimizePair } from './solver-core';

// locateFile also works in Blob workers, where relative import.meta URLs are invalid.
// The data URL is embedded in the build and never makes an external request.
const wasmUrl = `data:application/wasm;base64,${wasmBase64}`;
const solver = loadHighs({ locateFile: () => wasmUrl });
self.addEventListener('message', async (event: MessageEvent<{ id: number; matrix: number[][] }>) => {
  try {
    const result = optimizePair(await solver, event.data.matrix);
    self.postMessage({ id: event.data.id, result });
  } catch (error) {
    self.postMessage({ id: event.data.id, error: error instanceof Error ? error.message : 'Ошибка решателя.' });
  }
});
