import SolverWorker from './solver.worker?worker&inline';
import type { OptimizationPair } from './solver-core';

let worker: Worker | undefined;
let sequence = 0;
const pending = new Map<number, { resolve: (value: OptimizationPair) => void; reject: (error: Error) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new SolverWorker();
    const current = worker;
    worker.onmessage = (event: MessageEvent<{ id: number; result?: OptimizationPair; error?: string }>) => {
      const request = pending.get(event.data.id);
      if (!request) return;
      pending.delete(event.data.id);
      if (event.data.result) request.resolve(event.data.result);
      else request.reject(new Error(event.data.error ?? 'Ошибка фонового расчёта.'));
    };
    const fail = () => {
      for (const request of pending.values()) request.reject(new Error('Фоновый решатель остановился. Повторите расчёт.'));
      pending.clear(); current.terminate(); worker = undefined;
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
  }
  return worker;
}

export function optimizeInWorker(matrix: number[][]): Promise<OptimizationPair> {
  return new Promise((resolve, reject) => {
    const current = getWorker();
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    try { current.postMessage({ id, matrix }); }
    catch (error) { pending.delete(id); reject(error); }
  });
}
