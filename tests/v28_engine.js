/* V28 引擎回归：可修建道路 + 普通军只能沿道路行军/进攻 + 全猎兵无视道路地形 */
const E = require('../src/engine.js');
const D = require('../src/data.js');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } }

const st = E.newGame('vela', 14440715);
// 1. 开局道路网
ok(st.provinces.some(p => p.road > 0) && st.provinces.some(p => !p.road), '开局同时存在已通路与未通路（荒野）省份');
ok(Object.values(st.nations).every(n => n.alive && st.provinces[n.capital] && st.provinces[n.capital].road >= 2), '44 国首都开局均为 Lv.2 道路');
ok(st.armies.every(a => a.dead || st.provinces[a.loc].road >= 1), '开局所有军团驻省均已通路，不被困死');
const vp = E.provincesOf(st, 'vela');
ok(vp.some(p => p.road > 0) && vp.some(p => !p.road), '维拉开局 41 通 / 9 荒野，可用于测试');
// 2. 普通军不能进入未通路省份
const a = st.armies.find(x => x.owner === 'vela' && !x.dead && !x.landing && !x.embarked);
const aci = E.syncArmyCell(st, a);
const wildForVela = vp.filter(p => !p.road);
const wildP = wildForVela.find(p => p.adj.some(nb => st.provinces[nb].owner === 'vela' && st.provinces[nb].road > 0)) || wildForVela[0];
const wildCell = E.provinceCenterCell(st, wildP);
const failPlan = E.marchPlanCell(st, 'vela', aci, wildCell, a.general, a.stance, false);
ok(!failPlan.ok && failPlan.needRoad && /道路/.test(failPlan.msg), '普通军无法进军未通路省份，提示需修路或派猎兵');
const failOrd = E.orderArmy(st, a.id, null, { cell: wildCell, actor: 'vela' });
ok(!failOrd.ok && !a.order, '普通军对未通路地块下令失败且不会留下旧行军');
// 3. 全猎兵无视道路与地形
const savedReg = { ...a.reg }, savedMen = a.men;
a.reg = { inf: 0, cav: 0, art: 0, spec: 3 }; a.men = 3000;
ok(E.armySpecOnly(a), '全猎兵军团识别正确');
const specPlan = E.marchPlanCell(st, 'vela', aci, wildCell, a.general, a.stance, true);
ok(specPlan.ok && specPlan.path[specPlan.path.length - 1] === wildCell, '全猎兵可穿越未通路荒野（' + (specPlan.hops || 0) + ' 格）');
const specOrd = E.orderArmy(st, a.id, null, { cell: wildCell, actor: 'vela' });
ok(specOrd.ok && !!a.order && a.order.finalCell === wildCell, '全猎兵可对未通路地块实际下达行军令');
E.cancelArmyOrder(st, a.id, 'vela');
a.reg = savedReg; a.men = savedMen;
// 4. 普通军沿道路的行军路径全程为已通路省份
const roadProv = vp.filter(p => p.road > 0);
let farPlan = null, farTarget = null;
for (const p of roadProv) {
  const ci = E.provinceCenterCell(st, p);
  if (ci === aci) continue;
  const pl = E.marchPlanCell(st, 'vela', aci, ci, a.general, a.stance, false);
  if (pl.ok && (!farPlan || pl.hops > farPlan.hops)) { farPlan = pl; farTarget = ci; }
}
ok(!!farPlan && farPlan.hops >= 2, '普通军可在连通道路网上远程行军（' + (farPlan ? farPlan.hops : 0) + ' 格）');
ok(farPlan && farPlan.path.every(ci => st.provinces[st.cells[ci].pid].road > 0), '普通军行军路径每一格都属于已通路省份');
// 5. 修路：花钱把荒野修通后普通军即可进入
const n = st.nations.vela;
n.treasury = 9999;
const beforeT = n.treasury, beforeLv = wildP.road || 0;
const rb = E.buildRoad(st, wildP.id);
ok(rb.ok && wildP.road === beforeLv + 1 && n.treasury === beforeT - E.roadCost({ road: beforeLv }), '修路扣除金币并提升道路等级至 Lv.' + wildP.road);
const afterPlan = E.marchPlanCell(st, 'vela', aci, wildCell, a.general, a.stance, false);
ok(afterPlan.ok && afterPlan.path[afterPlan.path.length - 1] === wildCell, '荒野修路后普通军可沿路进入该省');
ok(E.provinceHasRoad(st, wildP.id) && E.cellHasRoad(st, wildCell), 'provinceHasRoad / cellHasRoad 返回正确');
// 6. 道路最高 Lv.3，升级提高上限；存档往返保留
E.buildRoad(st, wildP.id); E.buildRoad(st, wildP.id);
ok(wildP.road === 3, '道路可升至最高 Lv.3');
const maxRoad = E.buildRoad(st, wildP.id);
ok(!maxRoad.ok && /最高/.test(maxRoad.msg), 'Lv.3 后继续修路被拒绝');
const packed = E.packState(st);
const raw = JSON.parse(JSON.stringify(packed));
const un = E.upgradeState(E.unpackState(raw));
ok(un.provinces.every((p, i) => (p.road || 0) === (st.provinces[i].road || 0)), '存档往返保留全部道路等级');
// 7. 月度 tick 不会破坏道路与军队合法性
// 8. 旧档迁移：完全没有道路的旧存档载入后自动铺设道路网
const oldSt = E.newGame('vela', 424242);
for (const p of oldSt.provinces) p.road = 0;
const oldUn = E.upgradeState(E.unpackState(JSON.parse(JSON.stringify(E.packState(oldSt)))));
ok(oldUn.provinces.some(p => p.road > 0) && oldUn.provinces[oldUn.nations.vela.capital].road >= 2, '无道路旧档载入后自动补铺开局道路网');
ok(oldUn.armies.every(a => a.dead || oldUn.provinces[a.loc].road >= 1), '旧档迁移后所有驻军省均已通路');
for (let i = 0; i < 6; i++) E.tick(st);
ok(st.provinces.every(p => p.road >= 0 && p.road <= 3), 'tick 后道路等级保持 0–3');
console.log(fail ? ('FAILED ' + fail + ' / ' + (pass + fail)) : ('ALL PASS (' + pass + ')'));
process.exit(fail ? 1 : 0);
