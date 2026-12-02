import type { Highs, LegacyHighsSolution } from 'highs';

export type OptimizationPair = { rowValue: number; columnValue: number; rowMix: number[]; columnMix: number[] };

function expression(coefficients: number[], names: string[]): string {
  const terms = coefficients.flatMap((coefficient, i) => coefficient === 0 ? [] : [`${coefficient < 0 ? '-' : '+'} ${Math.abs(coefficient)} ${names[i]}`]);
  return terms.length ? terms.join(' ').replace(/^\+ /, '') : `0 ${names[0]}`;
}

function values(result: LegacyHighsSolution, names: string[]): number[] {
  if (result.Status !== 'Optimal') throw new Error(`Решатель не нашёл оптимум: ${result.Status}.`);
  return names.map((name) => {
    const column = result.Columns[name];
    if (!column || !('Primal' in column) || !Number.isFinite(column.Primal)) throw new Error('Решатель вернул некорректный результат.');
    return column.Primal;
  });
}

/** Independent primal/dual LPs for a row-maximizing payoff matrix. */
export function optimizePair(highs: Highs, matrix: number[][]): OptimizationPair {
  const p = matrix.map((_, i) => `p${i}`);
  const q = matrix[0].map((_, j) => `q${j}`);
  const rowLp = [
    'Maximize', 'objective: v', 'Subject To',
    `probability: ${expression(p.map(() => 1), p)} = 1`,
    ...q.map((_, j) => `c${j}: ${expression([...p.map((_, i) => matrix[i][j]), -1], [...p, 'v'])} >= 0`),
    'Bounds', ...p.map((name) => `0 <= ${name} <= 1`), 'v free', 'End',
  ].join('\n');
  const columnLp = [
    'Minimize', 'objective: w', 'Subject To',
    `probability: ${expression(q.map(() => 1), q)} = 1`,
    ...p.map((_, i) => `r${i}: ${expression([...matrix[i], -1], [...q, 'w'])} <= 0`),
    'Bounds', ...q.map((name) => `0 <= ${name} <= 1`), 'w free', 'End',
  ].join('\n');
  const options = { output_flag: false, primal_feasibility_tolerance: 1e-9, dual_feasibility_tolerance: 1e-9 };
  const row = highs.solve(rowLp, options);
  const column = highs.solve(columnLp, options);
  return { rowValue: row.ObjectiveValue, columnValue: column.ObjectiveValue, rowMix: values(row, p), columnMix: values(column, q) };
}
