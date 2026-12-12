import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {HuCalculator} from '../../server/game/HuCalculator.js';
import {calculateWang} from '../../server/game/constants.js';

const data = readFileSync(new URL('../public/guide/patterns.js',import.meta.url),'utf8');
const patterns = runInNewContext(data + '\nguidePatterns');
for (const p of patterns) {
  const {groups,context:c} = p;
  const tiles = groups.flat();
  assert.equal(tiles.length, c.gang ? 15 : 14);
  for (const t of tiles) assert.ok(tiles.filter(x => x === t).length <= 4);
  if (c.win) assert.ok(tiles.includes(c.win));
  const exposedGroups = c.gang ? [{type:'gang',tiles:groups[0]}] : [];
  const result = HuCalculator.checkHu(tiles.slice(c.gang ? 4 : 0),calculateWang(c.di),c.di,{...c,exposedGroups});
  const expected = [...(p.parts || []),...(c.also || [])].map(id => patterns.find(x => x.id === id));
  if (p.fan && !p.parts) expected.push(p);
  assert.ok(result.canHu,p.id);
  assert.equal(result.wangUsedAsWild,0,p.id);
  assert.equal(result.hardMultiplier,2,p.id);
  assert.deepEqual(result.types.sort(),expected.map(x => x.name).sort(),p.id);
  assert.equal(result.baseFan,expected.reduce((v,x)=>v+x.fan,0),p.id);
  if (p.parts) assert.equal(result.baseFan,p.fan);
}
console.log(patterns.length,'guide examples passed');
