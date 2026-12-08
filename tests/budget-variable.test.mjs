import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseFixedPlan, defaultBudget, generatePlans, MAX_BUDGET_DIRECTIONS, parseBudgetScenario, solveLossMatrix } from '../src/security.ts';
import { csvCell, makeCsv } from '../src/csv.ts';

const scenario = (n, extra={}) => ({budget:20,step:10,names:Array.from({length:n},(_,i)=>'Угроза '+(i+1)),initial:Array(n).fill(100),efficiency:Array(n).fill(1),minimum:Array(n).fill(0),...extra});

test('one and two directions have independently known optima and complete enumeration',()=>{
  const one=generatePlans(scenario(1,{efficiency:[3]}));
  assert.equal(one.length,3);assert.deepEqual(chooseFixedPlan(one).plan,{investments:[20],cost:20,loss:[40],worst:40});
  const two=generatePlans(scenario(2));assert.equal(two.length,6);
  assert.deepEqual(chooseFixedPlan(two).plan.investments,[10,10]);assert.equal(chooseFixedPlan(two).plan.worst,90);
});

test('five directions produce a rectangular game with analytical fixed and mixed values',async()=>{
  const plans=generatePlans(scenario(5));assert.equal(plans.length,21);
  assert.equal(chooseFixedPlan(plans).plan.worst,100);assert.equal(chooseFixedPlan(plans).plan.cost,0);
  const solution=await solveLossMatrix(plans.map(p=>p.loss));
  // Every full-cost plan has total loss 480; uniform choice of the five concentrated plans attains 96.
  assert.ok(Math.abs(solution.value-96)<1e-7);assert.equal(solution.attacker.length,5);
});

test('variable minimums, twenty directions and enumeration cap are enforced before expansion',()=>{
  const plans=generatePlans(scenario(3,{minimum:[1,0,0]}));assert.equal(plans.length,4);
  assert.ok(plans.every(p=>p.investments[0]>=10&&p.cost<=20&&p.loss.length===3));
  assert.equal(generatePlans(scenario(MAX_BUDGET_DIRECTIONS,{budget:0})).length,1);
  assert.equal(generatePlans(scenario(MAX_BUDGET_DIRECTIONS,{budget:10})).length,21);
  assert.equal(generatePlans(scenario(MAX_BUDGET_DIRECTIONS,{budget:30})).length,1771);
  assert.throws(()=>generatePlans(scenario(MAX_BUDGET_DIRECTIONS,{budget:40})),/5000/);
  assert.throws(()=>generatePlans(scenario(1,{budget:10000,step:1e-100})),/5000/);
  assert.throws(()=>generatePlans(scenario(21)),/20/);
});

test('names and every parameter vector must describe the same nonempty set of directions',()=>{
  for(const input of [scenario(0),scenario(2,{names:['SQL',' sql ']}),scenario(1,{names:[' ']}),scenario(1,{names:['A\nB']}),scenario(1,{names:['x'.repeat(81)]}),scenario(2,{minimum:[0]}),scenario(2,{initial:[NaN,1]}),scenario(2,{efficiency:[-1,1]}),scenario(2,{initial:Array(2)})])assert.throws(()=>generatePlans(input));
});

test('v2 preserves custom direction names and v1 four-direction files migrate without changing results',()=>{
  const input=scenario(5);input.names[4]='Фишинг; "письма"';
  const restored=parseBudgetScenario({schema:'matrixgames-budget-v2',input});assert.deepEqual(restored,input);restored.names[0]='Другое';assert.notEqual(restored.names[0],input.names[0]);
  const legacy=structuredClone(defaultBudget);delete legacy.names;
  assert.deepEqual(parseBudgetScenario({schema:'matrixgames-budget-v1',input:legacy}),defaultBudget);
  assert.throws(()=>parseBudgetScenario({schema:'matrixgames-budget-v2',input:legacy}));
  assert.throws(()=>parseBudgetScenario({schema:'matrixgames-budget-v1',input:{...legacy,initial:[1,2]}}));
});

test('CSV preserves separators and quotes while preventing user-supplied spreadsheet formulas',()=>{
  assert.equal(csvCell('Фишинг; "письма"'),'"Фишинг; ""письма"""');
  for(const text of ['=1+1','+1','-1','@SUM(A1)','  =1','\t=1'])assert.ok(csvCell(text).startsWith('"\''));
  assert.equal(csvCell(-12.5),'-12,5');assert.equal(csvCell(12.5),'12,5');
  const csv=makeCsv([['Название','Сумма'],['SQL; XSS',10]]);assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"SQL; XSS";10'));
});
