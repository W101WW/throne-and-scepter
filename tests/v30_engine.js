/* V30 引擎回归：山地猎兵独立成军（不混编）+ 普通军仅沿道路 + 全猎兵无视地形道路 */
const E = require('../src/engine.js');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } }
const st = E.newGame('vela', 14440101);
const alive = Object.values(st.nations).filter(n => n.alive);
const all = st.armies.filter(a => !a.dead);

// 1. 开局：每个有军队的国家都有独立猎兵团，且不存在混编
ok(alive.every(n => { const as = all.filter(a => a.owner === n.id); return !as.length || as.some(a => E.armySpecOnly(a)); }), '开局每个有军国家均编有独立山地猎兵团');
ok(all.every(a => { const sp = a.reg.spec || 0; return sp === 0 || E.armySpecOnly(a); }), '开局无混编军团（猎兵只以全猎兵军团存在）');
ok(all.every(a => a.general && a.general.stats), '开局所有独立猎兵团与普通军均配将');
ok(all.every(a => st.provinces[a.loc].road >= 1), '开局所有军团（含猎兵）驻省均已通路');
ok(all.every(a => E.regimentsOf(st, a.owner) <= E.forceLimit(st, a.owner)), '开局总团数不超过部队上限');
const n = st.nations.vela;
const jaeger0 = all.filter(a => a.owner === 'vela' && E.armySpecOnly(a));
ok(jaeger0.length >= 1 && /猎兵/.test(jaeger0[0].name), '维拉开局拥有独立山地猎兵团：' + jaeger0[0].name);
ok(jaeger0[0].reg.inf === 0 && jaeger0[0].reg.cav === 0 && jaeger0[0].reg.art === 0 && jaeger0[0].reg.spec * 1000 === jaeger0[0].men, '猎兵团纯猎兵编制，无步骑炮混编');

// 2. 征募：猎兵独立建，普通兵不进猎兵团
n.tech.mil = 3; n.treasury = 999999; n.manpower = 999999;
const capId = n.capital;
const beforeNormals = all.filter(a => a.owner === 'vela' && !E.armySpecOnly(a)).map(a => ({ id: a.id, reg: { ...a.reg } }));
const beforeSpec = E.specialCount(st, 'vela');
const rSpec = E.recruit(st, capId, 'spec', 'vela');
ok(rSpec.ok && rSpec.army && E.armySpecOnly(rSpec.army) && /猎兵/.test(rSpec.army.name), '征募猎兵编成/补入独立猎兵团：' + (rSpec.army && rSpec.army.name));
ok(E.specialCount(st, 'vela') === beforeSpec + 1, '猎兵征募使全国猎兵 +1 团');
ok(beforeNormals.every(b => { const a = st.armies.find(x => x.id === b.id); return a && a.reg.inf === b.reg.inf && a.reg.cav === b.reg.cav && a.reg.art === b.reg.art; }), '征募猎兵不会往普通军团里塞猎兵');
const rInf = E.recruit(st, capId, 'inf', 'vela');
ok(rInf.ok && rInf.army && !E.armySpecOnly(rInf.army) && rInf.army.reg.spec === 0, '征募步兵只进普通军团，不进猎兵团');
ok(st.armies.filter(a => !a.dead && a.owner === 'vela').every(a => (a.reg.spec || 0) === 0 || E.armySpecOnly(a)), '征募后仍无混编军团');

// 3. 合编限制 & 分兵保持纯猎兵
const ja = st.armies.find(a => a.owner === 'vela' && E.armySpecOnly(a) && E.armyRegs(a) >= 2);
const nor = st.armies.find(a => a.owner === 'vela' && !E.armySpecOnly(a) && !a.order);
nor.loc = ja.loc; nor.cell = ja.cell;
const mergeBad = E.mergeArmies(st, ja.id, nor.id, 'vela');
ok(!mergeBad.ok && /不能与普通军团合编/.test(mergeBad.msg || ''), '猎兵团不能与普通军团合编：' + (mergeBad.msg || ''));
const spBefore = ja.reg.spec;
const split = E.splitArmy(st, ja.id, 'vela');
ok(split.ok && E.armySpecOnly(split.army) && /猎兵/.test(split.army.name) && split.army.reg.spec === Math.floor(spBefore / 2), '猎兵团分兵后仍为独立纯猎兵团：' + (split.army && split.army.name));

// 4. 真实开局猎兵团可穿越未通路荒野；普通军不行（无需手工改编制）
const wild = E.provincesOf(st, 'vela').find(p => p.owner === 'vela' && !p.road);
ok(!!wild, '维拉仍有未通路荒野省：' + (wild && wild.name));
if (wild) {
  const wc = E.provinceCenterCell(st, wild);
  const realJaeger = st.armies.find(a => a.owner === 'vela' && !a.dead && E.armySpecOnly(a) && !a.order && !a.landing && !a.embarked);
  const jp = realJaeger ? E.marchPlanCell(st, 'vela', E.syncArmyCell(st, realJaeger), wc, realJaeger.general, realJaeger.stance, E.armySpecOnly(realJaeger)) : null;
  ok(jp && jp.ok, '真实开局猎兵团可直接规划进入未通路荒野（' + (jp && jp.hops) + ' 格）');
  const nor2 = st.armies.find(a => a.owner === 'vela' && !a.dead && !E.armySpecOnly(a) && !a.order && !a.landing && !a.embarked);
  const np = nor2 ? E.marchPlanCell(st, 'vela', E.syncArmyCell(st, nor2), wc, nor2.general, nor2.stance, E.armySpecOnly(nor2)) : null;
  ok(np && !np.ok && np.needRoad, '真实普通军无法进入未通路荒野，提示需修路或改派猎兵');
}

// 5. 旧存档混编拆分迁移
const st2 = E.newGame('vela', 14440102);
const n2 = st2.nations.vela; n2.treasury = 99999; n2.manpower = 99999;
const mix = st2.armies.find(a => a.owner === 'vela' && !a.dead && !a.order);
mix.reg.spec = 3; mix.men += 3000;
E.upgradeState(st2);
const vArmies = st2.armies.filter(a => a.owner === 'vela' && !a.dead);
ok(vArmies.every(a => (a.reg.spec || 0) === 0 || E.armySpecOnly(a)), '旧档混编读档后自动拆为独立猎兵团，不再混编');
ok(vArmies.filter(a => E.armySpecOnly(a)).some(a => a.reg.spec === 3 && a.reg.inf === 0 && a.reg.cav === 0), '拆出的新猎兵团保持 3 团纯猎兵');
ok(new Set(vArmies.filter(a => E.armySpecOnly(a)).map(a => a.name)).size === vArmies.filter(a => E.armySpecOnly(a)).length, '猎兵团名称不重复');

// 6. 长局模拟：所有国家保持无混编、猎兵独立
for (let i = 0; i < 24; i++) E.tick(st2);
const alive2 = st2.armies.filter(a => !a.dead);
ok(alive2.every(a => (a.reg.spec || 0) === 0 || E.armySpecOnly(a)), '24 个月模拟后全世界仍无混编军团');
ok(alive2.some(a => E.armySpecOnly(a)), '24 个月模拟后仍有独立猎兵团存在');
console.log(fail ? `FAILED ${fail}` : `ALL PASS (${pass})`);
process.exit(fail ? 1 : 0);
