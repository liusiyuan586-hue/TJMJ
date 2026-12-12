// 与 server/game/constants.js 一致，十位 1 万、2 条、3 筒。所有示例中的王均按本牌使用。
const guidePatterns = (() => {
  const plain = [[11,12,13],[14,15,16],[23,24,25],[37,37,37],[12,12]];
  const triplets = [[11,11,11],[13,13,13],[35,35,35],[28,28,28],[32,32]];
  const pairs = (...values) => values.map(n => [n,n]);
  const base = '基础牌型', combo = '组合牌型', state = '特殊胡法';
  const list = [];
  function add(id, name, fan, section, rule, note, groups, context = {}, category = base) {
    list.push({id, name, category, fan, section, rule, note, groups, context:{di:38, ...context}});
  }
  add('peng','碰碰胡',2,'12.3','四组刻子或杠子，加一对将。不能有顺子。','任意同牌可作将。明碰、暗刻和各类杠都算，王可补暗手中的刻子。',triplets);
  add('pure','清一色',2,'12.4','整手牌只用一门花色，副露也要同门。','本例全是万子。任意同牌可作将，王可代替目标花色的牌。',[[11,12,13],[13,14,15],[16,17,18],[19,19,19],[12,12]]);
  add('seven','七小对',2,'12.5','十四张暗手组成七对，不含副露。','不限定二五八。王能补对，四张相同牌通常算两对。',pairs(11,13,15,22,27,31,36));
  add('lux','豪华七小对',3,'12.6','房间开启豪华七小对，七对暗手中有四张相同的牌。','四张一万作两对，未开杠。按豪华项计，七小对不再重复加番。',pairs(11,11,15,22,27,31,36),{luxurySevenPairs:true});
  add('jiang','将将胡',2,'12.7','手牌和副露全是二、五、八。','王可以替代将牌。无需四句话加一对将，本例按点数归类。',[[12,12,22],[32,32],[15,15,25],[25,35],[18,18,28],[38]]);
  add('plain','平胡',1,'9、12.1','四句话，加一对二、五或八作将。','顺、刻、杠和已完成的副露都算一句。普通平胡用万能王时通常只能自摸，报听与抢杠另见第 13、14 章。',plain);

  function combine(id, parts, groups, context) {
    const components = parts.map(key => list.find(item => item.id === key));
    add(id,components.map(p => p.name).join(''),components.reduce((v,p) => v+p.fan,0),'16.2',
      components.map(p => p.rule).join(''),'点选牌型名，查看这一手牌如何同时满足各项条件。',groups,context,combo);
    Object.assign(list.at(-1), {parts});
  }
  combine('purePeng',['pure','peng'],[[11,11,11],[13,13,13],[15,15,15],[18,18,18],[19,19]]);
  combine('pureSeven',['pure','seven'],pairs(11,12,14,15,17,18,19));
  combine('pureLux',['pure','lux'],pairs(11,11,13,14,16,18,19),{luxurySevenPairs:true});
  combine('jiangPeng',['jiang','peng'],[[12,12,12],[15,15,15],[22,22,22],[28,28,28],[35,35]]);
  combine('jiangSeven',['jiang','seven'],pairs(12,15,18,22,25,28,32));
  combine('jiangLux',['jiang','lux'],pairs(12,12,18,22,25,28,32),{luxurySevenPairs:true});

  function special(id,name,fan,section,rule,note,groups,context = {}) {
    add(id,name,fan,section,rule,note,groups,context,state);
  }
  special('start','起手胡',2,'12.8','庄家刚发完十四张，已经能胡。','仅限庄家，可叠加其他门子。本例为平胡加起手胡。',plain,{isFirstTurn:true,isDealer:true,also:['plain']});
  special('sky','天胡',3,'12.9','手中三张王，整手仍须符合合法胡牌结构。','只能自摸。本例三张九筒按原牌作刻，可叠加硬庄。',[[39,39,39],[11,12,13],[24,25,26],[31,32,33],[15,15]],{also:['plain']});
  special('double','天天胡',5,'12.10','手中四张王，且整手牌能胡。','只能自摸。本例三张九筒作刻，另一张与七筒、八筒成顺。',[[39,39,39],[37,38,39],[11,12,13],[24,25,26],[15,15]],{also:['plain']});
  special('earth','地胡',2,'12.11–12','共十四张，自己摸到第三张真实地牌即可选择地胡。','王不能代地，其余牌不必成句。选择带拖即放弃本次即时结算，之后按实际胡法算。',[[11,11,11],[13,14,16],[17,19],[21,23,24],[26,27,29]],{di:11,win:11});
  special('black','黑天胡',2,'12.13','每人首轮仅一次机会。手里没有二五八，没有顺子，也没有刻子。','本例按花色归类。程序另查手中无王，文档未列此项，本例两者均满足。',[[11,11,13],[14,16],[21,23,24],[26,27,29],[31,33,34]],{isFirstTurn:true});
  special('hard','硬庄',null,'10、12.2','暗手无王，或所有王都按原牌使用。','基础番合计后乘 2。已副露的王不参加检查。三王另见第 10.4 节。',triplets,{factor:2,also:['peng']});
  special('flower','杠上花',null,'8、12.14','开杠者自己选中候选补牌胡牌，按自摸算。','本例明杠一万，补二万成对。杠按一句话计。连续杠 n 次乘 2ⁿ，普通杠本身不加分。',[[11,11,11,11],[14,15,16],[23,24,25],[37,37,37],[12,12]],{factor:2,also:['plain'],gang:true,win:12});
  special('rob','抢杠胡',null,'14','别人补杠时，用对方的第四张牌胡牌。','本例抢三万成顺。补杠者全赔三家，正常扎鸟。暗杠不可抢，直杠牌被胡按普通抓炮。',plain,{factor:1,also:['plain'],win:13});
  return list;
})();
