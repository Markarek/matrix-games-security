import { solveMatrix, type Solution } from './game.ts';

export const threatNames = ['SQL-инъекция', 'Подбор пароля', 'DDoS'];
export const defenseNames = ['Анализ запросов', 'Контроль входов', 'Контроль доступности'];
export const defaultProbabilities = [[0.1, 0.4, 0.5], [0.5, 0.1, 0.4], [0.4, 0.5, 0.1]];
export const asymmetricProbabilities = [[0.12, 0.3, 0.55], [0.4, 0.08, 0.35], [0.28, 0.4, 0.1]];

export function lossFromProbabilities(impacts: number[], probabilities: number[][]): number[][] {
  if (!impacts.length || impacts.some((x) => !Number.isFinite(x) || x < 0 || x > 1e9) ||
    !probabilities.length || probabilities.some((row) => row.length !== impacts.length || row.some((p) => !Number.isFinite(p) || p < 0 || p > 1))) {
    throw new Error('Последствия должны быть от 0 до 10⁹ тыс. руб., вероятности — от 0 до 1.');
  }
  return probabilities.map((row) => row.map((p, j) => p * impacts[j]));
}

export type LossSolution = {
  loss: number[][];
  defender: number[];
  attacker: number[];
  value: number;
  pureUpper: number;
  pureLower: number;
  bestPure: number[];
  rowWorst: number[];
  saddlePoints: [number, number][];
  lower: number;
  upper: number;
  raw: Solution;
};

export async function solveLossMatrix(loss: number[][]): Promise<LossSolution> {
  const raw = await solveMatrix(loss.map((row) => row.map((v) => -v)));
  const rowWorst = loss.map((row) => Math.max(...row));
  const pureUpper = Math.min(...rowWorst);
  const pureLower = Math.max(...loss[0].map((_, j) => Math.min(...loss.map((row) => row[j]))));
  const tolerance = 1e-8 * Math.max(1, ...rowWorst.map(Math.abs));
  return {
    loss, defender: raw.rowMix, attacker: raw.columnMix, value: raw.value === 0 ? 0 : -raw.value,
    pureUpper, pureLower, rowWorst, bestPure: rowWorst.flatMap((v, i) => Math.abs(v - pureUpper) <= tolerance ? [i] : []),
    saddlePoints: raw.saddlePoints, lower: -raw.certificate.allowed, upper: -raw.certificate.guaranteed, raw,
  };
}

export type BudgetInput = { budget: number; step: number; initial: number[]; efficiency: number[]; minimum: number[] };
export type BudgetPlan = { investments: number[]; cost: number; loss: number[]; worst: number };
export const budgetThreats = ['SQL-инъекция', 'XSS', 'DDoS', 'Подбор пароля'];
export const defaultBudget: BudgetInput = { budget: 100, step: 10, initial: [250, 100, 350, 200], efficiency: [5, 5, 5, 5], minimum: [0, 0, 0, 0] };

export function generatePlans(input: BudgetInput): BudgetPlan[] {
  const { budget, step, initial, efficiency, minimum } = input;
  if (!Number.isFinite(budget) || budget < 0 || budget > 10000 || !Number.isFinite(step) || step <= 0 || step > 10000 ||
    initial.length !== 4 || efficiency.length !== 4 || minimum.length !== 4 ||
    [...initial, ...efficiency, ...minimum].some((v) => !Number.isFinite(v) || v < 0 || v > 1e9)) {
    throw new Error('Проверьте бюджет, положительный шаг и четыре неотрицательных значения каждого параметра.');
  }
  const roundedMinimum = minimum.map((v) => Math.ceil((v - 1e-10) / step) * step);
  const baseCost = roundedMinimum.reduce((a, b) => a + b, 0);
  if (baseCost > budget + 1e-8) throw new Error('Нет допустимого плана: обязательные вложения с учётом шага превышают бюджет.');
  const units = Math.floor((budget - baseCost + 1e-8) / step);
  // Stars and bars: allocations to four directions plus unspent budget.
  const count = (units + 1) * (units + 2) * (units + 3) * (units + 4) / 24;
  if (count > 5000) throw new Error(`Получается ${count.toLocaleString('ru-RU')} планов. Увеличьте шаг: лимит учебного перебора — 5000 планов.`);
  const plans: BudgetPlan[] = [];
  function visit(values: number[], remaining: number) {
    if (values.length === 4) {
      const investments = values.map((v, j) => v * step + roundedMinimum[j]);
      const cost = investments.reduce((a, b) => a + b, 0);
      const loss = initial.map((v, j) => Math.max(0, v - efficiency[j] * investments[j]));
      plans.push({ investments, cost, loss, worst: Math.max(...loss) });
      return;
    }
    for (let u = 0; u <= remaining; u++) visit([...values, u], remaining - u);
  }
  visit([], units);
  return plans;
}

export function chooseFixedPlan(plans: BudgetPlan[]): { plan: BudgetPlan; index: number; tied: number } {
  if (!plans.length) throw new Error('Нет допустимых планов.');
  const sorted = plans.map((plan, index) => ({ plan, index })).sort((a, b) => a.plan.worst - b.plan.worst || a.plan.cost - b.plan.cost || a.index - b.index);
  const first = sorted[0];
  return { ...first, tied: plans.filter((p) => Math.abs(p.worst - first.plan.worst) < 1e-8 && Math.abs(p.cost - first.plan.cost) < 1e-8).length };
}

export function expectedLoss(loss: number[][], p: number[], q: number[]): number {
  return loss.reduce((sum, row, i) => sum + p[i] * row.reduce((s, v, j) => s + v * q[j], 0), 0);
}

export function worstAgainst(loss: number[][], p: number[]): number {
  return Math.max(...loss[0].map((_, j) => loss.reduce((sum, row, i) => sum + p[i] * row[j], 0)));
}

export type Round = { number: number; defense: number; attack: number; expected: number; success: boolean; realized: number };
export type BotMode = 'equilibrium' | 'adaptive';

export function attackDistribution(loss: number[][], equilibrium: number[], history: Round[], mode: BotMode): number[] {
  if (mode === 'equilibrium' || !history.length) return [...equilibrium];
  // Only past defenses are visible. Current choice is never an argument.
  const counts = loss.map((_, i) => history.filter((r) => r.defense === i).length);
  const scores = loss[0].map((_, j) => loss.reduce((sum, row, i) => sum + counts[i] * row[j], 0));
  const best = Math.max(...scores);
  const ties = scores.map((v) => Math.abs(v - best) < 1e-8);
  const n = ties.filter(Boolean).length;
  return ties.map((v) => v ? 1 / n : 0);
}

export function makeRound(history: Round[], defense: number, attack: number, loss: number[][], probabilities: number[][], impacts: number[], uniform: number): Round {
  if (!Number.isInteger(defense) || !Number.isInteger(attack) || !loss[defense] || loss[defense][attack] === undefined || !Number.isFinite(uniform) || uniform < 0 || uniform >= 1) {
    throw new Error('Недопустимый ход.');
  }
  const success = uniform < probabilities[defense][attack];
  return { number: history.length + 1, defense, attack, expected: loss[defense][attack], success, realized: success ? impacts[attack] : 0 };
}
