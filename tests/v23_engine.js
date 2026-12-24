/* V23 引擎回归：地块级行军 + 将领系统 2.0 */
const E = require('../src/engine.js');
const D = require('../src/data.js');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } }
function validArmy(st, a) { return a.cell != null && st.cells[a.cell] && st.cells[a.cell].land && st.cells[a.cell].pid === a.loc; }

const st = E.newGame('aldoria', 14440715);
ok(st.version === 12, '版本号 = 12');
ok(st.cellStraits.length >= 2, '生成格级海峡连接（' + st.cellStraits.length + ' 条）');
ok(st.provinces.length === 2601 && Object.values(st.nations).filter(n => n.alive).length === 44, '地图 2601 省（V25 两处出海口占 8 格）/ 44 国');
ok(st.armies.every(a => validArmy(st, a)), '开局所有军团都有合法地块 a.cell 且与 a.loc 一致');
ok(st.armies.every(a => a.general && a.general.stats && a.general.level === 1 && Array.isArray(a.general.traits) && a.general.traits.length >= 1), '44 国开局均配备带四维属性与特质的统帅');

const a = st.armies.find(x => x.owner === 'aldoria' && !x.dead);
const n = st.nations.aldoria;
const startCell = a.cell;
const mp = st.provinces[a.loc];
const otherCell = mp.cells.find(ci => ci !== a.cell);
const same = E.orderArmy(st, a.id, null, { cell: a.cell, actor: 'aldoria' });
ok(!same.ok && same.same, '同格下令返回 same 提示');
const rSameProv = E.orderArmy(st, a.id, null, { cell: otherCell, actor: 'aldoria' });
ok(rSameProv.ok && rSameProv.hops > 0 && rSameProv.destCell === otherCell, '同省不同格可逐格行军（' + rSameProv.hops + ' 格）');
// tick until arrival
let guard = 0;
while (a.order && guard++ < 30) E.tick(st);
ok(a.cell === otherCell && a.loc === mp.id && validArmy(st, a), '逐格推进后精确抵达同省目标格');
ok(E.orderArmy(st, a.id, null, { cell: otherCell, actor: 'bad-id' }).ok === false, '他国玩家不能指挥本国军团');

// far own-country cell
const myCells = [];
// V28：普通军队只能沿道路（road≥1）行军，测试选取已通路省份的地块
for (const p of st.provinces) if (p.owner === 'aldoria' && p.controller === 'aldoria' && p.road > 0) for (const ci of p.cells) myCells.push(ci);
const sc = st.cells[a.cell];
let far = null, fd = -1;
for (const ci of myCells) { const c = st.cells[ci]; const d = Math.abs(c.c - sc.c) + Math.abs(c.r - sc.r); if (d > fd) { fd = d; far = ci; } }
const plan = E.marchPlanCell(st, a.owner, a.cell, far, a.general);
ok(plan.ok && plan.hops > 5 && plan.path[plan.path.length - 1] === far && plan.turns >= 1, '跨省远程 A* 寻路（' + plan.hops + ' 格 / ' + plan.turns + ' 回合）');
const ord = E.orderArmy(st, a.id, null, { cell: far, actor: 'aldoria' });
ok(ord.ok && ord.destCell === far, '对远程精确格下达行军令');
const route = E.armyRoute(st, a);
ok(route && route.cells[0] === a.cell && route.cells[route.cells.length - 1] === far && route.hopsLeft === ord.hops, 'armyRoute 返回逐格路径');
// append
const midCell = myCells[Math.floor(myCells.length / 3)];
const ap = E.orderArmy(st, a.id, null, { cell: midCell, append: true, actor: 'aldoria' });
ok(ap.ok && ap.appended && ap.destCell === midCell && E.armyRoute(st, a).destCell === midCell, 'Shift 追加途经点：终点改到新格且保留原路径');
ok(E.orderArmy(st, a.id, null, { cell: midCell, append: true, actor: 'aldoria' }).unchanged === true, '追加相同终点返回 unchanged');
E.cancelArmyOrder(st, a.id, 'aldoria');
ok(!a.order, '停止行军清空 order');
// 行程到达
E.orderArmy(st, a.id, null, { cell: far, actor: 'aldoria' });
let turns = 0;
while (a.order && turns++ < 40) E.tick(st);
ok(a.cell === far && a.loc === st.cells[far].pid && validArmy(st, a), '远程逐格行军经过 ' + turns + ' 回合后精确抵达目标格');
// 中立国不可进入
const neutral = st.provinces[a.loc].adj.map(id => st.provinces[id]).find(p => p.controller !== 'aldoria' && !E.areAllied(st, 'aldoria', p.controller) && !E.atWar(st, 'aldoria', p.owner));
if (neutral) {
  const tc = E.provinceCenterCell(st, neutral);
  const bad = E.marchPlanCell(st, 'aldoria', a.cell, tc, a.general);
  ok(!bad.ok && /无法进入/.test(bad.msg), '中立国地块不可进入');
}
// 旧 API：传省 id 自动落到省中心格
const ownAdj = st.provinces[a.loc].adj.map(id => st.provinces[id]).find(p => p.controller === 'aldoria');
if (ownAdj) {
  const leg = E.orderArmy(st, a.id, ownAdj.id, { actor: 'aldoria' });
  ok(leg.ok && leg.destCell === E.provinceCenterCell(st, ownAdj), '兼容旧接口：传省 id 自动选择该省中心地块');
  E.cancelArmyOrder(st, a.id, 'aldoria');
}
// 海峡
const link = st.cellStraits[0];
const islOwner = st.provinces[link.a].owner, tgtProv = st.provinces[link.b];
st.wars.push({ id: 'wtest', attackers: [islOwner], defenders: [tgtProv.controller], score: 0, battleScore: 0, navalScore: 0, startTurn: st.turn, lastOffer: -99 });
const ia = st.armies.find(x => x.owner === islOwner && !x.dead);
const ip = E.marchPlanCell(st, islOwner, ia.cell, link.to, ia.general);
ok(ip.ok && ip.path[ip.path.length - 1] === link.to && ip.months > 0.5, '岛国军队可沿格级海峡涉渡到对岸精确格');
st.wars.pop();

/* ---------- 将领系统 ---------- */
ok(D.GENERAL_TRAITS.length >= 14, '将领特质 ≥ 14 种（' + D.GENERAL_TRAITS.length + '）');
ok(D.GENERAL_TRAITS.every(t => t.id && t.name && t.desc), '所有特质均有名称与说明');
ok(E.ensureGeneralCandidates(st, n).length === 3, '候选将领名册 3 人');
const beforeT = n.treasury;
const rf = E.refreshGeneralCandidates(st, 'aldoria');
ok(rf.ok && n.treasury === beforeT - rf.cost && rf.candidates.length === 3, '刷新候选扣费并生成 3 名新候选（' + rf.cost + ' 金）');
const cands = n.generalCandidates;
const c0 = cands[0], cost0 = c0.cost;
const beforeL = E.leaderCount(st, 'aldoria');
const hc = E.recruitCandidate(st, c0.id, 'aldoria');
ok(hc.ok && hc.general.id === c0.id && E.leaderCount(st, 'aldoria') === beforeL + 1 && n.treasury === beforeT - rf.cost - cost0, '从候选名册招募扣费并进入待命名册');
ok(n.generalPool.some(g => g.id === hc.general.id), '新招募将领进入 generalPool');
const oldGen = a.general;
const asg = E.assignGeneral(st, hc.general.id, a.id, 'aldoria');
ok(asg.ok && a.general.id === hc.general.id && n.generalPool.some(g => g.id === oldGen.id), '任命新候选为主将，原主将自动回到待命名册');
const dis = E.dismissGeneral(st, hc.general.id, 'aldoria');
ok(dis.ok && !a.general && E.leadersOf(st, 'aldoria').some(x => x.general.id === hc.general.id && !x.armyId), '解职后将领保留在待命名册');
const re = E.assignGeneral(st, hc.general.id, a.id, 'aldoria');
ok(re.ok && a.general.id === hc.general.id, '待命名册将领可重新任命');
// 候选名册自动刷新
const ct0 = n.candidateTurn, cids = n.generalCandidates.map(g => g.id).join(',');
st.turn += 12;
const auto = E.ensureGeneralCandidates(st, n);
ok(n.candidateTurn === ct0 + 12 && auto.length === 3 && auto.map(g => g.id).join(',') !== cids, '12 个月后候选名册自动刷新');
// 经验与升级：Lv.4 第二特质
const gtest = a.general;
const traits0 = gtest.traits.length;
const xres = E.awardGeneralXP(st, [a.id], 2000, { battle: true, won: true });
ok(gtest.level >= 5 && gtest.pts >= 4 && gtest.battles >= 1 && gtest.wins >= 1, '会战经验令将领升级并获得晋升点（Lv.' + gtest.level + ' / ' + gtest.pts + ' 点）');
ok(gtest.level >= 4 && gtest.traits.length >= Math.max(2, traits0) && (traits0 >= 2 || gtest.traits.length > traits0), 'Lv.4 额外特质：' + traits0 + '→' + gtest.traits.length + ' 项');
// 晋升点分配
gtest.stats = { atk: 1, def: 1, man: 1, sie: 1 }; gtest.pts = 5;
const sp = E.spendGeneralPoint(st, gtest.id, 'atk', 'aldoria');
ok(sp.ok && gtest.stats.atk === 2 && gtest.pts === 4, '分配晋升点：进攻 1→2');
gtest.stats.sie = 6; gtest.pts = 1;
ok(!E.spendGeneralPoint(st, gtest.id, 'sie', 'aldoria').ok, '属性达上限 6 后不能继续分配');
ok(!E.spendGeneralPoint(st, gtest.id, 'xxx', 'aldoria').ok, '非法属性类型被拒绝');
const eff = E.generalEffects(gtest);
ok(eff.starPct === gtest.bonus * 5 && eff.atkPct === 2.5 && eff.siegePct === 30, 'generalEffects 正确换算星级与属性加成');
// 容量上限
const savedT = n.treasury;
n.treasury = 999999;
let capHit = false;
for (let i = 0; i < 200; i++) {
  const cc = E.ensureGeneralCandidates(st, n, true)[0];
  const rr = E.recruitCandidate(st, cc.id, 'aldoria');
  if (!rr.ok && /上限/.test(rr.msg || '')) { capHit = true; break; }
  if (!rr.ok) { console.log('recruit stop:', rr.msg); break; }
}
ok(capHit, '达到将领编制上限（' + E.generalCap(st, 'aldoria') + ' 人）后停止招募');
n.treasury = savedT;
// 存档往返
a.general = gtest;
E.orderArmy(st, a.id, null, { cell: otherCell !== a.cell ? otherCell : far, actor: 'aldoria' });
const packed = E.packState(st);
const raw = JSON.parse(JSON.stringify(packed));
const un = E.upgradeState(E.unpackState(raw));
const ua = un.armies.find(x => x.id === a.id);
const ug = E.leadersOf(un, 'aldoria').find(x => x.general.id === gtest.id).general;
ok(ua.cell === a.cell && ua.loc === a.loc && validArmy(un, ua), '存档往返保留精确格位');
ok(ua.order && ua.order.toCell != null && ua.order.finalCell != null, '存档往返保留格级行军令');
ok(ug.level === gtest.level && ug.pts === gtest.pts && ug.stats.atk === gtest.stats.atk && ug.traits.join(',') === gtest.traits.join(','), '存档往返保留将领等级 / 晋升点 / 属性 / 特质');
ok(un.nations.aldoria.generalCandidates.length === n.generalCandidates.length && un.cellStraits.length === st.cellStraits.length, '存档往返保留候选名册与海峡连接');
// v11 → v12 迁移
const raw11 = JSON.parse(JSON.stringify(packed));
raw11.version = 11; delete raw11.cellStraits;
for (const ar of raw11.armies) { delete ar.cell; if (ar.general) { delete ar.general.stats; delete ar.general.level; delete ar.general.xp; delete ar.general.pts; } }
raw11.nations.aldoria.generalCandidates = [];
const mig = E.upgradeState(E.unpackState(raw11));
const ma = mig.armies.find(x => x.id === a.id);
ok(mig.version === 12 && validArmy(mig, ma) && ma.general && ma.general.stats && ma.general.level === 1 && Array.isArray(mig.nations.aldoria.generalCandidates), 'V22 旧存档升级到 V23：补齐地块、将领属性与候选名册字段');

// 长局模拟（60 回合）
let errs = 0;
for (let i = 0; i < 60; i++) {
  try { E.tick(st); } catch (e) { errs++; console.log(e.stack); break; }
}
ok(errs === 0, '60 回合推进无异常');
ok(st.armies.filter(x => !x.dead).every(x => validArmy(st, x)), '60 回合后所有存活军团格位与省位一致');
let genOk = true;
for (const ar of st.armies) if (ar.general && (!ar.general.stats || !ar.general.level)) genOk = false;
ok(genOk, '60 回合后所有将领字段保持规范');

console.log('\n' + (fail ? `FAILED ${fail} / ${pass + fail}` : `ALL PASS (${pass})`));
process.exit(fail ? 1 : 0);
