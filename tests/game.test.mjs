import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exampleGame,
  buildMatrix,
  individualOutcomes,
  resizeGame,
  solveGame,
  validateGame,
} from '../src/game.ts';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} differs from ${expected}`);

test('reference workbook example and individual zero-sum payoffs', async () => {
  const solution = await solveGame(exampleGame);
  assert.deepEqual(solution.matrix, [
    [12, 19, 12, 19],
    [11, 15, 15, 19],
    [13, 20, 13, 20],
    [12, 16, 16, 20],
  ]);
  close(solution.value, 13);
  // (2, 2) equals the value but its column contains 16, so it is not a saddle.
  assert.deepEqual(solution.saddlePoints, [[2, 0]]);
  const outcomes = individualOutcomes(exampleGame);
  assert.equal(outcomes.length, 16);
  assert.deepEqual(outcomes[0].payoffs, [8, 4, -8, -4]);
  for (const outcome of outcomes) {
    close(outcome.payoffs.reduce((total, payoff) => total + payoff, 0), 0);
  }
});

test('mixed strategy with no pure saddle point', async () => {
  const zero = () => [[0, 0], [0, 0]];
  const input = {
    teamOneStrategies: [2, 2],
    teamTwoStrategies: [2, 2],
    pairPayoffs: [[[[1, -1], [-1, 1]], zero()], [zero(), zero()]],
  };
  const solution = await solveGame(input);
  close(solution.value, 0);
  assert.equal(solution.maximin, -1);
  assert.equal(solution.minimax, 1);
  assert.deepEqual(solution.saddlePoints, []);
  close(solution.rowMix.reduce((sum, value) => sum + value, 0), 1);
  close(solution.columnMix.reduce((sum, value) => sum + value, 0), 1);
});

test('resizing preserves entered values and validates only active cells', async () => {
  const expanded = resizeGame(exampleGame, [3, 2, 1], [2, 3]);
  assert.equal(validateGame(expanded), false);
  expanded.pairPayoffs[0][0][2][0] = 41;
  const reduced = resizeGame(expanded, [2, 2], [2, 2]);
  assert.equal(validateGame(reduced), true);
  const restored = resizeGame(reduced, [3, 2, 1], [2, 3]);
  assert.equal(restored.pairPayoffs[0][0][2][0], 41);
  assert.equal(validateGame(restored), false);
  await assert.rejects(solveGame(restored), /Заполните/);
});

test('minimum and maximum supported sizes', async () => {
  const smallest = resizeGame(exampleGame, [1], [1]);
  const first = await solveGame(smallest);
  assert.deepEqual(first.matrix, [[5]]);
  close(first.value, 5);

  const largest = resizeGame(exampleGame, [3, 3, 3], [3, 3, 3]);
  for (const row of largest.pairPayoffs) {
    for (const table of row) {
      for (const line of table) {
        for (let column = 0; column < line.length; column++) {
          if (!Number.isFinite(line[column])) line[column] = 0;
        }
      }
    }
  }
  assert.equal(validateGame(largest), true);
  const solution = await solveGame(largest);
  assert.equal(solution.matrix.length, 27);
  assert.equal(solution.matrix[0].length, 27);
  assert.equal(individualOutcomes(largest).length, 729);
  close(solution.value, 0);
});

test('individual payoffs reconcile to each team-matrix cell', () => {
  const input = resizeGame(exampleGame, [2, 1], [1, 2, 1]);
  for (const row of input.pairPayoffs) {
    for (const table of row) {
      for (const line of table) {
        for (let column = 0; column < line.length; column++) {
          if (!Number.isFinite(line[column])) line[column] = column - 2;
        }
      }
    }
  }
  const { matrix } = buildMatrix(input);
  const outcomes = individualOutcomes(input);
  const columns = matrix[0].length;
  for (let index = 0; index < outcomes.length; index++) {
    const outcome = outcomes[index];
    const rowPayoff = outcome.payoffs.slice(0, input.teamOneStrategies.length).reduce((sum, value) => sum + value, 0);
    close(rowPayoff, matrix[Math.floor(index / columns)][index % columns]);
  }
});
