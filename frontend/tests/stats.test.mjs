import test from 'node:test';
import assert from 'node:assert/strict';
import { personalRound, statistics } from '../src/stats.js';

const round = (fields, seat=0) => personalRound({ seat, replay: {
  mode:'single', ended:1, changes:[-1,3,-1,-1], winners:[1], frames:[], ...fields,
} });

test('self draw is a win and other players are not liable', () => {
  assert.equal(round({},1).selfDraw,true);
  assert.equal(round({}).liable,false);
  assert.equal(round({winWasDiscard:true}).liable,true);
  assert.equal(round({winWasDiscard:true},1).selfDraw,false);
});

test('one payer and multiple winners, including older online records', () => {
  const r={ mode:'multi', changes:[0,3,-5,2], winners:[1,3], winWasDiscard:false,
    settlement:{payments:[{payer:2,amount:3}]} };
  assert.equal(round(r,3).win,true);
  assert.equal(round(r,3).selfDraw,false);
  assert.equal(round(r,2).liable,true);
  assert.equal(round(r,0).liable,false);
});

test('draws and false wins count in net score without producing wins or discard losses', () => {
  const data=statistics([round({winners:[],changes:[0]}),round({winners:[],falseHu:0,changes:[-6]})],'',0);
  assert.deepEqual(data.trend,[0,0,-6]);
  assert.equal(data.count,2);
  assert.equal(data.wins+data.liable+data.selfDraws,0);
  assert.deepEqual(statistics([],'',10).trend,[0]);
});

test('filter mode before selecting latest rounds and sum in chronological order', () => {
  const rows=Array.from({length:100},(_,i)=>round({ended:i,mode:i%2?'multi':'single',changes:[i]})).reverse();
  const stats=statistics(rows,'single',10);
  assert.deepEqual(stats.trend.slice(0,3),[0,80,162]);
  assert.equal(stats.total,890);
  assert.equal(statistics(rows,'',50).count,50);
  assert.equal(statistics(rows,'',0).count,100);
  assert.equal(rows[0].ended,99);
});

test('count exportable human discards by seat and mode, excluding forced actions', () => {
  const frames=[{hands:[[],[11,12]],exposed:[[],[],[],[]]},
    {actor:1,action:'discard',source:'human',tile:11,hands:[[],[12,12]]},
    {actor:1,action:'discard',source:'human',tile:12},
    {actor:1,action:'discard',source:'auto',tile:12}];
  const s=statistics([round({frames},1),round({frames}),round({frames,mode:'multi'},1)],'',0);
  assert.deepEqual([s.samples,s.single,s.multi,s.sampledRounds],[2,1,1,2]);
});
