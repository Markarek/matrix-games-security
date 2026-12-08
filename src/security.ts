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

export type BudgetInput = { budget: number; step: number; names: string[]; initial: number[]; efficiency: number[]; minimum: number[] };
export type BudgetPlan = { investments: number[]; cost: number; loss: number[]; worst: number };
export const budgetThreats = ['SQL-инъекция', 'XSS', 'DDoS', 'Подбор пароля'];
export const MAX_BUDGET_DIRECTIONS = 20;
export const defaultBudget: BudgetInput = { budget: 100, step: 10, names: [...budgetThreats], initial: [250, 100, 350, 200], efficiency: [5, 5, 5, 5], minimum: [0, 0, 0, 0] };

export function validateBudgetInput(input: BudgetInput): void {
  if (!input || !Array.isArray(input.names) || input.names.length < 1 || input.names.length > MAX_BUDGET_DIRECTIONS) throw new Error(`Нужно от 1 до ${MAX_BUDGET_DIRECTIONS} направлений защиты.`);
  const { names, budget, step, initial, efficiency, minimum } = input;
  if (Array.from(names).some((name) => typeof name !== 'string' || !name.trim() || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name))) throw new Error('Название направления должно содержать от 1 до 80 символов без переносов строк.');
  if (new Set(names.map((name) => name.trim().toLocaleLowerCase('ru-RU'))).size !== names.length) throw new Error('Названия направлений должны различаться.');
  if (!Number.isFinite(budget) || budget < 0 || budget > 10000 || !Number.isFinite(step) || step <= 0 || step > 10000 ||
    ![initial, efficiency, minimum].every((values) => Array.isArray(values) && values.length === names.length && Array.from(values).every((v) => Number.isFinite(v) && v >= 0 && v <= 1e9))) {
    throw new Error('Проверьте бюджет, положительный шаг и неотрицательные параметры каждого направления.');
  }
}

export function parseBudgetScenario(value: unknown): BudgetInput {
  if (!value || typeof value !== 'object') throw new Error('Нужен JSON-сценарий бюджета.');
  const raw = value as { schema?: unknown; input?: unknown };
  if (!['matrixgames-budget-v1', 'matrixgames-budget-v2'].includes(String(raw.schema)) || !raw.input || typeof raw.input !== 'object') throw new Error('Нужен сценарий matrixgames-budget-v2 или прежний matrixgames-budget-v1.');
  const data = raw.input as Partial<BudgetInput>;
  // Only the published four-direction v1 format had implicit names.
  const names = data.names === undefined && raw.schema === 'matrixgames-budget-v1' && Array.isArray(data.initial) && data.initial.length === 4 ? [...budgetThreats] : data.names;
  const input = { budget: data.budget, step: data.step, names, initial: data.initial, efficiency: data.efficiency, minimum: data.minimum } as BudgetInput;
  validateBudgetInput(input);
  generatePlans(input);
  return structuredClone(input);
}

export function generatePlans(input: BudgetInput): BudgetPlan[] {
  validateBudgetInput(input);
  const { budget, step, initial, efficiency, minimum } = input;
  const dimensions = input.names.length;
  const roundedMinimum = minimum.map((v) => Math.ceil((v - 1e-10) / step) * step);
  const baseCost = roundedMinimum.reduce((a, b) => a + b, 0);
  if (baseCost > budget + 1e-8) throw new Error('Нет допустимого плана: обязательные вложения с учётом шага превышают бюджет.');
  const units = Math.floor((budget - baseCost + 1e-8) / step);
  // Stars and bars: C(units + dimensions, dimensions), including unspent budget.
  // This count increases with k; stop before enumerating or overflowing huge counts.
  let count = 1;
  for (let k = 1; k <= dimensions; k++) {
    count = Math.round(count * (units + k) / k);
    if (count > 5000) throw new Error('Число допустимых планов превышает 5000. Увеличьте шаг вложений или уменьшите бюджет.');
  }
  const plans: BudgetPlan[] = [];
  function visit(values: number[], remaining: number) {
    if (values.length === dimensions) {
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
