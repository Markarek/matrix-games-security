import { createSeededRandom, sampleDistribution } from './random.ts';
import { makeRound, type BotMode, type LossSolution, type Round } from './security.ts';

export type ExperimentRow = { policy: string; expectedWorst: number; equilibriumMean: number; adaptiveMean: number; realizedMean: number; standardError: number };

export function runExperiments(solution: LossSolution, probabilities: number[][], impacts: number[], rounds: number, seed: number): ExperimentRow[] {
  if (!Number.isInteger(rounds) || rounds < 10 || rounds > 10000) throw new Error('Число раундов: целое от 10 до 10000.');
  createSeededRandom(seed);
  const policies: { policy: string; weights: number[] }[] = solution.loss.map((_, i) => ({ policy: `Всегда режим ${i + 1}`, weights: solution.loss.map((_, j) => i === j ? 1 : 0) }));
  policies.push({ policy: 'Оптимальная смесь', weights: solution.defender });
  return policies.map(({ policy, weights }, policyIndex) => {
    function run(mode: BotMode) {
      const rng = createSeededRandom((seed + policyIndex * 1009 + (mode === 'adaptive' ? 7919 : 0)) >>> 0);
      const history: Round[] = [];
      const counts = solution.loss.map(() => 0);
      // Sufficient statistic of history avoids an O(rounds²) simulation.
      for (let n = 0; n < rounds; n++) {
        let attackWeights = solution.attacker;
        if (mode === 'adaptive' && n) {
          const scores = solution.loss[0].map((_, j) => solution.loss.reduce((sum, row, i) => sum + counts[i] * row[j], 0));
          const best = Math.max(...scores);
          attackWeights = scores.map((v) => Math.abs(v - best) < 1e-8 ? 1 : 0);
        }
        const attack = sampleDistribution(attackWeights, rng);
        const defense = sampleDistribution(weights, rng);
        history.push(makeRound(history, defense, attack, solution.loss, probabilities, impacts, rng()));
        counts[defense]++;
      }
      return history;
    }
    const eq = run('equilibrium');
    const adaptive = run('adaptive');
    const mean = (a: Round[], key: 'expected' | 'realized') => a.reduce((s, r) => s + r[key], 0) / a.length;
    const avg = mean(adaptive, 'realized');
    const outcomeVariance = adaptive.reduce((s, r) => {
      const p = probabilities[r.defense][r.attack];
      return s + impacts[r.attack] ** 2 * p * (1 - p);
    }, 0);
    return { policy, expectedWorst: Math.max(...solution.loss[0].map((_, j) => solution.loss.reduce((s, row, i) => s + row[j] * weights[i], 0))), equilibriumMean: mean(eq, 'expected'), adaptiveMean: mean(adaptive, 'expected'), realizedMean: avg, standardError: Math.sqrt(outcomeVariance) / rounds };
  });
}
