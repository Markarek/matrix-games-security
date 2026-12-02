import test from 'node:test';
import assert from 'node:assert/strict';
import { solveMatrix } from '../src/game.ts';
import { attackDistribution, asymmetricProbabilities, chooseFixedPlan, defaultBudget, defaultProbabilities, generatePlans, lossFromProbabilities, makeRound, solveLossMatrix, worstAgainst } from '../src/security.ts';
import { createSeededRandom, sampleDistribution } from '../src/random.ts';
import { runExperiments } from '../src/experiments.ts';
const near = (a,b,tol=1e-6) => assert.ok(Math.abs(a-b)<tol, `${a} != ${b}`);
const L = [[20,80,100],[100,20,80],[80,100,20]];

test('analytical cyber game: correct sign, pure bounds, saddle absence, equalizing strategies', async()=>{
  const s=await solveLossMatrix(L);
  near(s.value,200/3); near(s.pureLower,20); near(s.pureUpper,100);
  assert.equal(s.saddlePoints.length,0);
  for(const p of [...s.defender,...s.attacker]) near(p,1/3);
  near(s.lower,s.upper); near(s.raw.value,-200/3);
});
test('conditional probabilities construct losses and do not have to sum to one',()=>{
  assert.deepEqual(lossFromProbabilities([200,200,200],defaultProbabilities),L);
  assert.deepEqual(lossFromProbabilities([100,100],[[0.8,0.8]]),[[80,80]]);
  for(const args of [[[-1],[[0.1]]],[[2],[[1.01]]],[[2],[[NaN]]],[[2],[[Infinity]]],[[2],[[0,1]]]]) assert.throws(()=>lossFromProbabilities(...args));
});
test('generic solver rejects empty, ragged, nonfinite and excessive matrices', async()=>{
  for(const m of [[],[[]],[[1,2],[3]],[[NaN]],[[Infinity]],[[1e13]],Array.from({length:5001},()=>[1])]) await assert.rejects(solveMatrix(m));
});
test('pure saddle, all-zero, and rectangular games',async()=>{
  const a=await solveLossMatrix([[1,2],[3,4]]);near(a.value,2);assert.deepEqual(a.saddlePoints,[[0,1]]);
  const b=await solveMatrix([[0,0,0],[0,0,0]]);near(b.value,0);assert.equal(b.saddlePoints.length,6);
  const c=await solveMatrix([[-2,5,-4]]);near(c.value,-4);near(c.rowMix[0],1);
});
test('positive affine transformation and row/column permutations preserve equilibrium guarantees',async()=>{
  const s=await solveLossMatrix(L);
  const shifted=await solveLossMatrix(L.map(r=>r.map(v=>v*3+17)));
  near(shifted.value,s.value*3+17);
  const permuted=await solveLossMatrix([L[2],L[0],L[1]].map(r=>[r[1],r[2],r[0]]));near(permuted.value,s.value);
  const duplicated=await solveLossMatrix([...L,L[0]]);near(duplicated.value,s.value);
});
test('asymmetric scenario and independent inequality checks on seeded random rectangular games',async()=>{
  const rng=createSeededRandom(727);
  const matrices=[lossFromProbabilities([300,180,400],asymmetricProbabilities)];
  for(let n=0;n<20;n++) matrices.push(Array.from({length:2+n%4},()=>Array.from({length:2+n%3},()=>Math.floor(rng()*200)-100)));
  for(const matrix of matrices){
    const s=await solveMatrix(matrix);
    near(s.rowMix.reduce((a,b)=>a+b),1);near(s.columnMix.reduce((a,b)=>a+b),1);
    assert.ok([...s.rowMix,...s.columnMix].every(p=>p>=0));
    for(let j=0;j<matrix[0].length;j++) assert.ok(matrix.reduce((v,r,i)=>v+r[j]*s.rowMix[i],0)>=s.value-1e-6);
    for(const row of matrix) assert.ok(row.reduce((v,a,j)=>v+a*s.columnMix[j],0)<=s.value+1e-6);
    assert.ok(s.certificate.gap<1e-6);
    assert.ok(s.certificate.complementarityResidual<1e-6);
  }
});
test('complete 1001 by 4 budget game reproduces document and is larger than original interface',async()=>{
  const plans=generatePlans(defaultBudget);assert.equal(plans.length,1001);
  const {plan,tied}=chooseFixedPlan(plans);assert.deepEqual(plan.investments,[30,0,50,20]);assert.deepEqual(plan.loss,[100,100,100,100]);assert.equal(tied,1);
  const s=await solveLossMatrix(plans.map(p=>p.loss));near(s.value,100);near(s.pureUpper,100);near(s.pureLower,0);assert.equal(s.saddlePoints.length,0);
  const uniformThreat=[.25,.25,.25,.25];for(const p of plans) assert.ok(p.loss.reduce((sum,v,j)=>sum+v*uniformThreat[j],0)>=100-1e-9);
});
test('budget counts and cost tie-break reproduce all three budget comparisons',()=>{
  for(const [budget,count,investments,cost,worst] of [[80,495,[20,0,40,10],70,150],[100,1001,[30,0,50,20],100,100],[120,1820,[30,0,50,20],100,100]]){
    const plans=generatePlans({...defaultBudget,budget});assert.equal(plans.length,count);
    const {plan}=chooseFixedPlan(plans);assert.deepEqual(plan.investments,investments);near(plan.cost,cost);near(plan.worst,worst);
  }
});
test('DDoS efficiency sensitivity reproduces document scenarios',()=>{
  for(const [e,x,cost,worst] of [[3,[20,0,70,10],100,150],[4,[20,0,50,10],80,150],[7,[30,0,40,20],90,100]]){
    const {plan}=chooseFixedPlan(generatePlans({...defaultBudget,efficiency:[5,5,e,5]}));assert.deepEqual(plan.investments,x);near(plan.cost,cost);near(plan.worst,worst);
  }
});
test('zero budget, mandatory costs, fractional step and bounded enumeration',()=>{
  const zero=generatePlans({...defaultBudget,budget:0});assert.equal(zero.length,1);assert.deepEqual(zero[0].investments,[0,0,0,0]);
  assert.throws(()=>generatePlans({...defaultBudget,budget:-1}));assert.throws(()=>generatePlans({...defaultBudget,step:0}));assert.throws(()=>generatePlans({...defaultBudget,step:1}),/5000/);
  assert.throws(()=>generatePlans({...defaultBudget,budget:15,minimum:[11,0,0,0]}),/обязательные/);
  const decimal=generatePlans({...defaultBudget,budget:0.3,step:0.1,minimum:[0.11,0,0,0]});
  assert.ok(decimal.every(p=>p.cost<=0.3+1e-9&&p.investments[0]>=0.2-1e-9));
});
test('PRNG is reproducible with checked unsigned integer seeds',()=>{
  const a=createSeededRandom(42),b=createSeededRandom(42);for(let n=0;n<100;n++){const x=a();assert.equal(x,b());assert.ok(x>=0&&x<1);}
  for(const seed of [-1,1.2,Infinity,NaN,4294967296])assert.throws(()=>createSeededRandom(seed));
});
test('sampling validates rng and weights, skips zero bins, and is scale invariant',()=>{
  assert.equal(sampleDistribution([0,1,0],()=>0),1);assert.equal(sampleDistribution([1,0,1,0],()=>1-Number.EPSILON),2);
  for(const w of [[],[0,0],[-1,1],[NaN],[Infinity],[Number.MAX_VALUE,Number.MAX_VALUE]]) assert.throws(()=>sampleDistribution(w,()=>.5));
  for(const r of [-.1,1,Infinity,NaN]) assert.throws(()=>sampleDistribution([1],()=>r));
  const a=createSeededRandom(15),b=createSeededRandom(15);for(let i=0;i<100;i++)assert.equal(sampleDistribution([1,2,7],a),sampleDistribution([10,20,70],b));
});
test('adaptive bot responds only to past choices; outcome randomness is separate',()=>{
  const first=makeRound([],0,2,L,defaultProbabilities,[200,200,200],.2);
  assert.equal(first.expected,100);assert.equal(first.realized,200);
  assert.deepEqual(attackDistribution(L,[1/3,1/3,1/3],[first],'adaptive'),[0,0,1]);
  assert.deepEqual(attackDistribution(L,[1/3,1/3,1/3],[first],'equilibrium'),[1/3,1/3,1/3]);
  assert.equal(makeRound([],0,0,[[0]],[[0]],[200],0).realized,0);
  assert.equal(makeRound([],0,0,[[200]],[[1]],[200],.999).realized,200);
  assert.throws(()=>makeRound([],3,0,L,defaultProbabilities,[200,200,200],0));
});
test('experiment is reproducible, compares adversarial baselines and rejects invalid settings',async()=>{
  const s=await solveLossMatrix(L);
  const rows=runExperiments(s,defaultProbabilities,[200,200,200],2000,42);
  assert.deepEqual(rows,runExperiments(s,defaultProbabilities,[200,200,200],2000,42));
  for(const fixed of rows.slice(0,3)){near(fixed.expectedWorst,100);assert.ok(fixed.adaptiveMean>99);}
  near(rows[3].expectedWorst,200/3);assert.ok(Math.abs(rows[3].adaptiveMean-200/3)<5);
  assert.throws(()=>runExperiments(s,defaultProbabilities,[200,200,200],0,42));assert.throws(()=>runExperiments(s,defaultProbabilities,[200,200,200],10,-1));
  near(worstAgainst(L,[1/3,1/3,1/3]),200/3);
});
