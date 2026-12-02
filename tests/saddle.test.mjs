import test from 'node:test';
import assert from 'node:assert/strict';
import { solveMatrix } from '../src/game.ts';
import { defaultBudget, generatePlans, chooseFixedPlan, solveLossMatrix } from '../src/security.ts';

test('a value-equal loss cell outside its row maximum is not a saddle', async () => {
  const result = await solveLossMatrix([[1, 1], [2, 1]]);
  assert.deepEqual(result.saddlePoints, [[0, 0], [0, 1]]);
});

test('a value-equal payoff cell outside its column maximum is not a saddle', async () => {
  const result = await solveMatrix([[1, 1, 1], [0, 1, 2]]);
  assert.deepEqual(result.saddlePoints, [[0, 0], [0, 1]]);
});

test('full-protection budget has four genuine saddles, not every zero entry', async () => {
  const plans = generatePlans({ ...defaultBudget, budget: 200, step: 20 });
  const fixed = chooseFixedPlan(plans);
  const result = await solveLossMatrix(plans.map((p) => p.loss));
  assert.deepEqual(fixed.plan.investments, [60, 20, 80, 40]);
  assert.equal(result.value, 0);
  assert.deepEqual(result.saddlePoints, [0, 1, 2, 3].map((j) => [fixed.index, j]));
});
