import type { Highs } from 'highs';
import { optimizePair, type OptimizationPair } from './solver-core.ts';

let nodeSolver: Promise<Highs> | undefined;
declare const __BROWSER_BUILD__: boolean;

export async function optimize(matrix: number[][]): Promise<OptimizationPair> {
  if (typeof __BROWSER_BUILD__ !== 'undefined' && __BROWSER_BUILD__) {
    const { optimizeInWorker } = await import('./solver-client.ts');
    return optimizeInWorker(matrix);
  }
  nodeSolver ??= import('highs').then(({ default: loadHighs }) => loadHighs()).catch((error: unknown) => { nodeSolver = undefined; throw error; });
  return optimizePair(await nodeSolver, matrix);
}
