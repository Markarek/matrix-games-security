import { optimize } from './solver.ts';

export type PayoffTable = number[][];
export type GameInput = {
  teamOneStrategies: number[];
  teamTwoStrategies: number[];
  pairPayoffs: PayoffTable[][];
};

export type Solution = {
  matrix: number[][];
  rowProfiles: number[][];
  columnProfiles: number[][];
  rowMinima: number[];
  columnMaxima: number[];
  maximin: number;
  minimax: number;
  saddlePoints: [number, number][];
  rowMix: number[];
  columnMix: number[];
  value: number;
  certificate: { rowValue: number; columnValue: number; guaranteed: number; allowed: number; gap: number; probabilityResidual: number; complementarityResidual: number };
};

export type IndividualOutcome = {
  strategies: number[];
  payoffs: number[];
};

export const exampleGame: GameInput = {
  teamOneStrategies: [2, 2],
  teamTwoStrategies: [2, 2],
  pairPayoffs: [
    [
      [[5, 6], [3, 4]],
      [[3, 6], [6, 9]],
    ],
    [
      [[3, 2], [1, 4]],
      [[1, 5], [2, 3]],
    ],
  ],
};

export const emptyGame: GameInput = {
  teamOneStrategies: [2, 2],
  teamTwoStrategies: [2, 2],
  pairPayoffs: Array.from({ length: 3 }, () =>
    Array.from({ length: 3 }, () =>
      Array.from({ length: 3 }, () => Array(3).fill(NaN)),
    ),
  ),
};

export function resizeGame(input: GameInput, teamOneStrategies: number[], teamTwoStrategies: number[]): GameInput {
  return {
    teamOneStrategies,
    teamTwoStrategies,
    pairPayoffs: Array.from({ length: 3 }, (_, rowPlayer) =>
      Array.from({ length: 3 }, (_, columnPlayer) =>
        Array.from({ length: 3 }, (_, rowStrategy) =>
          Array.from({ length: 3 }, (_, columnStrategy) =>
            input.pairPayoffs[rowPlayer]?.[columnPlayer]?.[rowStrategy]?.[columnStrategy] ?? NaN,
          ),
        ),
      ),
    ),
  };
}

export function validateGame(input: GameInput): boolean {
  const counts = [...input.teamOneStrategies, ...input.teamTwoStrategies];
  if (input.teamOneStrategies.length < 1 || input.teamOneStrategies.length > 3 ||
    input.teamTwoStrategies.length < 1 || input.teamTwoStrategies.length > 3 ||
    counts.some((count) => !Number.isInteger(count) || count < 1 || count > 3)) return false;

  return input.teamOneStrategies.every((rowCount, rowPlayer) =>
    input.teamTwoStrategies.every((columnCount, columnPlayer) =>
      Array.from({ length: rowCount }, (_, rowStrategy) =>
        Array.from({ length: columnCount }, (_, columnStrategy) =>
          input.pairPayoffs[rowPlayer]?.[columnPlayer]?.[rowStrategy]?.[columnStrategy],
        ).every(Number.isFinite),
      ).every(Boolean),
    ),
  );
}

export function profiles(strategyCounts: number[]): number[][] {
  return strategyCounts.reduce<number[][]>(
    (current, count) => current.flatMap((profile) =>
      Array.from({ length: count }, (_, strategy) => [...profile, strategy]),
    ),
    [[]],
  );
}

export function buildMatrix(input: GameInput) {
  const rowProfiles = profiles(input.teamOneStrategies);
  const columnProfiles = profiles(input.teamTwoStrategies);
  const matrix = rowProfiles.map((row) => columnProfiles.map((column) =>
    row.reduce((total, rowStrategy, rowPlayer) =>
      total + column.reduce((subtotal, columnStrategy, columnPlayer) =>
        subtotal + input.pairPayoffs[rowPlayer][columnPlayer][rowStrategy][columnStrategy], 0), 0),
  ));
  return { matrix, rowProfiles, columnProfiles };
}

export function individualOutcomes(input: GameInput): IndividualOutcome[] {
  const rowProfiles = profiles(input.teamOneStrategies);
  const columnProfiles = profiles(input.teamTwoStrategies);
  return rowProfiles.flatMap((row) => columnProfiles.map((column) => {
    const rowPayoffs = row.map((strategy, rowPlayer) =>
      column.reduce((total, opponentStrategy, columnPlayer) =>
        total + input.pairPayoffs[rowPlayer][columnPlayer][strategy][opponentStrategy], 0),
    );
    const columnPayoffs = column.map((strategy, columnPlayer) =>
      -row.reduce((total, opponentStrategy, rowPlayer) =>
        total + input.pairPayoffs[rowPlayer][columnPlayer][opponentStrategy][strategy], 0),
    );
    return { strategies: [...row, ...column], payoffs: [...rowPayoffs, ...columnPayoffs] };
  }));
}

function normalize(values: number[]): number[] {
  if (!values.every((value) => Number.isFinite(value) && value >= -1e-8)) throw new Error('Решатель вернул некорректные вероятности.');
  const cleaned = values.map((value) => Math.max(0, value));
  const sum = cleaned.reduce((total, value) => total + value, 0);
  if (sum <= 0) throw new Error('Решатель вернул пустую стратегию.');
  return cleaned.map((value) => value / sum);
}

export async function solveMatrix(matrix: number[][]): Promise<Solution> {
  if (!Array.isArray(matrix) || !matrix.length || matrix.length > 5000 ||
    !Array.isArray(matrix[0]) || !matrix[0].length || matrix[0].length > 100 ||
    matrix.length * matrix[0].length > 250000 ||
    !matrix.every((row) => Array.isArray(row) && row.length === matrix[0].length && row.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e12))) {
    throw new Error('Нужна прямоугольная числовая матрица: до 5000 строк, 100 столбцов, 250000 ячеек; |элемент| ≤ 10¹².');
  }
  matrix = matrix.map((row) => [...row]);
  const rowProfiles = matrix.map((_, i) => [i]);
  const columnProfiles = matrix[0].map((_, i) => [i]);
  const optimization = await optimize(matrix);
  const rowNames = matrix.map((_, index) => `p${index}`);
  const columnNames = matrix[0].map((_, index) => `q${index}`);
  const rowMinima = matrix.map((row) => Math.min(...row));
  const columnMaxima = matrix[0].map((_, column) => Math.max(...matrix.map((row) => row[column])));
  const maximin = Math.max(...rowMinima);
  const minimax = Math.min(...columnMaxima);
  const scale = Math.max(1, ...matrix.map((row) => Math.max(...row.map(Math.abs))));
  const tolerance = 1e-8 * scale;
  const saddlePoints = matrix.flatMap((row, rowIndex) => row.flatMap((value, columnIndex) =>
    Math.abs(value - rowMinima[rowIndex]) < tolerance && Math.abs(value - columnMaxima[columnIndex]) < tolerance
      ? [[rowIndex, columnIndex] as [number, number]] : [],
  ));
  const rowMix = normalize(optimization.rowMix);
  const columnMix = normalize(optimization.columnMix);
  const value = optimization.rowValue;
  const columnValue = optimization.columnValue;
  const toleranceForValue = 1e-7 * scale;
  const guaranteed = Math.min(...columnNames.map((_, column) =>
    rowMix.reduce((total, probability, row) => total + probability * matrix[row][column], 0),
  ));
  const allowed = Math.max(...rowNames.map((_, row) =>
    columnMix.reduce((total, probability, column) => total + probability * matrix[row][column], 0),
  ));
  if (!Number.isFinite(value) || !Number.isFinite(columnValue) ||
    Math.abs(value - columnValue) > toleranceForValue ||
    Math.abs(value - guaranteed) > toleranceForValue ||
    Math.abs(value - allowed) > toleranceForValue) {
    throw new Error('Результаты двух расчётов не совпали. Проверьте величину введённых чисел.');
  }
  return {
    matrix, rowProfiles, columnProfiles, rowMinima, columnMaxima, maximin, minimax,
    saddlePoints,
    rowMix, columnMix, value,
    certificate: {
      rowValue: value, columnValue, guaranteed, allowed, gap: Math.max(0, allowed - guaranteed),
      probabilityResidual: Math.max(Math.abs(rowMix.reduce((a, b) => a + b, 0) - 1), Math.abs(columnMix.reduce((a, b) => a + b, 0) - 1)),
      complementarityResidual: Math.max(
        ...rowMix.map((p, i) => Math.abs(p * (matrix[i].reduce((sum, a, j) => sum + a * columnMix[j], 0) - value))),
        ...columnMix.map((q, j) => Math.abs(q * (matrix.reduce((sum, row, i) => sum + row[j] * rowMix[i], 0) - value))),
      ),
    },
  };
}

export async function solveGame(input: GameInput): Promise<Solution> {
  if (!validateGame(input)) throw new Error('Заполните все выигрыши числами.');
  const { matrix, rowProfiles, columnProfiles } = buildMatrix(input);
  return { ...await solveMatrix(matrix), rowProfiles, columnProfiles };
}
