import { writeFileSync } from 'node:fs';
import { solveLossMatrix,lossFromProbabilities,defaultProbabilities,asymmetricProbabilities,defaultBudget,generatePlans,chooseFixedPlan } from '../src/security.ts';
import { runExperiments } from '../src/experiments.ts';
const result={created:'2026-12-02',experiments:[],sensitivity:[],budgets:[],efficiency:[]};
for(const [name,impacts,probabilities] of [['base',[200,200,200],defaultProbabilities],['asymmetric',[300,180,400],asymmetricProbabilities]]){
 const s=await solveLossMatrix(lossFromProbabilities(impacts,probabilities));
 const trials=[0,42,2026].map(seed=>({seed,rounds:5000,rows:runExperiments(s,probabilities,impacts,5000,seed)}));
 result.experiments.push({name,impacts,probabilities,loss:s.loss,value:s.value,pureUpper:s.pureUpper,defender:s.defender,attacker:s.attacker,certificate:s.raw.certificate,trials});
 for(const factor of [.8,1,1.2]){const changed=impacts.map((v,j)=>j===2?v*factor:v);const ns=await solveLossMatrix(lossFromProbabilities(changed,probabilities));const oldWorst=Math.max(...ns.loss[0].map((_,j)=>ns.loss.reduce((sum,row,i)=>sum+row[j]*s.defender[i],0)));result.sensitivity.push({name,factor,value:ns.value,fixed:ns.pureUpper,defender:ns.defender,oldWorst,regret:oldWorst-ns.value});}
}
for(const budget of [0,80,100,120]){const plans=generatePlans({...defaultBudget,budget});result.budgets.push({budget,count:plans.length,...chooseFixedPlan(plans)});}
for(const e of [3,4,5,7]){const plans=generatePlans({...defaultBudget,efficiency:[5,5,e,5]});result.efficiency.push({coefficient:e,...chooseFixedPlan(plans)});}
writeFileSync(new URL('../docs/research-results.json',import.meta.url),JSON.stringify(result,null,2));
console.log(JSON.stringify({scenarios:result.experiments.map(x=>({name:x.name,value:x.value,defender:x.defender})),sensitivity:result.sensitivity}));
