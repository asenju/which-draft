import test from 'node:test';
import assert from 'node:assert/strict';
import benchmark from '../src/examples.json' with { type: 'json' };
import { tally, makeRound, mechanics, resultsFor, benchmarkRounds } from '../src/grading.js';
test('blind preferences follow the actual model across order changes, explicit tie, neither and skipped',()=>{
  const item={labels:['First','Second'],drafts:['First output','Second output']};
  const rounds=[makeRound({...item,choices:{overall:'A',voice:'B'}},true),makeRound({...item,choices:{overall:'B'}},false),
    makeRound({...item,choices:{overall:'tie',voice:'neither'}},false)];
  assert.deepEqual(tally(rounds),{wins:[0,2],tie:1,neither:0,skipped:0});
  const report=resultsFor(rounds);
  assert.deepEqual(report.totals.voice,{wins:[1,0],tie:0,neither:1,skipped:1});
  assert.deepEqual(report.decisions[0].displayed,['Second','First']);
  assert.equal(report.totals.brief.skipped,3);
});

test('same-facts tasks compare only the chosen pair with the corresponding independent verdict',()=>{
  for(const pair of benchmark.summary.comparisons) {
    const items=benchmarkRounds(benchmark,pair.id);
    assert.equal(items.length,8);
    assert.equal(items.filter(r=>r.verdict==='left').length,pair.leftWins);
    assert.equal(items.filter(r=>r.verdict==='disagreement').length,pair.disagreements);
    for(const [i,r] of items.entries()){
      assert.deepEqual(r.drafts,[pair.leftVariant,pair.rightVariant].map(id=>benchmark.cases[i].outputs.find(o=>o.variantId===id).message));
      assert.equal(r.prompt.includes(r.drafts[0]),false);
    }
  }
});

test('descriptive counts are independent of the human verdict, with literal phrase checks',()=>{
  const result=mechanics('I can’t use 3.14 twice. I can’t use 3.14 twice.',{limit:'9',required:'3.14\nTwice',forbidden:'3.14\n[.*]'});
  assert.equal(result.words,10);
  assert.equal(result.longest,5);
  assert.equal(result.repeated[0].count,2);
  assert.deepEqual(result.constraints.map(c=>c.pass),[false,true,false,false,true]);
  assert.deepEqual(mechanics('').repeated,[]);
});
