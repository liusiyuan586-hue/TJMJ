import test from 'node:test';
import assert from 'node:assert/strict';
import { portrait, analyze, trainingRound } from '../src/portrait.js';
import { parseBackup } from '../src/training.js';
import { waitCount } from '../src/waits.js';
import { responseSample } from '../src/playStyle.js';

const hand = [11,12,13,14,15,16,17,18,19,31,32,33,25,29];
const state = {
  handTiles:hand, deckRemaining:39, wangTile:39, diTile:38, dealerIndex:0,
  exposed:[[],[],[],[]], discards:[{value:29,from:1}], npcFirstTurnTing:[false,true,false,false],
};
const prompt = {isWaiting:true,canPeng:true,chiCombinations:[],targetTile:11,sourceIndex:1};
function fixture() {
  return trainingRound({ seat:0, replay:{ version:1,id:'abc',ended:100,mode:'single',
    dealerIndex:0,diTile:38,wangTile:39,options:{difficulty:'normal'},changes:[-1,1,0,0],
    names:['private'],frames:[{hands:[hand,[37]],discards:state.discards,remaining:39,
      exposed:[[],[{type:'angang',tiles:[37,37,37,37]}],[],[]],ting:state.npcFirstTurnTing},
      {action:'discard',actor:0,tile:29,source:'human'}]},
    responses:[responseSample(state,prompt,0,'pass')] });
}

test('long-term records round trip both sample formats without names, opponent hands or concealed values',()=>{
  const r=fixture(), line=JSON.stringify(r);
  assert.doesNotMatch(line,/private|37|hands/);
  const restored=parseBackup(line+'\n'+line+'\n');
  assert.equal(restored.length,1);
  assert.equal(JSON.stringify(restored[0]),line);
  assert.equal(restored[0].responses[0].action,'pass');
});
test('reject corrupted, mixed-seat and private backups before writing',()=>{
  const line=JSON.stringify(fixture());
  for(const mutate of [
    r=>r.discards[0].exposed[1][0].tiles=[37,37,37,37],
    r=>r.responses[0].seat=2, r=>r.responses[0].action='hu',
    r=>r.discards[0].tile=41, r=>r.names=['private'], r=>r.version=2,
  ]) {
    const r=fixture();mutate(r);
    assert.throws(()=>parseBackup(line+'\n'+JSON.stringify(r)));
  }
  assert.throws(()=>parseBackup(line+'\n{'));
});
test('seat, visible pressure, concentration and stage use only comparable options',()=>{
  const p=portrait(),r=fixture();
  analyze(p,r);
  assert.deepEqual(p.rates['庄家吃碰杠'],{hits:0,chances:1});
  assert.equal(p.rates['清一色方向舍杂色'].hits,1);
  assert.equal(p.rates['前期打孤张'].hits,1);
  assert.equal(p.rates['对手报听后打熟张'].hits,1);
  assert.equal(p.rates['拆顺子'].hits,0);
  Object.assign(r.discards[0],{remaining:18,ting:[false,false,false,false],tile:11});
  Object.assign(r.responses[0],{dealer:2,action:'peng'});
  analyze(p,r);
  assert.equal(p.rates['闲家吃碰杠'].hits,1);
  assert.equal(p.rates['拆顺子'].hits,1);
  assert.equal(p.rates['后期打孤张'].hits,0);
  assert.equal(p.rates['对手未报听打熟张'].hits,0);
  assert.equal(p.rates['打出王牌'],undefined);
});
test('a hu offer never counts as a regular meld opportunity',()=>{
  const p=portrait(),r=fixture();
  r.responses[0].choices.push('hu');
  analyze(p,r);
  assert.equal(p.rates['主动吃碰杠'],undefined);
  assert.equal(p.rates['有胡未胡'].hits,1);
});
test('wait analysis uses post-discard hand and excludes exhausted tiles',()=>{
  const s=fixture().discards[0];
  const n=waitCount(s);
  assert.ok(n>0);
  s.discards=Array.from({length:3},()=>({value:25}));
  assert.equal(waitCount(s),n-1);
  assert.equal(s.hand.length,14);
});
