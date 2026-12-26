import test from 'node:test';
import assert from 'node:assert/strict';
import { responseSample, responseLines } from '../src/playStyle.js';
import { personalRound, statistics } from '../src/stats.js';
import { makeGame } from '../../server/tests/helpers/single-game.mjs';

test('single controller saves local prompt decisions once and clears them next round',()=>{
  const game=makeGame();
  game.run(`promptPlayerAction(3, 13, {canChi:true, chiCombinations:[[11,12]]});
    passAction(); finishSingleDrawRound();`);
  assert.equal(game.saved[0].responses.length,1);
  assert.equal(game.saved[0].responses[0].action,'pass');
  assert.equal(game.saved[0].record.responses,undefined);
  game.run(`startRound(); tuoguan.value=true; promptPlayerAction(3,13,{canPeng:true});
    passAction(); finishSingleDrawRound();`);
  assert.equal(game.saved[1].responses.length,0);
  assert.equal(game.saved[0].responses.length,1);
});

const state = () => ({
  handTiles:[11,12,13,13,16,21,21,26,29], wangTile:26, diTile:25,
  dealerIndex:1, deckRemaining:23, discards:[{value:13,from:3,name:'private'}],
  exposed:[[],[{type:'angang',tiles:[37,37,37,37]}],[],[]], npcHands:[[39]],
});
const prompt = { isWaiting:true, targetTile:13, sourceIndex:3, canChi:true,
  canPeng:true, chiCombinations:[[11,12]] };
const row = (fields={}, responses) => ({seat:0,responses,replay:{
  id:'x',mode:'single',ended:2,winners:[0],changes:[4,-4,0,0],frames:[],...fields,
}});
const aggregate = rows => statistics(rows.map(personalRound),'',0).style;

test('captures only visible information and freezes the chosen sequence before play',()=>{
  const s=state();
  const sample=responseSample(s,prompt,0,'chi',[11,12]);
  s.handTiles.pop();
  assert.equal(sample.hand.length,9);
  assert.deepEqual(sample.choices,['chi','peng','pass']);
  assert.deepEqual(sample.combo,[11,12]);
  assert.deepEqual(sample.exposed[1],[{type:'angang'}]);
  assert.doesNotMatch(JSON.stringify(sample),/private|npcHands|37|39/);
  const lines=responseLines(row({},[sample,{...sample,seat:1}]));
  assert.equal(lines.length,1);
  assert.deepEqual([lines[0].reward,lines[0].round,lines[0].kind],[4,'x','response']);
  assert.deepEqual(responseLines(row()),[]);
});

test('reject invalid or non-prompt actions, count offered choices independently of priority',()=>{
  assert.equal(responseSample(state(),prompt,0,'gang'),undefined);
  assert.equal(responseSample(state(),{...prompt,isWaiting:false},0,'pass'),undefined);
  const result=aggregate([row({},['pass','peng'].map(a=>responseSample(state(),prompt,0,a))),
    row({frames:[{action:'peng',actor:1},{action:'angang',actor:0},{action:'tryGang',actor:0}]})]);
  assert.deepEqual(result.decisions.chi,{hits:0,chances:2});
  assert.deepEqual(result.decisions.peng,{hits:1,chances:2});
  assert.deepEqual([result.passes,result.responses,result.actual.gang,result.actual.peng],[1,2,1,0]);
});

test('credit only personal winning types, including a secondary winner and combined hands',()=>{
  const settlement={types:['平胡'],additionalWinners:[{winnerIndex:0,huType:'七小对·清一色'}]};
  const result=aggregate([row({winners:[2,0],settlement}),row({winners:[2],settlement}),
    row({settlement:{types:['七小对','七小对']}}),row({falseHu:0})]);
  assert.deepEqual([...result.types],[['七小对',2],['清一色',1]]);
});

test('retention compares alternatives, isolates suits, excludes wang from other groups and ignores forced discards',()=>{
  const discard=(hand,tile,source='human')=>row({wangTile:19,frames:[
    {action:'deal',hands:[hand],exposed:[[],[],[],[]]},
    {actor:0,action:'discard',source,tile}]});
  const s=aggregate([discard([19,21,24,25,28,28],21),discard([12,12,16,16],16),
    discard([13,14,15],15),discard([19,21],19,'forced')]);
  assert.deepEqual(s.keep['对子'],{hits:1,chances:1});
  assert.deepEqual(s.keep['王牌'],{hits:1,chances:1});
  assert.deepEqual(s.keep['一九牌'],{hits:0,chances:1});
  assert.deepEqual(s.keep['连张'],{hits:1,chances:1});
  assert.deepEqual(s.keep['孤张'],{hits:0,chances:1});
});

test('mode and range filters also apply to response opportunities and types',()=>{
  const r=responseSample(state(),{...prompt,canGang:true,canHu:true},0,'hu');
  const data=[row({ended:3},[r]),row({mode:'multi',ended:5},[r]),row({ended:4})].map(personalRound);
  assert.equal(statistics(data,'single',1).style.responses,0);
  assert.deepEqual(statistics(data,'',0).style.decisions.hu,{hits:2,chances:2});
  assert.equal(statistics(data,'multi',10).style.decisions.gang.chances,1);
});
