/* ============================================================
   王座与权杖 · 游戏引擎
   六角地图生成 / 国家 / 经济 / 战争 / 外交 / AI / 事件
   ============================================================ */
(function (root) {
  'use strict';

  const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.DATA;
  // V19：陆地再扩两倍 —— 网格 300×200，同时缩小六角尺度使世界画布尺寸保持接近
  const COLS = 300, ROWS = 200, HEX = 8, MARGIN = 36;
  const WORLD_W = Math.round(Math.sqrt(3) * HEX * (COLS + 0.6) + MARGIN * 2);
  const WORLD_H = Math.round(1.5 * HEX * (ROWS - 1) + 2 * HEX + MARGIN * 2);
  const END_TURN = (D.END_YEAR - D.START_YEAR) * 12;

  const DIRS_EVEN = [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
  const DIRS_ODD = [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]];

  /* ---------- 工具 ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(c, r, salt) {
    let h = (c * 374761393 + r * 668265263 + salt * 1442695040) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // 大陆扩容后各国经济规模约为旧版 2.4 倍：金币开销同步缩放，保持收支节奏
  const GOLD = 2.4;
  function gold(x) { return Math.round(x * GOLD); }
  // V22：多格省份 —— 每省由约 14 个六角格聚合而成；发展度按省聚合后提供批量开发
  const PROV_TARGET = 14;
  // V25：陆军编制 —— 每个军最多 30 团；开局按编制拆分为多个军并分驻边境 / 海岸 / 首都
  const ARMY_MAX_REG = 30;
  // V27：军团姿态有真正的取舍 —— 进攻强化攻势却削弱守势并加重战损，防御/驻防牺牲进攻换取生存
  const ARMY_STANCE_DEFS = {
    balanced: { name: '均衡', icon: '⚖', atk: 0, def: 0, loss: 1.00, move: 0, desc: '均衡：无加成也无惩罚，适合常态驻防与应变。' },
    offensive: { name: '进攻', icon: '⚔', atk: 0.22, def: -0.18, loss: 1.18, move: 0.14, desc: '进攻：进攻会战 +22%，但防御会战 -18%、承受战损 +18%，行军速度 +14%；适合主动出击，被袭击时极为脆弱。' },
    defensive: { name: '防御', icon: '🛡', atk: -0.15, def: 0.20, loss: 0.92, move: -0.06, desc: '防御：防御会战 +20%、承受战损 -8%，但进攻会战 -15%，行军速度 -6%；适合扼守要地与据城待援。' },
    garrison: { name: '驻防', icon: '⛨', atk: -0.28, def: 0.12, loss: 0.82, move: -0.12, desc: '驻防：防御会战 +12%、承受战损 -18%，但进攻会战 -28%，行军速度 -12%；适合守土与守港。' }
  };
  const SPECIAL_NAME = '山地猎兵';
  const DEV_STEP = 5;
  const DEV_CAP = 220;
  const BUILD_BASE = { fort: 150, university: 180, court: 150, church: 120, market: 100, barracks: 100, port: 220 };
  function buildCost(type) { return gold(BUILD_BASE[type] || 100); }
  function stabCost(n) { return gold(120 + (n.stability + 3) * 40); }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function neighborsOf(c, r) {
    const dirs = (r & 1) ? DIRS_ODD : DIRS_EVEN;
    const out = [];
    for (const d of dirs) {
      const nc = c + d[0], nr = r + d[1];
      if (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS) out.push([nc, nr]);
    }
    return out;
  }
  const NB6 = new Int32Array(COLS * ROWS * 6);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const dirs = (r & 1) ? DIRS_ODD : DIRS_EVEN, base = (r * COLS + c) * 6;
    for (let k = 0; k < 6; k++) {
      const nc = c + dirs[k][0], nr = r + dirs[k][1];
      NB6[base + k] = (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS) ? nr * COLS + nc : -1;
    }
  }
  function cube(c, r) {
    const x = c - (r - (r & 1)) / 2;
    const z = r;
    return { x, y: -x - z, z };
  }
  function hexDist(c1, r1, c2, r2) {
    const x1 = c1 - ((r1 - (r1 & 1)) >> 1), x2 = c2 - ((r2 - (r2 & 1)) >> 1);
    const dx = x1 - x2, dz = r1 - r2, dy = (x2 + r2) - (x1 + r1);
    return Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
  }
  function centerOf(c, r) {
    return { x: MARGIN + Math.sqrt(3) * HEX * (c + 0.5 * (r & 1)) + Math.sqrt(3) * HEX / 2,
             y: MARGIN + 1.5 * HEX * r + HEX };
  }

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  function polyDist(px, py, pts) {
    let d = 1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      d = Math.min(d, segDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
    }
    return d;
  }

  /* ---------- 地图生成 ---------- */
  const ELLIPSES = [
    [0.5, 0.5, 0.327, 0.373],
    [0.31, 0.185, 0.138, 0.143],
    [0.705, 0.215, 0.115, 0.133],
    [0.125, 0.5, 0.083, 0.189],
    [0.6, 0.795, 0.207, 0.161],
    [0.855, 0.6, 0.101, 0.152],
    [0.285, 0.785, 0.106, 0.124],
    [0.455, 0.245, 0.106, 0.083],
    // 南岬、东角、北角与西南半岛：让大陆轮廓不再是圆滚滚的一团
    [0.475, 0.925, 0.072, 0.085],
    [0.955, 0.47, 0.052, 0.135],
    [0.565, 0.045, 0.075, 0.07],
    [0.09, 0.675, 0.06, 0.09],
    [0.36, 0.93, 0.055, 0.06]
  ];
  const CUTS = [
    [0.285, 0.405, 0.072, 0.092],
    [0.805, 0.35, 0.05, 0.085],
    // 内海与大湖：把大陆切出真正的海湾、内海与湖岸线
    [0.598, 0.545, 0.036, 0.048],
    [0.335, 0.325, 0.032, 0.028],
    [0.845, 0.745, 0.045, 0.05]
  ];
  const RIDGES = [
    { pts: [[0.685, 0.05], [0.755, 0.235], [0.84, 0.40], [0.885, 0.575]], core: 0.026, edge: 0.062 },
    { pts: [[0.275, 0.63], [0.345, 0.70], [0.405, 0.79]], core: 0.0, edge: 0.05 }
  ];

  /* ---------- V19：海域与舰队 ---------- */
  const SEA_ZONE_DEFS = [
    { id: 'north', name: '北境冰海', nx: 0.50, ny: 0.03, icon: '❄' },
    { id: 'northwest', name: '西北群岛海', nx: 0.10, ny: 0.27, icon: '⚓' },
    { id: 'northeast', name: '东北鲸湾', nx: 0.87, ny: 0.10, icon: '⚓' },
    { id: 'west', name: '西风怒海', nx: 0.03, ny: 0.52, icon: '≋' },
    { id: 'east', name: '东境远洋', nx: 0.97, ny: 0.48, icon: '≋' },
    { id: 'gulf', name: '北湾海峡', nx: 0.285, ny: 0.405, icon: '≈' },
    { id: 'inner', name: '中央内海', nx: 0.598, ny: 0.545, icon: '≈' },
    { id: 'southwest', name: '西南珊瑚海', nx: 0.20, ny: 0.90, icon: '☀' },
    { id: 'south', name: '南境碧海', nx: 0.54, ny: 0.97, icon: '≋' },
    { id: 'southeast', name: '东南季风海', nx: 0.87, ny: 0.89, icon: '☀' }
  ];
  const SEA_ZONE_BY_ID = {};
  for (const z of SEA_ZONE_DEFS) SEA_ZONE_BY_ID[z.id] = z;
  const SEA_ASPECT = WORLD_W / WORLD_H;
  function seaZoneIndex(c, r) {
    const nx = (c + 0.5 * (r & 1)) / (COLS - 1), ny = r / (ROWS - 1);
    let best = 0, bd = 1e18;
    for (let i = 0; i < SEA_ZONE_DEFS.length; i++) {
      const z = SEA_ZONE_DEFS[i];
      const dx = (nx - z.nx) * SEA_ASPECT, dy = ny - z.ny;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function seaZoneIdOf(c, r) { return SEA_ZONE_DEFS[seaZoneIndex(c, r)].id; }

  // V21：五种舰船，各自有炮击/接舷/船体/士气打击与定位；海战按回合结算
  const SHIP_TYPES = {
    galley: { id: 'galley', name: '桨帆船', short: '桨帆', glyph: '⛵', cost: 150, upkeep: 1.8, power: 1.0, tech: 1, fire: 0.8, board: 1.45, hull: 4, moraleDmg: 1.0, role: '内海利刃', desc: '廉价灵活的近海主力；在内海与狭窄海峡作战时接舷与炮击 ×1.5。' },
    cog: { id: 'cog', name: '柯克帆船', short: '柯克', glyph: '⛴', cost: 220, upkeep: 2.8, power: 1.25, tech: 1, fire: 1.05, board: 1.1, hull: 5, moraleDmg: 1.1, role: '多面水手', desc: '兼顾运载与战斗的圆腹帆船，数值均衡，海战的中坚。' },
    caravel: { id: 'caravel', name: '卡拉维尔帆船', short: '快帆', glyph: '🛶', cost: 260, upkeep: 3.2, power: 1.65, tech: 6, fire: 1.55, board: 0.75, hull: 6, moraleDmg: 1.25, role: '轻型快帆', evade: 0.08, desc: '轻型远洋快帆，炮击灵活，受击时有 8% 概率规避。需要军事科技 6 级。' },
    carrack: { id: 'carrack', name: '卡拉克帆船', short: '卡拉克', glyph: '🚢', cost: 360, upkeep: 4.4, power: 2.25, tech: 4, fire: 2.4, board: 1.05, hull: 11, moraleDmg: 1.6, role: '重型战舰', desc: '高大的远洋战舰，炮击凶猛、船体坚固。需要军事科技 4 级。' },
    galleon: { id: 'galleon', name: '盖伦帆船', short: '盖伦', glyph: '🛳', cost: 520, upkeep: 6.4, power: 3.2, tech: 10, fire: 3.4, board: 1.15, hull: 15, moraleDmg: 2.0, role: '远洋堡垒', desc: '风帆时代的海上堡垒，火力与船体首屈一指。需要军事科技 10 级。' }
  };
  const SHIP_ORDER = ['galley', 'cog', 'caravel', 'carrack', 'galleon'];
  const INLAND_ZONES = { gulf: true, inner: true };
  function emptyShips() { const o = {}; for (const t of SHIP_ORDER) o[t] = 0; return o; }
  function shipCost(type, mod) { return gold(Math.max(5, Math.round((SHIP_TYPES[type] || SHIP_TYPES.galley).cost * (1 + (mod || 0))))); }
  function fleetShips(f) { if (!f || !f.ships) return 0; let n = 0; for (const t of SHIP_ORDER) n += f.ships[t] || 0; return n; }

  function terrainAt(nx, ny, rng) {
    const h = rng();
    let mtn = 1e9, hill = 1e9;
    for (const rg of RIDGES) {
      const d = polyDist(nx, ny, rg.pts);
      if (rg.core > 0) mtn = Math.min(mtn, d);
      hill = Math.min(hill, d);
    }
    if (ny > 0.745 && nx > 0.40) {
      if (h < 0.52) return 'desert';
      if (h < 0.80) return 'hills';
      return 'desert';
    }
    if (mtn < 0.026) return 'mountains';
    if (ny < 0.205) return h < 0.58 ? 'tundra' : 'forest';
    if (ny < 0.30) return h < 0.28 ? 'tundra' : (h < 0.72 ? 'forest' : 'hills');
    if (mtn < 0.058) return 'hills';
    if (hill < 0.045 && h < 0.6) return 'hills';
    if (h > 0.70) return 'forest';
    if (h > 0.62 && ny > 0.55) return 'marsh';
    if (ny > 0.38 && ny < 0.66 && nx > 0.34 && nx < 0.64 && h > 0.30) return 'farmland';
    return 'plains';
  }

  function generateMap(seed) {
    const rng = mulberry32(seed);
    const islandDefs = D.NATIONS.filter(def => def.island);
    // V20：陆上单省城邦（圣座 / 银桥自由市）不参与配额扩张，稍后从大陆腹地切出单省
    const activeDefs = D.NATIONS.filter(def => !def.enclave);
    const enclaveDefs = D.NATIONS.filter(def => def.enclave);
    // 纯岛国：专属孤岛，不参与大陆椭圆，不与大陆相连
    const islandSalt = (seed % 991) + 17, mainSalt = seed % 997;
    const islandAt = (nx, ny, ij) => {
      for (let ii = 0; ii < islandDefs.length; ii++) {
        const e = islandDefs[ii].island;
        const dx = (nx - e.cx) / (e.rx * ij), dy = (ny - e.cy) / (e.ry * ij);
        if (dx * dx + dy * dy <= 1) return ii;
      }
      return -1;
    };
    const cells = [];
    for (let r = 0; r < ROWS; r++) {
      const ny = r / (ROWS - 1), odd = r & 1;
      for (let c = 0; c < COLS; c++) {
        const nx = (c + 0.5 * odd) / (COLS - 1);
        let inside = false;
        const jitter = 0.87 + hash2(c, r, mainSalt) * 0.26;
        for (let ei = 0; ei < ELLIPSES.length; ei++) {
          const e = ELLIPSES[ei];
          const dx = (nx - e[0]) / (e[2] * jitter), dy = (ny - e[1]) / (e[3] * jitter);
          if (dx * dx + dy * dy <= 1) { inside = true; break; }
        }
        if (inside) {
          for (let ci2 = 0; ci2 < CUTS.length; ci2++) {
            const e = CUTS[ci2];
            const dx = (nx - e[0]) / e[2], dy = (ny - e[1]) / e[3];
            if (dx * dx + dy * dy <= 1) { inside = false; break; }
          }
        }
        let island = -1;
        if (!inside) {
          const ij = 0.88 + hash2(c, r, islandSalt) * 0.22;
          island = islandAt(nx, ny, ij);
          if (island >= 0) inside = true;
        }
        cells.push({ idx: r * COLS + c, c, r, land: inside, terrain: inside ? 'plains' : 'sea', pid: -1, island: inside ? island : -1 });
      }
    }
    // V25：两处两格宽的入海通道 —— 在诺瓦尔德旁的大湖与维拉的小湖各凿开一条 2 格宽水道，使湖水与外海真正连通
    const channels = (() => {
      const idxOf = (c, r) => r * COLS + c;
      // 1) 找出全部海域连通块，标记哪些连通块通达地图边缘（外海）
      const wComp = new Int32Array(cells.length).fill(-1);
      const comps = [];
      for (const cell of cells) {
        if (cell.land || wComp[cell.idx] >= 0) continue;
        const id = comps.length; let touchEdge = false;
        const list = []; const st = [cell.idx]; wComp[cell.idx] = id;
        while (st.length) {
          const ci = st.pop(); const cc = cells[ci]; list.push(ci);
          if (cc.c <= 1 || cc.c >= COLS - 2 || cc.r <= 1 || cc.r >= ROWS - 2) touchEdge = true;
          for (let k = 0; k < 6; k++) {
            const ni = NB6[ci * 6 + k];
            if (ni < 0 || cells[ni].land || wComp[ni] >= 0) continue;
            wComp[ni] = id; st.push(ni);
          }
        }
        comps.push({ list, touchEdge });
      }
      const carve = (tx, ty, label) => {
        // 2) 找到目标坐标附近的水域连通块
        let near = -1, nd = 1e18;
        for (const cc of cells) {
          if (cc.land) continue;
          const d = Math.hypot(cc.c / (COLS - 1) - tx, cc.r / (ROWS - 1) - ty);
          if (d < nd) { nd = d; near = cc.idx; }
        }
        if (near < 0) return null;
        const srcComp = wComp[near];
        if (comps[srcComp].touchEdge) return { id: label, alreadyOpen: true, width: 0 };
        // 3) 从湖岸向大陆做最短 BFS，直到钻出到外海旁
        const prev = new Int32Array(cells.length).fill(-2);
        const q = [];
        for (const ci of comps[srcComp].list) { prev[ci] = -1; q.push(ci); }
        let hit = -1, head = 0, targetSea = -1;
        while (head < q.length && hit < 0) {
          const ci = q[head++];
          for (let k = 0; k < 6; k++) {
            const ni = NB6[ci * 6 + k];
            if (ni < 0 || prev[ni] !== -2) continue;
            const nb = cells[ni];
            if (!nb.land) {
              // 只允许钻入外海，避免两湖之间互相打洞
              if (wComp[ni] !== srcComp && comps[wComp[ni]] && comps[wComp[ni]].touchEdge) { hit = ni; targetSea = ni; prev[ni] = ci; break; }
              continue;
            }
            prev[ni] = ci; q.push(ni);
          }
        }
        if (hit < 0) return null;
        // 4) 回溯陆上开凿路径（不含两端水域）
        const path = [];
        let cur = prev[hit];
        while (cur >= 0 && prev[cur] >= 0) { path.push(cur); cur = prev[cur]; }
        path.reverse();
        if (!path.length) return null;
        // 5) 向一侧加宽一格 → 两格宽的口子
        const carveSet = new Set(path);
        const extra = [];
        for (let i = 0; i < path.length; i++) {
          const ci = path[i], cc = cells[ci];
          const p0 = i > 0 ? cells[path[i - 1]] : null;
          const a = centerOf(cc.c, cc.r), b = p0 ? centerOf(p0.c, p0.r) : centerOf(cc.c, cc.r + 1);
          const dx = a.x - b.x, dy = a.y - b.y, len = Math.hypot(dx, dy) || 1;
          const perpX = -dy / len, perpY = dx / len;
          let best = -1, bs = -1e9;
          for (let k = 0; k < 6; k++) {
            const ni = NB6[ci * 6 + k];
            if (ni < 0 || carveSet.has(ni) || extra.includes(ni)) continue;
            const nb = cells[ni];
            if (!nb.land || wComp[ni] >= 0) continue;
            if (!comps[wComp[ni]] && false) continue;
            // 湖岸旁的水格不属于连通块外的陆地；仅取陆地
            const nc = centerOf(nb.c, nb.r);
            const proj = ((nc.x - a.x) * perpX + (nc.y - a.y) * perpY);
            if (proj > bs) { bs = proj; best = ni; }
          }
          if (best >= 0) extra.push(best);
        }
        const all = path.concat(extra);
        for (const ci of all) { const cc = cells[ci]; cc.land = false; cc.terrain = 'sea'; cc.island = -1; cc.pid = -1; cc.channel = label; }
        return { id: label, path: path.slice(), extra: extra.slice(), cells: all.slice(), width: 2, dest: targetSea };
      };
      const out = [];
      const c1 = carve(0.289, 0.397, 'norvald'); // 诺瓦尔德旁大湖（北湾）→ 外海
      const c2 = carve(0.555, 0.167, 'vela');    // 维拉城内小湖 → 北方海
      if (c1) out.push(c1);
      if (c2) out.push(c2);
      return out;
    })();
    // 连通性：移除过小的孤岛
    const seen = new Uint8Array(cells.length);
    for (const cell of cells) {
      if (!cell.land || seen[cell.idx]) continue;
      const comp = [];
      const stack = [cell.idx];
      seen[cell.idx] = 1;
      while (stack.length) {
        const curIdx = stack.pop(), b = curIdx * 6;
        comp.push(curIdx);
        for (let k = 0; k < 6; k++) {
          const ni = NB6[b + k];
          if (ni < 0) continue;
          const n = cells[ni];
          if (n.land && !seen[ni]) { seen[ni] = 1; stack.push(ni); }
        }
      }
      // V19：剔除大陆海岸外的细碎孤岛（<60 格）；两座纯岛国所在的独立岛块完整保留
      if (comp.length < 60) for (const ci of comp) { const x = cells[ci]; x.land = false; x.terrain = 'sea'; x.island = -1; }
    }
    // 连通块标记：新国家种子只落在足够大的陆块上，避免被放逐到孤岛
    const compOf = new Int32Array(cells.length).fill(-1);
    const compSizes = [];
    for (const cell of cells) {
      if (!cell.land || compOf[cell.idx] >= 0) continue;
      const cid = compSizes.length;
      let size = 0;
      const st = [cell.idx];
      compOf[cell.idx] = cid;
      while (st.length) {
        const curIdx = st.pop(); size++;
        const b = curIdx * 6;
        for (let k = 0; k < 6; k++) {
          const ni = NB6[b + k];
          if (ni < 0 || compOf[ni] >= 0) continue;
          if (cells[ni].land) { compOf[ni] = cid; st.push(ni); }
        }
      }
      compSizes.push(size);
    }
    const bigComp = cell => compOf[cell.idx] >= 0 && compSizes[compOf[cell.idx]] >= 60;
    // 地形
    for (const cell of cells) {
      if (!cell.land) continue;
      const nx = (cell.c + 0.5 * (cell.r & 1)) / (COLS - 1);
      const ny = cell.r / (ROWS - 1);
      cell.terrain = terrainAt(nx, ny, () => hash2(cell.c, cell.r, Math.floor(rng() * 1e9)));
      // 岛国地貌：以平原、沃野与丘陵为主，适合密集的港口城镇
      if (cell.island >= 0) {
        const hi = hash2(cell.c, cell.r, 4041);
        cell.terrain = hi < 0.40 ? 'plains' : hi < 0.62 ? 'farmland' : hi < 0.84 ? 'hills' : 'forest';
      }
    }
    // 国家种子
    const land = cells.filter(c => c.land);
    const usedSeeds = new Set();
    const seeds = {};
    // V18：旧国家按手绘坐标落子；新国家先用最远点采样在全大陆均匀布点，再就近匹配到各自文化圈
    // V24 性能：用 TypedArray 预计算归一化坐标、大块陆地掩码与候选列表，避免 40 次全图扫描里的 Set/对象查找
    const landN = land.map(cell => [cell.c / (COLS - 1), cell.r / (ROWS - 1)]);
    const landLen = land.length;
    const landX = new Float64Array(landLen), landY = new Float64Array(landLen);
    const usedMark = new Uint8Array(cells.length);
    const bigFlag = new Uint8Array(cells.length);
    const mainlandPos = [], islandPos = [[], []];
    for (let i = 0; i < landLen; i++) {
      const cc = land[i];
      landX[i] = landN[i][0]; landY[i] = landN[i][1];
      const ok = compOf[cc.idx] >= 0 && compSizes[compOf[cc.idx]] >= 60;
      bigFlag[cc.idx] = ok ? 1 : 0;
      if (cc.island < 0) { if (ok) mainlandPos.push(i); }
      else if (ok && islandPos[cc.island]) islandPos[cc.island].push(i);
    }
    const minD = new Float32Array(landLen).fill(1e9);
    const addPoint = cell => {
      usedSeeds.add(cell.idx); usedMark[cell.idx] = 1;
      const nx = cell.c / (COLS - 1), ny = cell.r / (ROWS - 1);
      for (let i = 0; i < landLen; i++) {
        if (usedMark[land[i].idx]) { minD[i] = -1; continue; }
        const dx = landX[i] - nx, dy = landY[i] - ny;
        const d = dx * dx + dy * dy;
        if (d < minD[i]) minD[i] = d;
      }
    };
    for (const def of D.NATIONS) {
      if (!Array.isArray(def.seed) || def.enclave) continue;
      let best = null, bd = 1e9;
      const sx = def.seed[0], sy = def.seed[1];
      for (let mi = 0; mi < mainlandPos.length; mi++) {
        const i = mainlandPos[mi], cell = land[i];
        if (usedMark[cell.idx]) continue;
        const dx = landX[i] - sx, dy = landY[i] - sy;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = cell; }
      }
      seeds[def.id] = best;
      addPoint(best);
    }
    // 纯岛国：只在各自孤岛的中心附近落子，绝不与大陆共享土地
    for (const def of islandDefs) {
      const ii = islandDefs.indexOf(def);
      const ic = def.island;
      let best = null, bd = 1e9;
      const list = islandPos[ii] || [];
      for (let li = 0; li < list.length; li++) {
        const i = list[li], cell = land[i];
        if (usedMark[cell.idx]) continue;
        const dx = landX[i] - ic.cx, dy = landY[i] - ic.cy;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = cell; }
      }
      if (best) { seeds[def.id] = best; addPoint(best); }
    }
    const autoDefs = D.NATIONS.filter(def => !Array.isArray(def.seed) && !def.island && !def.enclave);
    const autoCells = [];
    for (let k = 0; k < autoDefs.length; k++) {
      let best = null, bd = -1;
      for (let mi = 0; mi < mainlandPos.length; mi++) {
        const i = mainlandPos[mi], cell = land[i];
        if (usedMark[cell.idx]) continue;
        if (minD[i] > bd) { bd = minD[i]; best = cell; }
      }
      autoCells.push(best);
      addPoint(best);
    }
    const pairs = [];
    autoDefs.forEach((def, di) => {
      const z = def.zone || [0.5, 0.5];
      autoCells.forEach((cell, ci) => {
        const dx = (cell.c / (COLS - 1) - z[0]) / (z[2] || 0.3);
        const dy = (cell.r / (ROWS - 1) - z[1]) / (z[3] || 0.3);
        pairs.push([dx * dx + dy * dy + (di * 1e-4), di, ci]);
      });
    });
    pairs.sort((a, b) => a[0] - b[0]);
    const defUsed = new Uint8Array(autoDefs.length), cellUsed = new Uint8Array(autoCells.length);
    let assigned = 0;
    for (const [, di, ci] of pairs) {
      if (defUsed[di] || cellUsed[ci]) continue;
      defUsed[di] = 1; cellUsed[ci] = 1;
      seeds[autoDefs[di].id] = autoCells[ci];
      if (++assigned === autoDefs.length) break;
    }
    // V18：配额等比例扩张 —— 种子均匀分布后按国力配额同步生长，前线用六角距离加噪声选点
    const ownerOf = new Map();
    const cellsOf = {}, frontier = {}, fSeen = {}, acc = {}, stalled = {};
    // V24 性能：预计算地块几何/地形标志与生长噪声，避免生长循环里反复建对象与调用哈希
    const cellC = new Int16Array(cells.length), cellR = new Int16Array(cells.length);
    const landFlag = new Uint8Array(cells.length), islandFlag = new Int8Array(cells.length).fill(-1);
    const ownedArr = new Uint8Array(cells.length);
    for (const cc of cells) { cellC[cc.idx] = cc.c; cellR[cc.idx] = cc.r; landFlag[cc.idx] = cc.land ? 1 : 0; islandFlag[cc.idx] = cc.island; }
    const noise77 = new Float64Array(cells.length);
    for (const cc of land) noise77[cc.idx] = hash2(cc.c, cc.r, 77);
    // V20：纯岛国按整岛面积配额，大陆国家按国力权重分配大陆全部土地（穷国/极小国固定小配额）
    const islandCells = {};
    for (const cell of land) if (cell.island >= 0) islandCells[cell.island] = (islandCells[cell.island] || 0) + 1;
    const mainDefs = activeDefs.filter(d => !d.island);
    const mainLand = land.length - islandDefs.reduce((s, d) => s + (islandCells[islandDefs.indexOf(d)] || 0), 0);
    const tmpW = mainDefs.reduce((s, n) => s + n.weight, 0);
    const quota = {};
    for (const def of activeDefs) {
      cellsOf[def.id] = []; frontier[def.id] = []; fSeen[def.id] = new Uint8Array(cells.length); acc[def.id] = 0; stalled[def.id] = false;
      if (def.island) { quota[def.id] = islandCells[islandDefs.indexOf(def)] || 0; continue; }
      quota[def.id] = Math.max(24, Math.round(def.weight / tmpW * mainLand));
    }
    const tinyIds = new Set(mainDefs.filter(d => quota[d.id] <= 50).map(d => d.id));
    const bigDefs = mainDefs.filter(d => !tinyIds.has(d.id));
    const bigW = bigDefs.reduce((s, n) => s + n.weight, 0);
    const bigPool = mainLand - mainDefs.filter(d => tinyIds.has(d.id)).reduce((s, d) => s + quota[d.id], 0);
    let bigSum = 0;
    for (const def of bigDefs) { quota[def.id] = Math.max(24, Math.round(def.weight / bigW * bigPool)); bigSum += quota[def.id]; }
    if (bigDefs.length) quota[bigDefs[0].id] += bigPool - bigSum;
    for (const def of activeDefs) {
      const sc = seeds[def.id];
      if (!sc) throw new Error('种子缺失：' + def.id);
      ownerOf.set(sc.idx, def.id); ownedArr[sc.idx] = 1; cellsOf[def.id].push(sc.idx);
    }
    const pushFrontier = (id, cellIdx) => {
      const arr = frontier[id], seen = fSeen[id], base = cellIdx * 6;
      for (let k = 0; k < 6; k++) {
        const ni = NB6[base + k];
        if (ni < 0 || !landFlag[ni] || ownedArr[ni] || seen[ni]) continue;
        seen[ni] = 1; arr.push(ni);
      }
    };
    for (const def of activeDefs) pushFrontier(def.id, seeds[def.id].idx);
    const RATE = 44 / mainLand;
    for (let round = 0; round < 1800; round++) {
      let progressed = false;
      for (let di = 0; di < activeDefs.length; di++) {
        const def = activeDefs[(di + round * 7) % activeDefs.length];
        const id = def.id;
        if (stalled[id] || cellsOf[id].length >= quota[id]) continue;
        acc[id] += quota[id] * RATE;
        let steps = Math.floor(acc[id]);
        if (steps <= 0) continue;
        acc[id] -= steps;
        const sc = seeds[id], scx = sc.c, scy = sc.r, arr = frontier[id];
        while (steps-- > 0 && cellsOf[id].length < quota[id]) {
          let best = -1, bd = 1e9, write = 0;
          for (let ai = 0; ai < arr.length; ai++) {
            const idx = arr[ai];
            if (ownedArr[idx]) continue;
            arr[write++] = idx;
            const d = hexDist(cellC[idx], cellR[idx], scx, scy) + noise77[idx] * 0.55;
            if (d < bd) { bd = d; best = idx; }
          }
          arr.length = write;
          if (best < 0) { stalled[id] = true; break; }
          ownerOf.set(best, id); ownedArr[best] = 1; cellsOf[id].push(best);
          pushFrontier(id, best);
          progressed = true;
        }
      }
      if (round > 30 && !progressed) break;
    }
    // 剩余无主土地：优先补给缺口大且相邻的国家
    let left = land.filter(c => !ownerOf.has(c.idx));
    let g2 = 0;
    while (left.length && g2++ < 80) {
      let changed = false;
      for (const cell of left.slice()) {
        if (ownerOf.has(cell.idx)) continue;
        const cand = new Map();
        for (const [nc, nr] of neighborsOf(cell.c, cell.r)) {
          const n = cells[nr * COLS + nc];
          if (ownerOf.has(n.idx)) { const oid = ownerOf.get(n.idx); cand.set(oid, (cand.get(oid) || 0) + 1); }
        }
        if (!cand.size) continue;
        let bestId = null, bs = -1e9;
        for (const [oid, adjCount] of cand) {
          if (quota[oid] <= 50) continue; // V20：极小国家严格按配额生长，不吞并剩余土地
          const deficit = quota[oid] - cellsOf[oid].length;
          const score = Math.max(-40, deficit) * 8 + adjCount * 3;
          if (score > bs) { bs = score; bestId = oid; }
        }
        if (!bestId) continue;
        ownerOf.set(cell.idx, bestId); cellsOf[bestId].push(cell.idx); changed = true;
      }
      if (!changed) break;
      left = left.filter(c => !ownerOf.has(c.idx));
    }
    for (const cell of left) {
      let best = null, bd = 1e9;
      for (const def of activeDefs) {
        if (def.island || quota[def.id] <= 50) continue;
        const sc = seeds[def.id];
        const d = Math.hypot((cell.c - sc.c) / (COLS - 1), (cell.r - sc.r) / (ROWS - 1)) / Math.sqrt(def.weight);
        if (d < bd) { bd = d; best = def.id; }
      }
      ownerOf.set(cell.idx, best); cellsOf[best].push(cell.idx);
    }
    // V20：连通性修复（剩余土地兜底可能导致飞地）+ 填充率扩散均衡（在保持连通的前提下逐格转让边界省，直到大国填充率一致）
    const connMark = new Uint32Array(COLS * ROWS); let connStamp = 0;
    const dropCell = (owner, idx) => {
      const list = cellsOf[owner], pos = list.indexOf(idx);
      if (pos >= 0) list.splice(pos, 1);
    };
    const fixConnectivity = id => {
      const list = cellsOf[id], set = new Set(list), sc = seeds[id].idx;
      if (!set.has(sc)) return;
      const seen = new Set([sc]), stack = [sc];
      while (stack.length) {
        const cur = stack.pop(), b = cur * 6;
        for (let k = 0; k < 6; k++) {
          const ni = NB6[b + k];
          if (ni < 0) continue;
          const nb = cells[ni];
          if (nb.land && set.has(ni) && !seen.has(ni)) { seen.add(ni); stack.push(ni); }
        }
      }
      if (seen.size === list.length) return;
      for (const idx of list.filter(i => !seen.has(i))) {
        const cc = cells[idx];
        let best = null, bestR = 1e9;
        const b = idx * 6;
        for (let k = 0; k < 6; k++) {
          const ni = NB6[b + k];
          if (ni < 0) continue;
          const nb = cells[ni];
          if (!nb.land) continue;
          const o = ownerOf.get(ni);
          if (!o || o === id) continue;
          const r = cellsOf[o].length / Math.max(1, quota[o]);
          if (r < bestR) { bestR = r; best = o; }
        }
        if (!best) {
          const sc2 = seeds[id];
          let bd = 1e9;
          for (const def of activeDefs) {
            if (def.id === id) continue;
            const s2 = seeds[def.id];
            const d = hexDist(cc.c, cc.r, s2.c, s2.r);
            if (d < bd) { bd = d; best = def.id; }
          }
        }
        ownerOf.set(idx, best); dropCell(id, idx); cellsOf[best].push(idx);
      }
    };
    for (let pass = 0; pass < 4; pass++) for (const def of activeDefs) fixConnectivity(def.id);

    // V22 紧凑版配额均衡：从最缺编的国家开始，沿边界一格一格向邻国「满编率更高」的方向吸收最近格子，
    // 始终保持双方连通，边界平滑外推，绝不产生长条触手或飞地
    // V24 性能：改用 TypedArray 索引、候选去重戳与 O(1) 移除，消除几十万次 Map 查找与数组挪移
    {
      const nDefs = activeDefs.length;
      const idToIdx = new Map();
      for (let i = 0; i < nDefs; i++) idToIdx.set(activeDefs[i].id, i);
      const ownerArr = new Int16Array(cells.length).fill(-1);
      const landFlag = new Uint8Array(cells.length);
      const islandFlag = new Int8Array(cells.length).fill(-1);
      const cellX = new Int16Array(cells.length), cellY = new Int16Array(cells.length);
      for (const c of cells) { landFlag[c.idx] = c.land ? 1 : 0; islandFlag[c.idx] = c.island; cellX[c.idx] = c.c; cellY[c.idx] = c.r; }
      for (const [idx, id] of ownerOf) { const oi = idToIdx.get(id); if (oi != null) ownerArr[idx] = oi; }
      const quotaArr = new Float64Array(nDefs), countArr = new Int32Array(nDefs);
      const seedIdxArr = new Int32Array(nDefs), seedXArr = new Int32Array(nDefs), seedYArr = new Int32Array(nDefs);
      const listsArr = new Array(nDefs);
      for (let i = 0; i < nDefs; i++) {
        const id = activeDefs[i].id;
        quotaArr[i] = quota[id] || 0;
        listsArr[i] = cellsOf[id];
        countArr[i] = cellsOf[id].length;
        seedIdxArr[i] = seeds[id].idx; seedXArr[i] = seeds[id].c; seedYArr[i] = seeds[id].r;
      }
      // 元素在当前所属国家列表中的位置；移除时首尾交换实现 O(1)（边界格评分含连续哈希项，排序结果与移除顺序无关）
      const posArr = new Int32Array(cells.length).fill(-1);
      for (let i = 0; i < nDefs; i++) { const l = listsArr[i]; for (let j = 0; j < l.length; j++) posArr[l[j]] = j; }
      const connectedAfterRemove = (donorIdx, cellIdx) => {
        if (countArr[donorIdx] <= 1) return false;
        const base0 = cellIdx * 6;
        let start = -1;
        for (let k = 0; k < 6; k++) {
          const ni = NB6[base0 + k];
          if (ni >= 0 && landFlag[ni] && ni !== cellIdx && ownerArr[ni] === donorIdx) { start = ni; break; }
        }
        if (start < 0) return false;
        const stamp = ++connStamp;
        const stack = [start];
        connMark[start] = stamp;
        let seen = 1;
        while (stack.length) {
          const cur = stack.pop(), b = cur * 6;
          for (let k = 0; k < 6; k++) {
            const ni = NB6[b + k];
            if (ni < 0 || ni === cellIdx || connMark[ni] === stamp || ownerArr[ni] !== donorIdx) continue;
            connMark[ni] = stamp; seen++; stack.push(ni);
          }
        }
        return seen === countArr[donorIdx] - 1;
      };
      const blocked = new Uint8Array(nDefs);
      const touchStamp = new Int32Array(cells.length);
      const touchCnt = new Int32Array(cells.length);
      const candScore = new Float64Array(cells.length);
      const hash811 = new Float64Array(cells.length).fill(-1);
      let scanStamp = 0;
      let balQuiet = 0;
      const candIdxs = [];
      for (let guard = 0; guard < 7000; guard++) {
        const under = [];
        for (let i = 0; i < nDefs; i++) {
          if (activeDefs[i].island || blocked[i]) continue;
          const r = countArr[i] / quotaArr[i];
          if (r < 0.955) under.push({ i, r });
        }
        if (!under.length) break;
        under.sort((a, b) => a.r - b.r);
        let acted = false;
        for (let ui = 0; ui < under.length; ui++) {
          const u = under[ui], recIdx = u.i, recId = activeDefs[recIdx].id;
          const recList = listsArr[recIdx];
          const rx = seedXArr[recIdx], ry = seedYArr[recIdx];
          const stamp = ++scanStamp;
          candIdxs.length = 0;
          for (let li = 0; li < recList.length; li++) {
            const idx = recList[li], base = idx * 6;
            for (let k = 0; k < 6; k++) {
              const ni = NB6[base + k];
              if (ni < 0 || !landFlag[ni] || islandFlag[ni] >= 0) continue;
              const o = ownerArr[ni];
              if (o < 0 || o === recIdx || quotaArr[o] <= 50) continue;
              if (countArr[o] / quotaArr[o] <= u.r + 0.008) continue;
              if (touchStamp[ni] === stamp) touchCnt[ni]++;
              else { touchStamp[ni] = stamp; touchCnt[ni] = 1; candIdxs.push(ni); }
            }
          }
          let moved = false;
          if (candIdxs.length) {
            for (let ci = 0; ci < candIdxs.length; ci++) {
              const ni = candIdxs[ci], donor = ownerArr[ni];
              let h = hash811[ni];
              if (h < 0) { h = hash2(cellX[ni], cellY[ni], 811); hash811[ni] = h; }
              candScore[ni] = (countArr[donor] / quotaArr[donor]) * 40 - hexDist(cellX[ni], cellY[ni], rx, ry) * 0.55 + touchCnt[ni] * 2.2 + h * 0.3;
            }
            candIdxs.sort((a, b) => candScore[b] - candScore[a]);
            for (let li = 0; li < candIdxs.length; li++) {
              const ni = candIdxs[li], donor = ownerArr[ni];
              if (ni === seedIdxArr[donor]) continue;
              if (!connectedAfterRemove(donor, ni)) continue;
              ownerOf.set(ni, recId); ownerArr[ni] = recIdx;
              const dList = listsArr[donor], pos = posArr[ni];
              if (pos >= 0) {
                const last = dList.length - 1;
                if (pos !== last) { const mv = dList[last]; dList[pos] = mv; posArr[mv] = pos; }
                dList.pop();
              }
              countArr[donor]--; countArr[recIdx]++;
              posArr[ni] = recList.length; recList.push(ni);
              moved = true; acted = true; break;
            }
          }
          if (moved) {
            if (++balQuiet >= 50) { blocked.fill(0); balQuiet = 0; }
            break;
          }
          blocked[recIdx] = 1;
        }
        if (!acted) break;
      }
      for (const i in cellsOf) cellsOf[i] = listsArr[idToIdx.get(i)] || cellsOf[i];
    }
    const sizes = {};
    activeDefs.forEach(d => { sizes[d.id] = cellsOf[d.id].length; });

    // V22：多格省份 —— 先为陆上城邦切出一块 5–7 格的连片内陆疆域（仍为 1 省，但由多格组成）
    {
      const ownerSize = {};
      for (const [, o] of ownerOf) ownerSize[o] = (ownerSize[o] || 0) + 1;
      const seedSet = new Set(activeDefs.map(d => seeds[d.id].idx));
      const carvedCenters = [];
      const connSeen = new Uint32Array(COLS * ROWS);
      let connStamp = 0;
      // V24：预计算每格临海情况，城邦选址不再对每个候选的邻居重复做 6×6 邻域扫描
      const seaNbsArr = new Uint8Array(cells.length), coastalArr = new Uint8Array(cells.length);
      for (const cc of land) {
        const b = cc.idx * 6; let sn = 0, co = 0;
        for (let k = 0; k < 6; k++) {
          const ni = NB6[b + k];
          if (ni < 0) continue;
          if (!cells[ni].land) { sn++; co = 1; }
        }
        seaNbsArr[cc.idx] = sn; coastalArr[cc.idx] = co;
      }
      for (const def of enclaveDefs) {
        const tx = def.enclave.nx, ty = def.enclave.ny;
        const cands = [];
        let ord = 0;
        for (const cell of land) {
          ord++;
          const idx = cell.idx;
          if (cell.island >= 0) continue;
          const oid = ownerOf.get(idx);
          if (!oid || !quota[oid] || seedSet.has(idx)) continue;
          if ((ownerSize[oid] || 0) < 300) continue;
          if (carvedCenters.length && carvedCenters.some(c => hexDist(cell.c, cell.r, c.c, c.r) < 7)) continue;
          if (seaNbsArr[idx] > 0) continue;
          const cluster = [cell]; const nbOwners = new Set();
          const base = idx * 6;
          for (let k = 0; k < 6; k++) {
            const ni = NB6[base + k];
            if (ni < 0) continue;
            const nb = cells[ni];
            if (!nb.land) continue;
            if (nb.island >= 0) continue;
            const no = ownerOf.get(ni);
            if (no === oid && !seedSet.has(ni)) {
              if (!coastalArr[ni]) cluster.push(nb);
            } else if (no && no !== oid) nbOwners.add(no);
          }
          if (cluster.length < 5 || !nbOwners.size) continue;
          const distPen = Math.hypot(cell.c / (COLS - 1) - tx, cell.r / (ROWS - 1) - ty);
          const score = -distPen * 100 + Math.min(3, nbOwners.size) * 0.35 + hash2(cell.c, cell.r, 5150) * 0.15;
          cands.push({ cell, oid, idxs: cluster.map(x => x.idx), score, ord });
        }
        // 先按评分从高到低验证移除后是否仍连通，命中即停（与原逻辑选出的最高分合法候选完全一致）
        cands.sort((a, b) => (b.score - a.score) || (a.ord - b.ord));
        let best = null;
        for (let ci = 0; ci < cands.length; ci++) {
          const cd = cands[ci];
          const rem = new Set(cd.idxs);
          let start = -1;
          for (let xi = 0; xi < cd.idxs.length && start < 0; xi++) {
            const b = cd.idxs[xi] * 6;
            for (let k = 0; k < 6; k++) {
              const ni = NB6[b + k];
              if (ni < 0) continue;
              const nb = cells[ni];
              if (nb.land && nb.island < 0 && ownerOf.get(ni) === cd.oid && !rem.has(ni)) { start = ni; break; }
            }
          }
          if (start < 0) continue;
          const stamp = ++connStamp;
          const stack = [start]; connSeen[start] = stamp; let cnt = 0;
          while (stack.length) {
            const cur = stack.pop(); cnt++;
            const b = cur * 6;
            for (let k = 0; k < 6; k++) {
              const ni = NB6[b + k];
              if (ni < 0 || connSeen[ni] === stamp || rem.has(ni)) continue;
              const nb = cells[ni];
              if (!nb.land || nb.island >= 0 || ownerOf.get(ni) !== cd.oid) continue;
              connSeen[ni] = stamp; stack.push(ni);
            }
          }
          if (cnt !== ownerSize[cd.oid] - cd.idxs.length) continue;
          best = cd; break;
        }
        if (!best) throw new Error('无法为城邦切出省份：' + def.id);
        for (const ci of best.idxs) ownerOf.set(ci, def.id);
        ownerSize[best.oid] -= best.idxs.length; ownerSize[def.id] = best.idxs.length;
        seeds[def.id] = best.cell;
        carvedCenters.push(best.cell);
      }
    }
    // 省份对象（V22）：按国家把成员格聚类为多格省份 —— 最远点播种 + 多源 BFS 生长
    // V24 性能：数值化国家/格子归属、共享 TypedArray 视野标记、展开邻接表，消除 Map 查找与逐格数组分配
    const provinces = [];
    const ownerCode = new Int16Array(cells.length).fill(-1);
    const codeId = [], idCode = new Map();
    for (const [idx, id] of ownerOf) {
      let code = idCode.get(id);
      if (code == null) { code = codeId.length; idCode.set(id, code); codeId.push(id); }
      ownerCode[idx] = code;
    }
    const ownerCellsMap = new Map();
    for (const cell of cells) {
      if (!cell.land) continue;
      const code = ownerCode[cell.idx];
      if (code < 0) continue;
      let arr = ownerCellsMap.get(code);
      if (!arr) { arr = []; ownerCellsMap.set(code, arr); }
      arr.push(cell);
    }
    const TERRAIN_PRIORITY = ['mountains', 'hills', 'forest', 'marsh', 'desert', 'tundra', 'farmland', 'plains'];
    const locStamp = new Uint32Array(cells.length), locVal = new Int32Array(cells.length);
    const posInList = new Int32Array(cells.length);
    let nationStamp = 0;
    for (const [code, list] of ownerCellsMap) {
      const oid = codeId[code];
      const n = list.length;
      const k = Math.max(1, Math.round(n / PROV_TARGET));
      const capCell = seeds[oid] && cells[seeds[oid].idx];
      const hasCap = !!(capCell && ownerCode[capCell.idx] === code);
      const cs = new Int16Array(n), rs = new Int16Array(n), baseHash = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        const q = list[i]; posInList[q.idx] = i;
        const c = q.c, r = q.r;
        cs[i] = c; rs[i] = r; baseHash[i] = (c * 374761393 + r * 668265263) | 0;
      }
      const seedIdxs = [];
      const isSeed = new Uint8Array(n);
      const minD = new Int32Array(n).fill(0x3fffffff);
      const addSeed = (cc, pos) => {
        seedIdxs.push(cc.idx); isSeed[pos] = 1;
        const scx = cc.c, scy = cc.r;
        for (let i = 0; i < n; i++) {
          const d = hexDist(cs[i], rs[i], scx, scy);
          if (d < minD[i]) minD[i] = d;
        }
      };
      const first = hasCap ? capCell : list[0];
      addSeed(first, posInList[first.idx]);
      for (let si = 1; si < k; si++) {
        let bestCell = null, bestVal = -1, bestPos = -1;
        const saltTerm = ((900 + si) * 1442695040) | 0;
        const md = minD, bh = baseHash, sd = isSeed, lst = list;
        for (let i = 0; i < n; i++) {
          if (sd[i]) continue;
          let h = (bh[i] + saltTerm) | 0;
          h = (h ^ (h >>> 13)) * 1274126177;
          const v = md[i] + (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 0.02;
          if (v > bestVal) { bestVal = v; bestCell = lst[i]; bestPos = i; }
        }
        if (!bestCell) break;
        addSeed(bestCell, bestPos);
      }
      const groups = seedIdxs.map(idx => [idx]);
      const stamp = ++nationStamp;
      seedIdxs.forEach((idx, gi) => { locStamp[idx] = stamp; locVal[idx] = gi; });
      const queue = seedIdxs.slice();
      for (let head = 0; head < queue.length; head++) {
        const idx = queue[head], gi = locVal[idx], b = idx * 6;
        for (let kk = 0; kk < 6; kk++) {
          const ni = NB6[b + kk];
          if (ni < 0 || ownerCode[ni] !== code || locStamp[ni] === stamp) continue;
          locStamp[ni] = stamp; locVal[ni] = gi; groups[gi].push(ni); queue.push(ni);
        }
      }
      for (let li = 0; li < n; li++) {
        const c0 = list[li], cidx = c0.idx;
        if (locStamp[cidx] === stamp) continue;
        const gi = groups.length; groups.push([cidx]); locStamp[cidx] = stamp; locVal[cidx] = gi;
        const q2 = [cidx];
        for (let h = 0; h < q2.length; h++) {
          const ci = q2[h], b = ci * 6;
          for (let kk = 0; kk < 6; kk++) {
            const ni = NB6[b + kk];
            if (ni < 0 || ownerCode[ni] !== code || locStamp[ni] === stamp) continue;
            locStamp[ni] = stamp; locVal[ni] = gi; groups[gi].push(ni); q2.push(ni);
          }
        }
      }
      // 平衡：过大的省（>28 格）二分拆分，过小的省（<5 格）并入相邻省，最多不超过 24 格
      const MAXG = 28, MING = 5;
      let finalGroups = [];
      const splitQueue = groups.slice();
      while (splitQueue.length) {
        const g = splitQueue.pop();
        if (g.length <= MAXG) { finalGroups.push(g); continue; }
        const gs = new Set(g);
        let a = g[0], fdist = -1;
        for (const ci of g) { const cc = cells[ci], ac = cells[a]; const d = hexDist(cc.c, cc.r, ac.c, ac.r); if (d > fdist) { fdist = d; a = ci; } }
        let b = a; fdist = -1;
        for (const ci of g) { const cc = cells[ci], ac = cells[a]; const d = hexDist(cc.c, cc.r, ac.c, ac.r); if (d > fdist) { fdist = d; b = ci; } }
        const part = new Map([[a, 0], [b, 1]]);
        const p0 = [a], p1 = [b], q = [a, b];
        for (let h = 0; h < q.length; h++) {
          const ci = q[h], gi = part.get(ci), b = ci * 6;
          for (let kk = 0; kk < 6; kk++) {
            const ni = NB6[b + kk];
            if (ni < 0 || !gs.has(ni) || part.has(ni)) continue;
            part.set(ni, gi); (gi ? p1 : p0).push(ni); q.push(ni);
          }
        }
        if (!p0.length || !p1.length || p0.length === g.length || p1.length === g.length) finalGroups.push(g);
        else { splitQueue.push(p0, p1); }
      }
      {
        const cellGroup = new Map();
        finalGroups.forEach((g, gi) => { for (const ci of g) cellGroup.set(ci, gi); });
        const alive = finalGroups.map(() => true);
        const order = finalGroups.map((g, gi) => gi).sort((x, y) => finalGroups[x].length - finalGroups[y].length);
        for (const gi of order) {
          if (!alive[gi]) continue;
          const g = finalGroups[gi];
          if (g.length >= MING) continue;
          const counts = new Map();
          for (const ci of g) {
            const b = ci * 6;
            for (let kk = 0; kk < 6; kk++) {
              const ni = NB6[b + kk];
              if (ni < 0) continue;
              const oj = cellGroup.get(ni);
              if (oj != null && oj !== gi && alive[oj] && ownerCode[ni] === code && finalGroups[oj].length + g.length <= 24) counts.set(oj, (counts.get(oj) || 0) + 1);
            }
          }
          if (!counts.size) continue;
          let best = -1, bestV = -1e9;
          for (const [oj, cnt] of counts) { const v = cnt * 100 - finalGroups[oj].length; if (v > bestV) { bestV = v; best = oj; } }
          if (best < 0) continue;
          for (const ci of g) { finalGroups[best].push(ci); cellGroup.set(ci, best); }
          g.length = 0; alive[gi] = false;
        }
        finalGroups = finalGroups.filter(g => g.length > 0);
      }
      for (const group of finalGroups) {
        group.sort((a, b) => a - b);
        let sx = 0, sy = 0;
        for (const ci of group) { const pt = centerOf(cells[ci].c, cells[ci].r); sx += pt.x; sy += pt.y; }
        const ax = sx / group.length, ay = sy / group.length;
        let rep = cells[group[0]], repD = 1e18;
        for (const ci of group) {
          const cc = cells[ci], pt = centerOf(cc.c, cc.r);
          const d = (pt.x - ax) * (pt.x - ax) + (pt.y - ay) * (pt.y - ay);
          if (d < repD) { repD = d; rep = cc; }
        }
        const tcount = {};
        let devSum = 0;
        for (const ci of group) {
          const cc = cells[ci];
          tcount[cc.terrain] = (tcount[cc.terrain] || 0) + 1;
          const h = hash2(cc.c, cc.r, 913);
          const dv = 2 + Math.floor(h * 3) + (cc.terrain === 'farmland' ? 1 : 0) - (cc.terrain === 'mountains' || cc.terrain === 'desert' ? 1 : 0);
          devSum += clamp(dv, 2, 6);
        }
        let terr = 'plains', bestC = -1;
        for (const t of TERRAIN_PRIORITY) { const v = tcount[t] || 0; if (v > bestC) { bestC = v; terr = t; } }
        const pid = provinces.length;
        const owner = ownerOf.get(group[0]);
        provinces.push({
          id: pid, c: rep.c, r: rep.r, cells: group, name: '', terrain: terr,
          owner, controller: owner,
          dev: clamp(Math.round(devSum * 0.95), 6, 170), fort: hash2(rep.c, rep.r, 551) > 0.88 ? 1 : 0, road: 0,
          focus: { tax: 0, prod: 0, mp: 0 },
          buildings: { market: 0, barracks: 0, church: 0, court: 0, university: 0, port: 0 }, queue: null,
          siege: null, battle: null, adj: [],
          religion: 'light', culture: 'ald', autonomy: 12, unrest: 0, unrestSeen: 0,
          tradeGood: 'grain', node: 'north', devastation: 0, converted: false, rebel: null
        });
        for (const ci of group) cells[ci].pid = pid;
      }
    }
    for (const id in seeds) {
      const sd = seeds[id];
      if (sd && cells[sd.idx] && cells[sd.idx].pid >= 0) sd.pid = cells[sd.idx].pid;
    }
    {
      const adjSets = provinces.map(() => new Set());
      for (const cell of cells) {
        if (!cell.land || cell.pid < 0) continue;
        for (const [nc, nr] of neighborsOf(cell.c, cell.r)) {
          const nb = cells[nr * COLS + nc];
          if (!nb.land || nb.pid < 0 || nb.pid === cell.pid) continue;
          adjSets[cell.pid].add(nb.pid);
          adjSets[nb.pid].add(cell.pid);
        }
      }
      for (const p of provinces) p.adj = Array.from(adjSets[p.id]).sort((a, b) => a - b);
    }
    // V19：海峡 —— 每座岛国与最近的大陆海岸之间有一条可通航的浅峡（陆军可涉渡、可据此宣战/通商）
    const straits = [];
    for (let ii = 0; ii < islandDefs.length; ii++) {
      const startCells = cells.filter(x => x.land && x.island === ii);
      if (!startCells.length) continue;
      const visited = new Int32Array(cells.length).fill(-1);
      const queue = [];
      for (const sc of startCells) { visited[sc.idx] = sc.pid; queue.push(sc.idx); }
      let head = 0, hit = null;
      while (head < queue.length && !hit) {
        const cur = cells[queue[head++]];
        const origin = visited[cur.idx];
        for (const [nc, nr] of neighborsOf(cur.c, cur.r)) {
          const nb = cells[nr * COLS + nc];
          if (visited[nb.idx] >= 0) continue;
          if (nb.land) {
            if (nb.island === ii) { visited[nb.idx] = origin; queue.push(nb.idx); }
            else if (nb.island < 0 && nb.pid >= 0) { hit = [origin, nb.pid]; break; }
          } else {
            visited[nb.idx] = origin; queue.push(nb.idx);
          }
        }
      }
      if (hit) {
        const [a, b] = hit;
        if (!provinces[a].adj.includes(b)) provinces[a].adj.push(b);
        if (!provinces[b].adj.includes(a)) provinces[b].adj.push(a);
        straits.push({ a, b, island: islandDefs[ii].id });
      }
    }
    // 贸易节点：按地理中心就近归属
    const nodeCenters = (D.TRADE_NODES || []).map(n => ({ id: n.id, weight: n.weight || 1, p: centerOf(n.nx != null ? Math.round(n.nx * (COLS - 1)) : Math.round(n.c * (COLS - 1) / 35), n.ny != null ? Math.round(n.ny * (ROWS - 1)) : Math.round(n.r * (ROWS - 1) / 23)) }));
    for (const p of provinces) {
      const ctr = centerOf(p.c, p.r);
      let best = nodeCenters[0], bd = 1e9;
      for (const n of nodeCenters) {
        const d = Math.hypot(ctr.x - n.p.x, ctr.y - n.p.y) / (n.weight || 1);
        if (d < bd) { bd = d; best = n; }
      }
      p.node = best ? best.id : 'north';
    }
    // 名称
    const used = new Set();
    // 先保护所有首都名，避免某国省名与别国首都重名
    for (const def of D.NATIONS) used.add(def.capital);
    const namePrefixes = ['新', '北', '南', '东', '西', '上', '下', '大', '小', '古', '外', '高'];
    for (const def of D.NATIONS) {
      const pool = D.NAME_POOLS[def.culture] || D.NAME_POOLS.ald;
      const myProvs = provinces.filter(p => p.owner === def.id);
      for (const p of myProvs) {
        let name = '', tries = 0;
        do {
          const base = pool.pre[Math.floor(hash2(p.c, p.r, 100 + tries) * pool.pre.length)] +
                       pool.suf[Math.floor(hash2(p.r, p.c, 200 + tries) * pool.suf.length)];
          name = tries < 48 ? base : namePrefixes[(tries - 48) % namePrefixes.length] + base;
          tries++;
        } while (used.has(name) && tries < 900);
        if (used.has(name)) { let k = 2; while (used.has(name + k)) k++; name = name + k; }
        used.add(name);
        p.name = name;
      }
      // 首都
      const cap = seeds[def.id].pid;
      provinces[cap].name = def.capital;
      if (def.enclave) {
        provinces[cap].dev = Math.min(DEV_CAP, provinces[cap].dev + 16);
        provinces[cap].fort = 4;
        provinces[cap].buildings = { market: 2, barracks: 2, church: 2, court: 1, university: 1, port: 0 };
      } else {
        provinces[cap].dev = Math.min(DEV_CAP, provinces[cap].dev + (def.id === 'holysee' ? 18 : 12 + Math.floor(hash2(cap, 3, 31) * 6)));
        provinces[cap].fort = def.id === 'highreach' ? 3 : 2;
        provinces[cap].buildings = { market: 1, barracks: 1, church: 1, court: 0, university: 0, port: 0 };
      }
      for (const p of myProvs) if (p.id !== cap && hash2(p.c, p.r, 77) > 0.78) p.buildings.market = 1;
    }
    // V2：宗教、文化、贸易品、自治度
    const nationById = {};
    for (const def of D.NATIONS) nationById[def.id] = def;
    const allRel = Object.keys(D.RELIGIONS);
    const allCul = Object.keys(D.CULTURES);
    for (const p of provinces) {
      const def = nationById[p.owner];
      p.religion = def.religion;
      p.culture = def.culture;
      const hr = hash2(p.c, p.r, 2601);
      if (hr > 0.86) {
        const others = allRel.filter(x => x !== def.religion);
        p.religion = others[Math.floor(hash2(p.c, p.r, 2602) * others.length)];
      }
      if (hash2(p.c, p.r, 2603) > 0.90) {
        const others = allCul.filter(x => x !== def.culture);
        p.culture = others[Math.floor(hash2(p.c, p.r, 2604) * others.length)];
      }
      p.autonomy = p.id === seeds[p.owner].pid ? 0 : Math.round(8 + hash2(p.c, p.r, 2605) * 20);
      const goods = [];
      for (const gid in D.TRADE_GOODS) {
        if (D.TRADE_GOODS[gid].terrain.includes(p.terrain)) goods.push(gid);
      }
      if (!goods.length) goods.push('grain');
      p.tradeGood = goods[Math.floor(hash2(p.c, p.r, 2606) * goods.length)];
      if (hash2(p.c, p.r, 2607) > 0.985) p.tradeGood = 'gold';
    }
    return { cells, provinces, seeds, straits, channels };
  }

  /* ============================================================
     V19：海域、舰队、海战、封锁与提督
     ============================================================ */
  const seaGeoCache = new WeakMap();
  function seaGeo(state) {
    let geo = seaGeoCache.get(state);
    if (geo) return geo;
    const cells = state.cells || [];
    if (!cells.length) {
      geo = {
        zones: SEA_ZONE_DEFS.map((z, i) => Object.assign({}, z, { idx: i, ports: [], adjacent: [], center: { x: WORLD_W / 2, y: WORLD_H / 2 } })),
        zmap: new Uint8Array(COLS * ROWS), provZones: {}, zoneById: {}
      };
      for (const z of geo.zones) geo.zoneById[z.id] = z;
      seaGeoCache.set(state, geo); return geo;
    }
    const n = SEA_ZONE_DEFS.length;
    const zones = SEA_ZONE_DEFS.map((z, i) => ({ ...z, idx: i, ports: [], adjacent: [], center: { x: WORLD_W / 2, y: WORLD_H / 2 } }));
    const zmap = new Uint8Array(COLS * ROWS);
    const bestD = new Array(n).fill(1e18);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const cell = cells[idx];
        if (cell && cell.land) continue;
        const zi = seaZoneIndex(c, r);
        zmap[idx] = zi;
        // 海域中心取“名义中心附近最近的真正海格”，保证舰队标牌与名称永远落在水面上
        const nx = (c + 0.5 * (r & 1)) / (COLS - 1), ny = r / (ROWS - 1);
        const z0 = SEA_ZONE_DEFS[zi];
        const d = Math.hypot((nx - z0.nx) * SEA_ASPECT, ny - z0.ny);
        if (d < bestD[zi]) { bestD[zi] = d; zones[zi].center = centerOf(c, r); }
      }
    }
    // 海域邻接：相邻的两个海上六角格若属于不同海域，则两海域互通
    const adjSets = zones.map(() => new Set());
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const cell = cells[idx];
        if (cell && cell.land) continue;
        const zi = zmap[idx];
        for (const [nc, nr] of neighborsOf(c, r)) {
          const ni = nr * COLS + nc;
          const nb = cells[ni];
          if (nb && nb.land) continue;
          const zj = zmap[ni];
          if (zj !== zi) { adjSets[zi].add(SEA_ZONE_DEFS[zj].id); adjSets[zj].add(SEA_ZONE_DEFS[zi].id); }
        }
      }
    }
    for (const z of zones) z.adjacent = Array.from(adjSets[z.idx]).sort();
    // 港口：与某海域相邻的沿海省份
    const portSets = zones.map(() => new Set());
    const provZones = {};
    for (const p of state.provinces || []) {
      const zs = new Set();
      const members = (p.cells && p.cells.length) ? p.cells : [p.r * COLS + p.c];
      for (const ci of members) {
        const cc = cells[ci];
        if (!cc || !cc.land) continue;
        for (const [nc, nr] of neighborsOf(cc.c, cc.r)) {
          const nb = cells[nr * COLS + nc];
          if (!nb || nb.land) continue;
          const z = zones[zmap[nr * COLS + nc]];
          if (z) { zs.add(z.id); portSets[z.idx].add(p.id); }
        }
      }
      if (zs.size) provZones[p.id] = Array.from(zs);
    }
    for (const z of zones) z.ports = Array.from(portSets[z.idx]);
    const zoneById = {};
    for (const z of zones) zoneById[z.id] = z;
    geo = { zones, zmap, provZones, zoneById, coastalPorts: Array.from(new Set(zones.flatMap(z => z.ports))) };
    seaGeoCache.set(state, geo);
    return geo;
  }
  function seaZones(state) { return seaGeo(state).zones; }
  function provinceSeaZones(state, provId) { return seaGeo(state).provZones[provId] || []; }
  function isCoastal(state, provId) { return (seaGeo(state).provZones[provId] || []).length > 0; }
  const coastalCntCache = new WeakMap();
  function coastalCount(state, id) {
    const rev = state._ownRev || 0;
    let c = coastalCntCache.get(state);
    if (!c || c.rev !== rev || c.provs !== state.provinces) {
      const geo = seaGeo(state), map = {};
      for (const pid of geo.coastalPorts) {
        const p = state.provinces[pid];
        if (p) map[p.owner] = (map[p.owner] || 0) + 1;
      }
      c = { rev, provs: state.provinces, map };
      coastalCntCache.set(state, c);
    }
    return c.map[id] || 0;
  }
  function portCount(state, id) {
    const geo = seaGeo(state);
    let c = 0;
    for (const pid of geo.coastalPorts) {
      const p = state.provinces[pid];
      if (p && p.owner === id && p.buildings && p.buildings.port) c++;
    }
    return c;
  }
  function homePort(state, id) {
    const geo = seaGeo(state), n = nationOf(state, id);
    if (!n) return null;
    const cap = state.provinces[n.capital];
    let best = null, bd = 1e9;
    for (const pid of geo.coastalPorts) {
      const p = state.provinces[pid];
      if (!p || p.owner !== id) continue;
      const d = (cap ? hexDist(p.c, p.r, cap.c, cap.r) : 0) - (p.buildings && p.buildings.port ? 100000 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function navalCap(state, id) {
    const n = nationOf(state, id);
    if (!n) return 0;
    const cc = coastalCount(state, id);
    let cap = 4 + Math.floor(Math.sqrt(cc) * 2.6 + totalDev(state, id) / 250) + Math.floor((n.tech.mil - 1) * 1.5) + portCount(state, id) * 3;
    const def = D.NATIONS.find(d => d.id === n.id);
    if (def && def.island) cap += 8;
    if (n.government === 'maritime') cap += 6;
    if ((n.government === 'merchant' || n.government === 'maritime') && cc > 0) cap += 2;
    return Math.max(4, cap);
  }
  function fleetCap(state, id) {
    const n = nationOf(state, id);
    const def = n ? D.NATIONS.find(d => d.id === n.id) : null;
    return 2 + Math.floor(navalCap(state, id) / 16) + (def && def.island ? 1 : 0);
  }
  function admiralCap(state, id) {
    const n = nationOf(state, id);
    return 1 + Math.floor(navalCap(state, id) / 20) + (n && n.government === 'maritime' ? 1 : 0);
  }
  function totalShips(state, id) {
    let s = 0;
    for (const f of state.navies || []) if (!f.dead && f.owner === id) s += fleetShips(f);
    return s;
  }
  function naviesOf(state, id) { return (state.navies || []).filter(f => !f.dead && f.owner === id && fleetShips(f) > 0); }
  function admiralHasTrait(adm, id) { return !!(adm && Array.isArray(adm.traits) && adm.traits.includes(id)); }
  function fleetStrength(state, fleet) {
    if (!fleet || fleet.dead) return 0;
    const n = nationOf(state, fleet.owner);
    if (!n) return 0;
    let base = 0;
    for (const t of SHIP_ORDER) base += (fleet.ships[t] || 0) * SHIP_TYPES[t].power;
    if (base <= 0) return 0;
    const mods = modsOf(state, n);
    const tech = 1 + (n.tech.mil - 1) * 0.045;
    const morale = 0.42 + clamp(fleet.morale == null ? 70 : fleet.morale, 0, 100) / 175;
    const trad = 1 + (n.navalTradition || 0) / 500;
    let adm = fleet.admiral ? 1 + fleet.admiral.bonus * 0.08 : 1;
    if (fleet.admiral) {
      if (admiralHasTrait(fleet.admiral, 'gunnery')) adm *= 1.05;
      if (admiralHasTrait(fleet.admiral, 'boarding')) adm *= 1.05;
      if (admiralHasTrait(fleet.admiral, 'blockader')) adm *= 1.08;
      if (admiralHasTrait(fleet.admiral, 'vanguard')) adm *= 1.03;
    }
    return base * tech * (1 + (mods.navyPower || 0)) * morale * trad * adm;
  }
  function nextFleetName(state, owner) {
    const used = new Set((state.navies || []).filter(f => f.owner === owner).map(f => f.name));
    let i = 1; while (used.has('第' + i + '舰队')) i++;
    return '第' + i + '舰队';
  }
  function createFleet(state, owner, zone, ships, opts) {
    opts = opts || {};
    if (!state.navies) state.navies = [];
    if (!state.nextNavyId) state.nextNavyId = 1;
    const f = {
      id: 'f' + (state.nextNavyId++), owner, name: opts.name || nextFleetName(state, owner), loc: zone,
      ships: emptyShips(), morale: opts.morale == null ? 78 : opts.morale,
      order: null, admiral: opts.admiral || null, mission: opts.mission || null, dead: false
    };
    for (const t of SHIP_ORDER) f.ships[t] = Math.max(0, Math.round((ships && ships[t]) || 0));
    state.navies.push(f);
    bumpNavyRev(state);
    return f;
  }
  function makeAdmiral(state, owner) {
    const n = nationOf(state, owner);
    const cul = n ? n.culture : 'ald';
    const pool = D.GENERAL_NAMES[cul] || D.GENERAL_NAMES.ald;
    const baseName = pool[Math.floor(Math.random() * pool.length)];
    const surname = ['潮帆', '海岩', '青锚', '白浪', '雾角', '灯屿', '鲸骨', '盐风'][Math.floor(Math.random() * 8)];
    let bonus = Math.random() < 0.12 ? 4 : Math.random() < 0.36 ? 3 : Math.random() < 0.70 ? 2 : 1;
    if (Math.random() < (n ? (n.navalTradition || 0) / 240 : 0)) bonus = Math.min(5, bonus + 1);
    if (!state.nextAdmiralId) state.nextAdmiralId = 1;
    // 星级越高越可能拥有海军特质
    const traits = [];
    const nt = bonus >= 4 ? 2 : bonus >= 3 ? 1 : (Math.random() < 0.4 ? 1 : 0);
    const all = (D.NAVAL_TRAITS || []).map(t => t.id);
    for (let i = 0; i < nt && all.length; i++) {
      const idx = Math.floor(Math.random() * all.length);
      traits.push(all.splice(idx, 1)[0]);
    }
    return { id: 'adm' + (state.nextAdmiralId++), name: baseName + '·' + surname, bonus, traits };
  }
  function admiralCount(state, owner) {
    let c = 0;
    for (const f of state.navies || []) if (!f.dead && f.owner === owner && f.admiral) c++;
    const n = nationOf(state, owner);
    if (n && Array.isArray(n.admiralPool)) c += n.admiralPool.length;
    return c;
  }
  function admiralsOf(state, owner) {
    const out = [];
    for (const f of state.navies || []) if (!f.dead && f.owner === owner && f.admiral) out.push({ admiral: f.admiral, navyId: f.id });
    const n = nationOf(state, owner);
    for (const a of (n && n.admiralPool) || []) out.push({ admiral: a, navyId: null });
    return out;
  }
  function findAdmiral(state, owner, admiralId) {
    for (const f of state.navies || []) if (!f.dead && f.owner === owner && f.admiral && f.admiral.id === admiralId) return { admiral: f.admiral, fleet: f };
    const n = nationOf(state, owner);
    for (const a of (n && n.admiralPool) || []) if (a.id === admiralId) return { admiral: a, fleet: null };
    return null;
  }
  function stashAdmiral(state, owner, admiral) {
    if (!admiral) return;
    const n = nationOf(state, owner);
    if (!n) return;
    if (!Array.isArray(n.admiralPool)) n.admiralPool = [];
    if (!n.admiralPool.some(a => a.id === admiral.id)) n.admiralPool.push(admiral);
  }
  function recruitAdmiral(state, navyId, actor) {
    let f = null, owner = actor;
    if (navyId != null && navyId !== '') {
      f = (state.navies || []).find(x => x.id === navyId && !x.dead);
      if (!f) return { ok: false, msg: '舰队不存在' };
      if (actor != null && f.owner !== actor) return { ok: false, msg: '只能为本国舰队任命提督' };
      if (f.admiral) return { ok: false, msg: '该舰队已有提督；如需换人请先解职或从待命名册改任' };
      owner = f.owner;
    }
    const n = nationOf(state, owner);
    if (!n) return { ok: false, msg: '国家不存在' };
    if (!Array.isArray(n.admiralPool)) n.admiralPool = [];
    if (admiralCount(state, owner) >= admiralCap(state, owner)) return { ok: false, msg: '提督编制已满（上限 ' + admiralCap(state, owner) + ' 人，含待命提督）' };
    const cost = gold(40);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需要 ' + cost + ' 金币）' };
    n.treasury -= cost;
    const adm = makeAdmiral(state, owner);
    if (f) {
      f.admiral = adm;
      if (owner === state.playerId) pushToast(state, `提督 ${adm.name} 就任 ${f.name}（★${adm.bonus}）`, 'good');
    } else {
      n.admiralPool.push(adm);
      if (owner === state.playerId) pushToast(state, `提督 ${adm.name} 加入待命名册（★${adm.bonus}）`, 'good');
    }
    bumpNavyRev(state);
    return { ok: true, admiral: adm, navyId: f ? f.id : null };
  }
  function dismissAdmiral(state, navyId, actor) {
    const f = (state.navies || []).find(x => x.id === navyId && !x.dead);
    if (!f) return { ok: false, msg: '舰队不存在' };
    if (actor != null && f.owner !== actor) return { ok: false, msg: '只能指挥本国舰队' };
    if (!f.admiral) return { ok: false, msg: '该舰队没有提督' };
    const adm = f.admiral;
    f.admiral = null;
    stashAdmiral(state, f.owner, adm);
    bumpNavyRev(state);
    return { ok: true, admiral: adm, msg: `${adm.name} 已解职，转入待命名册` };
  }
  function assignAdmiral(state, admiralId, navyId, actor) {
    const f = (state.navies || []).find(x => x.id === navyId && !x.dead);
    let owner = f ? f.owner : actor;
    let found = null;
    if (owner != null) found = findAdmiral(state, owner, admiralId);
    if (!found) {
      // actor 未知时按 admiralId 全局查找
      for (const fid in state.nations) { found = findAdmiral(state, fid, admiralId); if (found) { owner = fid; break; } }
    }
    if (!found) return { ok: false, msg: '提督不存在' };
    if (actor != null && owner !== actor) return { ok: false, msg: '只能任免本国提督' };
    const n = nationOf(state, owner);
    if (!n) return { ok: false, msg: '国家不存在' };
    if (!Array.isArray(n.admiralPool)) n.admiralPool = [];
    if (navyId == null || navyId === '') {
      if (!found.fleet) return { ok: true, unchanged: true };
      found.fleet.admiral = null;
      stashAdmiral(state, owner, found.admiral);
      bumpNavyRev(state);
      return { ok: true, unassigned: true, admiral: found.admiral };
    }
    if (!f) return { ok: false, msg: '舰队不存在' };
    if (f.owner !== owner) return { ok: false, msg: '不能把提督任命给他国舰队' };
    if (f.admiral && f.admiral.id === admiralId) return { ok: true, unchanged: true };
    const srcFleet = found.fleet;
    const oldAdm = f.admiral || null;
    // 从名册移除或从原舰队卸下
    n.admiralPool = n.admiralPool.filter(a => a.id !== admiralId);
    if (srcFleet) srcFleet.admiral = null;
    // 目标舰队原有提督：若来自另一支舰队则对调，否则回待命名册
    if (oldAdm) {
      if (srcFleet && srcFleet !== f) srcFleet.admiral = oldAdm;
      else stashAdmiral(state, owner, oldAdm);
    }
    f.admiral = found.admiral;
    bumpNavyRev(state);
    return { ok: true, admiral: found.admiral, swapped: !!(srcFleet && srcFleet !== f && oldAdm), fromPool: !srcFleet };
  }
  function disbandNavy(state, navyId, actor) {
    const f = (state.navies || []).find(x => x.id === navyId && !x.dead);
    if (!f) return { ok: false, msg: '舰队不存在' };
    if (actor != null && f.owner !== actor) return { ok: false, msg: '只能解散本国舰队' };
    if (f.admiral) { stashAdmiral(state, f.owner, f.admiral); f.admiral = null; }
    f.dead = true;
    state.navies = state.navies.filter(x => !x.dead);
    bumpNavyRev(state);
    return { ok: true };
  }
  function setFleetMission(state, navyId, mission, actor) {
    const f = (state.navies || []).find(x => x.id === navyId && !x.dead);
    if (!f) return { ok: false, msg: '舰队不存在' };
    if (actor != null && f.owner !== actor) return { ok: false, msg: '只能指挥本国舰队' };
    if (mission != null && mission !== '' && !['blockade', 'patrol', 'repair'].includes(mission)) return { ok: false, msg: '未知舰队任务' };
    if (mission === 'repair') {
      const geo = seaGeo(state), z = geo.zoneById[f.loc];
      let home = false;
      if (z) for (const pid of z.ports) { const p = state.provinces[pid]; if (p && (p.controller === f.owner || areAllied(state, f.owner, p.controller))) { home = true; break; } }
      if (!home) return { ok: false, msg: '只有停泊在友方港口海域才能回港休整' };
    }
    f.mission = mission || null;
    bumpNavyRev(state);
    const names = { blockade: '全力封锁', patrol: '近海巡航', repair: '回港休整' };
    return { ok: true, mission: f.mission, msg: f.mission ? '舰队任务：' + names[f.mission] : '舰队恢复自由行动' };
  }
  function buildShip(state, ownerId, type, provId) {
    const n = nationOf(state, ownerId);
    if (!n || !n.alive) return { ok: false, msg: '国家不存在' };
    const sd = SHIP_TYPES[type];
    if (!sd) return { ok: false, msg: '未知舰种' };
    if ((n.tech.mil || 1) < sd.tech) return { ok: false, msg: `${sd.name}需要军事科技 ${sd.tech} 级` };
    const geo = seaGeo(state);
    // V27：造船必须依托已建成的港口（船坞）；优先使用指定省，其次母港，再次任意可用港口
    const availPorts = geo.coastalPorts.map(pid => state.provinces[pid]).filter(p => p && p.owner === ownerId && p.controller === ownerId && p.buildings && p.buildings.port);
    let port = provId != null ? (availPorts.find(p => p.id === provId) || null) : null;
    if (!port) { const hp = homePort(state, ownerId); port = (hp && availPorts.find(p => p.id === hp.id)) || availPorts[0] || null; }
    if (!port) return { ok: false, msg: '没有可用港口：需先在沿海省份建造港口（船坞）' };
    if (totalShips(state, ownerId) >= navalCap(state, ownerId)) return { ok: false, msg: `舰船规模已达上限（${navalCap(state, ownerId)} 艘）` };
    const cost = shipCost(type, modsOf(state, n).navyCost || 0);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需要 ' + cost + ' 金币）' };
    const zone = (geo.provZones[port.id] || [])[0];
    const existing = (state.navies || []).filter(f => !f.dead && f.owner === ownerId && f.loc === zone && !f.order).sort((a, b) => fleetShips(a) - fleetShips(b))[0];
    let fleet = existing;
    if (!fleet) {
      if (naviesOf(state, ownerId).length >= fleetCap(state, ownerId)) return { ok: false, msg: `舰队编制已满（上限 ${fleetCap(state, ownerId)} 支）` };
      fleet = createFleet(state, ownerId, zone, {});
    }
    n.treasury -= cost;
    bumpNavyRev(state);
    fleet.ships[type] = (fleet.ships[type] || 0) + 1;
    fleet.morale = clamp((fleet.morale || 70) + 2, 0, 100);
    return { ok: true, fleet, zone, cost, port };
  }
  function mergeNaviesAt(state, owner, zone) {
    const list = (state.navies || []).filter(f => !f.dead && f.owner === owner && f.loc === zone && !f.order && fleetShips(f) > 0).sort((a, b) => fleetShips(b) - fleetShips(a));
    if (list.length < 2) return;
    const main = list[0];
    for (let i = 1; i < list.length; i++) {
      const f = list[i]; let total = fleetShips(main) + fleetShips(f);
      const mm = fleetShips(main), fm = fleetShips(f);
      main.morale = clamp(((main.morale || 70) * mm + (f.morale || 70) * fm) / Math.max(1, total), 0, 100);
      for (const t of SHIP_ORDER) main.ships[t] = (main.ships[t] || 0) + (f.ships[t] || 0);
      if (f.admiral && (!main.admiral || f.admiral.bonus > main.admiral.bonus)) {
        if (main.admiral) stashAdmiral(state, owner, main.admiral);
        main.admiral = f.admiral;
      } else if (f.admiral) stashAdmiral(state, owner, f.admiral);
      f.dead = true;
    }
    state.navies = state.navies.filter(f => !f.dead);
    bumpNavyRev(state);
  }
  function zoneAdjacent(state, zoneId) {
    const z = seaGeo(state).zoneById[zoneId];
    return z ? z.adjacent.slice() : [];
  }
  function moveNavy(state, navyId, toZone, actor) {
    const f = (state.navies || []).find(x => x.id === navyId && !x.dead);
    if (!f) return { ok: false, msg: '舰队不存在' };
    if (actor != null && f.owner !== actor) return { ok: false, msg: '只能指挥本国舰队' };
    if (!SEA_ZONE_BY_ID[toZone]) return { ok: false, msg: '未知海域' };
    if (f.loc === toZone && !f.order) return { ok: false, msg: '舰队已停泊于' + SEA_ZONE_BY_ID[toZone].name };
    if (f.order && f.order.to === toZone) return { ok: false, msg: '舰队已在前往' + SEA_ZONE_BY_ID[toZone].name + '的航线上' };
    const geo = seaGeo(state);
    const prev = {};
    const q = [f.loc]; prev[f.loc] = null;
    let head = 0;
    while (head < q.length && prev[toZone] === undefined) {
      const cur = q[head++]; const z = geo.zoneById[cur];
      if (!z) continue;
      for (const nb of z.adjacent) {
        if (!(nb in prev)) { prev[nb] = cur; q.push(nb); }
      }
    }
    if (prev[toZone] === undefined) return { ok: false, msg: '没有通往该海域的航线' };
    const path = []; let cur = toZone;
    while (cur !== null) { path.unshift(cur); cur = prev[cur]; }
    const hops = path.length - 1;
    f.mission = null;
    f.order = { from: f.loc, to: toZone, path: path.slice(1), total: hops, progress: 0, months: 1 };
    bumpNavyRev(state);
    return { ok: true, hops, turns: hops, path };
  }
  function cancelNavyOrder(state, navyId, actor) {
    const f = (state.navies || []).find(x => x.id === navyId && !x.dead);
    if (!f) return { ok: false, msg: '舰队不存在' };
    if (actor != null && f.owner !== actor) return { ok: false, msg: '只能指挥本国舰队' };
    if (!f.order) return { ok: false, msg: '舰队并未航行' };
    f.order = null;
    bumpNavyRev(state);
    return { ok: true };
  }
  function navalRoute(state, fleet) {
    if (!fleet || !fleet.order) return null;
    const o = fleet.order;
    const chain = [fleet.loc, ...o.path];
    const total = Math.max(1, o.total || (chain.length - 1));
    const done = Math.max(0, total - o.path.length);
    return {
      from: fleet.loc, destId: o.to, chain,
      progressPct: clamp((done + (o.progress || 0)) / total, 0, 1),
      hopsLeft: o.path.length, turnsLeft: Math.max(1, Math.ceil(o.path.length - (o.progress || 0))),
      etaTurn: state.turn + Math.max(1, Math.ceil(o.path.length - (o.progress || 0)))
    };
  }
  function advanceNavies(state) {
    if (!state.navies) state.navies = [];
    for (const f of state.navies) {
      if (f.dead || !f.order) continue;
      f.order.progress = (f.order.progress || 0) + 1 / (f.order.months || 1);
      if (f.order.progress >= 1) {
        f.order.progress = 0;
        const next = f.order.path.shift();
        if (next) { f.loc = next; f.morale = clamp((f.morale || 70) - 2, 0, 100); }
        if (!f.order.path.length) f.order = null;
      }
    }
    bumpNavyRev(state);
    const groups = {};
    for (const f of state.navies) {
      if (f.dead || f.order) continue;
      const k = f.owner + '|' + f.loc;
      if (groups[k]) mergeNaviesAt(state, f.owner, f.loc);
      else groups[k] = 1;
    }
  }
  // V21：回合制海战 —— 展开舰船、接战宽度、占位检定、炮击/接舷双阶段、士气崩溃、提督特质与逐轮战报
  function buildBattleSide(state, fleets, zid) {
    const owner = fleets[0].owner, n = nationOf(state, owner);
    const mods = n ? modsOf(state, n) : emptyMods();
    const types = ['galleon', 'carrack', 'caravel', 'cog', 'galley'];
    const ships = [], startComp = {};
    for (const t of SHIP_ORDER) startComp[t] = 0;
    let moraleSum = 0, total = 0;
    for (const f of fleets) {
      for (const t of SHIP_ORDER) {
        const c = f.ships[t] || 0; startComp[t] += c;
      }
      const cnt = fleetShips(f); total += cnt; moraleSum += (f.morale == null ? 70 : f.morale) * cnt;
    }
    for (const t of types) {
      for (const f of fleets) {
        const c = f.ships[t] || 0;
        for (let i = 0; i < c; i++) ships.push({ fleet: f, type: t, hp: SHIP_TYPES[t].hull, maxHp: SHIP_TYPES[t].hull, alive: true });
      }
    }
    // 从参战舰队中挑选星级最高的提督代表全队指挥
    let adm = null, admFleet = null;
    for (const f of fleets) if (f.admiral && (!adm || f.admiral.bonus > adm.bonus)) { adm = f.admiral; admFleet = f; }
    const tr = id => admiralHasTrait(adm, id);
    const mil = n ? (n.tech.mil || 1) : 1;
    const techMod = 1 + (mil - 1) * 0.045;
    const trad = n ? (n.navalTradition || 0) : 0;
    const powerMult = (1 + (mods.navyPower || 0)) * (1 + trad / 500) * (adm ? 1 + adm.bonus * 0.08 : 1);
    const morale0 = total ? moraleSum / total : 70;
    const inland = !!INLAND_ZONES[zid];
    const width = Math.max(6, (inland ? 12 : 24) + (adm ? Math.round(adm.bonus * 1.5) : 0) + (tr('seamanship') ? 2 : 0));
    let totalHull = 0; for (const s of ships) totalHull += s.maxHp;
    return {
      owner, n, short: n ? n.short : '?', name: n ? n.name : '?', fleets, ships, startComp, startCount: total,
      morale: clamp(morale0, 8, 100), morale0, adm, admFleet, traits: adm ? (adm.traits || []) : [],
      techMod, powerMult, trad, inland, width, totalHull, alive: total,
      has: tr, maneuver: (adm ? adm.bonus : 0) + (tr('seamanship') ? 2 : 0),
      compNow() { const o = {}; for (const t of SHIP_ORDER) o[t] = 0; for (const s of this.ships) if (s.alive) o[t0(s)]++; return o; }
    };
    function t0(s) { return s.type; }
  }
  function navalRoundPhase(side, enemy, phase, round, pos) {
    if (side.alive <= 0) return 0;
    const active = [];
    for (const s of side.ships) { if (s.alive) { active.push(s); if (active.length >= side.width) break; } }
    let power = 0;
    for (const s of active) {
      const sd = SHIP_TYPES[s.type];
      let v = phase === 'fire' ? sd.fire : sd.board;
      if (side.inland && s.type === 'galley') v *= 1.5;
      if (phase === 'fire' && side.has('gunnery')) v *= 1.15;
      if (phase === 'board' && side.has('boarding')) v *= 1.20;
      if (round === 1 && side.has('vanguard')) v *= 1.30;
      if (phase === 'fire') v *= side.techMod;
      power += v;
    }
    const moraleFactor = 0.55 + 0.45 * clamp(side.morale, 0, 100) / 100;
    let dmg = power * side.powerMult * moraleFactor * (1 + pos * 0.05) * 0.14;
    if (enemy.has('logistician')) dmg *= 0.88;
    return dmg;
  }
  function navalApplyDamage(enemy, rawDmg, log) {
    let left = rawDmg, sunk = 0;
    let guard = 0;
    while (left > 0.05 && enemy.alive > 0 && guard++ < 600) {
      const pool = enemy.ships.filter(s => s.alive);
      if (!pool.length) break;
      // 优先从接战线（前 width 艘）中按船体权重抽选目标，重舰更容易吸收火力
      const front = pool.slice(0, Math.max(1, enemy.width));
      let wsum = 0; for (const s of front) wsum += s.maxHp;
      let pick = Math.random() * wsum, target = front[0];
      for (const s of front) { pick -= s.maxHp; if (pick <= 0) { target = s; break; } }
      if (target.type === 'caravel' && Math.random() < (SHIP_TYPES.caravel.evade || 0)) {
        left -= Math.min(left, 0.8); log.evades = (log.evades || 0) + 1; continue;
      }
      const take = Math.min(left, target.hp);
      target.hp -= take; left -= take;
      if (target.hp <= 0.001) {
        target.alive = false; enemy.alive--; sunk++;
        if (target.fleetShipsLeft) { /* noop */ }
      }
    }
    return sunk;
  }
  function resolveOneNavalBattle(state, sideA, sideB, zid) {
    if (!sideA.length || !sideB.length) return null;
    const A = buildBattleSide(state, sideA, zid), B = buildBattleSide(state, sideB, zid);
    if (A.startCount <= 0 || B.startCount <= 0) return null;
    const geo = seaGeo(state);
    const zname = (geo.zoneById[zid] || {}).name || '海域';
    const rounds = [];
    let brokeA = false, brokeB = false;
    const MAX_ROUNDS = 14;
    for (let r = 1; r <= MAX_ROUNDS; r++) {
      if (A.alive <= 0 || B.alive <= 0) break;
      const rollA = 1 + Math.floor(Math.random() * 6), rollB = 1 + Math.floor(Math.random() * 6);
      const rawPos = (rollA + A.maneuver) - (rollB + B.maneuver);
      const posA = clamp(rawPos, -3, 3), posB = -posA;
      const fireA = navalRoundPhase(A, B, 'fire', r, posA);
      const fireB = navalRoundPhase(B, A, 'fire', r, posB);
      const boardA = navalRoundPhase(A, B, 'board', r, posA);
      const boardB = navalRoundPhase(B, A, 'board', r, posB);
      const log = { r, rollA, rollB, posA, posB, fireA: Math.round(fireA), fireB: Math.round(fireB), boardA: Math.round(boardA), boardB: Math.round(boardB), sunkA: 0, sunkB: 0, evades: 0 };
      // 炮击与接舷同时造成损伤（各占一半先后结算）
      let sunkB1 = navalApplyDamage(B, fireA, log);
      let sunkA1 = navalApplyDamage(A, fireB, log);
      let sunkB2 = navalApplyDamage(B, boardA, log);
      let sunkA2 = navalApplyDamage(A, boardB, log);
      const sunkA = sunkA1 + sunkA2, sunkB = sunkB1 + sunkB2;
      log.sunkA = sunkA; log.sunkB = sunkB;
      // 士气：每轮基础消耗 + 损船比例 + 承受火力比例
      const totA = Math.max(1, A.startCount), totB = Math.max(1, B.startCount);
      const lossA = 1.4 + (sunkA / totA) * 62 + ((fireB + boardB) / Math.max(1, A.totalHull)) * 12;
      const lossB = 1.4 + (sunkB / totB) * 62 + ((fireA + boardA) / Math.max(1, B.totalHull)) * 12;
      A.morale = clamp(A.morale - lossA, 0, 100);
      B.morale = clamp(B.morale - lossB, 0, 100);
      // 若一方占尽上风，敌方士气额外动摇
      if (A.alive > 0 && B.alive > 0) {
        if (SUNK_RATIO(A, B) > 0.25) B.morale = clamp(B.morale - 2, 0, 100);
        if (SUNK_RATIO(B, A) > 0.25) A.morale = clamp(A.morale - 2, 0, 100);
      }
      log.aliveA = A.alive; log.aliveB = B.alive; log.moraleA = Math.round(A.morale); log.moraleB = Math.round(B.morale);
      rounds.push(log);
      if (A.morale <= 0 && B.morale > 0) { brokeA = true; break; }
      if (B.morale <= 0 && A.morale > 0) { brokeB = true; break; }
      if (A.morale <= 0 && B.morale <= 0) { brokeA = brokeB = true; break; }
      if (A.alive <= 0 || B.alive <= 0) break;
    }
    // 判定胜者
    let aWin;
    if (A.alive <= 0 && B.alive > 0) aWin = false;
    else if (B.alive <= 0 && A.alive > 0) aWin = true;
    else if (brokeA && !brokeB) aWin = false;
    else if (brokeB && !brokeA) aWin = true;
    else {
      const scoreA = (A.alive / Math.max(1, A.startCount)) * 0.55 + (A.morale / 100) * 0.45;
      const scoreB = (B.alive / Math.max(1, B.startCount)) * 0.55 + (B.morale / 100) * 0.45;
      aWin = scoreA !== scoreB ? scoreA > scoreB : Math.random() < 0.5;
    }
    const W = aWin ? A : B, L = aWin ? B : A;
    const wOwner = W.owner, lOwner = L.owner;
    // 写回各舰队的幸存舰船
    const applySide = (side, isWinner) => {
      let sunk = 0;
      for (const f of side.fleets) {
        const before = fleetShips(f);
        const comp = emptyShips();
        for (const s of side.ships) if (s.alive && s.fleet === f) comp[s.type]++;
        let after = 0; for (const t of SHIP_ORDER) { f.ships[t] = comp[t]; after += comp[t]; }
        sunk += Math.max(0, before - after);
        // 士气：败方跌至崩溃边缘，胜方也因激战受挫
        if (isWinner) f.morale = clamp(Math.max(side.morale, 14), 14, 92);
        else f.morale = clamp(Math.min(side.morale + 4, 34), 8, 40);
        f.mission = null;
        if (after <= 0) {
          f.dead = true;
          if (f.admiral) { stashAdmiral(state, f.owner, f.admiral); f.admiral = null; }
        }
      }
      return sunk;
    };
    const sunkL = applySide(L, false);
    const sunkW = applySide(W, true);
    // 败方残余舰队撤退至相邻安全海域
    if (L.alive > 0) {
      for (const f of L.fleets) {
        if (f.dead || !fleetShips(f)) continue;
        const z = geo.zoneById[f.loc];
        if (!z) continue;
        const safe = z.adjacent.find(nz => !state.navies.some(g => !g.dead && g.loc === nz && fleetShips(g) > 0 && (g.owner === wOwner || atWar(state, g.owner, f.owner))));
        if (safe) f.loc = safe;
        f.order = null;
      }
    }
    // 若胜方旗舰沉没导致舰队全灭，提督已在上方回收；同时主帅所在国传统结算
    const wn = nationOf(state, wOwner), ln = nationOf(state, lOwner);
    if (wn) {
      wn.navalTradition = clamp((wn.navalTradition || 0) + 1.2 + Math.min(1.5, sunkL * 0.05), 0, 100);
      wn.prestige = clamp((wn.prestige || 0) + 1 + Math.floor(sunkL / 12), 0, 100);
    }
    if (ln) {
      ln.navalTradition = clamp((ln.navalTradition || 0) + 0.5, 0, 100);
      ln.prestige = clamp((ln.prestige || 0) - 1, 0, 100);
    }
    const war = warBetween(state, wOwner, lOwner);
    if (war) {
      const sign = war.attackers.includes(wOwner) ? 1 : -1;
      war.navalScore = clamp((war.navalScore || 0) + sign * (5 + Math.min(10, Math.round(sunkL * 0.45))), -45, 45);
    }
    state.stats.navalBattles = (state.stats.navalBattles || 0) + 1;
    const compName = (comp) => SHIP_ORDER.filter(t => comp[t] > 0).map(t => SHIP_TYPES[t].short + '×' + comp[t]).join(' ') || '全军覆没';
    const summarySide = (side, isWinner, sunk) => ({
      owner: side.owner, short: side.short, name: side.name, winner: isWinner,
      admiral: side.adm ? { name: side.adm.name, bonus: side.adm.bonus, traits: (side.traits || []).slice() } : null,
      morale0: Math.round(side.morale0), moraleEnd: Math.round(side.morale), shipsStart: side.startCount, shipsEnd: side.alive, sunk,
      width: side.width, tech: side.n ? side.n.tech.mil : 1, maneuver: side.maneuver,
      compStart: side.startComp, compEnd: side.compNow(), fleets: side.fleets.map(f => f.name)
    });
    const report = {
      id: state.stats.navalBattles, turn: state.turn, zone: zid, zname,
      winner: wOwner, loser: lOwner, winnerName: W.short, loserName: L.short,
      sunkLoser: sunkL, sunkWinner: sunkW, rounds, roundsCount: rounds.length,
      winnerSide: aWin ? 'A' : 'B', a: summarySide(A, aWin, sunkW), b: summarySide(B, !aWin, sunkL),
      summary: `${zname}：${W.short}击败${L.short}，击沉 ${sunkL} 艘 / 自损 ${sunkW} 艘，历 ${rounds.length} 轮`
    };
    if (!Array.isArray(state.navalReports)) state.navalReports = [];
    state.navalReports.unshift(report);
    if (state.navalReports.length > 12) state.navalReports.length = 12;
    state.lastNavalBattle = report;
    pushLog(state, `${zname}海战：${wn ? wn.short : '?'}击败${ln ? ln.short : '?'}，击沉 ${sunkL} 艘（自损 ${sunkW} 艘，${rounds.length} 轮）`, 'war');
    if (state.playerId === wOwner) pushToast(state, `海战胜利！${W.short}舰队在${zname}击沉 ${sunkL} 艘敌舰`, 'good');
    else if (state.playerId === lOwner) pushToast(state, `海战失利：${L.short}舰队在${zname}损失 ${sunkL} 艘`, 'bad');
    if (state.playerId === wOwner || state.playerId === lOwner) state.speed = 0;
    return report;
    function SUNK_RATIO(x, y) { return x.alive / Math.max(1, y.alive) - 1; }
  }
  function resolveNavalBattles(state) {
    if (!state.navies || state.navies.length < 2) return;
    const byZone = {};
    for (const f of state.navies) {
      if (f.dead || fleetShips(f) <= 0) continue;
      (byZone[f.loc] = byZone[f.loc] || []).push(f);
    }
    for (const zid in byZone) {
      const fleets = byZone[zid];
      if (fleets.length < 2) continue;
      const fought = new Set();
      for (let i = 0; i < fleets.length; i++) {
        for (let j = i + 1; j < fleets.length; j++) {
          const f1 = fleets[i], f2 = fleets[j];
          if (fought.has(f1.id) || fought.has(f2.id)) continue;
          if (f1.owner === f2.owner || !atWar(state, f1.owner, f2.owner)) continue;
          const sideA = fleets.filter(f => f.owner === f1.owner && !fought.has(f.id));
          const sideB = fleets.filter(f => f.owner === f2.owner && !fought.has(f.id));
          if (!sideA.length || !sideB.length) continue;
          sideA.forEach(f => fought.add(f.id)); sideB.forEach(f => fought.add(f.id));
          resolveOneNavalBattle(state, sideA, sideB, zid);
        }
      }
    }
    state.navies = state.navies.filter(f => !f.dead && fleetShips(f) > 0);
    bumpNavyRev(state);
  }
  function upkeepNavies(state) {
    if (!state.navies || !state.navies.length) return;
    const geo = seaGeo(state);
    for (const f of state.navies) {
      if (f.dead || fleetShips(f) <= 0) continue;
      const z = geo.zoneById[f.loc];
      let friendly = false;
      if (z) {
        for (const pid of z.ports) {
          const p = state.provinces[pid];
          if (p && (p.controller === f.owner || areAllied(state, f.owner, p.controller))) { friendly = true; break; }
        }
      }
      // V21：舰队任务影响士气恢复与风暴风险；回港休整恢复最快，巡航降低风暴概率
      const repairing = f.mission === 'repair' && friendly;
      const patrolling = f.mission === 'patrol';
      f.morale = clamp((f.morale || 70) + (repairing ? 11 : friendly ? (patrolling ? 6 : 4) : 0.8), 0, 100);
      let stormChance = !friendly ? (patrolling ? 0.007 : 0.016) : 0;
      if (f.admiral && admiralHasTrait(f.admiral, 'seamanship')) stormChance *= 0.5;
      if (f.admiral && admiralHasTrait(f.admiral, 'logistician')) stormChance *= 0.75;
      if (stormChance > 0 && Math.random() < stormChance) {
        const types = SHIP_ORDER.filter(t => (f.ships[t] || 0) > 0);
        if (types.length) {
          // 风暴优先撕碎轻型舰船
          const weight = { galley: 3, cog: 3, caravel: 4, carrack: 2, galleon: 2 };
          let ws = 0; for (const t of types) ws += weight[t] || 1;
          let r = Math.random() * ws, t = types[0];
          for (const x of types) { r -= weight[x] || 1; if (r <= 0) { t = x; break; } }
          f.ships[t]--;
          if (fleetShips(f) <= 0) {
            f.dead = true;
            if (f.admiral) { stashAdmiral(state, f.owner, f.admiral); f.admiral = null; }
            const n = nationOf(state, f.owner), zn = z ? z.name : '远洋';
            pushLog(state, `${n ? n.short : '?'}${f.name}在${zn}的风暴中覆没`, 'war');
            if (f.owner === state.playerId) pushToast(state, `${f.name}在${zn}的风暴中覆没`, 'bad');
          }
        }
      }
    }
    state.navies = state.navies.filter(f => !f.dead && fleetShips(f) > 0);
    bumpNavyRev(state);
    for (const id in state.nations) {
      const n = state.nations[id];
      if (n && n.alive) n.navalTradition = clamp((n.navalTradition || 0) - 0.03, 0, 100);
    }
  }
  function blockadeData(state) {
    if (!state.navies || !state.navies.length) return { key: 'empty', levels: {}, zones: {} };
    let allySig = '';
    for (const nid in state.nations) { const al = state.nations[nid].alliances; if (al && al.length) allySig += nid + ':' + al.join(',') + ';'; }
    const key = state.navies.map(f => f.id + f.owner + f.loc + fleetShips(f) + (f.mission || '')).join(',') +
      '|' + state.wars.map(w => w.id + w.attackers.join('+') + '>' + w.defenders.join('+')).join(',') + '|' + allySig + '|' + (state._ownRev || 0) + '|' + (state._ctrlRev || 0);
    if (state._blockadeCache && state._blockadeCache.key === key) return state._blockadeCache;
    const geo = seaGeo(state);
    const zones = {}, levels = {}, totals = {}, weighted = {};
    for (const z of geo.zones) {
      const zid = z.id, coastal = {};
      for (const pid of z.ports) {
        const p = state.provinces[pid];
        if (!p) continue;
        const cid = p.controller || p.owner;
        const n = state.nations[cid];
        if (n && n.alive) coastal[cid] = (coastal[cid] || 0) + 1;
      }
      const strengths = {};
      for (const f of state.navies) {
        if (f.dead || f.loc !== zid || fleetShips(f) <= 0) continue;
        let sf = fleetStrength(state, f);
        if (f.mission === 'blockade') sf *= 1.25;
        else if (f.mission === 'patrol') sf *= 1.05;
        if (f.admiral && admiralHasTrait(f.admiral, 'blockader')) sf *= 1.2;
        strengths[f.owner] = (strengths[f.owner] || 0) + sf;
      }
      const attacks = {};
      for (const cid in coastal) {
        let atk = 0, def = 0; const attackers = [];
        for (const fid in strengths) {
          if (fid === cid || areAllied(state, fid, cid)) def += strengths[fid];
          else if (atWar(state, fid, cid)) { atk += strengths[fid]; attackers.push(fid); }
        }
        if (atk > 0) {
          const level = clamp(atk / (atk + def + 14), 0, 1);
          attacks[cid] = { level, attack: atk, defense: def, attackers };
          weighted[cid] = (weighted[cid] || 0) + level * coastal[cid];
        }
      }
      for (const cid in coastal) totals[cid] = (totals[cid] || 0) + coastal[cid];
      zones[zid] = { coastal, strengths, attacks };
    }
    for (const cid in totals) levels[cid] = totals[cid] ? (weighted[cid] || 0) / totals[cid] : 0;
    const out = { key, levels, zones };
    state._blockadeCache = out;
    return out;
  }
  function blockadeLevel(state, id) {
    if (!state.navies || !state.navies.length) return 0;
    return blockadeData(state).levels[id] || 0;
  }
  function zoneBlockadeInfo(state, zoneId) {
    const z = blockadeData(state).zones[zoneId];
    return z || { coastal: {}, strengths: {}, attacks: {} };
  }
  /* ---------- V25：海军情报系统（取代“开战即全图透视”） ----------
     等级 0 盲区 / 1 踪迹（只知规模带）/ 2 识别（舰种·提督·驻地）/ 3 透视（士气·任务·航线）
     来源：海岸瞭望（本国及盟友港口海域 2 级、相邻海域 1 级）、我/盟舰队所在及相邻海域、谍网、海军专项秘密行动 */
  const navyVisCache = new WeakMap();
  const NAVAL_INTEL_LEVELS = [
    { lv: 0, name: '盲区', short: '?', desc: '没有任何舰队踪迹，海图上一片空白。' },
    { lv: 1, name: '踪迹', short: '踪', desc: '瞭望或线报发现舰队活动，仅能估算舰船规模区间。' },
    { lv: 2, name: '识别', short: '识', desc: '辨识舰种编成、提督与所在海域，战力为估算值。' },
    { lv: 3, name: '透视', short: '透', desc: '掌握士气、舰队任务、航线终点与登陆行动。' }
  ];
  function ensureNavalIntel(state, n) {
    const I = ensureIntel(state, n);
    if (!I.navalWatch) I.navalWatch = {};
    if (!I.navalReveals) I.navalReveals = {};
    return I;
  }
  function navalWatchActive(state, viewer, targetId) {
    const n = nationOf(state, viewer);
    return !!(n && n.intel && n.intel.navalWatch && (n.intel.navalWatch[targetId] || 0) > state.turn);
  }
  function navalRevealActive(state, viewer, targetId) {
    const n = nationOf(state, viewer);
    return !!(n && n.intel && n.intel.navalReveals && (n.intel.navalReveals[targetId] || 0) > state.turn);
  }
  function observerNavalVision(state, viewer) {
    let cache = navyVisCache.get(state);
    if (!cache) { cache = { map: {} }; navyVisCache.set(state, cache); }
    const me = nationOf(state, viewer);
    const allySig = me && me.alliances ? me.alliances.slice().sort().join(',') : '';
    const ownKey = (state._ownRev || 0) + '|' + (state._ctrlRev || 0) + '|' + (state._navyRev || 0) + '|' + allySig;
    let info = cache.map[viewer];
    if (info && info.key === ownKey) return info;
    const geo = seaGeo(state);
    const ownZones = new Set(), ownAdj = new Set(), fleetZones = new Set(), fleetAdj = new Set(), portZones = new Set();
    for (const z of geo.zones) {
      for (const pid of z.ports) {
        const p = state.provinces[pid];
        if (p && (p.owner === viewer || p.controller === viewer || (me && (me.alliances || []).includes(p.controller)))) { ownZones.add(z.id); break; }
      }
    }
    for (const zid of ownZones) { const z = geo.zoneById[zid]; if (z) for (const nb of z.adjacent) ownAdj.add(nb); }
    for (const f of state.navies || []) {
      if (f.dead || fleetShips(f) <= 0) continue;
      const friendly = f.owner === viewer || (me && (me.alliances || []).includes(f.owner));
      if (!friendly) continue;
      fleetZones.add(f.loc); portZones.add(f.loc);
      const fz = geo.zoneById[f.loc]; if (fz) for (const nb of fz.adjacent) fleetAdj.add(nb);
    }
    info = { key: ownKey, ownZones, ownAdj, fleetZones, fleetAdj, portZones };
    cache.map[viewer] = info;
    return info;
  }
  function zoneNavalIntel(state, viewer, zoneId) {
    if (!viewer || !zoneId) return 0;
    const v = observerNavalVision(state, viewer);
    if (v.fleetZones.has(zoneId) || v.ownZones.has(zoneId)) return 2;
    if (v.fleetAdj.has(zoneId) || v.ownAdj.has(zoneId)) return 1;
    return 0;
  }
  // 国家级海军战略情报等级（用于谍网、海军行动与情报档案）
  function navalIntelLevel(state, viewer, targetId) {
    if (!viewer || !targetId) return 3;
    if (viewer === targetId) return 3;
    const n = nationOf(state, viewer);
    if (!n) return 3;
    if (navalRevealActive(state, viewer, targetId)) return 3;
    const p = networkPower(state, viewer, targetId);
    if (p >= 55) return 3;
    if (navalWatchActive(state, viewer, targetId) || p >= INTEL.REVEAL) return 2;
    if (p >= 10 || atWar(state, viewer, targetId) || areAllied(state, viewer, targetId)) return 1;
    return 0;
  }
  function fleetIntelLevel(state, viewer, fleet) {
    if (!fleet || fleet.dead || fleetShips(fleet) <= 0) return 0;
    if (!viewer || fleet.owner === viewer) return 3;
    if (areAllied(state, viewer, fleet.owner)) return 3;
    return Math.max(navalIntelLevel(state, viewer, fleet.owner), zoneNavalIntel(state, viewer, fleet.loc));
  }
  function fleetIntelContact(state, viewer, fleet) {
    const level = fleetIntelLevel(state, viewer, fleet);
    if (level <= 0) return null;
    const ships = fleetShips(fleet);
    const base = { level, fleetId: fleet.id, owner: fleet.owner, zone: fleet.loc, name: level >= 2 ? fleet.name : '不明舰队', ships };
    if (level === 1) {
      base.shipsBand = ships <= 3 ? '1–3 艘' : ships <= 8 ? '4–8 艘' : ships <= 15 ? '9–15 艘' : '15 艘以上';
      base.note = '瞭望报告：规模为估算值';
      return base;
    }
    const strength = fleetStrength(state, fleet);
    base.comp = Object.assign({}, fleet.ships);
    base.admiral = fleet.admiral ? { name: fleet.admiral.name, bonus: fleet.admiral.bonus } : null;
    base.strengthBand = Math.round(strength * 0.85) + '–' + Math.round(strength * 1.15);
    base.sailing = !!(fleet.order && fleet.order.path && fleet.order.path.length);
    base.sailingTo = base.sailing ? fleet.order.to : null;
    base.carryingArmy = !!fleet.landingArmy;
    if (level >= 3) {
      base.strength = Math.round(strength);
      base.morale = Math.round(fleet.morale == null ? 70 : fleet.morale);
      base.mission = fleet.mission || null;
      base.order = fleet.order ? { to: fleet.order.to, hopsLeft: fleet.order.path ? fleet.order.path.length : 0 } : null;
      base.landingArmy = fleet.landingArmy || null;
      base.shipsExact = true;
    }
    return base;
  }
  function navyVisibleTo(state, viewer, fleet) {
    return fleetIntelLevel(state, viewer, fleet) > 0;
  }
  // 海军情报档案：给密探院“海军情报”页签与海域面板使用
  function navalIntelReport(state, viewer) {
    const geo = seaGeo(state);
    const zones = geo.zones.map(z => ({ id: z.id, name: z.name, level: zoneNavalIntel(state, viewer, z.id), known: [] }));
    const zmap = {};
    for (const z of zones) zmap[z.id] = z;
    const targets = {};
    for (const f of state.navies || []) {
      if (f.dead || fleetShips(f) <= 0 || f.owner === viewer) continue;
      const lvl = fleetIntelLevel(state, viewer, f);
      if (lvl <= 0) continue;
      const z = zmap[f.loc]; if (z) { const c = fleetIntelContact(state, viewer, f); if (c) z.known.push(c); }
      const t = targets[f.owner] || (targets[f.owner] = { id: f.owner, level: 0, fleets: 0, ships: 0, knownFleets: [] });
      t.level = Math.max(t.level, lvl);
      if (lvl >= 2) { t.fleets++; t.ships += fleetShips(f); t.knownFleets.push({ id: f.id, name: f.name, zone: f.loc, ships: fleetShips(f), strength: lvl >= 3 ? Math.round(fleetStrength(state, f)) : null, sailing: !!f.order, admiral: f.admiral ? f.admiral.name : null }); }
      else { t.band = (t.band || 0) + fleetShips(f); }
    }
    for (const o of Object.values(state.nations)) {
      if (!o.alive || o.id === viewer) continue;
      if (!(o.id in targets)) {
        const lvl = navalIntelLevel(state, viewer, o.id);
        if (lvl > 0) targets[o.id] = { id: o.id, level: lvl, fleets: 0, ships: 0, knownFleets: [], quiet: true };
        continue;
      }
      targets[o.id].level = Math.max(targets[o.id].level, navalIntelLevel(state, viewer, o.id));
    }
    return { zones, targets: Object.values(targets).sort((a, b) => b.level - a.level || b.ships - a.ships), levels: NAVAL_INTEL_LEVELS, coverage: zones.filter(z => z.level > 0).length };
  }
  function fleetIntelCanSee(state, viewer, fleet) { return fleetIntelLevel(state, viewer, fleet) > 0; }
  let _navyRevSeq = 0;
  function bumpNavyRev(state) { state._navyRev = (state._navyRev || 0) + 1; }
  function aiNavy(state, n) {
    const cc = coastalCount(state, n.id);
    if (cc <= 0) return;
    const cap = navalCap(state, n.id);
    const ships = totalShips(state, n.id);
    // 建造：保持一支与国力相称的舰队
    const target = Math.max(4, Math.round(cap * (n.persona && n.persona.aggr > 0.5 ? 0.62 : 0.42)));
    if (ships < Math.min(cap, target) && n.treasury > gold(180) && Math.random() < 0.22) {
      let type = Math.random() < 0.55 ? 'galley' : 'cog';
      if (n.tech.mil >= 10 && n.treasury > gold(460) && Math.random() < 0.30) type = 'galleon';
      else if (n.tech.mil >= 6 && n.treasury > gold(300) && Math.random() < 0.35) type = 'caravel';
      else if (n.tech.mil >= 4 && n.treasury > gold(320) && Math.random() < 0.40) type = 'carrack';
      buildShip(state, n.id, type);
    }
    // 招募提督
    const fleets = naviesOf(state, n.id);
    if (fleets.length && n.treasury > gold(260) && Math.random() < 0.06) {
      const noAdm = fleets.filter(f => !f.admiral).sort((a, b) => fleetShips(b) - fleetShips(a))[0];
      if (noAdm) recruitAdmiral(state, noAdm.id, n.id);
    }
    // 战时调动：驶向敌方海岸以执行封锁，或拦截处于同一海域的敌军
    const wars = warsOf(state, n.id);
    if (!wars.length) {
      // 和平时期让舰队回到本国海域
      if (Math.random() < 0.08) {
        for (const f of fleets) {
          if (f.order) continue;
          const z = seaGeo(state).zoneById[f.loc];
          const home = z && z.ports.some(pid => state.provinces[pid].owner === n.id);
          if (!home) {
            const port = homePort(state, n.id);
            if (port) { const zs = seaGeo(state).provZones[port.id]; if (zs && zs.length) moveNavy(state, f.id, zs[0], n.id); }
          }
        }
      }
      return;
    }
    if (Math.random() > 0.35) return;
    const enemies = new Set();
    for (const w of wars) {
      for (const e of (w.attackers.includes(n.id) ? w.defenders : w.attackers)) if (state.nations[e] && state.nations[e].alive) enemies.add(e);
    }
    if (!enemies.size) return;
    const geo = seaGeo(state);
    const targets = [];
    for (const z of geo.zones) {
      let cnt = 0;
      for (const pid of z.ports) { const p = state.provinces[pid]; if (p && enemies.has(p.controller || p.owner)) cnt++; }
      if (cnt) targets.push([z, cnt]);
    }
    if (!targets.length) return;
    targets.sort((a, b) => b[1] - a[1]);
    for (const f of fleets) {
      if (f.order || Math.random() < 0.5) continue;
      // 若所在海域敌舰明显强于己方，则撤往邻近海域
      const here = geo.zoneById[f.loc];
      const hostileHere = (state.navies || []).filter(g => !g.dead && g.loc === f.loc && g.owner !== n.id && atWar(state, n.id, g.owner));
      const myStr = fleets.filter(x => x.loc === f.loc).reduce((s, x) => s + fleetStrength(state, x), 0);
      const theirStr = hostileHere.reduce((s, x) => s + fleetStrength(state, x), 0);
      if (theirStr > myStr * 1.2 && here && here.adjacent.length) {
        const safe = here.adjacent.find(nz => !(state.navies || []).some(g => !g.dead && g.loc === nz && atWar(state, n.id, g.owner)));
        if (safe) { moveNavy(state, f.id, safe, n.id); continue; }
      }
      // 驶向最肥的敌方海岸海域；若已在目标则不动
      const pick = targets[Math.floor(Math.random() * Math.min(3, targets.length))][0];
      if (pick.id !== f.loc) moveNavy(state, f.id, pick.id, n.id);
    }
  }

  /* ---------- 国家辅助 ---------- */
  const EMPTY_PROVS = [];
  const provIdxCache = new WeakMap();
  function bumpOwner(state) { state._ownRev = (state._ownRev || 0) + 1; state._tradeStats = null; }
  function bumpCtrl(state) { state._ctrlRev = (state._ctrlRev || 0) + 1; }
  function provIndex(state) {
    let c = provIdxCache.get(state);
    if (!c || c.ownRev !== (state._ownRev || 0)) {
      const byOwner = {};
      for (const p of state.provinces) (byOwner[p.owner] || (byOwner[p.owner] = [])).push(p);
      c = c || {};
      c.byOwner = byOwner; c.ownRev = state._ownRev || 0;
      provIdxCache.set(state, c);
    }
    return c;
  }
  function ctrlIndex(state) {
    const c = provIndex(state);
    if (c.ctrlRev !== (state._ctrlRev || 0)) {
      const byCtrl = {};
      for (const p of state.provinces) (byCtrl[p.controller] || (byCtrl[p.controller] = [])).push(p);
      c.byCtrl = byCtrl; c.ctrlRev = state._ctrlRev || 0;
    }
    return c;
  }
  function nationOf(state, id) { return state.nations[id]; }
  function provincesOf(state, id) { return provIndex(state).byOwner[id] || EMPTY_PROVS; }
  function totalDev(state, id) { return provincesOf(state, id).reduce((s, p) => s + p.dev, 0); }
  function regimentsOf(state, id) { return state.armies.filter(a => a.owner === id && !a.dead).reduce((s, a) => s + (a.reg.inf || 0) + (a.reg.cav || 0) + (a.reg.art || 0) + (a.reg.spec || 0), 0); }
  function forceLimit(state, id) {
    const n = nationOf(state, id);
    if (!n) return 0;
    return 8 + Math.round(totalDev(state, id) * 0.14) + (n.tech.mil - 1);
  }
  function relKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  function getRel(state, a, b) { return state.relations[relKey(a, b)] || 0; }
  function addRel(state, a, b, v) {
    const k = relKey(a, b);
    state.relations[k] = clamp((state.relations[k] || 0) + v, -200, 200);
  }
  function areAllied(state, a, b) {
    if (a === b) return true;
    const n = nationOf(state, a);
    return !!(n && n.alliances.includes(b));
  }
  function atWar(state, a, b) {
    if (a === b) return false;
    return state.wars.some(w =>
      (w.attackers.includes(a) && w.defenders.includes(b)) ||
      (w.defenders.includes(a) && w.attackers.includes(b)));
  }
  function warBetween(state, a, b) {
    return state.wars.find(w =>
      (w.attackers.includes(a) && w.defenders.includes(b)) ||
      (w.defenders.includes(a) && w.attackers.includes(b)));
  }
  function warsOf(state, id) { return state.wars.filter(w => w.attackers.includes(id) || w.defenders.includes(id)); }
  function truceActive(state, a, b) { return (state.truces[relKey(a, b)] || 0) > state.turn; }

  function dateOf(turn) {
    return { y: D.START_YEAR + Math.floor(turn / 12), m: turn % 12 };
  }
  function dateStr(turn) { const d = dateOf(turn); return d.y + '年' + D.MONTHS[d.m]; }

  /* ---------- V2：统治者、修正、阶层 ---------- */
  function rulerName(culture, used) {
    const pool = D.RULER_NAMES[culture] || D.RULER_NAMES.ald;
    let name = pool[Math.floor(Math.random() * pool.length)];
    let guard = 0;
    while (used && used.has(name) && guard++ < 20) name = pool[Math.floor(Math.random() * pool.length)];
    if (used) used.add(name);
    return name;
  }
  function rollRulerTraits() {
    const pool = (D.RULER_TRAITS || []).slice();
    const traits = [];
    if (pool.length) {
      traits.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
      if (Math.random() < 0.26 && pool.length) traits.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
    }
    return traits;
  }
  function makeRuler(culture, ageMin, ageMax, used) {
    return {
      name: rulerName(culture, used),
      age: ageMin + Math.floor(Math.random() * (ageMax - ageMin + 1)),
      adm: 2 + Math.floor(Math.random() * 4),
      dip: 2 + Math.floor(Math.random() * 4),
      mil: 2 + Math.floor(Math.random() * 4),
      traits: rollRulerTraits()
    };
  }
  function makeHeir(culture, used, claim) {
    return {
      name: rulerName(culture, used),
      age: Math.floor(Math.random() * 16),
      claim: claim || (55 + Math.floor(Math.random() * 35))
    };
  }
  function makeAdvisor(state, role) {
    const roleDef = D.ADVISOR_ROLES[role] || D.ADVISOR_ROLES.adm;
    const lvl = 1 + Math.floor(Math.random() * 3);
    const name = D.ADVISOR_NAMES[Math.floor(Math.random() * D.ADVISOR_NAMES.length)];
    const trait = D.ADVISOR_TRAITS[Math.floor(Math.random() * D.ADVISOR_TRAITS.length)];
    const mods = role === 'adm' ? { tax: 0.018 + lvl * 0.014, buildCost: -lvl * 0.012 } :
      role === 'dip' ? { trade: 0.018 + lvl * 0.014, ae: -lvl * 0.018 } :
      { discipline: 0.008 * lvl, manpower: 0.018 * lvl };
    const bonus = role === 'adm' ? `税收 +${((mods.tax) * 100).toFixed(1)}% · 建筑费用 ${(mods.buildCost * 100).toFixed(1)}%` :
      role === 'dip' ? `贸易 +${((mods.trade) * 100).toFixed(1)}% · 恶名 -${Math.abs(mods.ae * 100).toFixed(1)}%` :
      `纪律 +${(mods.discipline * 100).toFixed(1)}% · 人力 +${(mods.manpower * 100).toFixed(1)}%`;
    return { id: 'adv' + (state.nextAdvisorId++), role, name, level: lvl, title: roleDef.titles[lvl - 1], trait, mods, bonus,
      cost: gold(55 + lvl * 35), salary: (0.6 + lvl * 0.45) * GOLD };
  }
  function refreshAdvisorPool(state, id) {
    const n = nationOf(state, id);
    if (!n) return [];
    if (!n.advisorPool) n.advisorPool = [];
    while (n.advisorPool.length < 3) {
      const have = new Set(n.advisorPool.map(a => a.role));
      const role = ['adm', 'dip', 'mil'].find(r => !have.has(r)) || ['adm', 'dip', 'mil'][n.advisorPool.length % 3];
      const used = new Set(n.advisorPool.map(a => a.name).concat((n.advisors || []).filter(Boolean).map(a => a.name)));
      let cand = makeAdvisor(state, role);
      for (let i = 0; i < 12 && used.has(cand.name); i++) cand = makeAdvisor(state, role);
      n.advisorPool.push(cand);
    }
    return n.advisorPool;
  }
  function hireAdvisor(state, id, index) {
    const n = nationOf(state, id);
    if (!n) return { ok: false, msg: '国家不存在' };
    const cand = (n.advisorPool || [])[Number(index)];
    if (!cand) return { ok: false, msg: '候选人已离开宫廷' };
    const slot = (n.advisors || []).findIndex(x => !x);
    if (slot < 0) return { ok: false, msg: '三个枢密席位都已有人' };
    if (n.treasury < cand.cost) return { ok: false, msg: '国库不足以支付任命金' };
    n.treasury -= cand.cost;
    n.advisors[slot] = cand;
    n.advisorPool.splice(Number(index), 1);
    refreshAdvisorPool(state, id);
    return { ok: true, msg: cand.name + ' 已出任' + cand.title };
  }
  function dismissAdvisor(state, id, slot) {
    const n = nationOf(state, id);
    if (!n || !n.advisors || !n.advisors[Number(slot)]) return { ok: false, msg: '席位为空' };
    const a = n.advisors[Number(slot)];
    n.advisors[Number(slot)] = null;
    return { ok: true, msg: a.name + ' 已离开宫廷' };
  }
  function emptyMods() {
    return {
      tax: 0, production: 0, trade: 0, manpower: 0, discipline: 0, armyCost: 0,
      buildCost: 0, techCost: 0, tolerance: 0, missionary: 0, unrest: 0, ae: 0,
      prestige: 0, legitimacy: 0, corruption: 0, interest: 0, attrition: 0,
      roughTerrain: 0, cavPower: 0, fortDef: 0, religiousUnity: 0, devCost: 0,
      navyPower: 0, navyCost: 0, techGain: 0
    };
  }
  function addMods(target, src, scale) {
    if (!src) return target;
    const k = scale == null ? 1 : scale;
    for (const key in src) {
      if (typeof src[key] === 'number') target[key] = (target[key] || 0) + src[key] * k;
    }
    return target;
  }
  const TECH_MAX = D.TECH_MAX || 16;
  const TECH_PENALTY_RATE = 0.15;
  function techTrackDef(track) { return (D.TECH_TRACKS || {})[track] || null; }
  function techLevelEntry(n, track, lv) {
    const td = techTrackDef(track);
    if (!td || !td.levels) return null;
    return td.levels[clamp((lv | 0) - 1, 0, td.levels.length - 1)] || null;
  }
  function techUnlockMods(n) {
    const m = {};
    for (const track of ['adm', 'dip', 'mil']) {
      const td = techTrackDef(track); if (!td) continue;
      const lv = clamp((n.tech && n.tech[track]) || 1, 1, TECH_MAX);
      for (let i = 0; i < lv && i < td.levels.length; i++) addMods(m, td.levels[i].mods);
    }
    return m;
  }
  function ideasUnlocked(n) {
    const maxTech = Math.max(n.tech.adm, n.tech.dip, n.tech.mil);
    return 1 + (maxTech >= 4 ? 1 : 0) + (maxTech >= 8 ? 1 : 0) + (maxTech >= 12 ? 1 : 0);
  }
  function ideaSlots(n) {
    const maxTech = Math.max(n.tech.adm, n.tech.dip, n.tech.mil);
    return clamp(1 + Math.floor((maxTech - 1) / 4), 1, 4);
  }
  function computeMods(state, n) {
    const m = emptyMods();
    const gov = D.GOVERNMENTS[n.government];
    if (gov) addMods(m, gov.mods);
    addMods(m, techUnlockMods(n));
    const unlocked = ideasUnlocked(n);
    for (let i = 0; i < unlocked; i++) {
      const idea = n.ideas && n.ideas[i];
      if (idea) addMods(m, idea.mods);
    }
    // 已采纳理念组：逐条理念 + 全部完成后的组奖励
    for (const gs of (n.ideaGroups || [])) {
      const gd = (D.IDEA_GROUPS || []).find(x => x.id === gs.id);
      if (!gd) continue;
      for (let i = 0; i < Math.min(gs.unlocked || 0, gd.ideas.length); i++) addMods(m, gd.ideas[i].mods);
      if ((gs.unlocked || 0) >= gd.ideas.length) addMods(m, gd.bonusMods);
    }
    for (const key in n.laws) {
      const law = D.LAWS[key];
      if (!law) continue;
      const opt = law.options.find(o => o.id === n.laws[key]);
      if (opt) addMods(m, opt.mods);
    }
    for (const gid of (n.greatWorks || [])) {
      const gw = D.GREAT_WORKS[gid];
      if (gw) addMods(m, gw.mods);
    }
    // 已接纳的时代思潮提供各自修正
    for (const inst of (D.INSTITUTIONS || [])) {
      if (n.institutionDone && n.institutionDone[inst.id] && inst.mods) addMods(m, inst.mods);
    }
    // 阶层：忠诚高给加成，低给惩罚
    const est = n.estates;
    if (est) {
      if (est.nobles.loyalty >= 60) m.manpower += 0.05;
      if (est.nobles.loyalty < 35) m.unrest += 0.05;
      if (est.clergy.loyalty >= 60) { m.tolerance += 1; m.religiousUnity += 3; }
      if (est.clergy.loyalty < 35) m.religiousUnity -= 4;
      if (est.burghers.loyalty >= 60) { m.trade += 0.08; m.tax += 0.03; }
      if (est.burghers.loyalty < 35) m.tax -= 0.05;
      if (est.commons.loyalty >= 60) m.production += 0.06;
      if (est.commons.loyalty < 35) m.unrest += 0.08;
    }
    // 枢密顾问
    for (const adv of (n.advisors || [])) {
      if (adv) addMods(m, adv.mods);
    }
    // 统治者能力：轻微加成
    if (n.ruler) {
      m.tax += (n.ruler.adm - 3) * 0.012;
      m.trade += (n.ruler.dip - 3) * 0.012;
      m.discipline += 0.02 + (n.ruler.mil - 3) * 0.006;
      for (const tid of (n.ruler.traits || [])) {
        const tr = (D.RULER_TRAITS || []).find(t => t.id === tid);
        if (tr) addMods(m, tr.mods);
      }
    }
    // V25：国策永久修正
    if (n.focusMods) addMods(m, n.focusMods);
    // 合法性
    m.tax += (n.legitimacy - 50) * 0.0012;
    m.unrest -= (n.legitimacy - 50) * 0.0015;
    return m;
  }
  function modsOf(state, n) {
    if (!n) return emptyMods();
    if (state._modsTurn !== state.turn) { state._mods = {}; state._modsTurn = state.turn; }
    if (!state._mods[n.id]) state._mods[n.id] = computeMods(state, n);
    return state._mods[n.id];
  }
  function invalidateMods(state) { state._mods = {}; state._modsTurn = -1; }

  /* ---------- V26：国策树 2.0（取代任务系统） ----------
     每国一棵独立国策树：政务 / 产业 / 军事 / 邦交 + 第五分支（沿海为海权、内陆为文教），
     每支 5 级共 25 项，底部另有 2 项互斥的「国运终章」国策，共 27 项。
     词库按 8 大文化圈区分，节点名内置国名，44 国互不重复；奖励含永久修正、即时资源、舰船、宣称与首都发展。 */
  const FOCUS_TREE_VERSION = 26;
  const FOCUS_TIER_MONTHS = [4, 5, 6, 7, 9];
  const FOCUS_CAP_MONTHS = 10;
  const FOCUS_KIND_NAMES = { gov: '王权与政务', econ: '产业与商贸', mil: '军事与军团', dip: '邦交与谋略', navy: '海权与航海', faith: '信仰与文教', cap: '国运终章' };
  const FOCUS_KIND_COLORS = { gov: '#d4b062', econ: '#7fae6e', mil: '#c86152', dip: '#5a8fc0', navy: '#4aa3ad', faith: '#a07abd', cap: '#d8a84e' };
  const FOCUS_KIND_DESC = { gov: '税收、法典与王权', econ: '工坊、商路与国库', mil: '军团、要塞与纪律', dip: '使节、盟约与谋略', navy: '港口、舰队与制海权', faith: '信仰、学府与文教' };
  const FOCUS_ICONS = {
    gov: ['♛', '⚖', '📜', '🏛', '👑'],
    econ: ['💰', '⚒', '🏗', '🌾', '💎'],
    mil: ['⚔', '🛡', '🏰', '🎖', '⚔'],
    dip: ['🕊', '💍', '🗝', '📚', '🤝'],
    navy: ['🔭', '⚓', '🏴', '⛵', '🚢'],
    faith: ['🕯', '📖', '⚖', '🏛', '🌟'],
    cap: ['👑', '🌟']
  };
  const FOCUS_TIER_NAMES = ['奠基', '兴盛', '成制', '鼎新', '大成'];
  const FOCUS_FLAVOR = {
    gov: [
      '清丈田亩与户籍，把散落于采邑的税粮重新登记入册',
      '收回贵族私设的关卡与铸币权，让王命通行于每一处领地',
      '颁行统一法典，以成文律条约束领主、行会与地方议会',
      '设立常备中枢与巡回法官，使边远城镇也能直达天听',
      '重塑君臣秩序，将立法、财权与军令尽收于王座之下'
    ],
    econ: [
      '扩建城镇集市并统一度量衡，让农夫与工匠都能公平交易',
      '以特许状扶持行会与工坊，鼓励匠人改进工具与工艺',
      '修筑官道与驿站，把内陆产地与港口市镇连成一体',
      '设商路专员与关税公署，打通邻邦商道并招徕外邦客商',
      '推行重商国策，以出口、航运与金银储备筑起富强之基'
    ],
    mil: [
      '整编地方征召兵，按旗队与百人队登记壮丁、马匹与军械',
      '设立军械工坊与粮秣仓，让边军不再缺甲少粮',
      '修缮边境堡垒与烽燧，将每一处隘口都变成难越的屏障',
      '创立参谋与斥候制度，使军团行进、扎营与会战皆有章法',
      '组建直属于王座的精锐主力，以严明纪律与重甲震慑四邻'
    ],
    dip: [
      '遣使携礼物与书信周游列国，重新打通宫廷之间的言辞之路',
      '以联姻与收养缔结血缘纽带，让盟约在婚宴与洗礼中生根',
      '在列国宫廷安插密友与眼线，织起一张互通消息的密约之网',
      '兴办译馆与外交学院，培养通晓列国律法与语言的新式使节',
      '以威望与利益号召诸邦，缔结由本国主导的霸主盟约'
    ],
    navy: [
      '沿海设灯塔与瞭望哨，记录每一支经过近海的船队',
      '扩建船坞与码头，让桨帆船与柯克船能常年停泊补给',
      '颁行私掠特许状，鼓励船长在敌国航道上夺取商船',
      '演练风帆编队与接舷战法，使舰队在远海也能保持阵型',
      '建造装备重炮的远洋主力舰，将本国旗帜插遍大洋'
    ],
    faith: [
      '修缮城镇教堂与乡间小堂，让布道声重新回荡在街巷之间',
      '在修道院与寺院中设学校，教导识字、算学与典籍',
      '召集学者厘定正典，统一仪礼并消弭教义纷争',
      '在各大城镇兴建学府与译馆，招揽四海学者讲学辩论',
      '以文教昌明吸引朝圣者与求学者，使都城成为文明灯塔'
    ]
  };
  const FOCUS_PACK_AFF = {
    feudal: { gov: 1.10, econ: 0.95, mil: 1.08, dip: 1.00, navy: 0.95, faith: 1.05 },
    norse: { gov: 0.95, econ: 1.00, mil: 1.10, dip: 0.98, navy: 1.15, faith: 1.00 },
    merchant: { gov: 1.00, econ: 1.15, mil: 0.95, dip: 1.08, navy: 1.12, faith: 1.00 },
    desert: { gov: 1.02, econ: 1.08, mil: 1.00, dip: 1.02, navy: 1.05, faith: 1.08 },
    steppe: { gov: 0.98, econ: 0.98, mil: 1.18, dip: 1.00, navy: 0.90, faith: 1.00 },
    tribal: { gov: 0.98, econ: 1.00, mil: 1.10, dip: 0.98, navy: 0.95, faith: 1.05 },
    holy: { gov: 1.05, econ: 1.00, mil: 1.02, dip: 1.08, navy: 0.95, faith: 1.15 },
    sea: { gov: 1.05, econ: 1.05, mil: 1.00, dip: 1.05, navy: 1.20, faith: 1.00 }
  };
  function focusPackFor(def) {
    for (const key in D.FOCUS_PACKS || {}) { const pk = D.FOCUS_PACKS[key]; if (pk.cultures && pk.cultures.includes(def.culture)) return { key, pack: pk }; }
    return { key: 'feudal', pack: (D.FOCUS_PACKS || {}).feudal || { label: '王国', trait: '古老传统', branches: {}, cap: {} } };
  }
  function focusStrHash(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff; return h; }
  function focusRound3(v) { return Math.round(v * 1000) / 1000; }
  function buildFocusTree(state, n) {
    const def = D.NATIONS.find(x => x.id === n.id) || { id: n.id, name: n.name, short: n.short, culture: n.culture, government: n.government, military: 3, island: false, persona: n.persona || {} };
    const pkInfo = focusPackFor(def), pk = pkInfo.pack;
    const capP = state.provinces && state.provinces[n.capital];
    const capName = capP ? capP.name : (n.name || '都城');
    const rulerName = n.ruler && n.ruler.name ? n.ruler.name : '君主';
    let coastal = !!def.island || n.government === 'maritime';
    if (!coastal) { try { coastal = !!homePort(state, n.id); } catch (e) { coastal = false; } }
    const fifth = coastal ? 'navy' : 'faith';
    const kinds = ['gov', 'econ', 'mil', 'dip', fifth];
    const h = focusStrHash(n.id + '|focus26');
    const v = 0.90 + (h % 31) / 100; // 0.90–1.20 每国数值略有不同
    const aff = FOCUS_PACK_AFF[pkInfo.key] || {};
    const cultureName = (D.CULTURES && D.CULTURES[def.culture] && D.CULTURES[def.culture].name) || def.culture || '本土';
    const religionName = (D.RELIGIONS && D.RELIGIONS[n.religion] && D.RELIGIONS[n.religion].name) || '传统信仰';
    const govName = (D.GOVERNMENTS && D.GOVERNMENTS[n.government] && D.GOVERNMENTS[n.government].name) || '宫廷';
    const packTrait = pk.trait || '古老传统';
    const fill = (tpl) => String(tpl || '').replace(/\{N\}/g, n.short).replace(/\{C\}/g, capName).replace(/\{R\}/g, rulerName);
    const branches = kinds.map(k => ({ id: k, name: FOCUS_KIND_NAMES[k], color: FOCUS_KIND_COLORS[k], icon: FOCUS_ICONS[k][0], desc: FOCUS_KIND_DESC[k] }));
    const capstones = [
      { id: 'hegemon', name: '霸业终章', color: '#c96a52', icon: '👑', desc: '以铁腕与威望重塑秩序' },
      { id: 'golden', name: '盛世终章', color: '#d9b45f', icon: '🌟', desc: '以财富与文教缔造黄金时代' }
    ];
    const descTail = (seed) => {
      const t = (h + seed) % 3;
      if (t === 0) return `${rulerName}在${capName}亲颁诏书，命${cultureName}贵胄与${govName}诸署协力推行，让${packTrait}真正化作王国立身之本。`;
      if (t === 1) return `此策由${rulerName}钦定，以${capName}为中枢，动员${religionName}教士与地方长老共襄盛举，使${packTrait}的荣光重现于${n.short}全境。`;
      return `诏令自${capName}传遍${n.short}全境：${rulerName}借${cultureName}旧制与${religionName}礼法凝聚人心，让${packTrait}成为${pk.label || '王国'}的立国之基。`;
    };
    const nodes = [];
    for (const k of kinds) {
      for (let tier = 0; tier < 5; tier++) {
        const id = `${n.id}_${k}_${tier}`;
        const nameTpl = pk.branches && pk.branches[k] && pk.branches[k][tier];
        const rawName = fill(nameTpl || `${n.short}${FOCUS_KIND_NAMES[k]}·${FOCUS_TIER_NAMES[tier]}`);
        const a = v * (aff[k] || 1);
        const fx = { mods: {} }; const parts = [];
        const addPct = (key, val, label) => { val = focusRound3(val); if (!val) return; fx.mods[key] = focusRound3((fx.mods[key] || 0) + val); parts.push(`${label} ${val >= 0 ? '+' : ''}${(val * 100).toFixed(1)}%`); };
        const addFlat = (key, val, label) => { val = focusRound3(val); if (!val) return; fx.mods[key] = focusRound3((fx.mods[key] || 0) + val); parts.push(`${label} ${val >= 0 ? '+' : ''}${val}`); };
        const addGain = (key, val, label) => { val = Math.round(val); if (!val) return; fx[key] = (fx[key] || 0) + val; parts.push(`${label} +${val}`); };
        const addPoints = (key, val) => { val = Math.round(val); if (!val) return; fx.points = fx.points || {}; fx.points[key] = (fx.points[key] || 0) + val; parts.push(`${key === 'adm' ? '行政点' : key === 'dip' ? '外交点' : '军事点'} +${val}`); };
        const addShip = (t, cnt) => { fx.ships = fx.ships || {}; fx.ships[t] = (fx.ships[t] || 0) + cnt; parts.push(`获赠 ${cnt} 艘${SHIP_TYPES[t].name}`); };
        const addClaim = () => { fx.claimNeighbor = true; parts.push('获得一块邻国省份的宣称'); };
        if (k === 'gov') {
          if (tier === 0) { addPct('tax', 0.03 * a, '税收修正'); addGain('gold', 70 * a, '国库'); }
          else if (tier === 1) { addGain('stability', 1, '稳定度'); addGain('legitimacy', 8 * a, '合法性'); addPct('devCost', -0.05 * a, '发展花费'); }
          else if (tier === 2) { addPct('tax', 0.04 * a, '税收修正'); addPct('buildCost', -0.06 * a, '建造花费'); addPct('techGain', 0.04 * a, '科技积累'); addPoints('adm', 45 * a); }
          else if (tier === 3) { addGain('legitimacy', 12 * a, '合法性'); addPct('unrest', -0.03 * a, '全国动乱'); addFlat('tolerance', 1, '宗教宽容'); fx.corruption = -Math.round(5 * a); parts.push(`腐败 -${Math.abs(fx.corruption)}`); }
          else { addPct('tax', 0.06 * a, '税收修正'); addPct('techCost', -0.05 * a, '科技花费'); addPct('unrest', -0.04 * a, '全国动乱'); addGain('prestige', 15 * a, '威望'); addGain('gold', 160 * a, '国库'); addPoints('adm', 60 * a); }
        } else if (k === 'econ') {
          if (tier === 0) { addPct('production', 0.04 * a, '生产修正'); addGain('gold', 70 * a, '国库'); }
          else if (tier === 1) { addPct('buildCost', -0.06 * a, '建造花费'); addPct('trade', 0.04 * a, '贸易修正'); addGain('gold', 60 * a, '国库'); }
          else if (tier === 2) { addPct('production', 0.05 * a, '生产修正'); addPct('devCost', -0.06 * a, '发展花费'); addGain('gold', 90 * a, '国库'); }
          else if (tier === 3) { addPct('trade', 0.07 * a, '贸易修正'); addPct('tax', 0.03 * a, '税收修正'); addPct('techGain', 0.03 * a, '科技积累'); addGain('gold', 110 * a, '国库'); }
          else { addPct('production', 0.07 * a, '生产修正'); addPct('trade', 0.08 * a, '贸易修正'); addPct('buildCost', -0.08 * a, '建造花费'); fx.inflation = -Math.round(5 * a); parts.push(`通胀 -${Math.abs(fx.inflation)}`); addGain('gold', 200 * a, '国库'); addGain('stability', 1, '稳定度'); }
        } else if (k === 'mil') {
          if (tier === 0) { addGain('armyTradition', 10 * a, '陆军传统'); addPoints('mil', 40 * a); addGain('manpower', 3000 * a, '人力'); }
          else if (tier === 1) { addPct('discipline', 0.04 * a, '陆军纪律'); addPct('armyCost', -0.06 * a, '陆军维护'); addPoints('mil', 35 * a); }
          else if (tier === 2) { addPct('fortDef', 0.08 * a, '要塞防御'); addPct('roughTerrain', 0.05 * a, '复杂地形战力'); addPct('discipline', 0.03 * a, '陆军纪律'); addPoints('mil', 30 * a); }
          else if (tier === 3) { addPct('discipline', 0.05 * a, '陆军纪律'); addPct('armyCost', -0.07 * a, '陆军维护'); addPct('roughTerrain', 0.04 * a, '复杂地形战力'); addGain('armyTradition', 12 * a, '陆军传统'); addPoints('mil', 45 * a); }
          else { addPct('discipline', 0.07 * a, '陆军纪律'); addPct('armyCost', -0.10 * a, '陆军维护'); addPct('fortDef', 0.10 * a, '要塞防御'); addGain('armyTradition', 20 * a, '陆军传统'); addGain('manpower', 9000 * a, '人力'); addGain('prestige', 15 * a, '威望'); addPoints('mil', 60 * a); }
        } else if (k === 'dip') {
          if (tier === 0) { addPoints('dip', 45 * a); addGain('prestige', 8 * a, '威望'); addGain('allRel', 3, '全体关系'); }
          else if (tier === 1) { addGain('allRel', 4, '全体关系'); addPct('ae', -0.08 * a, '侵略扩张'); addGain('prestige', 8 * a, '威望'); }
          else if (tier === 2) { addPct('ae', -0.10 * a, '侵略扩张'); addPct('trade', 0.05 * a, '贸易修正'); addPoints('dip', 50 * a); addGain('prestige', 10 * a, '威望'); }
          else if (tier === 3) { addPct('techCost', -0.05 * a, '科技花费'); addPct('techGain', 0.05 * a, '科技积累'); addPoints('dip', 55 * a); addClaim(); }
          else { addGain('prestige', 22 * a, '威望'); addGain('allRel', 6, '全体关系'); addPct('ae', -0.15 * a, '侵略扩张'); addPct('trade', 0.07 * a, '贸易修正'); addGain('stability', 1, '稳定度'); addPoints('dip', 70 * a); addClaim(); }
        } else if (k === 'navy') {
          if (tier === 0) { addGain('navalTradition', 10 * a, '海军传统'); addPct('navyCost', -0.08 * a, '造舰花费'); addShip('cog', 1); }
          else if (tier === 1) { addPct('navyPower', 0.06 * a, '海军战力'); addPct('navyCost', -0.08 * a, '造舰花费'); addGain('navalTradition', 8 * a, '海军传统'); addShip('galley', 1); }
          else if (tier === 2) { addPct('navyPower', 0.07 * a, '海军战力'); addPct('navyCost', -0.06 * a, '造舰花费'); addGain('navalTradition', 10 * a, '海军传统'); addGain('gold', 90 * a, '国库'); addShip('carrack', 1); }
          else if (tier === 3) { addPct('navyPower', 0.08 * a, '海军战力'); addPct('navyCost', -0.08 * a, '造舰花费'); addGain('navalTradition', 12 * a, '海军传统'); addPoints('mil', 50 * a); addShip('carrack', 1); }
          else { addPct('navyPower', 0.12 * a, '海军战力'); addPct('navyCost', -0.12 * a, '造舰花费'); addGain('navalTradition', 20 * a, '海军传统'); addGain('prestige', 15 * a, '威望'); addShip('galleon', 1); addShip('carrack', 1); addGain('gold', 120 * a, '国库'); }
        } else { // faith
          if (tier === 0) { addFlat('tolerance', 1, '宗教宽容'); addFlat('religiousUnity', 4, '宗教统一'); addGain('stability', 1, '稳定度'); }
          else if (tier === 1) { addPct('techGain', 0.06 * a, '科技积累'); addPoints('adm', 45 * a); addGain('legitimacy', 8 * a, '合法性'); }
          else if (tier === 2) { addFlat('tolerance', 2, '宗教宽容'); addPct('unrest', -0.03 * a, '全国动乱'); addFlat('religiousUnity', 5, '宗教统一'); addGain('prestige', 10 * a, '威望'); }
          else if (tier === 3) { addPct('techCost', -0.05 * a, '科技花费'); addPct('techGain', 0.05 * a, '科技积累'); addPct('devCost', -0.05 * a, '发展花费'); addPoints('adm', 55 * a); addGain('devCapital', 4, '首都发展度'); }
          else { addPct('techGain', 0.08 * a, '科技积累'); addFlat('tolerance', 2, '宗教宽容'); addPct('unrest', -0.04 * a, '全国动乱'); addGain('prestige', 18 * a, '威望'); addGain('legitimacy', 12 * a, '合法性'); addGain('stability', 1, '稳定度'); addGain('devCapital', 6, '首都发展度'); }
        }
        if (!parts.length) parts.push('王国威望 +1');
        const desc = `${FOCUS_FLAVOR[k][tier]}。${descTail(tier * 7 + k.charCodeAt(0))}`;
        nodes.push({ id, branch: k, tier, name: rawName, desc, icon: FOCUS_ICONS[k][tier], months: FOCUS_TIER_MONTHS[tier], req: tier > 0 ? [`${n.id}_${k}_${tier - 1}`] : [], fx, fxText: parts, done: false });
      }
    }
    // 互斥的国运终章：完成任意两条分支的终章后二选一
    const finals = kinds.map(k => `${n.id}_${k}_4`);
    const capDefs = [
      { key: 'hegemon', idx: 0, fx: { mods: {} }, parts: [] },
      { key: 'golden', idx: 1, fx: { mods: {} }, parts: [] }
    ];
    for (const c of capDefs) {
      const fx = c.fx, parts = c.parts, a = v * 1.06;
      const addPct = (key, val, label) => { val = focusRound3(val); fx.mods[key] = focusRound3((fx.mods[key] || 0) + val); parts.push(`${label} ${val >= 0 ? '+' : ''}${(val * 100).toFixed(1)}%`); };
      const addGain = (key, val, label) => { val = Math.round(val); fx[key] = (fx[key] || 0) + val; parts.push(`${label} +${val}`); };
      if (c.key === 'hegemon') {
        addPct('discipline', 0.06 * a, '陆军纪律'); addPct('armyCost', -0.08 * a, '陆军维护'); addPct('ae', -0.10 * a, '侵略扩张');
        addGain('prestige', 25 * a, '威望'); addGain('armyTradition', 20 * a, '陆军传统'); addGain('stability', 1, '稳定度');
        addGain('manpower', 12000 * a, '人力'); fx.points = { mil: Math.round(80 * a) }; parts.push(`军事点 +${fx.points.mil}`);
        fx.claimNeighbor = true; parts.push('获得一块邻国省份的宣称');
      } else {
        addPct('tax', 0.08 * a, '税收修正'); addPct('production', 0.08 * a, '生产修正'); addPct('trade', 0.10 * a, '贸易修正');
        addPct('techGain', 0.10 * a, '科技积累'); addPct('devCost', -0.08 * a, '发展花费');
        addGain('prestige', 20 * a, '威望'); addGain('stability', 1, '稳定度'); addGain('gold', 250 * a, '国库');
        fx.inflation = -8; parts.push('通胀 -8'); fx.points = { adm: Math.round(80 * a) }; parts.push(`行政点 +${fx.points.adm}`);
      }
    }
    nodes.push({
      id: `${n.id}_cap_hegemon`, branch: 'cap', capKey: 'hegemon', tier: 5,
      name: fill((pk.cap && pk.cap.hegemon) || `{N}铁冠霸业`), icon: FOCUS_ICONS.cap[0], months: FOCUS_CAP_MONTHS,
      desc: `以武力、威望与铁腕重塑大陆秩序，令列国在${n.short}的冠冕下俯首。${rulerName}于${capName}祭天誓师，${packTrait}化作赫赫兵威，${n.short}的旗帜将插遍四邻。`,
      req: [], reqAny: finals.slice(), reqAnyCount: 2, excludes: [`${n.id}_cap_golden`],
      fx: capDefs[0].fx, fxText: capDefs[0].parts, done: false
    });
    nodes.push({
      id: `${n.id}_cap_golden`, branch: 'cap', capKey: 'golden', tier: 5,
      name: fill((pk.cap && pk.cap.golden) || `{N}黄金盛世`), icon: FOCUS_ICONS.cap[1], months: FOCUS_CAP_MONTHS,
      desc: `以财富、文教与仁政缔造持久繁荣，让${n.short}之名成为黄金时代的代名词。${rulerName}广开商路、兴学重教，${capName}的钟声与商铃响彻${pk.label || '王国'}。`,
      req: [], reqAny: finals.slice(), reqAnyCount: 2, excludes: [`${n.id}_cap_hegemon`],
      fx: capDefs[1].fx, fxText: capDefs[1].parts, done: false
    });
    return { version: FOCUS_TREE_VERSION, pack: pkInfo.key, packLabel: pk.label, trait: packTrait, branches, capstones, nodes, current: null, progress: 0, completed: 0 };
  }
  function ensureFocusTree(state, n) {
    if (!n) return null;
    if (!n.focusTree || !Array.isArray(n.focusTree.nodes) || !n.focusTree.nodes.length || n.focusTree.version !== FOCUS_TREE_VERSION) {
      const old = n.focusTree && Array.isArray(n.focusTree.nodes) ? n.focusTree : null;
      const tree = buildFocusTree(state, n);
      // 旧存档迁移：保留已完成的前四层进度（按分支 + 层级匹配）
      if (old) {
        for (const nd of tree.nodes) {
          if (nd.branch === 'cap') continue;
          const was = old.nodes.find(x => x && x.done && x.branch === nd.branch && x.tier === nd.tier);
          if (was) nd.done = true;
        }
        tree.completed = tree.nodes.filter(x => x.done).length;
        const oldCur = old.current ? old.nodes.find(x => x && x.id === old.current) : null;
        if (oldCur && oldCur.branch !== 'cap' && !oldCur.done) {
          const cur = tree.nodes.find(x => x.branch === oldCur.branch && x.tier === oldCur.tier && !x.done);
          if (cur) { tree.current = cur.id; tree.progress = Math.min(old.progress || 0, cur.months - 1); }
        }
      }
      n.focusTree = tree;
    }
    if (!n.focusMods) n.focusMods = {};
    return n.focusTree;
  }
  function focusTreeOf(state, id) {
    const n = nationOf(state, id);
    return n ? ensureFocusTree(state, n) : null;
  }
  function focusNodeById(tree, id) { return tree && id ? tree.nodes.find(x => x.id === id) : null; }
  function focusNodeAvailable(tree, node) {
    if (!tree || !node || node.done) return false;
    if (node.excludes && node.excludes.length) {
      for (const eid of node.excludes) {
        const ex = focusNodeById(tree, eid);
        if (ex && (ex.done || tree.current === ex.id)) return false;
      }
    }
    if (!(node.req || []).every(rid => { const r = focusNodeById(tree, rid); return r && r.done; })) return false;
    if (node.reqAny && node.reqAny.length) {
      let cnt = 0;
      for (const rid of node.reqAny) { const r = focusNodeById(tree, rid); if (r && r.done) cnt++; }
      if (cnt < (node.reqAnyCount || 1)) return false;
    }
    return true;
  }
  function focusNodeExcluded(tree, node) {
    if (!tree || !node || !node.excludes) return false;
    for (const eid of node.excludes) {
      const ex = focusNodeById(tree, eid);
      if (ex && (ex.done || tree.current === ex.id)) return true;
    }
    return false;
  }
  function startFocus(state, focusId, actor) {
    const n = nationOf(state, actor);
    if (!n || !n.alive) return { ok: false, msg: '国家不存在' };
    const tree = ensureFocusTree(state, n);
    const node = focusNodeById(tree, focusId);
    if (!node) return { ok: false, msg: '未知国策' };
    if (node.done) return { ok: false, msg: '该节点国策已经完成' };
    if (node.excludes && node.excludes.some(eid => { const ex = focusNodeById(tree, eid); return ex && (ex.done || tree.current === ex.id); })) return { ok: false, msg: '该终章国策与已选道路互斥' };
    if (!focusNodeAvailable(tree, node)) {
      if (node.branch === 'cap') return { ok: false, msg: `需先完成任意 ${node.reqAnyCount || 1} 条分支的终章国策` };
      return { ok: false, msg: '前置国策尚未完成' };
    }
    if (tree.current === node.id) return { ok: true, unchanged: true, node, msg: `正在推进「${node.name}」` };
    const old = focusNodeById(tree, tree.current);
    if (old && old.branch === 'cap' && node.branch !== 'cap') {
      // 终章一旦启动便不可半途转投他线
      return { ok: false, msg: '国运终章已经启动，不可中途转向其他国策' };
    }
    tree.current = node.id; tree.progress = 0;
    if (n.id === state.playerId) {
      pushToast(state, old ? `国策转向：${old.name} → ${node.name}` : `开始国策：${node.name}（${node.months} 个月）`, 'info');
    }
    return { ok: true, node, msg: `开始推进国策「${node.name}」，预计 ${node.months} 个月完成` };
  }
  function applyFocusEffects(state, n, node) {
    const fx = node.fx || {};
    if (!n.focusMods) n.focusMods = {};
    if (fx.gold) n.treasury += fx.gold;
    if (fx.stability) n.stability = clamp((n.stability || 0) + fx.stability, -3, 3);
    if (fx.legitimacy) n.legitimacy = clamp((n.legitimacy || 0) + fx.legitimacy, 0, 100);
    if (fx.prestige) n.prestige = clamp((n.prestige || 0) + fx.prestige, 0, 100);
    if (fx.armyTradition) n.armyTradition = clamp((n.armyTradition || 0) + fx.armyTradition, 0, 100);
    if (fx.navalTradition) n.navalTradition = clamp((n.navalTradition || 0) + fx.navalTradition, 0, 100);
    if (fx.corruption) n.corruption = clamp((n.corruption || 0) + fx.corruption, 0, 60);
    if (fx.inflation) n.inflation = clamp((n.inflation || 0) + fx.inflation, 0, 30);
    if (fx.manpower) n.manpower = clamp((n.manpower || 0) + fx.manpower, 0, Math.max(n.manpower || 0, n.maxManpower || 0));
    if (fx.devCapital) {
      const cap = state.provinces[n.capital];
      if (cap) cap.dev = Math.min(DEV_CAP, cap.dev + fx.devCapital);
    }
    if (fx.points) for (const k of ['adm', 'dip', 'mil']) if (fx.points[k]) n.points[k] = (n.points[k] || 0) + fx.points[k];
    if (fx.mods) for (const k in fx.mods) if (typeof fx.mods[k] === 'number') n.focusMods[k] = (n.focusMods[k] || 0) + fx.mods[k];
    if (fx.allRel) for (const o of Object.values(state.nations)) if (o.alive && o.id !== n.id) addRel(state, n.id, o.id, fx.allRel);
    if (fx.claimNeighbor) {
      let pick = null;
      for (const p of provincesOf(state, n.id)) {
        for (const nb of p.adj) {
          const q = state.provinces[nb];
          if (!q || q.owner === n.id || n.claims.includes(q.id)) continue;
          if (n.alliances && n.alliances.includes(q.owner)) continue;
          pick = q; break;
        }
        if (pick) break;
      }
      if (pick) { n.claims.push(pick.id); node._claimName = pick.name; }
    }
    if (fx.ships) {
      const hp = homePort(state, n.id);
      if (hp) {
        const geo = seaGeo(state), zone = (geo.provZones[hp.id] || [])[0];
        if (zone) {
          let f = (state.navies || []).filter(x => !x.dead && x.owner === n.id && x.loc === zone && !x.order && !x.landingArmy).sort((a, b) => fleetShips(a) - fleetShips(b))[0];
          if (!f && naviesOf(state, n.id).length < fleetCap(state, n.id)) f = createFleet(state, n.id, zone, {});
          if (f && totalShips(state, n.id) < navalCap(state, n.id) + 2) {
            for (const t in fx.ships) f.ships[t] = (f.ships[t] || 0) + fx.ships[t];
            bumpNavyRev(state);
          }
        }
      }
    }
    invalidateMods(state);
  }
  function completeFocus(state, n, node) {
    const tree = ensureFocusTree(state, n);
    if (node.done) return;
    node.done = true; tree.completed = (tree.completed || 0) + 1;
    if (tree.current === node.id) { tree.current = null; tree.progress = 0; }
    applyFocusEffects(state, n, node);
    const claimTxt = node._claimName ? `，获得${node._claimName}宣称` : '';
    const text = `${n.short}完成国策「${node.name}」：${node.fxText.join('，')}${claimTxt}`;
    if (n.id === state.playerId) {
      pushToast(state, `国策完成：${node.name}（${node.fxText.join('，')}${claimTxt}）`, 'good');
      pushLog(state, text, 'politics');
    }
  }
  function aiPickFocus(state, n, tree) {
    const avail = tree.nodes.filter(x => focusNodeAvailable(tree, x));
    if (!avail.length) return null;
    const persona = n.persona || { aggr: 0.4, diplo: 0.5 };
    // 国运终章优先：尚武君主选霸业，重商/重外交君主选盛世
    const caps = avail.filter(x => x.branch === 'cap');
    if (caps.length) {
      const wantHeg = (persona.aggr || 0.4) >= (persona.diplo || 0.5) * 0.82;
      const pick = caps.find(x => x.capKey === (wantHeg ? 'hegemon' : 'golden'));
      if (pick) return pick;
    }
    const fifth = tree.branches.length ? tree.branches[tree.branches.length - 1].id : 'dip';
    const pref = (persona.aggr || 0.4) > 0.62 ? ['mil', 'gov', 'econ', 'dip', fifth] : (persona.diplo || 0.5) > 0.7 ? ['dip', 'econ', 'gov', 'mil', fifth] : ['econ', 'gov', 'mil', 'dip', fifth];
    const navyPref = ['navy', 'econ', 'mil', 'gov', 'dip'];
    const order = (tree.pack === 'sea' || tree.pack === 'merchant' || tree.pack === 'norse') && fifth === 'navy' ? navyPref : pref;
    for (const k of order) { const pick = avail.find(x => x.branch === k); if (pick) return pick; }
    return avail[0];
  }
  function focusTick(state) {
    for (const n of Object.values(state.nations)) {
      if (!n.alive) continue;
      const tree = ensureFocusTree(state, n);
      if (!tree.current) {
        if (n.id === state.playerId) continue;
        const pick = aiPickFocus(state, n, tree);
        if (pick) { tree.current = pick.id; tree.progress = 0; }
        continue;
      }
      const node = focusNodeById(tree, tree.current);
      if (!node || node.done) { tree.current = null; tree.progress = 0; continue; }
      tree.progress = (tree.progress || 0) + 1;
      if (tree.progress >= node.months) completeFocus(state, n, node);
    }
  }

  /* ---------- V25：陆军编制与军团指挥 ---------- */
  function armyRegs(a) { return a && a.reg ? ((a.reg.inf || 0) + (a.reg.cav || 0) + (a.reg.art || 0) + (a.reg.spec || 0)) : 0; }
  // V27：山地猎兵（特种部队）—— 无视地形的精锐，数量按国家人口（人力基数）设限
  function specialCap(state, id) { const n = nationOf(state, id); return n ? Math.max(1, Math.floor((n.maxManpower || 0) / 5000)) : 0; }
  function specialCount(state, id) { return state.armies.filter(a => a.owner === id && !a.dead).reduce((s, a) => s + ((a.reg && a.reg.spec) || 0), 0); }
  // 全部由猎兵组成的军团才能无视地形；混编军团仍按普通部队计算
  function armySpecOnly(a) { if (!a || !a.reg) return false; const sp = a.reg.spec || 0; return sp > 0 && sp >= armyRegs(a); }
  // V30：山地猎兵独立成军 —— 每支猎兵团都是满编纯猎兵，不与普通军团混编
  function jaegerArmiesOf(state, owner) { return state.armies.filter(a => a.owner === owner && !a.dead && armySpecOnly(a)); }
  function jaegerName(state, owner, exclude) {
    const k = state.armies.filter(x => x.owner === owner && !x.dead && x !== exclude && armySpecOnly(x)).length;
    return k === 0 ? SPECIAL_NAME + '团' : '第' + cnNum(k + 1) + SPECIAL_NAME + '团';
  }
  function addRegimentToForce(state, owner, provId, type) {
    let a;
    if (type === 'spec') {
      a = state.armies.find(x => x.owner === owner && x.loc === provId && !x.dead && !x.order && !x.embarked && !x.landing && armySpecOnly(x) && armyRegs(x) < ARMY_MAX_REG);
      if (!a) {
        const nm = jaegerName(state, owner);
        a = createArmy(state, owner, provId, { inf: 0, cav: 0, art: 0, spec: 0 });
        a.name = nm; a.men = 0; a.stance = 'balanced';
      }
    } else {
      a = state.armies.find(x => x.owner === owner && x.loc === provId && !x.dead && !x.order && !x.embarked && !x.landing && !(x.reg && (x.reg.spec || 0) > 0) && armyRegs(x) < ARMY_MAX_REG);
      if (!a) { a = createArmy(state, owner, provId, { inf: 0, cav: 0, art: 0, spec: 0 }); a.men = 0; }
    }
    a.reg[type] = (a.reg[type] || 0) + 1;
    a.men += 1000;
    return a;
  }
  function cnNum(n) {
    const d = ['零','一','二','三','四','五','六','七','八','九'];
    if (n <= 10) return n === 10 ? '十' : d[n];
    if (n < 20) return '十' + d[n - 10];
    if (n < 100) { const t = Math.floor(n / 10), u = n % 10; return d[t] + '十' + (u ? d[u] : ''); }
    return String(n);
  }
  function setArmyStance(state, armyId, stance, actor) {
    const a = state.armies.find(x => x.id === armyId && !x.dead);
    if (!a) return { ok: false, msg: '部队不存在' };
    if (actor && a.owner !== actor) return { ok: false, msg: '只能指挥本国军队' };
    if (!ARMY_STANCE_DEFS[stance]) return { ok: false, msg: '未知军团姿态' };
    a.stance = stance;
    return { ok: true, stance, msg: `${a.name} 转为${ARMY_STANCE_DEFS[stance].name}姿态` };
  }
  function pickInitialStations(state, owner, count) {
    const provs = provincesOf(state, owner).filter(p => p.controller === owner);
    if (!provs.length) return [];
    const n = state.nations[owner], cap = n && n.capital;
    const geo = seaGeo(state);
    const meta = provs.map(p => {
      let border = 0;
      for (const nb of p.adj) { const q = state.provinces[nb]; if (q && q.owner !== owner) border++; }
      const coastal = (geo.provZones[p.id] || []).length ? 1 : 0;
      const score = (p.id === cap ? 420 : 0) + Math.min(3, border) * 72 + coastal * 38 + (p.fort || 0) * 18 + (p.dev || 0) * 0.9 + hash2(p.c, p.r, 777) * 30;
      return { p, score };
    });
    const picked = [];
    const capP = provs.find(p => p.id === cap) || provs[0];
    picked.push(capP);
    while (picked.length < count && picked.length < provs.length) {
      let best = null, bs = -1e9;
      for (const it of meta) {
        if (picked.includes(it.p)) continue;
        let md = 1e9;
        for (const q of picked) md = Math.min(md, hexDist(it.p.c, it.p.r, q.c, q.r));
        const v = it.score + Math.min(md, 20) * 24;
        if (v > bs) { bs = v; best = it.p; }
      }
      if (!best) break;
      picked.push(best);
    }
    return picked;
  }
  // 开局建军：按单军 30 团上限拆分，绝不超编；驻地覆盖首都、边境要塞与海岸港口，每军配一名统帅
  // V28：开局道路网 —— 普通军队只能沿已通道路（road≥1）的省份行军与进攻；
  // 未开发的荒野（山地/沙漠/沼泽）不通路，留给全猎兵军团或玩家修路后进攻。
  function initStartingRoads(state) {
    if (!state || !state.provinces) return;
    const isWild = (p) => {
      const h = hash2(p.c, p.r, 913);
      if (p.terrain === 'mountains' || p.terrain === 'desert' || p.terrain === 'marsh') return h < 0.62;
      if (p.terrain === 'tundra' || p.terrain === 'forest') return h < 0.34;
      if (p.terrain === 'hills') return h < 0.25;
      return false;
    };
    for (const def of D.NATIONS) {
      const n = nationOf(state, def.id);
      if (!n || !n.alive) continue;
      const own = provincesOf(state, def.id).filter(p => p.owner === def.id);
      if (!own.length) continue;
      const ownIds = new Set(own.map(p => p.id));
      const stations = new Set(state.armies.filter(a => !a.dead && a.owner === def.id && ownIds.has(a.loc)).map(a => a.loc));
      const cap = state.provinces[n.capital];
      const flood = (seeds) => {
        const q = [], vis = new Set();
        for (const pid of seeds) {
          if (!ownIds.has(pid)) continue;
          const p = state.provinces[pid];
          if (!p) continue;
          vis.add(pid); q.push(p);
          if (!p.road) p.road = 1;
        }
        while (q.length) {
          const p = q.shift();
          for (const nid of p.adj) {
            if (vis.has(nid) || !ownIds.has(nid)) continue;
            const qp = state.provinces[nid];
            if (!qp) continue;
            if (isWild(qp) && !stations.has(nid)) continue;
            vis.add(nid);
            if (!qp.road) qp.road = 1;
            q.push(qp);
          }
        }
        return vis;
      };
      const seeds = [];
      if (cap) seeds.push(cap.id);
      for (const sid of stations) seeds.push(sid);
      flood(seeds);
      for (const sid of stations) { const sp = state.provinces[sid]; if (sp && ownIds.has(sid) && !sp.road) sp.road = 1; }
      // 保证每个驻军省都有道路走廊通向首都（可穿过荒野修通，避免开局军队被困在孤立路段）
      if (cap) {
        for (const sid of stations) {
          if (sid === cap.id) continue;
          const q = [sid], prev = {}, seen = { [sid]: 1 };
          let found = false;
          while (q.length && !found) {
            const cur = q.shift();
            for (const nid of state.provinces[cur].adj) {
              if (seen[nid] || !ownIds.has(nid)) continue;
              seen[nid] = 1; prev[nid] = cur;
              if (nid === cap.id) { found = true; break; }
              q.push(nid);
            }
          }
          if (found) {
            let x = cap.id;
            while (x != null) { const xp = state.provinces[x]; if (xp && !xp.road) xp.road = 1; x = prev[x]; }
          }
        }
      }
      if (cap) cap.road = Math.max(cap.road || 0, 2);
    }
  }
  function buildStartingArmies(state, def) {
    const n = nationOf(state, def.id);
    if (!n) return;
    const fl = forceLimit(state, def.id);
    const ratio = 0.34 + (def.military || 3) * 0.035;
    const total = Math.min(fl, Math.max(4, Math.round(fl * ratio)));
    if (total <= 0) return;
    // V30：山地猎兵独立成军 —— 开局单独编成一支全猎兵军团，普通军只编步/骑
    const specTotal = Math.min(ARMY_MAX_REG, specialCap(state, def.id), Math.max(1, Math.round(total * 0.10)), Math.max(1, Math.floor(total * 0.28)), Math.max(1, total - 1));
    const mainTotal = Math.max(0, total - specTotal);
    const sizes = [];
    let left = mainTotal;
    while (left > 0) { const s = Math.min(ARMY_MAX_REG, left); sizes.push(s); left -= s; }
    const needStations = Math.max(1, sizes.length + 1);
    const stations = pickInitialStations(state, def.id, Math.min(needStations, provincesOf(state, def.id).length));
    const cavTotal = mainTotal > 0 ? Math.min(mainTotal, Math.max(0, Math.round(mainTotal * 0.22))) : 0;
    let cavLeft = cavTotal;
    const usedAt = {};
    for (let i = 0; i < sizes.length; i++) {
      const s = sizes[i];
      let cav = i === sizes.length - 1 ? cavLeft : Math.min(s, Math.round(cavTotal * s / mainTotal));
      cav = Math.max(0, Math.min(cav, cavLeft)); cavLeft -= cav;
      const inf = s - cav;
      let station = stations[i % stations.length];
      let cell = provCenterCell(state, station);
      const occ = usedAt[station.id] || 0; usedAt[station.id] = occ + 1;
      if (occ > 0 && station.cells && station.cells.length > 1) cell = station.cells[(occ * 3) % station.cells.length];
      const army = createArmy(state, def.id, station.id, { inf, cav, art: 0, spec: 0 });
      if (cell != null) setArmyCell(state, army, cell);
      army.name = '第' + cnNum(i + 1) + '军';
      army.stance = def.persona && def.persona.aggr > 0.6 ? (i === 0 ? 'defensive' : 'offensive') : (i < 2 ? 'defensive' : 'balanced');
      army.general = createGeneral(state, n);
    }
    if (specTotal > 0) {
      const rough = stations.find(p => ['mountains', 'hills', 'forest', 'marsh', 'desert'].includes(p.terrain));
      const jSt = rough || stations[stations.length - 1] || stations[0] || state.provinces[n.capital];
      if (jSt) {
        let cell = provCenterCell(state, jSt);
        const occ = usedAt[jSt.id] || 0; usedAt[jSt.id] = occ + 1;
        if (occ > 0 && jSt.cells && jSt.cells.length > 1) cell = jSt.cells[(occ * 3) % jSt.cells.length];
        const jn = jaegerName(state, def.id, null);
        const ja = createArmy(state, def.id, jSt.id, { inf: 0, cav: 0, art: 0, spec: specTotal });
        ja.name = jn;
        ja.stance = 'balanced';
        if (cell != null) setArmyCell(state, ja, cell);
        ja.general = createGeneral(state, n);
      }
    }
  }
  // 整编：把超编军拆成 ≤30 团的军，并把同地可合并的小军合编（不动正在交战 / 登陆 / 行军的部队）
  function reorganizeArmies(state, owner, actor) {
    if (actor && actor !== owner) return { ok: false, msg: '只能整编本国军队' };
    const n = nationOf(state, owner);
    if (!n) return { ok: false, msg: '国家不存在' };
    let splitCount = 0, mergeCount = 0;
    for (const a of state.armies.slice()) {
      if (a.dead || a.owner !== owner || a.landing || a.embarked || a.order) continue;
      let guard = 0;
      while (armyRegs(a) > ARMY_MAX_REG && guard++ < 50) {
        const b = splitArmy(state, a.id, owner);
        if (!b.ok) break;
        splitCount++;
        if (!b.army.general && (n.generalPool || []).length) {
          const g = n.generalPool.shift(); b.army.general = g;
        }
      }
    }
    // 同省合并小军
    for (const a of state.armies.slice()) {
      if (a.dead || a.owner !== owner || a.landing || a.embarked || a.order || a.battle) continue;
      if (armyRegs(a) > ARMY_MAX_REG) continue;
      const p = state.provinces[a.loc];
      if (!p || p.battle) continue;
      const mates = state.armies.filter(b => b !== a && !b.dead && b.owner === owner && b.loc === a.loc && !b.landing && !b.embarked && !b.order && !b.battle)
        .sort((x, y) => armyRegs(x) - armyRegs(y));
      for (const b of mates) {
        if (b.dead || armyRegs(a) + armyRegs(b) > ARMY_MAX_REG) continue;
        const keep = armyRegs(a) >= armyRegs(b) ? a : b, go = keep === a ? b : a;
        const r = mergeArmies(state, go.id, keep.id, owner);
        if (r.ok) { mergeCount++; if (go === a) break; }
      }
    }
    return { ok: true, split: splitCount, merged: mergeCount, msg: `整编完成：拆分 ${splitCount} 支，合编 ${mergeCount} 支` };
  }

  /* ---------- 新游戏 ---------- */
  function newGame(playerId, seed) {
    seed = seed || 14440715;
    const map = generateMap(seed);
    const state = {
      seed, turn: 0, playerId: playerId || null, finished: false, endShown: false,
      cells: map.cells, provinces: map.provinces, straits: map.straits || [], channels: map.channels || [],
      nations: {}, armies: [], navies: [], wars: [], relations: {}, truces: {},
      nextArmyId: 1, nextNavyId: 1, nextWarId: 1, nextOfferId: 1, nextGeneralId: 1, nextAdmiralId: 1, nextIntelOpId: 1,
      eventQueue: [], pendingOffers: [], log: [], toasts: [], lastEvent: {},
      speed: 0, version: 12, stats: { battles: 0, navalBattles: 0, revolts: 0, loans: 0, conversions: 0 },
      coalitions: [], prices: {}, _mods: {}, _modsTurn: -1, timeline: [], _ownRev: 0, _ctrlRev: 0, _tradeStats: null, _blockadeCache: null
    };
    state.cellStraits = computeCellStraits(state);
    for (const gid in D.TRADE_GOODS) state.prices[gid] = 0.92 + Math.random() * 0.16;
    // 国家
    const byOwner = {};
    for (const p of map.provinces) (byOwner[p.owner] || (byOwner[p.owner] = [])).push(p);
    for (const def of D.NATIONS) {
      const provs = byOwner[def.id] || [];
      const cap = map.seeds[def.id].pid;
      const dev = provs.reduce((s, p) => s + p.dev, 0);
      const maxMp = Math.round(dev * 180);
      state.nations[def.id] = {
        id: def.id, defId: def.id, name: def.name, short: def.short, adj: def.adj,
        color: def.color, dark: def.dark, emblem: def.emblem, culture: def.culture,
        desc: def.desc, bonus: def.bonus, difficulty: def.difficulty,
        dynasty: def.dynasty || '', capital: cap, treasury: gold(110 + def.weight * 90),
        stability: def.id === 'holysee' ? 2 : 1, warExhaustion: 0,
        armyTradition: 12 + Math.round((def.military || 1) * 3),
        navalTradition: 8 + Math.round((def.military || 3) * 2) + (def.island ? 18 : 0) + (def.government === 'maritime' ? 10 : 0),
        manpower: Math.round(maxMp * 0.62), maxManpower: maxMp,
        tech: { adm: 1, dip: 1, mil: 1 },
        points: { adm: 0, dip: 0, mil: 0 },
        focus: def.persona.aggr > 0.6 ? 'mil' : (def.persona.diplo > 0.7 ? 'dip' : 'adm'),
        persona: { ...def.persona }, alive: true, alliances: [], lastEvent: -99,
        government: def.government, religion: def.religion, group: def.group,
        ideas: def.ideas,
        prestige: def.prestige, legitimacy: def.legitimacy,
        corruption: def.corruption, inflation: def.inflation, ae: 0,
        laws: { ...def.laws },
        estates: JSON.parse(JSON.stringify(def.estates)),
        claims: [], marriages: [], loans: [], missionDone: {}, greatWorks: [], merchants: {}, institutions: {}, institutionDone: {}, techPenalty: 0,
        advisors: [null, null, null], advisorPool: [], nextAdvisorId: 1, generalPool: [], generalCandidates: [], candidateTurn: -99, admiralPool: [], ideaGroups: [],
        intel: { counter: 0, networks: {}, ops: [], reveals: {}, log: [], stats: { opsDone: 0, opsFailed: 0, agentsLost: 0, goldStolen: 0, claims: 0, techStolen: 0 } },
        ruler: makeRuler(def.culture, 28, 54), _startProv: provs.length,
        heir: Math.random() < 0.72 ? makeHeir(def.culture, null, 55 + Math.floor(Math.random() * 30)) : null,
        tutorial: { step: 0, done: {}, active: false }
      };
    }
    // 初始关系：先一次性求邻接对，再生成全部国家对的关系
    const adjPairs = new Set();
    for (const p of map.provinces) {
      for (const nid of p.adj) {
        const o = map.provinces[nid].owner;
        if (o !== p.owner) adjPairs.add(relKey(p.owner, o));
      }
    }
    const ids = D.NATIONS.map(n => n.id);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const k = relKey(ids[i], ids[j]);
        state.relations[k] = adjPairs.has(k) ? Math.round(-18 + Math.random() * 26) : Math.round(-2 + Math.random() * 12);
      }
    }
    // 初始同盟
    const ally = (x, y) => {
      nationOf(state, x).alliances.push(y);
      nationOf(state, y).alliances.push(x);
      addRel(state, x, y, 45);
    };
    ally('marenza', 'vela');
    ally('tarsis', 'holysee');
    ally('caldwyn', 'veronne');
    ally('thalen', 'kaldor');
    ally('solis', 'myrra');
    ally('lumen', 'ephira');
    ally('aldoria', 'silverbridge');
    for (const def of D.NATIONS) {
      if (def.ally && nationOf(state, def.ally) && !nationOf(state, def.id).alliances.includes(def.ally)) ally(def.id, def.ally);
    }
    // 初始军队（V25）：按 30 团编制拆分为多个军，分驻首都 / 边境 / 海岸，不超员且各配统帅
    for (const def of D.NATIONS) buildStartingArmies(state, def);
    // V28：开局道路网（普通军只走公路，荒野需修路或派全猎兵）
    initStartingRoads(state);
    // V25：为 44 国建立各自独立的国策树
    for (const def of D.NATIONS) ensureFocusTree(state, nationOf(state, def.id));
    // V19：初始舰队 —— 沿海国家拥有小型近海舰队，两个纯岛国拥有成建制的海军与提督
    const geo0 = seaGeo(state);
    // V27：沿海国家开局在距首都最近的沿海省拥有一座港口（船坞），舰船与贸易由此起航
    for (const def of D.NATIONS) {
      const n = nationOf(state, def.id);
      const capP = state.provinces[n.capital];
      let bestP = null, bdP = 1e9;
      for (const pid of geo0.coastalPorts) {
        const p = state.provinces[pid];
        if (!p || p.owner !== def.id) continue;
        const d = capP ? hexDist(p.c, p.r, capP.c, capP.r) : 0;
        if (d < bdP) { bdP = d; bestP = p; }
      }
      if (bestP) bestP.buildings.port = 1;
    }
    for (const def of D.NATIONS) {
      const n = nationOf(state, def.id);
      const port = homePort(state, def.id);
      if (!port) continue;
      const zone = (geo0.provZones[port.id] || [])[0];
      if (!zone) continue;
      const isl = !!def.island, mil = def.military || 3;
      const ships = isl
        ? { galley: 4, cog: 5, carrack: 2 }
        : { galley: 1 + Math.round(mil * 0.45), cog: Math.max(1, Math.round(mil * 0.22)), carrack: mil >= 5 && def.government !== 'tribal' ? 1 : 0 };
      const fleet = createFleet(state, def.id, zone, ships, { morale: 85, name: '第一舰队' });
      if (isl) {
        fleet.admiral = makeAdmiral(state, def.id);
        fleet.admiral.bonus = Math.max(2, fleet.admiral.bonus);
      }
      n._homeZone = zone;
    }
    pushLog(state, '纪元开始：诸国并立，王座虚悬；大洋之上，舰队已扬帆。', 'era');
    if (state.playerId != null) refreshAdvisorPool(state, state.playerId);
    // V18：记录开局基线，供“相对成长”型国家使命比较
    for (const n of Object.values(state.nations)) {
      n._startDev = totalDev(state, n.id);
      n._startRel = provincesOf(state, n.id).filter(p => p.religion === n.religion).length;
      n._startInc = computeIncome(state, n.id).net;
    }
    return state;
  }

  function upgradeState(state) {
    if (!state) return state;
    state.version = 12;
    for (const q of state.provinces || []) if (!Array.isArray(q.cells)) q.cells = [q.r * COLS + q.c];
    if (!Array.isArray(state.cellStraits) || !state.cellStraits.length) state.cellStraits = computeCellStraits(state);
    state.nextGeneralId = state.nextGeneralId || 1;
    state.nextIntelOpId = state.nextIntelOpId || 1;
    state.nextNavyId = state.nextNavyId || 1;
    state.nextAdmiralId = state.nextAdmiralId || 1;
    if (!Array.isArray(state.navies)) state.navies = [];
    if (!Array.isArray(state.navalReports)) state.navalReports = [];
    if (!Array.isArray(state.straits)) state.straits = [];
    if (!state.stats) state.stats = { battles: 0, navalBattles: 0, revolts: 0, loans: 0, conversions: 0 };
    if (state.stats.navalBattles == null) state.stats.navalBattles = 0;
    state._blockadeCache = null;
    for (const f of state.navies) {
      if (!f.ships) f.ships = emptyShips();
      for (const t of SHIP_ORDER) if (typeof f.ships[t] !== 'number') f.ships[t] = 0;
      if (f.morale == null) f.morale = 78;
      if (f.order === undefined) f.order = null;
      if (f.admiral === undefined) f.admiral = null;
      if (f.admiral && !f.admiral.id) f.admiral.id = 'adm' + (state.nextAdmiralId++);
      if (f.admiral && !Array.isArray(f.admiral.traits)) f.admiral.traits = [];
      if (f.mission === undefined) f.mission = null;
      if (!f.name) f.name = '第' + (state.navies.indexOf(f) + 1) + '舰队';
      if (f.dead == null) f.dead = false;
      if (f.landingArmy === undefined) f.landingArmy = null;
    }
    if (!Array.isArray(state.channels)) state.channels = [];
    for (const n of Object.values(state.nations || {})) {
      if (n.navalTradition == null) n.navalTradition = 12;
      if (!Array.isArray(n.admiralPool)) n.admiralPool = [];
      for (const a of n.admiralPool) { if (a && !a.id) a.id = 'adm' + (state.nextAdmiralId++); if (a && !Array.isArray(a.traits)) a.traits = []; }
      if (!Array.isArray(n.ideaGroups)) n.ideaGroups = [];
      if (!n.tech) n.tech = { adm: 1, dip: 1, mil: 1 };
      if (!n.points) n.points = { adm: 0, dip: 0, mil: 0 };
      for (const t of ['adm', 'dip', 'mil']) {
        if (n.tech[t] == null) n.tech[t] = 1;
        n.tech[t] = clamp(n.tech[t], 1, TECH_MAX);
        if (n.points[t] == null) n.points[t] = 0;
      }
      if (!n.focus) n.focus = 'adm';
      if (!n.focusMods) n.focusMods = {};
      if (!n.intel) n.intel = {};
      ensureIntel(state, n); ensureNavalIntel(state, n);
      ensureFocusTree(state, n);
    }
    state.coalitions = state.coalitions || [];
    state.lastCoalitionTurn = state.lastCoalitionTurn == null ? -999 : state.lastCoalitionTurn;
    for (const p of state.provinces || []) {
      if (!p.focus) p.focus = { tax: 0, prod: 0, mp: 0 };
      if (!p.buildings) p.buildings = { market: 0, barracks: 0, church: 0, court: 0, university: 0, port: 0 };
      if (p.buildings.port == null) p.buildings.port = 0;
      if (p.road == null) p.road = 0;
      if (p.rebel === undefined) p.rebel = null;
      if (!p.node && D.TRADE_NODES && D.TRADE_NODES.length) {
        const ctr = centerOf(p.c, p.r);
        let best = D.TRADE_NODES[0], bd = 1e9;
        for (const nd of D.TRADE_NODES) { const q = centerOf(Math.round(nd.nx * (COLS - 1)), Math.round(nd.ny * (ROWS - 1))); const d = Math.hypot(ctr.x - q.x, ctr.y - q.y) / (nd.weight || 1); if (d < bd) { bd = d; best = nd; } }
        p.node = best.id;
      }
    }
    for (const n of Object.values(state.nations || {})) {
      if (n.ruler && !n.ruler.traits) n.ruler.traits = [];
      if (n.armyTradition == null) n.armyTradition = 20;
      if (n.ae == null) n.ae = 0;
      if (!n.merchants) n.merchants = {};
      if (!n.merchantSlots) n.merchantSlots = 2;
      if (!n.institutions) n.institutions = {};
      if (!n.institutionDone) n.institutionDone = {};
      if (n.techPenalty == null) n.techPenalty = 0;
      if (!n.advisors) n.advisors = [null, null, null];
      if (!n.dynasty) { const def = D.NATIONS.find(d => d.id === n.id); n.dynasty = def ? def.dynasty : ''; }
      if (!n.advisorPool) n.advisorPool = [];
      if (n.nextAdvisorId == null) n.nextAdvisorId = 1;
      if (!Array.isArray(n.generalPool)) n.generalPool = [];
      for (const g of n.generalPool) { if (g) { if (!g.id) g.id = 'g' + (state.nextGeneralId++); normalizeGeneral(g, state); } }
      if (!Array.isArray(n.generalCandidates)) n.generalCandidates = [];
      if (n.candidateTurn == null) n.candidateTurn = -99;
      for (const g of n.generalCandidates) { if (g) { if (!g.id) g.id = 'g' + (state.nextGeneralId++); normalizeGeneral(g, state); } }
      if (!Array.isArray(n.admiralPool)) n.admiralPool = [];
      for (const a of n.admiralPool) { if (a && !Array.isArray(a.traits)) a.traits = []; }
      if (!Array.isArray(n.ideaGroups)) n.ideaGroups = [];
      for (const a of state.navies) if (a.admiral && a.owner === n.id && !Array.isArray(a.admiral.traits)) a.admiral.traits = [];
      ensureIntel(state, n);
      if (n.id === state.playerId && !n.advisorPool.length) refreshAdvisorPool(state, n.id);
    }
    if (state.provinces && state.provinces.length && !state.provinces.some(p => p.road > 0)) {
      // V28：旧档（无任何道路）迁移 —— 按新规则铺设开局道路网，并清掉可能穿越未通路荒野的旧行军令
      for (const a of state.armies || []) a.order = null;
      initStartingRoads(state);
    }
    for (const a of state.armies || []) {
      if (!a.reg) a.reg = { inf: 0, cav: 0, art: 0, spec: 0 };
      for (const k of ['inf', 'cav', 'art', 'spec']) { if (a.reg[k] == null) a.reg[k] = 0; a.reg[k] = Math.max(0, Math.round(Number(a.reg[k]) || 0)); }
      if (!(a.men > 0)) a.men = armyRegs(a) * 1000;
      if (a.general) { if (!a.general.id) a.general.id = 'g' + (state.nextGeneralId++); normalizeGeneral(a.general, state); }
      if (!ARMY_STANCE_DEFS[a.stance]) a.stance = 'balanced';
      if (a.landing === undefined) a.landing = null;
      if (a.embarked === undefined) a.embarked = false;
      if (a.landingBack === undefined) a.landingBack = null;
      if (a.amphibTurn === undefined) a.amphibTurn = null;
      syncArmyCell(state, a);
      if (a.order) {
        // V22 旧存档的省路径迁移为地块路径：清空旧令并由军队当前格重新规划
        if (a.order.toCell == null) { a.order = null; }
      }
    }
    // V30：猎兵独立成军 —— 旧存档混编军团拆出纯猎兵团，并规范猎兵团名称
    for (const a of (state.armies || []).slice()) {
      if (a.dead || !a.reg || !(a.reg.spec > 0)) continue;
      const others = (a.reg.inf || 0) + (a.reg.cav || 0) + (a.reg.art || 0);
      if (!others) {
        if (!/猎兵/.test(a.name || '')) a.name = jaegerName(state, a.owner, a);
        continue;
      }
      const sp = a.reg.spec;
      const jn = jaegerName(state, a.owner, null);
      const ja = createArmy(state, a.owner, a.loc, { inf: 0, cav: 0, art: 0, spec: sp });
      ja.name = jn; ja.stance = 'balanced'; ja.morale = a.morale || 100;
      if (a.cell != null) setArmyCell(state, ja, a.cell);
      a.reg.spec = 0;
      a.men = Math.max(0, (a.men || 0) - sp * 1000);
      if (a.men <= 0) { a.dead = true; if (a.general) { stashGeneral(state, a.owner, a.general); a.general = null; } }
    }
    return state;
  }

  function createArmy(state, owner, loc, regs) {
    const men = ((regs.inf || 0) + (regs.cav || 0) + (regs.art || 0) + (regs.spec || 0)) * 1000;
    const n = state.nations[owner];
    const count = state.armies.filter(a => a.owner === owner).length + 1;
    const army = {
      id: 'a' + (state.nextArmyId++), owner, loc,
      cell: provCenterCell(state, state.provinces[loc]),
      name: count === 1 ? '第一军' : '第' + count + '军',
      men, reg: { inf: regs.inf || 0, cav: regs.cav || 0, art: regs.art || 0, spec: regs.spec || 0 },
      morale: 100, general: null, order: null, stance: 'balanced', landing: null, embarked: false, amphibTurn: null, landingBack: null
    };
    state.armies.push(army);
    return army;
  }
  function syncRegiments(army) {
    if (!army.reg) army.reg = { inf: 0, cav: 0, art: 0, spec: 0 };
    for (const k of ['inf', 'cav', 'art', 'spec']) if (army.reg[k] == null) army.reg[k] = 0;
    let total = army.reg.inf + army.reg.cav + army.reg.art + army.reg.spec;
    while (army.men < total * 400 && total > 1) {
      const type = army.reg.inf >= army.reg.cav && army.reg.inf >= army.reg.art && army.reg.inf >= army.reg.spec ? 'inf' :
        (army.reg.cav >= army.reg.art && army.reg.cav >= army.reg.spec ? 'cav' : (army.reg.art >= army.reg.spec ? 'art' : 'spec'));
      if (army.reg[type] > 0) army.reg[type]--;
      total--;
    }
    if (army.men < 120) { army.dead = true; }
  }
  function armyName(state, army) {
    const n = nationOf(state, army.owner);
    return (n ? n.short : '') + army.name;
  }

  /* ---------- 经济 ---------- */
  function taxOf(state, p, id) {
    const n = nationOf(state, id);
    const mods = modsOf(state, n);
    const ter = D.TERRAIN[p.terrain];
    const aut = 1 - p.autonomy / 145;
    let v = p.dev * 0.21 * ter.tax * (1 + p.buildings.market * 0.22 + (p.buildings.court || 0) * 0.08 + (p.road || 0) * 0.05) *
      (1 + 0.02 + (n.tech.adm - 1) * 0.022) * (1 + mods.tax) * (1 + n.stability * 0.03) *
      (1 + (p.focus && p.focus.tax || 0) * 0.05) *
      (1 - n.corruption * 0.004) * (1 - n.inflation * 0.0035) * aut;
    if (n.religion !== p.religion) v *= 0.88;
    if (n.group !== (D.CULTURES[p.culture] || {}).group) v *= 0.92;
    return Math.max(0, v);
  }
  function productionOf(state, p, id) {
    const n = nationOf(state, id);
    const mods = modsOf(state, n);
    const good = D.TRADE_GOODS[p.tradeGood] || D.TRADE_GOODS.grain;
    const price = state.prices[p.tradeGood] || 1;
    return p.dev * good.value * 0.048 * price * (1 + (p.buildings.market || 0) * 0.04) * (1 + (p.road || 0) * 0.04) * (1 + mods.production) * (1 + (p.focus && p.focus.prod || 0) * 0.055) * (1 - p.autonomy / 165);
  }
  function tradeNodeStats(state) {
    const out = {};
    for (const nd of (D.TRADE_NODES || [])) out[nd.id] = { id: nd.id, name: nd.name, color: nd.color, value: 0, powers: {}, total: 0, top: null };
    for (const p of state.provinces) {
      const nd = out[p.node];
      if (!nd || p.controller !== p.owner) continue;
      const owner = nationOf(state, p.owner);
      if (!owner || !owner.alive) continue;
      const prod = productionOf(state, p, p.owner);
      nd.value += prod * 0.65 + p.dev * 0.035;
      const active = owner.merchants && owner.merchants[p.node] > state.turn;
      const pow = p.dev * (1 + (p.buildings.market || 0) * 0.28 + (p.buildings.port || 0) * 0.12 + (p.road || 0) * 0.10) *
        (1 + (owner.tech.dip || 1) * 0.012) * (active ? 1.25 : 1);
      nd.powers[owner.id] = (nd.powers[owner.id] || 0) + pow;
    }
    for (const id in out) {
      const nd = out[id];
      nd.total = Object.values(nd.powers).reduce((a, b) => a + b, 0);
      nd.top = Object.entries(nd.powers).sort((a, b) => b[1] - a[1])[0] || null;
      nd.shares = {};
      for (const nid in nd.powers) nd.shares[nid] = nd.total ? nd.powers[nid] / nd.total : 0;
    }
    return out;
  }
  function tradeStatsCached(state) {
    // 贸易份额是缓慢变量：按 3 个月一档缓存，领土易手或派遣商人时立即失效
    const bucket = Math.floor(state.turn / 3);
    if (state._tradeStats && state._tradeStats.turn === bucket && state._tradeStats.rev === (state._ownRev || 0)) return state._tradeStats.stats;
    const stats = tradeNodeStats(state);
    state._tradeStats = { turn: bucket, rev: state._ownRev || 0, stats };
    return stats;
  }
  function sendMerchant(state, id, nodeId) {
    const n = nationOf(state, id);
    if (!n) return { ok: false, msg: '国家不存在' };
    if (!(D.TRADE_NODES || []).some(x => x.id === nodeId)) return { ok: false, msg: '贸易节点不存在' };
    n.merchants = n.merchants || {};
    const active = Object.keys(n.merchants).filter(k => n.merchants[k] > state.turn);
    const slots = n.merchantSlots || 2;
    if (active.length >= slots && !(n.merchants[nodeId] > state.turn)) return { ok: false, msg: `商人名额已满（${slots}）` };
    const cost = gold(80);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需' + cost + '）' };
    n.treasury -= cost;
    n.merchants[nodeId] = state.turn + 120;
    state._tradeStats = null;
    const nd = D.TRADE_NODES.find(x => x.id === nodeId);
    pushLog(state, `${n.short}向${nd.name}派遣商人`, 'diplo');
    if (id === state.playerId) pushToast(state, '商人已抵达' + nd.name + '，贸易份额提升 10 年', 'good');
    return { ok: true };
  }

  function computeIncome(state, id, preBlk) {
    const n = nationOf(state, id);
    if (!n || !n.alive) return { tax: 0, prod: 0, trade: 0, gold: 0, occ: 0, upkeep: 0, court: 0, interest: 0, net: 0, mpGain: 0, corrLoss: 0, debt: 0, gross: 0 };
    const mods = modsOf(state, n);
    let tax = 0, prod = 0, trade = 0, gold = 0, occ = 0, mpGain = 0, corrLoss = 0;
    let markets = 0;
    // 月度经济会对 44 国逐一结算：把国家层面的公共系数提到循环外，避免对每省重复查找
    const admMul = (1 + 0.02 + (n.tech.adm - 1) * 0.022) * (1 + mods.tax) * (1 + n.stability * 0.03) *
      (1 - n.corruption * 0.004) * (1 - n.inflation * 0.0035);
    const prodMul = 1 + mods.production;
    const mpMul = (1 + 0.01 + (n.tech.dip - 1) * 0.026) * (1 + mods.manpower);
    const dipMul = 1 + (n.tech.dip - 1) * 0.006;
    const grp = n.group;
    const gd = D.TRADE_GOODS.grain;
    const prices = state.prices;
    for (const p of provincesOf(state, id)) {
      if (p.controller !== id) continue;
      const ter = D.TERRAIN[p.terrain];
      const b = p.buildings, f = p.focus;
      const mkt = b.market || 0, courtB = b.court || 0, road = p.road || 0, barr = b.barracks || 0;
      const aut = p.autonomy;
      let t = p.dev * 0.21 * ter.tax * (1 + mkt * 0.22 + courtB * 0.08 + road * 0.05) * admMul *
        (1 + (f && f.tax || 0) * 0.05) * Math.max(0, 1 - aut / 145);
      if (n.religion !== p.religion) t *= 0.88;
      if (grp !== (D.CULTURES[p.culture] || {}).group) t *= 0.92;
      if (t < 0) t = 0;
      const price = prices[p.tradeGood] || 1;
      const good = D.TRADE_GOODS[p.tradeGood] || gd;
      const pr = p.dev * good.value * 0.048 * price * (1 + mkt * 0.04) * (1 + road * 0.04) * prodMul *
        (1 + (f && f.prod || 0) * 0.055) * (1 - aut / 165);
      tax += t;
      prod += pr;
      if (p.tradeGood === 'gold') gold += p.dev * 0.025 * (prices.gold || 1);
      if (mkt) markets++;
      mpGain += p.dev * 9 * ter.mp * (1 + barr * 0.40) * mpMul *
        (1 + (f && f.mp || 0) * 0.06) * (1 - aut / 170);
      corrLoss += t * n.corruption * 0.004;
    }
    const ctrl = ctrlIndex(state).byCtrl[id] || EMPTY_PROVS;
    for (const p of ctrl) {
      if (p.owner !== id && atWar(state, id, p.owner)) occ += 0.45 * p.dev * 0.55 * D.TERRAIN[p.terrain].tax;
    }
    const blk = preBlk ? (preBlk.levels[id] || 0) : blockadeLevel(state, id);
    tax *= (1 - n.warExhaustion * 0.008) * (1 - blk * 0.07);
    const nodes = tradeStatsCached(state);
    for (const nodeId in nodes) {
      const nd = nodes[nodeId];
      const power = nd.powers[id] || 0;
      if (nd.total > 0 && power > 0) trade += nd.value * (power / nd.total) * 0.98;
    }
    trade *= (1 + mods.trade) * dipMul * (1 - blk * 0.55);
    let upkeep = 0;
    for (const a of state.armies) {
      if (a.owner !== id) continue;
      const r = a.reg.inf + a.reg.cav + a.reg.art;
      upkeep += r * 0.85 * (1 + mods.armyCost);
    }
    let navalUpkeep = 0;
    for (const f of state.navies || []) {
      if (f.dead || f.owner !== id) continue;
      for (const t of SHIP_ORDER) navalUpkeep += (f.ships[t] || 0) * SHIP_TYPES[t].upkeep * (1 + (mods.navyCost || 0));
    }
    upkeep += navalUpkeep;
    for (const p of provincesOf(state, id)) {
      upkeep += ((p.buildings.market || 0) + (p.buildings.barracks || 0) + (p.buildings.church || 0) + (p.buildings.court || 0) + (p.buildings.university || 0)) * 0.11 + (p.buildings.port || 0) * 0.22 + p.fort * 0.32;
    }
    const over = regimentsOf(state, id) - forceLimit(state, id);
    if (over > 0) upkeep += over * 0.35;
    const debt = (n.loans || []).reduce((s, l) => s + l.amount, 0);
    const interest = debt * (0.045 / 12) * (1 + mods.interest);
    const advisorSalary = (n.advisors || []).reduce((s, a) => s + (a ? (a.salary || 0) : 0), 0);
    const court = 5 + totalDev(state, id) * 0.015 + advisorSalary;
    const net = tax + prod + trade + gold + occ - upkeep - interest - court;
    return { tax, prod, trade, gold, occ, upkeep, navalUpkeep, blockade: blk, court, interest, net, mpGain, corrLoss, debt, gross: tax + prod + trade + gold + occ };
  }
  function addLoan(state, n, amount, silent) {
    n.treasury += amount;
    n.loans.push({ amount, turn: state.turn, rate: 0.045 });
    n.inflation = clamp(n.inflation + 1.5, 0, 30);
    state.stats.loans = (state.stats.loans || 0) + 1;
    if (!silent) pushLog(state, `${n.short}向银行团借款 ${amount} 金币`, 'econ');
  }
  function takeLoan(state, id) {
    const n = nationOf(state, id);
    if (!n) return { ok: false, msg: '国家不存在' };
    if ((n.loans || []).length >= 6) return { ok: false, msg: '债务已经过多（最多 6 笔）' };
    addLoan(state, n, 1200, false);
    if (id === state.playerId) pushToast(state, '借款 1200 金币，通胀 +1.5', 'war');
    return { ok: true };
  }
  function repayLoan(state, id) {
    const n = nationOf(state, id);
    const debt = (n.loans || []).reduce((s, l) => s + l.amount, 0);
    if (!debt) return { ok: false, msg: '没有未偿债务' };
    const pay = Math.min(n.treasury, debt * 1.02);
    if (pay < gold(50)) return { ok: false, msg: '国库不足' };
    n.treasury -= pay;
    let left = pay;
    while (left > 0 && n.loans.length) {
      const l = n.loans[0];
      const use = Math.min(left, l.amount);
      l.amount -= use;
      left -= use;
      if (l.amount <= 0.5) n.loans.shift();
    }
    n.inflation = clamp(n.inflation - 0.6, 0, 30);
    return { ok: true, msg: '偿还了 ' + Math.round(pay) + ' 金币债务' };
  }
  function rootOutCorruption(state, id) {
    const n = nationOf(state, id);
    if (n.treasury < gold(120)) return { ok: false, msg: '国库不足（需 ' + gold(120) + '）' };
    if (n.corruption <= 0) return { ok: false, msg: '腐败已经很低' };
    n.treasury -= gold(120);
    n.corruption = clamp(n.corruption - 10, 0, 60);
    n.prestige = clamp(n.prestige + 2, 0, 100);
    return { ok: true };
  }
  function convertCost(p) { return gold(Math.round((45 + p.dev * 4) * (1 - (p.buildings.church || 0) * 0.2))); }
  function convertProvince(state, provId) {
    const p = state.provinces[provId];
    if (!p || p.owner !== state.playerId) return { ok: false, msg: '并非你的领土' };
    const n = nationOf(state, p.owner);
    if (p.religion === n.religion) return { ok: false, msg: '该省已信奉国教' };
    const cost = convertCost(p);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需 ' + cost + '）' };
    n.treasury -= cost;
    p.religion = n.religion;
    p.converted = true;
    p.autonomy = clamp(p.autonomy + 4, 0, 60);
    p.unrest = clamp(p.unrest + 8, 0, 100);
    n.prestige = clamp(n.prestige + 3, 0, 100);
    state.stats.conversions = (state.stats.conversions || 0) + 1;
    pushLog(state, `${n.short}在${p.name}推行国教`, 'religion');
    return { ok: true };
  }
  function changeLaw(state, id, lawKey, optId) {
    const n = nationOf(state, id);
    const law = D.LAWS[lawKey];
    if (!law) return { ok: false, msg: '法律不存在' };
    const opt = law.options.find(o => o.id === optId);
    if (!opt) return { ok: false, msg: '选项不存在' };
    if (n.laws[lawKey] === optId) return { ok: false, msg: '已经是当前政策' };
    if (n.treasury < gold(100)) return { ok: false, msg: '国库不足（需 ' + gold(100) + '）' };
    n.treasury -= gold(100);
    n.laws[lawKey] = optId;
    n.estates.nobles.loyalty = clamp(n.estates.nobles.loyalty - (lawKey === 'central' ? 4 : 2), 0, 100);
    invalidateMods(state);
    pushLog(state, `${n.short}调整${law.name}为「${opt.name}」`, 'law');
    return { ok: true };
  }
  function pacifyEstate(state, id, estateId) {
    const n = nationOf(state, id);
    const e = n.estates[estateId];
    if (!e) return { ok: false, msg: '阶层不存在' };
    const cost = gold(60);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需 ' + cost + '）' };
    n.treasury -= cost;
    e.loyalty = clamp(e.loyalty + 18, 0, 100);
    pushLog(state, `${n.short}安抚${D.ESTATES.find(x => x.id === estateId).name}`, 'court');
    return { ok: true };
  }
  function callDiet(state, id) {
    const n = nationOf(state, id);
    if (n.treasury < gold(100)) return { ok: false, msg: '国库不足（需 ' + gold(100) + '）' };
    if (n._dietTurn && state.turn - n._dietTurn < 60) return { ok: false, msg: '三级会议刚刚召开过' };
    n.treasury -= gold(100);
    n._dietTurn = state.turn;
    for (const k in n.estates) n.estates[k].loyalty = clamp(n.estates[k].loyalty + 15, 0, 100);
    n.legitimacy = clamp(n.legitimacy + 3, 0, 100);
    pushLog(state, `${n.short}召开三级会议`, 'court');
    return { ok: true };
  }
  function royalMarriage(state, id, target) {
    const n = nationOf(state, id);
    if (n.treasury < gold(50)) return { ok: false, msg: '国库不足（需 ' + gold(50) + '）' };
    if (n.marriages.includes(target)) return { ok: false, msg: '已经联姻' };
    if (n.marriages.length >= 3) return { ok: false, msg: '王室联姻已满（3）' };
    n.treasury -= gold(50);
    n.marriages.push(target);
    const t = nationOf(state, target);
    if (t) { t.marriages.push(id); addRel(state, id, target, 40); }
    n.prestige = clamp(n.prestige + 4, 0, 100);
    pushLog(state, `${n.short}与${t ? t.short : '?'}王室联姻`, 'diplo');
    return { ok: true };
  }
  function fabricateClaim(state, id, provId) {
    const n = nationOf(state, id);
    const p = state.provinces[provId];
    if (!p) return { ok: false, msg: '省份不存在' };
    if (p.owner === id) return { ok: false, msg: '不能宣称自己的省份' };
    if (n.claims.includes(provId)) return { ok: false, msg: '已经拥有宣称' };
    const cost = gold(50 + p.dev * 4);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需 ' + cost + '）' };
    n.treasury -= cost;
    n.claims.push(provId);
    n.points.dip = Math.max(0, n.points.dip - 8);
    pushLog(state, `${n.short}对${p.name}提出宣称`, 'diplo');
    if (id === state.playerId) tutorialMark(state, 'claim');
    return { ok: true, cost };
  }
  function disinherit(state, id) {
    const n = nationOf(state, id);
    if (!n.heir) return { ok: false, msg: '没有继承人' };
    n.heir = null;
    n.legitimacy = clamp(n.legitimacy - 10, 0, 100);
    n.stability = clamp(n.stability - 1, -3, 3);
    pushLog(state, `${n.short}废黜了王储`, 'court');
    return { ok: true };
  }
  function missionProgress(state, id, missionId) {
    const n = nationOf(state, id);
    const startProv = n._startProv || provincesOf(state, id).length;
    const def = D.MISSIONS.find(m => m.id === missionId);
    if (def && def.goal) {
      const g = def.goal;
      if (g.type === 'prov') {
        const own = provincesOf(state, id).length;
        const target = g.rel ? startProv + g.n : g.n;
        const cur = g.rel ? clamp((own - startProv) / g.n, 0, 1) : clamp(own / target, 0, 1);
        return { cur, text: `省份 ${own} / ${target}`, done: own >= target };
      }
      if (g.type === 'dev') {
        const dv = totalDev(state, id);
        if (g.rel && n._startDev == null) n._startDev = dv;
        const target = g.rel ? n._startDev + g.n : g.n;
        const cur = g.rel ? clamp((dv - n._startDev) / g.n, 0, 1) : clamp(dv / target, 0, 1);
        return { cur, text: `发展度 ${dv} / ${target}`, done: dv >= target };
      }
      if (g.type === 'income') {
        const inc = computeIncome(state, id).net;
        if (g.rel && n._startInc == null) n._startInc = inc;
        const target = g.rel ? n._startInc + g.n : g.n;
        const cur = g.rel ? clamp((inc - n._startInc) / g.n, 0, 1) : clamp(inc / target, 0, 1);
        return { cur, text: `月净收入 ${inc.toFixed(1)} / ${target.toFixed(1)}`, done: inc >= target };
      }
      if (g.type === 'religion') {
        const own = provincesOf(state, id).filter(p => p.religion === n.religion).length;
        if (g.rel && n._startRel == null) n._startRel = own;
        const target = g.rel ? n._startRel + g.n : g.n;
        const cur = g.rel ? clamp((own - n._startRel) / g.n, 0, 1) : clamp(own / target, 0, 1);
        return { cur, text: `国教省份 ${own} / ${target}`, done: own >= target };
      }
      if (g.type === 'navy') {
        const own = totalShips(state, id);
        return { cur: clamp(own / g.n, 0, 1), text: `舰船 ${own} / ${g.n}`, done: own >= g.n };
      }
      if (g.type === 'trade') {
        const stats = tradeStatsCached(state);
        const strong = Object.values(stats).filter(nd => (nd.shares[id] || 0) >= g.share);
        return { cur: clamp(strong.length / g.n, 0, 1), text: `份额≥${Math.round(g.share * 100)}% 的节点 ${strong.length} / ${g.n}`, done: strong.length >= g.n };
      }
      return { cur: 0, text: '', done: false };
    }
    switch (missionId) {
      case 'throne': return { cur: clamp(Math.min(n.stability / 2, n.legitimacy / 80), 0, 1), text: `稳定 ${n.stability} / 2 · 合法性 ${Math.round(n.legitimacy)} / 80`, done: n.stability >= 2 && n.legitimacy >= 80 };
      case 'treasury': { const inc = computeIncome(state, id); return { cur: Math.min(n.treasury / 1800, inc.net / 130), text: `国库 ${Math.round(n.treasury)} / 1800 · 月入 ${inc.net.toFixed(1)} / 130`, done: n.treasury >= 1800 && inc.net >= 130 }; }
      case 'army': return { cur: Math.min(regimentsOf(state, id) / (forceLimit(state, id) * 0.8), n.tech.mil / 4), text: `部队 ${regimentsOf(state, id)} / ${Math.round(forceLimit(state, id) * 0.8)} · 军事科技 ${n.tech.mil} 级（目标 4 级）`, done: regimentsOf(state, id) >= forceLimit(state, id) * 0.8 && n.tech.mil >= 4 };
      case 'expand': return { cur: clamp(provincesOf(state, id).length - startProv, 0, 1), text: `新增省份 ${Math.max(0, provincesOf(state, id).length - startProv)} / 1`, done: provincesOf(state, id).length - startProv >= 1 };
      case 'diplomacy': { const rels = Object.keys(state.nations).filter(x => x !== id && getRel(state, id, x) >= 100).length; const al = n.alliances.length; return { cur: Math.max(al / 2, rels / 2), text: `盟友 ${al} / 2 或 关系≥100 ${rels} / 2`, done: al >= 2 || rels >= 2 }; }
      case 'hegemony': { const rank = ranking(state).findIndex(x => x.id === id) + 1; return { cur: rank ? (4 - rank) / 3 : 0, text: `国力排名 ${rank || '?'} / 前三`, done: rank > 0 && rank <= 3 }; }
      case 'trade_empire': {
        const stats = tradeStatsCached(state); const strong = Object.values(stats).filter(nd => (nd.shares[id] || 0) >= 0.25);
        return { cur: clamp(strong.length / 2, 0, 1), text: `节点份额≥25%：${strong.length} / 2`, done: strong.length >= 2 };
      }
      case 'institution': {
        const done = Object.keys(n.institutionDone || {}).length;
        return { cur: clamp(done / 2, 0, 1), text: `已接纳思潮 ${done} / 2`, done: done >= 2 };
      }
      case 'order': {
        const rebels = provincesOf(state, id).filter(p => p.rebel).length;
        return { cur: Math.min(clamp((n.stability + 1) / 3, 0, 1), rebels ? 0 : 1), text: `稳定 ${n.stability} / 2 · 叛军 ${rebels}`, done: n.stability >= 2 && rebels === 0 };
      }
      default: return { cur: 0, text: '', done: false };
    }
  }
  function claimMission(state, id, missionId) {
    const n = nationOf(state, id);
    const def = D.MISSIONS.find(m => m.id === missionId);
    if (!def || n.missionDone[missionId]) return { ok: false, msg: '任务已完成' };
    const pr = missionProgress(state, id, missionId);
    if (!pr.done) return { ok: false, msg: '条件尚未满足' };
    n.missionDone[missionId] = state.turn;
    switch (missionId) {
      case 'throne': n.prestige = clamp(n.prestige + 25, 0, 100); n.legitimacy = clamp(n.legitimacy + 10, 0, 100); break;
      case 'treasury': n.treasury += 560; n.inflation = clamp(n.inflation - 1, 0, 30); break;
      case 'army': n.manpower = clamp(n.manpower + 5000, 0, n.maxManpower); for (const a of state.armies) if (a.owner === id) a.morale = clamp(a.morale + 10, 0, 100); break;
      case 'expand': { const cand = provincesOf(state, id).flatMap(p => p.adj).map(pid => state.provinces[pid]).filter(p => p.owner !== id && !n.claims.includes(p.id)); if (cand.length) n.claims.push(cand[0].id); break; }
      case 'diplomacy': n.prestige = clamp(n.prestige + 50, 0, 100); n.stability = clamp(n.stability + 1, -3, 3); break;
      case 'hegemony': n.treasury += gold(200); n.legitimacy = clamp(n.legitimacy + 10, 0, 100); break;
      case 'trade_empire': n.treasury += gold(300); n.prestige = clamp(n.prestige + 5, 0, 100); break;
      case 'institution': n.points[n.focus] = (n.points[n.focus] || 0) + 200; break;
      case 'order': n.manpower = clamp(n.manpower + 8000, 0, n.maxManpower); n.prestige = clamp(n.prestige + 10, 0, 100); break;
    }
    if (def.rewardObj) {
      const r = def.rewardObj;
      if (r.gold) n.treasury += r.gold;
      if (r.prestige) n.prestige = clamp(n.prestige + r.prestige, 0, 100);
      if (r.manpower) n.manpower = clamp(n.manpower + r.manpower, 0, n.maxManpower);
      if (r.points) n.points[n.focus] = (n.points[n.focus] || 0) + r.points;
      if (r.merchant) n.merchantSlots = (n.merchantSlots || 2) + r.merchant;
    }
    pushLog(state, `${n.short}完成使命「${def.title}」`, 'mission');
    return { ok: true };
  }
  function tutorialMark(state, stepId) {
    // V25：旧序章任务系统已移除，仅保留空函数兼容旧调用
    return;
  }
  function updateUnrest(state) {
    // 按月按国结算，把国家层面的动乱基线提到省循环外（原实现每省重复查修正与阶层）
    for (const n of Object.values(state.nations)) {
      if (!n.alive) continue;
      const mods = modsOf(state, n);
      const base = n.warExhaustion * 0.55 + Math.max(0, -n.stability) * 5 + n.inflation * 0.25 + n.corruption * 0.12 -
        mods.tolerance * 2.5 - (mods.religiousUnity || 0) + mods.unrest * 100 - n.legitimacy * 0.028 -
        (n.estates.nobles.loyalty - 50) * 0.03;
      const rel = n.religion, grp = n.group;
      for (const p of provincesOf(state, n.id)) {
        let u = base;
        if (p.religion !== rel) u += 11;
        if ((D.CULTURES[p.culture] || {}).group !== grp) u += 6;
        u += p.autonomy * 0.22;
        u -= (p.fort ? 1.2 : 0) + (p.buildings.church || 0) * 3 + (p.buildings.court || 0) * 1.5;
        if (p.unrestBoost > 0) u += p.unrestBoost;
        p.unrest = clamp(u, 0, 100);
        if (p.unrestBoost > 0) p.unrestBoost = Math.max(0, Math.round((p.unrestBoost - 2.2) * 100) / 100);
        p.devastation = clamp(p.devastation + (p.controller !== p.owner ? 0.8 : -0.3), 0, 100);
        if (p.buildings.court) p.autonomy = Math.max(0, p.autonomy - 0.12 * p.buildings.court);
      }
    }
  }
  function updateInstitutions(state) {
    const year = D.START_YEAR + Math.floor(state.turn / 12);
    for (const n of Object.values(state.nations)) {
      if (!n.alive) continue;
      n.institutions = n.institutions || {};
      n.institutionDone = n.institutionDone || {};
      let penalty = 0;
      let unis = 0, tdev = 0;
      for (const p of provincesOf(state, n.id)) { unis += p.buildings.university || 0; tdev += p.dev; }
      for (const inst of (D.INSTITUTIONS || [])) {
        if (year < inst.year || n.institutionDone[inst.id]) continue;
        penalty++;
        const gain = 0.26 + unis * 0.15 + tdev * 0.0009 + (n.tech.adm || 1) * 0.012;
        n.institutions[inst.id] = clamp((n.institutions[inst.id] || 0) + gain, 0, 100);
      }
      n.techPenalty = penalty;
    }
  }
  function embraceInstitution(state, id, key) {
    const n = nationOf(state, id);
    const inst = (D.INSTITUTIONS || []).find(x => x.id === key);
    if (!n || !inst) return { ok: false, msg: '思潮不存在' };
    n.institutions = n.institutions || {};
    n.institutionDone = n.institutionDone || {};
    if (n.institutionDone[key]) return { ok: false, msg: '已经接纳该思潮' };
    if ((n.institutions[key] || 0) < 100) return { ok: false, msg: '思潮尚未在本国充分传播' };
    if (n.treasury < inst.cost) return { ok: false, msg: '国库不足（需' + inst.cost + '）' };
    n.treasury -= inst.cost;
    n.institutionDone[key] = true;
    n.prestige = clamp((n.prestige || 0) + 8, 0, 100);
    n.techPenalty = Math.max(0, (n.techPenalty || 0) - 1);
    invalidateMods(state);
    pushLog(state, `${n.short}接纳${inst.name}`, 'tech');
    if (id === state.playerId) pushToast(state, '时代思潮：' + inst.name + ' 已接纳，国家获得新修正并减轻科技惩罚', 'good');
    return { ok: true };
  }

  function monthlyPolitics(state) {
    updateInstitutions(state);
    for (const n of Object.values(state.nations)) {
      if (!n.alive) continue;
      const dev = totalDev(state, n.id);
      const mods = modsOf(state, n);
      n.prestige = clamp(n.prestige + 0.03 + (n.legitimacy - 50) * 0.0004, 0, 100);
      n.ae = Math.max(0, (n.ae || 0) - 0.12);
      n.legitimacy = clamp(n.legitimacy + (n.heir ? 0.025 : -0.06), 0, 100);
      n.inflation = clamp(n.inflation + (n.loans.length ? 0.004 : -0.06), 0, 30);
      let corrDrift = 0.02 + dev * 0.00018 - (n.government === 'merchant' ? 0.02 : 0) - (n.estates.burghers.loyalty - 50) * 0.0006;
      if (n.corruption > 30) corrDrift -= (n.corruption - 30) * 0.0022;
      n.corruption = clamp(n.corruption + corrDrift, 0, 60);
      for (const k in n.estates) {
        const e = n.estates[k];
        e.loyalty = clamp(e.loyalty + (e.loyalty < 50 ? 0.16 : -0.06), 0, 100);
        e.influence = clamp(e.influence + (k === 'burghers' && n.government === 'merchant' ? 0.03 : 0.005), 0, 100);
      }
      if (state.turn % 12 === 0) {
        if (n.ruler) n.ruler.age++;
        if (n.heir) n.heir.age++;
        const deathChance = n.ruler ? Math.max(0, (n.ruler.age - 44) * 0.0012) : 0;
        if (n.ruler && (n.ruler.age > 78 || Math.random() < deathChance)) succeedRuler(state, n);
        if (!n.heir && Math.random() < 0.12) {
          n.heir = makeHeir(n.culture, null, 50 + Math.floor(Math.random() * 40));
          pushLog(state, `${n.short}诞生了新的王储`, 'court');
        }
      }
    }
  }
  function succeedRuler(state, n) {
    const old = n.ruler;
    let newRuler;
    if (n.heir) {
      newRuler = { name: n.heir.name, age: Math.max(1, n.heir.age), adm: 2 + Math.floor(Math.random() * 4), dip: 2 + Math.floor(Math.random() * 4), mil: 2 + Math.floor(Math.random() * 4), traits: rollRulerTraits() };
      n.legitimacy = clamp(n.legitimacy + (n.heir.claim - 50) * 0.12, 0, 100);
      n.heir = null;
    } else {
      newRuler = makeRuler(n.culture, 18, 45);
      n.legitimacy = clamp(n.legitimacy - 22, 0, 100);
      n.stability = clamp(n.stability - 1, -3, 3);
    }
    n.ruler = newRuler;
    invalidateMods(state);
    n.prestige = clamp(n.prestige - 4, 0, 100);
    pushLog(state, `${n.short}的${old ? old.name : '君主'}逝世，${newRuler.name}继位`, 'court');
    if (n.id === state.playerId) pushToast(state, '新君继位：' + newRuler.name, 'war');
    if (!n.heir && Math.random() < 0.5) n.heir = makeHeir(n.culture, null, 55 + Math.floor(Math.random() * 30));
  }
  function monthlyEconomy(state) {
    // 物价年度波动
    if (state.turn % 12 === 0 && state.turn > 0) {
      for (const gid in state.prices) {
        state.prices[gid] = clamp(state.prices[gid] + (Math.random() - 0.48) * 0.08, 0.72, 1.30);
      }
    }
    const blkData = blockadeData(state);
    for (const id in state.nations) {
      const n = state.nations[id];
      if (!n.alive) continue;
      const inc = computeIncome(state, id, blkData);
      n.treasury += inc.net;
      if (n.treasury < -150) {
        if ((n.loans || []).length < 6) {
          addLoan(state, n, 500, true);
          n.inflation = clamp(n.inflation + 1, 0, 30);
          pushLog(state, `${n.short}国库告罄，被迫向银行团举债`, 'econ');
        } else if (!n._bankruptTurn || state.turn - n._bankruptTurn > 60) {
          n._bankruptTurn = state.turn;
          n.loans = [];
          n.treasury = 50;
          n.inflation = clamp(n.inflation * 0.45 + 2, 0, 30);
          n.corruption = clamp(n.corruption * 0.55, 0, 60);
          n.stability = clamp(n.stability - 2, -3, 3);
          n.prestige = clamp(n.prestige - 12, 0, 100);
          for (const a of state.armies) if (a.owner === id) a.morale = clamp(a.morale - 25, 0, 100);
          pushLog(state, `${n.short}宣布王室破产，债务被强行重组`, 'econ');
          if (id === state.playerId) pushToast(state, '王室破产：债务清零，但通胀、腐败与稳定度受损', 'bad');
        }
      }
      n.manpower = clamp(n.manpower + inc.mpGain, 0, n.maxManpower);
      const war = warsOf(state, id).length > 0;
      const blkLv = blkData.levels[id] || 0;
      n.warExhaustion = clamp(n.warExhaustion + (war ? 0.16 : -0.13) + (blkLv > 0.12 ? 0.05 * blkLv : 0), 0, 20);
      n.armyTradition = clamp((n.armyTradition || 0) - (war ? 0.05 : 0.13), 0, 100);
      // 建造
      const myProvs = provincesOf(state, id);
      let uni = 0;
      for (const p of myProvs) {
        if (p.buildings.university) uni++;
        if (!p.queue) continue;
        p.queue.left--;
        if (p.queue.left <= 0) {
          if (p.queue.type === 'fort') p.fort = Math.min(4, p.fort + 1);
          else p.buildings[p.queue.type] = 1;
          if (id === state.playerId) pushToast(state, '建造完成：' + p.name + '的' + buildingName(p.queue.type), 'good');
          p.queue = null;
        }
      }
      // 科技点
      // V21：三系科技点每月同时积累（对应统治者三项能力），焦点一系额外 +30%
      const mods = modsOf(state, n);
      const baseGain = (0.8 + totalDev(state, id) / 140 + uni * 0.18) * (1 - mods.techCost) * (1 + (mods.techGain || 0));
      const ruler = n.ruler || { adm: 3, dip: 3, mil: 3 };
      for (const tr of ['adm', 'dip', 'mil']) {
        const stat = clamp(ruler[tr] == null ? 3 : ruler[tr], 1, 6);
        n.points[tr] = (n.points[tr] || 0) + baseGain * (1 + (stat - 3) * 0.06) * (n.focus === tr ? 1.3 : 1.0);
      }
      n.maxManpower = Math.round(totalDev(state, id) * 175 * (1 + mods.manpower));
    }
    monthlyPolitics(state);
    updateUnrest(state);
    intelTick(state);
    // 叛乱：动乱省份可能拉起叛军
    for (const p of state.provinces) {
      if (p.controller !== p.owner || p.rebel) continue;
      if (p.unrest > 42 && Math.random() < (p.unrest - 38) / 1600) {
        const n = nationOf(state, p.owner);
        if (!n) continue;
        p.rebel = { men: Math.round(2400 + p.dev * 420), morale: 72, months: 0 };
        n.stability = clamp(n.stability - 1, -3, 3);
        state.stats.revolts = (state.stats.revolts || 0) + 1;
        pushLog(state, `${p.name}爆发叛乱，叛军聚集`, 'revolt');
        if (p.owner === state.playerId) pushToast(state, '叛乱：' + p.name + ' 出现叛军 ' + Math.round(p.rebel.men / 1000) + 'k', 'bad');
      }
    }
    resolveRebels(state);
    if (state.turn % 12 === 0) {
      for (const n of Object.values(state.nations)) {
        if (!n.alive) continue;
        state.timeline.push({ turn: state.turn, id: n.id, dev: totalDev(state, n.id), treasury: Math.round(n.treasury), regiments: regimentsOf(state, n.id), provinces: provincesOf(state, n.id).length, unrest: Math.round(provincesOf(state, n.id).reduce((s, p) => s + p.unrest, 0) / Math.max(1, provincesOf(state, n.id).length)) });
      }
      if (state.timeline.length > 2400) state.timeline = state.timeline.slice(-2400);
    }
  }
  function buildingName(type) { return type === 'market' ? '集市' : type === 'barracks' ? '兵营' : type === 'church' ? '教堂' : type === 'court' ? '法院' : type === 'university' ? '大学' : type === 'port' ? '港口' : '要塞'; }

  /* ---------- 军队与情报 ---------- */
  function armiesAt(state, loc) { return state.armies.filter(a => a.loc === loc && !a.dead && a.men > 0); }

  /* ============================================================
     V16 · 情报与密探系统
     谍网 25 = 概略情报（全境省份可见，仅粗略数值）；60 = 完整情报（精确数据 + 军团动向）
     地理视野（接壤 / 同盟 / 交战 / 军队靠近）仍直接提供完整情报。
     ============================================================ */
  const INTEL = { REVEAL: 25, DEEP: 60, MAX_HEAT: 100, MAX_AGENTS_PER_NET: 3, MAX_COUNTER: 3 };
  const INTEL_OPS = [
    { id: 'steal_maps', name: '窃取疆域图', icon: '▦', min: 20, cost: 15, months: 3, gold: 60, base: 0.62, heat: 10, desc: '盗取边防图册与兵力部署：36 个月内掌握目标全境细节并看见其军团，谍网 +8。', tag: '情报' },
    { id: 'steal_gold', name: '盗取国库', icon: '¤', min: 30, cost: 25, months: 3, gold: 0, base: 0.58, heat: 14, desc: '收买库吏，转移目标至多 12% 的国库金币（上限 384）。', tag: '财富' },
    { id: 'fabricate_claim', name: '伪造宣称', icon: '✒', min: 35, cost: 30, months: 4, gold: 60, base: 0.60, heat: 12, needsProv: true, desc: '伪造古老文书：成功后直接获得目标省份的正式宣称。', tag: '外交' },
    { id: 'foment_unrest', name: '煽动叛乱', icon: '♨', min: 35, cost: 35, months: 4, gold: 50, base: 0.56, heat: 16, needsProv: true, desc: '在目标省份散布密探与谣言：动乱 +35 并留下持续余波（约一年半），目标稳定 -1；动乱过 65 将立即爆发叛军。', tag: '颠覆' },
    { id: 'sabotage_army', name: '破坏军备', icon: '⚔', min: 40, cost: 30, months: 4, gold: 70, base: 0.55, heat: 16, desc: '焚毁军械库与粮车：目标所有军团兵力 -6%、士气 -25。', tag: '军事' },
    { id: 'steal_tech', name: '窃取技艺', icon: '✦', min: 40, cost: 30, months: 4, gold: 80, base: 0.58, heat: 12, desc: '窃取工坊与典籍，获得一批科技点；对方领先越多，收获越大。', tag: '科技' },
    { id: 'sow_discord', name: '离间盟友', icon: '✂', min: 45, cost: 40, months: 5, gold: 100, base: 0.52, heat: 18, desc: '挑拨目标与其盟友：成功后拆散一组同盟；若无盟友则令其稳定 -1、威望 -8。', tag: '外交' },
    { id: 'smear_reputation', name: '散布谣言', icon: '☠', min: 50, cost: 40, months: 5, gold: 90, base: 0.55, heat: 18, desc: '在宫廷与市井散布流言：目标合法性 -12、威望 -10、稳定 -1。', tag: '颠覆' },
    { id: 'infiltrate_court', name: '渗透宫廷', icon: '♛', min: 60, cost: 50, months: 6, gold: 140, base: 0.54, heat: 20, desc: '买通内侍与书记官：60 个月内尽览其虚实，并进一步提升谍网 +15。', tag: '核心' },
    { id: 'harbor_watch', name: '收买港务官', icon: '⚓', min: 20, cost: 15, months: 3, gold: 55, base: 0.62, heat: 9, desc: '海军情报：收买对方港务官与引水人，24 个月内可识别目标全部舰队的编成、提督与驻地（海军情报全局 2 级）。', tag: '海军' },
    { id: 'steal_charts', name: '窃取海图', icon: '🗺', min: 40, cost: 28, months: 4, gold: 85, base: 0.56, heat: 12, desc: '海军情报：盗取海军部海图与密令，18 个月内透视目标所有舰队的士气、任务与航线终点（海军情报全局 3 级）。', tag: '海军' }
  ];
  function intelOpDef(type) { return INTEL_OPS.find(o => o.id === type) || null; }
  function ensureIntel(state, n) {
    if (!n) return null;
    const I = n.intel || (n.intel = {});
    if (!I.networks) I.networks = {};
    if (!I.ops) I.ops = [];
    if (!I.reveals) I.reveals = {};
    if (I.counter == null) I.counter = 0;
    if (!I.log) I.log = [];
    if (!I.navalWatch) I.navalWatch = {};
    if (!I.navalReveals) I.navalReveals = {};
    if (!I.stats) I.stats = { opsDone: 0, opsFailed: 0, agentsLost: 0, goldStolen: 0, claims: 0, techStolen: 0, navalOps: 0 };
    return I;
  }
  function intelOf(state, id) {
    const n = nationOf(state, id);
    return n ? ensureIntel(state, n) : null;
  }
  function networkOf(state, viewer, target) {
    const n = nationOf(state, viewer);
    if (!n || !n.alive) return null;
    const I = ensureIntel(state, n);
    if (!I.networks[target]) I.networks[target] = { power: 0, agents: 0, heat: 0 };
    return I.networks[target];
  }
  function networkPower(state, viewer, targetId) {
    const n = nationOf(state, viewer);
    if (!n || !n.intel || !n.intel.networks) return 0;
    const net = n.intel.networks[targetId];
    return net ? clamp(net.power || 0, 0, 100) : 0;
  }
  function revealActive(state, viewer, targetId) {
    const n = nationOf(state, viewer);
    if (!n || !n.intel || !n.intel.reveals) return false;
    return (n.intel.reveals[targetId] || 0) > state.turn;
  }
  function agentCap(state, id) {
    const n = nationOf(state, id);
    if (!n) return 0;
    let cap = 1 + Math.floor((n.tech && n.tech.dip || 1) / 4);
    if ((n.advisors || []).some(a => a && a.role === 'dip')) cap += 1;
    if (n.government === 'merchant') cap += 1;
    return Math.min(6, cap);
  }
  function intelAssigned(state, id) {
    const n = nationOf(state, id);
    if (!n || !n.alive) return 0;
    const I = ensureIntel(state, n);
    let used = I.counter || 0;
    for (const tid of Object.keys(I.networks)) {
      const t = state.nations[tid];
      if (t && t.alive) used += (I.networks[tid].agents || 0);
    }
    return used;
  }
  function intelFreeAgents(state, id) {
    return Math.max(0, agentCap(state, id) - intelAssigned(state, id));
  }
  function intelOpSlots(state, id) {
    const n = nationOf(state, id);
    if (!n) return 1;
    let slots = 1 + ((n.tech && n.tech.dip || 1) >= 5 ? 1 : 0);
    if (n.government === 'merchant') slots += 1;
    return Math.min(3, slots);
  }
  function networkGrowthRates(state, viewer, targetId) {
    const src = nationOf(state, viewer), tgt = nationOf(state, targetId);
    const I = src ? ensureIntel(state, src) : null;
    const net = I && I.networks ? I.networks[targetId] : null;
    const agents = net ? (net.agents || 0) : 0;
    const power = net ? (net.power || 0) : 0;
    if (!src || !tgt) return { powerRate: 0, heatRate: 0, agents };
    const counter = ensureIntel(state, tgt).counter || 0;
    let powerRate, heatRate;
    if (agents > 0) {
      const dip = (src.tech && src.tech.dip) || 1;
      const dipAdv = (src.advisors || []).some(a => a && a.role === 'dip') ? 1 : 0;
      const ruler = src.ruler ? (src.ruler.dip || 3) : 3;
      powerRate = agents * (1.10 + dip * 0.085 + dipAdv * 0.45 + (ruler - 3) * 0.08);
      powerRate /= (1 + counter * 0.45);
      if (atWar(state, viewer, targetId)) powerRate *= 1.25;
      if (src.culture === tgt.culture) powerRate *= 1.08;
      powerRate = Math.max(0.2, powerRate);
      heatRate = (agents * 0.85 + counter * 0.5) * Math.max(0.6, 1 - dip * 0.015);
    } else {
      powerRate = power > 0 ? -0.35 : 0;
      heatRate = -2.2;
    }
    return { powerRate, heatRate, agents };
  }
  function intelLevel(state, viewer, targetId) {
    if (!viewer || !targetId) return 3;
    if (viewer === targetId) return 3;
    if (areAllied(state, viewer, targetId) || atWar(state, viewer, targetId)) return 3;
    if (revealActive(state, viewer, targetId)) return 3;
    const p = networkPower(state, viewer, targetId);
    if (p >= INTEL.DEEP) return 3;
    if (p >= INTEL.REVEAL) return 2;
    if (p >= 12) return 1;
    return 0;
  }
  function provinceBaseVisible(state, viewer, p) {
    if (!p || !viewer) return true;
    if (p.owner === viewer || p.controller === viewer) return true;
    if (areAllied(state, viewer, p.owner) || areAllied(state, viewer, p.controller)) return true;
    if (atWar(state, viewer, p.owner) || atWar(state, viewer, p.controller)) return true;
    for (const nb of p.adj) {
      const q = state.provinces[nb];
      if (q && (q.owner === viewer || q.controller === viewer)) return true;
    }
    for (const own of state.armies) {
      if (own.dead || own.owner !== viewer) continue;
      if (own.loc === p.id) return true;
      const op = state.provinces[own.loc];
      if (op && op.adj.includes(p.id)) return true;
    }
    return false;
  }
  // 省级情报：0 未及；2 渗透（概略）；3 完整（地理视野 / 深度谍网 / 兵要图）
  function provinceIntelLevel(state, viewer, p) {
    if (!p || !viewer) return 3;
    if (provinceBaseVisible(state, viewer, p)) return 3;
    const ow = p.owner, ct = p.controller;
    const deep = (ow && (networkPower(state, viewer, ow) >= INTEL.DEEP || revealActive(state, viewer, ow))) ||
                 (ct && ct !== ow && (networkPower(state, viewer, ct) >= INTEL.DEEP || revealActive(state, viewer, ct)));
    if (deep) return 3;
    const partial = (ow && networkPower(state, viewer, ow) >= INTEL.REVEAL) ||
                    (ct && ct !== ow && networkPower(state, viewer, ct) >= INTEL.REVEAL);
    if (partial) return 2;
    return 0;
  }
  function provinceVisibleTo(state, viewer, p) {
    return provinceIntelLevel(state, viewer, p) >= 2;
  }
  /* V17：一次算出全图各省对 viewer 的情报等级（0/2/3），避免逐省重复扫描军队与邻接 */
  function intelVisibilityMap(state, viewer) {
    const n = state.provinces.length;
    const lvls = new Uint8Array(n);
    if (!viewer) { lvls.fill(3); return lvls; }
    const me = nationOf(state, viewer);
    if (!me) { lvls.fill(3); return lvls; }
    const full = new Uint8Array(n);
    for (const p of state.provinces) {
      const ow = p.owner, ct = p.controller;
      if (ow === viewer || ct === viewer || areAllied(state, viewer, ow) || areAllied(state, viewer, ct) || atWar(state, viewer, ow) || atWar(state, viewer, ct)) full[p.id] = 1;
    }
    // 己方控制/驻军省份及其相邻省：完整地理视野
    for (const p of state.provinces) {
      if (p.owner === viewer || p.controller === viewer) {
        for (const nb of p.adj) full[nb] = 1;
      }
    }
    for (const a of state.armies) {
      if (a.dead || a.owner !== viewer) continue;
      full[a.loc] = 1;
      const op = state.provinces[a.loc];
      if (op) for (const nb of op.adj) full[nb] = 1;
    }
    // 对每个国家的谍网等级：3 深度/渗透，2 概略
    const natLvl = {};
    const I = ensureIntel(state, me);
    for (const tid of Object.keys(natLvlInit(state))) {
      const pw = networkPower(state, viewer, tid);
      const active = revealActive(state, viewer, tid);
      natLvl[tid] = (pw >= INTEL.DEEP || active) ? 3 : (pw >= INTEL.REVEAL ? 2 : 0);
    }
    for (const p of state.provinces) {
      if (full[p.id]) { lvls[p.id] = 3; continue; }
      const a = natLvl[p.owner] || 0, b = p.controller && p.controller !== p.owner ? (natLvl[p.controller] || 0) : 0;
      lvls[p.id] = Math.max(a, b);
    }
    return lvls;
  }
  function natLvlInit(state) {
    const o = {};
    for (const id of Object.keys(state.nations)) o[id] = 1;
    return o;
  }
  function armyVisibleTo(state, viewer, a) {
    if (!a || a.dead || a.men <= 0) return false;
    if (!viewer || a.owner === viewer) return true;
    if (a.embarked) return areAllied(state, viewer, a.owner);
    if (areAllied(state, viewer, a.owner)) return true;
    if (atWar(state, viewer, a.owner)) return true;
    if (intelLevel(state, viewer, a.owner) >= 3) return true;
    const p = state.provinces[a.loc];
    if (!p) return false;
    if (p.controller === viewer || p.owner === viewer) return true;
    for (const nb of p.adj) {
      const q = state.provinces[nb];
      if (q && (q.controller === viewer || q.owner === viewer)) return true;
    }
    for (const own of state.armies) {
      if (own.dead || own.owner !== viewer) continue;
      if (own.loc === a.loc) return true;
      const op = state.provinces[own.loc];
      if (op && op.adj.includes(a.loc)) return true;
    }
    return false;
  }
  function reconcileAgents(state, id) {
    const n = nationOf(state, id);
    if (!n || !n.alive) return;
    const I = ensureIntel(state, n);
    const cap = agentCap(state, id);
    let used = intelAssigned(state, id);
    if (used <= cap) return;
    while (used > cap && I.counter > 0) { I.counter--; used--; }
    while (used > cap) {
      let pick = null, low = 1e9;
      for (const tid of Object.keys(I.networks)) {
        const t = state.nations[tid];
        const net = I.networks[tid];
        if (!t || !t.alive || !net.agents) continue;
        if (net.power < low) { low = net.power; pick = tid; }
      }
      if (!pick) break;
      I.networks[pick].agents--;
      used--;
    }
  }
  function intelSetAgents(state, actorId, targetId, count) {
    const n = nationOf(state, actorId), t = nationOf(state, targetId);
    if (!n || !n.alive) return { ok: false, msg: '国家不存在' };
    if (!t || !t.alive || t.id === n.id) return { ok: false, msg: '目标是无效国家' };
    const net = networkOf(state, n.id, targetId);
    const want = clamp(Math.floor(Number(count) || 0), 0, INTEL.MAX_AGENTS_PER_NET);
    const cur = net.agents || 0;
    if (want > cur && want - cur > intelFreeAgents(state, n.id)) return { ok: false, msg: '没有空闲密探 · 可撤回驻外密探或反谍密探' };
    net.agents = want;
    return { ok: true, agents: want };
  }
  function intelSetCounter(state, actorId, count) {
    const n = nationOf(state, actorId);
    if (!n || !n.alive) return { ok: false, msg: '国家不存在' };
    const I = ensureIntel(state, n);
    const want = clamp(Math.floor(Number(count) || 0), 0, INTEL.MAX_COUNTER);
    const cur = I.counter || 0;
    if (want > cur && want - cur > intelFreeAgents(state, n.id)) return { ok: false, msg: '没有空闲密探可投入反谍' };
    I.counter = want;
    return { ok: true, counter: want };
  }
  function intelOpChance(state, actorId, type, targetId) {
    const op = intelOpDef(type);
    const n = nationOf(state, actorId), t = nationOf(state, targetId);
    if (!op || !n || !t) return 0;
    const power = networkPower(state, actorId, targetId);
    const dip = (n.tech && n.tech.dip) || 1;
    const adv = (n.advisors || []).some(a => a && a.role === 'dip') ? 0.06 : 0;
    const counter = t.intel ? (t.intel.counter || 0) : 0;
    let ch = op.base + power / 300 + dip * 0.025 + adv - counter * 0.11 + (revealActive(state, actorId, targetId) ? 0.08 : 0);
    return clamp(ch, 0.15, 0.95);
  }
  function intelStartOp(state, actorId, type, targetId, provId) {
    const op = intelOpDef(type);
    const n = nationOf(state, actorId), t = nationOf(state, targetId);
    if (!op || !n || !n.alive) return { ok: false, msg: '无效的行动' };
    if (!t || !t.alive || t.id === n.id) return { ok: false, msg: '目标国家无效' };
    const I = ensureIntel(state, n);
    const net = networkOf(state, n.id, t.id);
    if (net.power < op.min) return { ok: false, msg: `谍网不足：需要 ${op.min}，当前 ${Math.floor(net.power)}` };
    if (I.ops.length >= intelOpSlots(state, n.id)) return { ok: false, msg: `行动槽已满（${intelOpSlots(state, n.id)}）` };
    if (I.ops.some(o => o.target === t.id)) return { ok: false, msg: `对${t.short}已有行动在执行` };
    if (n.treasury < op.gold) return { ok: false, msg: `国库不足（需 ${op.gold} 金币）` };
    let pid = null;
    if (op.needsProv) {
      pid = Number(provId);
      const p = state.provinces[pid];
      if (!p || p.owner !== t.id) return { ok: false, msg: '请选择目标国家的省份' };
      if (type === 'fabricate_claim' && n.claims.includes(p.id)) return { ok: false, msg: '已拥有该省宣称' };
      if (type === 'foment_unrest' && p.rebel) return { ok: false, msg: '该省已有叛军起事' };
    }
    n.treasury -= op.gold;
    net.power = Math.max(0, net.power - op.cost);
    net.heat = clamp((net.heat || 0) + op.heat, 0, 100);
    const opx = {
      id: 'io' + (state.nextIntelOpId++), type, target: t.id, provId: pid,
      left: op.months, total: op.months, chance: intelOpChance(state, n.id, type, t.id), startTurn: state.turn
    };
    I.ops.push(opx);
    if (n.id === state.playerId) {
      pushToast(state, `密探已潜入${t.short}：${op.name} · 预计 ${op.months} 个月`, 'info');
      pushLog(state, `${n.short}密探策划针对${t.short}的「${op.name}」`, 'intel');
    }
    if (net.heat >= INTEL.MAX_HEAT) {
      exposeNetwork(state, n.id, t.id);
      I.ops = I.ops.filter(o => o.target !== t.id);
      if (I.exposedAt) delete I.exposedAt[t.id];
    }
    return { ok: true, op: opx };
  }
  function intelCancelOp(state, actorId, opId) {
    const n = nationOf(state, actorId);
    if (!n) return { ok: false, msg: '国家不存在' };
    const I = ensureIntel(state, n);
    const idx = I.ops.findIndex(o => o.id === opId);
    if (idx < 0) return { ok: false, msg: '行动不存在' };
    I.ops.splice(idx, 1);
    return { ok: true };
  }
  function exposeNetwork(state, viewer, targetId) {
    const n = nationOf(state, viewer), t = nationOf(state, targetId);
    if (!n || !t) return;
    const I = ensureIntel(state, n);
    const net = I.networks[targetId];
    if (!net) return;
    const lost = net.agents || 0;
    const aborted = (I.ops || []).filter(o => o.target === targetId).length;
    net.agents = 0;
    net.heat = 35;
    net.power = Math.max(0, Math.floor((net.power || 0) * 0.55));
    I.stats.agentsLost = (I.stats.agentsLost || 0) + (lost || 1);
    I.exposedAt = I.exposedAt || {};
    I.exposedAt[targetId] = state.turn;
    addRel(state, n.id, t.id, -18);
    const text = `驻${t.short}谍网被对方反谍机构破获：密探被迫撤离，谍网萎缩，双方关系 -18。${aborted ? ` ${aborted} 项进行中的行动被迫中止。` : ''}`;
    I.log.unshift({ turn: state.turn, ok: false, targetId: t.id, title: '谍网暴露', text });
    if (I.log.length > 24) I.log.pop();
    if (n.id === state.playerId) {
      pushToast(state, '谍网暴露：密探被迫撤离，关系 -18', 'bad');
      pushLog(state, `密探网络在${t.short}暴露`, 'intel');
    } else if (t.id === state.playerId) {
      pushToast(state, `反谍破获：${n.short}的谍网暴露，密探被驱逐`, 'good');
      pushLog(state, `破获${n.short}谍网`, 'intel');
    }
  }
  function intelReport(state, actorId, targetId, ok, title, text) {
    const n = nationOf(state, actorId), t = nationOf(state, targetId);
    if (!n) return;
    const I = ensureIntel(state, n);
    I.log.unshift({ turn: state.turn, ok: !!ok, targetId, title, text });
    if (I.log.length > 24) I.log.pop();
    if (ok) I.stats.opsDone = (I.stats.opsDone || 0) + 1;
    else I.stats.opsFailed = (I.stats.opsFailed || 0) + 1;
    if (n.id === state.playerId) {
      pushToast(state, `${title}${ok ? '成功' : '失败'}：${text}`, ok ? 'good' : 'bad');
      pushLog(state, `密探行动「${title}」${ok ? '成功' : '失败'}：${text}`, 'intel');
    } else if (targetId === state.playerId && t) {
      pushToast(state, `${n.short}密探「${title}」${ok ? '得手' : '被破获'}：${text}`, ok ? 'bad' : 'good');
      pushLog(state, `${n.short}密探行动「${title}」${ok ? '得手' : '被破获'}`, 'intel');
    }
  }
  function resolveIntelOp(state, actorId, op) {
    const opDef = intelOpDef(op.type);
    const n = nationOf(state, actorId), t = nationOf(state, op.target);
    if (!opDef || !n || !n.alive || !t || !t.alive) return;
    const I = ensureIntel(state, n);
    const ok = Math.random() < (op.chance || 0.5);
    const net = I.networks[op.target];
    if (!ok) {
      if (net) {
        net.heat = clamp((net.heat || 0) + 15, 0, 100);
        net.power = Math.max(0, (net.power || 0) - 8);
      }
      addRel(state, n.id, t.id, -12);
      let why = '行动败露，密探失手，双方关系 -12。';
      if (op.type === 'fabricate_claim') why = '伪造的文契被识破，密探失手，双方关系 -12。';
      else if (op.type === 'steal_gold') why = '库吏告密，密探空手而归，双方关系 -12。';
      else if (op.type === 'foment_unrest') why = '密探被地方守军抓获，煽动失败，双方关系 -12。';
      intelReport(state, n.id, t.id, false, opDef.name, why);
      if (net && net.heat >= INTEL.MAX_HEAT) exposeNetwork(state, n.id, t.id);
      return;
    }
    let text = '';
    if (op.type === 'steal_maps') {
      I.reveals[t.id] = Math.max(I.reveals[t.id] || 0, state.turn + 36);
      if (net) net.power = clamp((net.power || 0) + 8, 0, 100);
      text = `缴获边防图册与兵力部署，${t.short}全境虚实尽收眼底（36 个月），谍网 +8。`;
    } else if (op.type === 'steal_gold') {
      const cap = Math.round(160 * 2.4);
      const amt = Math.min(cap, Math.floor((t.treasury || 0) * 0.12));
      if (amt < gold(15)) {
        intelReport(state, n.id, t.id, false, opDef.name, '对方国库空虚，无利可图。');
        return;
      }
      t.treasury -= amt; n.treasury += amt;
      I.stats.goldStolen = (I.stats.goldStolen || 0) + amt;
      text = `从${t.short}国库窃得 ${amt} 金币，已秘密运回本国。`;
    } else if (op.type === 'fabricate_claim') {
      const p = state.provinces[op.provId];
      if (!p || p.owner !== t.id) {
        intelReport(state, n.id, t.id, false, opDef.name, '目标省份已易手，伪造的文书失去了意义。');
        return;
      }
      if (!n.claims.includes(p.id)) n.claims.push(p.id);
      I.stats.claims = (I.stats.claims || 0) + 1;
      if (n.id === state.playerId) tutorialMark(state, 'claim');
      text = `伪造的古老文契生效：${n.short}获得${p.name}的正式宣称。`;
    } else if (op.type === 'foment_unrest') {
      const p = state.provinces[op.provId];
      if (!p) { intelReport(state, n.id, t.id, false, opDef.name, '目标省份已不存在，行动中止。'); return; }
      p.unrest = clamp((p.unrest || 0) + 35, 0, 100);
      p.unrestBoost = clamp((p.unrestBoost || 0) + 35, 0, 100);
      t.stability = clamp((t.stability || 0) - 1, -3, 3);
      let rebelText = '';
      if (p.unrest >= 65 && !p.rebel && p.controller === p.owner) {
        p.rebel = { men: Math.round(2400 + p.dev * 420), morale: 72, months: 0 };
        state.stats.revolts = (state.stats.revolts || 0) + 1;
        rebelText = '，当地已爆发叛军';
        pushLog(state, `${p.name}爆发叛乱，叛军聚集`, 'revolt');
      }
      text = `${p.name}动乱 +35、${t.short}稳定 -1${rebelText}。`;
    } else if (op.type === 'sabotage_army') {
      const armies = state.armies.filter(a => a.owner === t.id && !a.dead && a.men > 200);
      if (!armies.length) { intelReport(state, n.id, t.id, false, opDef.name, '对方已无可乘之师，行动落空。'); return; }
      for (const a of armies) {
        a.men = Math.max(0, Math.round(a.men * 0.94));
        a.morale = clamp(a.morale - 25, 0, 100);
        syncRegiments(a);
      }
      text = `${t.short}的 ${armies.length} 支军团军械遭焚：兵力 -6%，士气 -25。`;
    } else if (op.type === 'steal_tech') {
      const tracks = ['adm', 'dip', 'mil'];
      let best = 'adm';
      for (const tr of tracks) if ((t.tech[tr] || 1) > (t.tech[best] || 1)) best = tr;
      const gain = 45 + Math.max(0, (t.tech[best] || 1) - (n.tech[best] || 1)) * 25;
      n.points[best] = (n.points[best] || 0) + gain;
      I.stats.techStolen = (I.stats.techStolen || 0) + gain;
      text = `窃得${t.short}的${best === 'adm' ? '行政' : best === 'dip' ? '外交' : '军事'}典籍：获得 ${gain} 点科技点。`;
    } else if (op.type === 'sow_discord') {
      const allies = (t.alliances || []).filter(aid => aid !== n.id && state.nations[aid] && state.nations[aid].alive);
      if (allies.length) {
        const allyId = allies.find(aid => aid !== n.id) || allies[0];
        const ally = state.nations[allyId];
        t.alliances = t.alliances.filter(x => x !== allyId);
        ally.alliances = (ally.alliances || []).filter(x => x !== t.id);
        addRel(state, t.id, allyId, -45);
        text = `流言离间成功：${t.short}与${ally.short}的同盟破裂。`;
      } else {
        t.stability = clamp((t.stability || 0) - 1, -3, 3);
        t.prestige = clamp((t.prestige || 0) - 8, 0, 100);
        text = `${t.short}并无盟友可拆，宫廷陷入猜忌：稳定 -1，威望 -8。`;
      }
    } else if (op.type === 'smear_reputation') {
      t.legitimacy = clamp((t.legitimacy || 0) - 12, 0, 100);
      t.prestige = clamp((t.prestige || 0) - 10, 0, 100);
      t.stability = clamp((t.stability || 0) - 1, -3, 3);
      text = `${t.short}宫廷流言四起：合法性 -12、威望 -10、稳定 -1。`;
    } else if (op.type === 'infiltrate_court') {
      I.reveals[t.id] = Math.max(I.reveals[t.id] || 0, state.turn + 60);
      if (net) net.power = clamp((net.power || 0) + 15, 0, 100);
      text = `买通${t.short}宫廷内侍：60 个月内尽览其虚实，谍网 +15。`;
    } else if (op.type === 'harbor_watch') {
      ensureNavalIntel(state, n);
      I.navalWatch[t.id] = Math.max(I.navalWatch[t.id] || 0, state.turn + 24);
      I.stats.navalOps = (I.stats.navalOps || 0) + 1;
      text = `港务官成为眼线：${t.short}全部舰队的编成、提督与驻地尽在掌握（24 个月，海军情报 2 级）。`;
    } else if (op.type === 'steal_charts') {
      ensureNavalIntel(state, n);
      I.navalReveals[t.id] = Math.max(I.navalReveals[t.id] || 0, state.turn + 18);
      I.stats.navalOps = (I.stats.navalOps || 0) + 1;
      text = `海图与密令到手：未来 18 个月透视${t.short}舰队的士气、任务与航线终点（海军情报 3 级）。`;
    }
    intelReport(state, n.id, t.id, true, opDef.name, text);
  }
  function pickIntelProvince(state, actorId, targetId, type) {
    const n = nationOf(state, actorId), t = nationOf(state, targetId);
    if (!n || !t) return null;
    const provs = provincesOf(state, targetId);
    let best = null, score = -1e9;
    for (const p of provs) {
      if (type === 'fabricate_claim' && n.claims.includes(p.id)) continue;
      if (type === 'foment_unrest' && (p.rebel || p.controller !== p.owner)) continue;
      let s = p.dev * 0.4 + (p.unrest || 0) * 0.5;
      if (p.adj.some(id => state.provinces[id] && state.provinces[id].owner === actorId)) s += 8;
      if (s > score) { score = s; best = p; }
    }
    return best ? best.id : null;
  }
  function aiIntelTick(state) {
    const ids = Object.keys(state.nations);
    for (const id of ids) {
      const n = state.nations[id];
      if (!n || !n.alive || id === state.playerId) continue;
      const I = ensureIntel(state, n);
      const neighbors = neighborsNations(state, id).filter(x => state.nations[x] && state.nations[x].alive);
      if (!neighbors.length) continue;
      const warEnemy = neighbors.find(x => atWar(state, id, x));
      if (warEnemy) {
        const wn = networkOf(state, id, warEnemy);
        if ((wn.agents || 0) < 2 && intelFreeAgents(state, id) > 0) wn.agents = Math.min(2, (wn.agents || 0) + 1);
      }
      const target = warEnemy || neighbors.slice().sort((a, b) => getRel(state, id, a) - getRel(state, id, b))[0];
      if (!target) continue;
      const net = networkOf(state, id, target);
      if ((net.agents || 0) === 0 && intelFreeAgents(state, id) > 0) net.agents = 1;
      if ((I.counter || 0) === 0 && intelFreeAgents(state, id) > 0 && state.turn > 12) I.counter = 1;
      if (state.turn < 24 || I.ops.length > 0 || n.treasury < gold(80)) continue;
      const prob = 0.011 * (0.55 + (n.persona && n.persona.aggr || 0.4));
      if (Math.random() > prob) continue;
      const pool = [];
      const targets = Array.from(new Set([warEnemy, target].filter(Boolean)));
      for (const tid of targets) {
        const power = networkPower(state, id, tid);
        for (const op of INTEL_OPS) {
          if (power < op.min) continue;
          if (n.treasury < op.gold) continue;
          let pid = null;
          if (op.needsProv) { pid = pickIntelProvince(state, id, tid, op.id); if (!pid) continue; }
          let weight = 1;
          if (warEnemy === tid) weight += op.id === 'sabotage_army' || op.id === 'foment_unrest' ? 2.5 : 0.8;
          if (op.id === 'fabricate_claim') weight += 1.4;
          if (op.id === 'steal_gold') weight += 0.7;
          pool.push({ op, tid, pid, weight });
        }
      }
      if (!pool.length) continue;
      let roll = Math.random() * pool.reduce((s, c) => s + c.weight, 0);
      let pick = pool[0];
      for (const c of pool) { roll -= c.weight; if (roll <= 0) { pick = c; break; } }
      intelStartOp(state, id, pick.op.id, pick.tid, pick.pid);
    }
  }
  function intelTick(state) {
    for (const n of Object.values(state.nations)) {
      if (!n || !n.alive) continue;
      const I = ensureIntel(state, n);
      reconcileAgents(state, n.id);
      for (const tid of Object.keys(I.reveals)) {
        if ((I.reveals[tid] || 0) <= state.turn) {
          delete I.reveals[tid];
          if (n.id === state.playerId) {
            const t = state.nations[tid];
            if (t && t.alive) pushToast(state, `对${t.short}的兵要图情报已失效`, 'info');
          }
        }
      }
      for (const tid of Object.keys(I.networks)) {
        const t = state.nations[tid];
        if (!t || !t.alive) { delete I.networks[tid]; continue; }
        const net = I.networks[tid];
        if (!net.power && !net.agents && !net.heat && !I.ops.some(o => o.target === tid)) { delete I.networks[tid]; continue; }
        const rr = networkGrowthRates(state, n.id, tid);
        net.power = clamp((net.power || 0) + rr.powerRate, 0, 100);
        net.heat = clamp((net.heat || 0) + rr.heatRate, 0, 100);
        if (net.heat >= INTEL.MAX_HEAT) exposeNetwork(state, n.id, tid);
      }
      const pendingOps = I.ops;
      I.ops = [];
      for (const op of pendingOps) {
        if (I.exposedAt && I.exposedAt[op.target] === state.turn) continue;
        const t = state.nations[op.target];
        if (!t || !t.alive) continue;
        op.left--;
        if (op.left <= 0) resolveIntelOp(state, n.id, op);
        else I.ops.push(op);
      }
      if (I.exposedAt) delete I.exposedAt;
    }
    aiIntelTick(state);
    for (const n of Object.values(state.nations)) if (n && n.intel) delete n.intel.exposedAt;
  }
  function counterIntelReport(state, id) {
    const out = [];
    for (const n of Object.values(state.nations)) {
      if (!n || !n.alive || n.id === id) continue;
      const I = ensureIntel(state, n);
      const net = I.networks[id];
      if (!net) continue;
      if ((net.agents || 0) > 0 || (net.power || 0) >= 20) {
        const level = (net.agents || 0) > 0 ? '高' : (net.power || 0) >= 45 ? '中' : '低';
        out.push({ id: n.id, short: n.short, color: n.color, emblem: n.emblem, level, power: Math.round(net.power || 0), agents: net.agents || 0, ops: I.ops.filter(o => o.target === id).length });
      }
    }
    const lv = { '高': 2, '中': 1, '低': 0 };
    out.sort((a, b) => lv[b.level] - lv[a.level]);
    return out;
  }
  function armyCost(type) { return gold(type === 'inf' ? 12 : type === 'cav' ? 16 : type === 'art' ? 22 : type === 'spec' ? 30 : 12); }
  function moveMonths(state, id, p) {
    const n = nationOf(state, id);
    const ter = D.TERRAIN[p.terrain];
    let m = ter.move * (1 - (n.tech.mil - 1) * 0.012);
    if (id === 'zahrim' && p.terrain === 'desert') m = Math.min(m, 1);
    if (n.greatWorks && n.greatWorks.includes('road')) m *= 0.90;
    m *= (1 - clamp(p.road || 0, 0, 3) * 0.05);
    return Math.max(0.55, m);
  }
  /* ============================================================
     V23：地块级行军 —— 陆军位置精确到六角格 (a.cell)
     六角格 A* 寻路（考虑地形 / 道路 / 科技 / 海峡 / 疾行特质）
     ============================================================ */
  const CELL_MOVE_MIN = 0.075;          // A* 启发式的保守单格最低耗时（保证可采纳）
  const STRAIT_MONTHS = 0.55;           // 渡过海峡固定耗时
  const CELL_SCRATCH = {
    seen: new Uint32Array(COLS * ROWS), closed: new Uint32Array(COLS * ROWS),
    g: new Float64Array(COLS * ROWS), f: new Float64Array(COLS * ROWS),
    prev: new Int32Array(COLS * ROWS), heap: new Int32Array(COLS * ROWS * 4), stamp: 0,
    mvSeen: new Uint32Array(COLS * ROWS), mvVal: new Float64Array(COLS * ROWS), mvStamp: 0
  };
  const _straitAdjCache = new WeakMap();
  function straitAdjOf(state) {
    let c = _straitAdjCache.get(state);
    if (c && c.arr === state.cellStraits) return c.adj;
    const arr = state.cellStraits || computeCellStraits(state);
    const adj = {};
    for (const l of arr) {
      (adj[l.from] || (adj[l.from] = [])).push(l.to);
      (adj[l.to] || (adj[l.to] = [])).push(l.from);
    }
    _straitAdjCache.set(state, { arr, adj });
    return adj;
  }
  function computeCellStraits(state) {
    const out = [];
    if (!state || !state.cells || !state.provinces) return out;
    for (const s of state.straits || []) {
      const pa = state.provinces[s.a], pb = state.provinces[s.b];
      if (!pa || !pb || !pa.cells || !pb.cells) continue;
      let best = null, bd = 1e9;
      for (const ca of pa.cells) {
        const A = state.cells[ca]; if (!A) continue;
        for (const cb of pb.cells) {
          const B = state.cells[cb]; if (!B) continue;
          const d = hexDist(A.c, A.r, B.c, B.r) + Math.abs(A.c - B.c) * 0.01;
          if (d < bd) { bd = d; best = [ca, cb]; }
        }
      }
      if (best) out.push({ a: s.a, b: s.b, from: best[0], to: best[1], island: s.island });
    }
    return out;
  }
  function provCenterCell(state, p) {
    if (!p) return 0;
    const cells = state && state.cells;
    if (cells && p._centerCell != null) {
      const c0 = cells[p._centerCell];
      if (c0 && c0.land && c0.pid === p.id) return p._centerCell;
    }
    if (!cells || !p.cells || !p.cells.length) return (p.r || 0) * COLS + (p.c || 0);
    const ctr = centerOf(p.c, p.r);
    let best = p.cells[0], bd = 1e9;
    for (const ci of p.cells) {
      const cl = cells[ci]; if (!cl || !cl.land) continue;
      const q = centerOf(cl.c, cl.r);
      const d = (q.x - ctr.x) * (q.x - ctr.x) + (q.y - ctr.y) * (q.y - ctr.y);
      if (d < bd) { bd = d; best = ci; }
    }
    p._centerCell = best;
    return best;
  }
  function setArmyCell(state, a, cellIdx) {
    const cell = state && state.cells ? state.cells[cellIdx] : null;
    if (!a || !cell || !cell.land || cell.pid < 0) return false;
    a.cell = cellIdx; a.loc = cell.pid;
    return true;
  }
  function syncArmyCell(state, a) {
    if (!a) return -1;
    const cells = state && state.cells;
    if (!cells) return a.cell != null ? a.cell : -1;
    let ci = a.cell;
    let valid = ci != null && Number.isInteger(ci) && ci >= 0 && ci < cells.length && cells[ci] && cells[ci].land && cells[ci].pid >= 0;
    // 位置合法性：若已有省份 loc，要求 cell 确实属于该省，避免旧档 / 手动改动后错位
    if (valid && a.loc != null && cells[ci].pid !== a.loc) {
      const p0 = state.provinces[a.loc];
      if (p0) { ci = provCenterCell(state, p0); a.cell = ci; return ci; }
      valid = false;
    }
    if (!valid) {
      const p = state.provinces[a.loc];
      if (p) {
        ci = provCenterCell(state, p);
        a.cell = ci; a.loc = p.id;
        return ci;
      }
      return -1;
    }
    a.cell = ci;
    if (a.loc == null) a.loc = cells[ci].pid;
    return ci;
  }
  function cellMoveMonths(state, owner, cellIdx, general, stance, specOnly) {
    const cells = state.cells;
    const cell = cells && cells[cellIdx];
    if (!cell || !cell.land) return 1;
    const p = state.provinces[cell.pid] || {};
    const n = nationOf(state, owner);
    const td = D.TERRAIN[cell.terrain] || D.TERRAIN[p.terrain] || { move: 1 };
    // V27：全猎兵军团无视地形损耗（任何地形都按 0.72 行军系数），普通军团必须一步步翻山越岭
    const baseMove = specOnly ? Math.min(td.move, 0.72) : td.move;
    let m = baseMove * (1 - ((n && n.tech ? n.tech.mil : 1) - 1) * 0.012);
    if (owner === 'zahrim' && cell.terrain === 'desert') m = Math.min(m, 1);
    if (n && n.greatWorks && n.greatWorks.includes('road')) m *= 0.90;
    m *= (1 - clamp(p.road || 0, 0, 3) * 0.05);
    const size = p.cells && p.cells.length ? p.cells.length : PROV_TARGET;
    const div = clamp(Math.sqrt(size) * 1.5, 3.2, 6.2);
    let v = Math.max(0.11, m / div);
    if (general && (general.traits || []).includes('march')) v *= 0.84;
    if (stance === 'offensive') v *= 0.86; else if (stance === 'defensive') v *= 1.06; else if (stance === 'garrison') v *= 1.12;
    return v;
  }
  function findCellPath(state, owner, fromCell, toCell, general, stance, specOnly) {
    const cells = state.cells, provs = state.provinces;
    if (!cells || !provs) return null;
    const S = CELL_SCRATCH;
    let stamp = ++S.stamp;
    if (stamp > 4000000000) { S.seen.fill(0); S.closed.fill(0); S.stamp = 1; stamp = 1; }
    const fc = cells[fromCell], tc = cells[toCell];
    if (!fc || !tc || !fc.land || !tc.land) return null;
    const fromPid = fc.pid, toPid = tc.pid;
    const fromProv = provs[fromPid], toProv = provs[toPid];
    // 可通过的中间格：本国 / 盟友控制省份的陆地格；目标省（可进入时）整省可走；出发省（可进入时）允许离开
    const ownerN = nationOf(state, owner);
    const allies = new Set(ownerN && ownerN.alliances ? ownerN.alliances : []);
    allies.add(owner);
    const canTo = canEnter(state, owner, toProv), canFrom = canEnter(state, owner, fromProv);
    const needRoad = !specOnly; // V28：普通军队只能沿道路（road≥1）行军/进攻；全猎兵无视道路
    const passable = (ci) => {
      const cl = cells[ci];
      if (!cl || !cl.land || cl.pid < 0) return false;
      const pr = provs[cl.pid];
      if (!pr) return false;
      if (needRoad && ci !== fromCell && !(pr.road > 0)) return false;
      if (allies.has(pr.controller)) return true;
      return cl.pid === toPid ? canTo : (cl.pid === fromPid ? canFrom : false);
    };
    const straitAdj = straitAdjOf(state);
    // 同一次寻路对每格移动耗时只需算一次（地形/道路/编制系数与进入方向无关）
    let mvStamp = ++S.mvStamp;
    if (mvStamp > 4000000000) { S.mvSeen.fill(0); S.mvStamp = 1; mvStamp = 1; }
    const moveOf = (ci) => {
      if (S.mvSeen[ci] === mvStamp) return S.mvVal[ci];
      const v = cellMoveMonths(state, owner, ci, general, stance, specOnly);
      S.mvSeen[ci] = mvStamp; S.mvVal[ci] = v;
      return v;
    };
    const fArr = S.f, gArr = S.g, prev = S.prev, heap = S.heap;
    let hs = 0;
    const push = (ci) => {
      if (hs >= heap.length) return;
      let i = hs++; heap[i] = ci;
      while (i > 0) {
        const pa = (i - 1) >> 1;
        if (fArr[heap[pa]] <= fArr[ci]) break;
        heap[i] = heap[pa]; i = pa;
      }
      heap[i] = ci;
    };
    const pop = () => {
      const top = heap[0];
      const last = heap[--hs];
      if (hs > 0) {
        let i = 0;
        while (true) {
          let l = i * 2 + 1; if (l >= hs) break;
          let r = l + 1;
          let m = (r < hs && fArr[heap[r]] < fArr[heap[l]]) ? r : l;
          if (fArr[heap[m]] >= fArr[last]) break;
          heap[i] = heap[m]; i = m;
        }
        heap[i] = last;
      }
      return top;
    };
    const hCost = (ci) => hexDist(cells[ci].c, cells[ci].r, tc.c, tc.r) * CELL_MOVE_MIN;
    S.seen[fromCell] = stamp; S.closed[fromCell] = 0; gArr[fromCell] = 0; prev[fromCell] = -1; fArr[fromCell] = hCost(fromCell);
    push(fromCell);
    let found = false;
    while (hs > 0) {
      const cur = pop();
      if (S.closed[cur] === stamp) continue;
      S.closed[cur] = stamp;
      if (cur === toCell) { found = true; break; }
      const base = cur * 6;
      for (let k = 0; k < 6; k++) {
        const nb = NB6[base + k];
        if (nb < 0 || S.closed[nb] === stamp) continue;
        if (!passable(nb)) continue;
        const ng = gArr[cur] + moveOf(nb);
        if (S.seen[nb] !== stamp || ng < gArr[nb]) {
          S.seen[nb] = stamp; gArr[nb] = ng; prev[nb] = cur; fArr[nb] = ng + hCost(nb);
          push(nb);
        }
      }
      const links = straitAdj[cur];
      if (links) {
        for (const nb of links) {
          if (S.closed[nb] === stamp || !passable(nb)) continue;
          const ng = gArr[cur] + STRAIT_MONTHS;
          if (S.seen[nb] !== stamp || ng < gArr[nb]) {
            S.seen[nb] = stamp; gArr[nb] = ng; prev[nb] = cur; fArr[nb] = ng + hCost(nb);
            push(nb);
          }
        }
      }
    }
    if (!found) return null;
    const path = [];
    let x = toCell, guard = 0;
    while (x !== fromCell && x >= 0 && guard++ < 40000) { path.push(x); x = prev[x]; }
    path.reverse();
    return { path, months: gArr[toCell] };
  }
  function marchPlanCell(state, owner, fromCell, toCell, general, stance, specOnly) {
    const cells = state.cells;
    if (!cells || !state.provinces) return { ok: false, msg: '地图数据缺失' };
    const fc = cells[fromCell], tc = cells[toCell];
    if (!fc || !fc.land || fc.pid < 0) return { ok: false, msg: '出发地块无效' };
    if (!tc || !tc.land || tc.pid < 0) return { ok: false, msg: '目标地块无效' };
    if (fromCell === toCell) return { ok: false, same: true, msg: '部队已在此地块' };
    const fromProv = state.provinces[fc.pid], toProv = state.provinces[tc.pid];
    if (!fromProv || !toProv) return { ok: false, msg: '目标无效' };
    if (fromProv.battle) return { ok: false, msg: '部队正在交战' };
    if (!canEnter(state, owner, toProv)) return { ok: false, msg: '无法进入该国领土' };
    if (!specOnly && !(toProv.road > 0)) return { ok: false, needRoad: true, msg: '普通军队只能沿道路行军与进攻：目标省份尚未通路（请先修路，或改派全猎兵军团）' };
    const res = findCellPath(state, owner, fromCell, toCell, general, stance, specOnly);
    if (!res || !res.path.length) {
      if (!specOnly) return { ok: false, needRoad: true, msg: '道路未连通：普通军队只能沿已通道路进军（请先修路，或改派全猎兵军团）' };
      return { ok: false, msg: '没有可通行的路线' };
    }
    const turns = Math.max(1, Math.ceil(res.months - 1e-9));
    return { ok: true, path: res.path, months: res.months, turns, hops: res.path.length, etaTurn: state.turn + turns, fromCell, toCell, destProv: tc.pid };
  }
  function canEnter(state, owner, p) {
    if (p.controller === owner) return true;
    if (areAllied(state, owner, p.controller)) return true;
    if (atWar(state, owner, p.controller) || atWar(state, owner, p.owner)) return true;
    return false;
  }
  function findMarchPath(state, owner, fromId, toId) {
    const from = state.provinces[fromId], to = state.provinces[toId];
    if (!from || !to) return null;
    if (from.adj.includes(toId)) return [toId];
    const q = [fromId], prev = {}, seen = { [fromId]: true };
    while (q.length) {
      const cur = q.shift();
      for (const nb of state.provinces[cur].adj) {
        if (seen[nb]) continue;
        const p = state.provinces[nb];
        if (!p) continue;
        const isGoal = nb === toId;
        if (!isGoal) {
          if (p.controller !== owner && !areAllied(state, owner, p.controller)) continue;
          if (!canEnter(state, owner, p)) continue;
        } else if (!canEnter(state, owner, p)) return null;
        seen[nb] = true; prev[nb] = cur;
        if (isGoal) {
          const path = [toId]; let x = toId;
          while (prev[x] != null && prev[x] !== fromId) { x = prev[x]; path.unshift(x); }
          return path;
        }
        q.push(nb);
      }
    }
    return null;
  }
  function marchPlan(state, owner, fromId, toId) {
    const from = state.provinces[fromId], to = state.provinces[toId];
    if (!from || !to) return { ok: false, msg: '目标无效' };
    if (fromId === toId) return { ok: false, same: true, msg: '部队已在该省' };
    if (from.battle) return { ok: false, msg: '部队正在交战' };
    if (!canEnter(state, owner, to)) return { ok: false, msg: '无法进入该国领土' };
    const path = findMarchPath(state, owner, fromId, toId);
    if (!path || !path.length) return { ok: false, msg: '没有可通行的路线' };
    let months = 0;
    for (const pid of path) months += moveMonths(state, owner, state.provinces[pid]);
    const turns = Math.max(1, Math.ceil(months - 1e-9));
    return { ok: true, path, months, turns, hops: path.length, etaTurn: state.turn + turns };
  }
  function orderArmy(state, armyId, toId, opts) {
    const a = state.armies.find(x => x.id === armyId);
    if (!a || a.dead) return { ok: false, msg: '部队不存在' };
    if (opts && opts.actor && a.owner !== opts.actor) return { ok: false, msg: '只能指挥本国军队' };
    if (a.embarked) return { ok: false, msg: '部队正在海上运输，无法下达陆上行军令' };
    if (a.landing && !(opts && opts.keepLanding)) cancelLanding(state, a.id, a.owner);
    syncArmyCell(state, a);
    const fromCell = a.cell;
    const fromProv = state.provinces[a.loc];
    if (!fromProv) return { ok: false, msg: '部队位置无效' };
    const specOnly = armySpecOnly(a);
    if (fromProv.battle) return { ok: false, msg: '部队正在交战' };
    const cells = state.cells;
    let targetCell = null;
    if (opts && opts.cell != null) targetCell = opts.cell | 0;
    else if (toId && typeof toId === 'object' && toId.cell != null) targetCell = toId.cell | 0;
    else {
      // 兼容旧 API 与 AI：传入省份 id 时自动选取该省中心地块
      const prov = state.provinces[toId];
      if (!prov) return { ok: false, msg: '目标无效' };
      targetCell = provCenterCell(state, prov);
    }
    const target = cells ? cells[targetCell] : null;
    if (!target || !target.land || target.pid < 0) return { ok: false, msg: '目标地块无效' };
    const targetProv = state.provinces[target.pid];
    if (!targetProv) return { ok: false, msg: '目标无效' };
    if (opts && opts.append && a.order) {
      const chain = [a.order.toCell, ...(a.order.path || [])].filter(ci => cells[ci] && cells[ci].land);
      if (!chain.length) { a.order = null; }
      else {
        const last = chain[chain.length - 1];
        if (targetCell === last) return { ok: true, unchanged: true, path: chain, cells: chain, hops: chain.length, turns: 0, destCell: targetCell, destProv: target.pid };
        const plan = marchPlanCell(state, a.owner, last, targetCell, a.general, a.stance, specOnly);
        if (!plan.ok) return plan;
        const full = chain.concat(plan.path);
        a.order = { fromCell: a.cell, toCell: full[0], finalCell: targetCell, path: full.slice(1), progress: a.order.progress || 0, months: a.order.months };
        return { ok: true, appended: true, path: full, cells: full, hops: full.length, turns: plan.turns, months: plan.months, etaTurn: plan.etaTurn, destCell: targetCell, destProv: target.pid };
      }
    }
    if (targetCell === fromCell) return { ok: false, same: true, msg: '部队已在此地块' };
    const plan = marchPlanCell(state, a.owner, fromCell, targetCell, a.general, a.stance, specOnly);
    if (!plan.ok) return plan;
    const first = plan.path[0];
    a.order = { fromCell: a.cell, toCell: first, finalCell: targetCell, path: plan.path.slice(1), progress: 0, months: cellMoveMonths(state, a.owner, first, a.general, a.stance, specOnly) };
    return { ok: true, path: plan.path, cells: plan.path, hops: plan.hops, turns: plan.turns, months: plan.months, etaTurn: plan.etaTurn, destCell: targetCell, destProv: target.pid };
  }
  function armyRoute(state, a) {
    if (!a || a.dead || !a.order || !state.cells) return null;
    const cells = state.cells;
    syncArmyCell(state, a);
    const start = a.cell;
    const chain = [a.order.toCell, ...(a.order.path || [])].filter(ci => cells[ci] && cells[ci].land && cells[ci].pid >= 0);
    if (!chain.length) return null;
    const pathCells = [start, ...chain];
    const ids = chain.map(ci => cells[ci].pid);
    const specOnly = armySpecOnly(a);
    const legMonths = [];
    let totalMonths = 0;
    for (let i = 0; i < chain.length; i++) {
      const m = i === 0 && a.order.months != null ? a.order.months : cellMoveMonths(state, a.owner, chain[i], a.general, a.stance, specOnly);
      legMonths.push(m); totalMonths += m;
    }
    const prog = clamp(a.order.progress || 0, 0, 1);
    let monthsLeft = legMonths[0] * (1 - prog);
    for (let i = 1; i < legMonths.length; i++) monthsLeft += legMonths[i];
    const turnsLeft = Math.max(1, Math.ceil(monthsLeft - 1e-9));
    const destCell = a.order.finalCell != null ? a.order.finalCell : chain[chain.length - 1];
    const destCellObj = cells[destCell] || cells[chain[chain.length - 1]];
    return {
      cells: pathCells, chain, ids, legMonths, totalMonths, progress: prog,
      progressPct: totalMonths > 0 ? clamp((totalMonths - monthsLeft) / totalMonths, 0, 1) : 0,
      hopsLeft: chain.length, monthsLeft, turnsLeft,
      etaTurn: state.turn + turnsLeft, destId: destCellObj ? destCellObj.pid : (a.order.final != null ? a.order.final : null),
      destCell, destProv: destCellObj ? destCellObj.pid : null
    };
  }
  function cancelArmyOrder(state, armyId, actor) {
    const a = state.armies.find(x => x.id === armyId);
    if (!a) return { ok: false, msg: '部队不存在' };
    if (actor && a.owner !== actor) return { ok: false, msg: '只能指挥本国军队' };
    if (!a.order) return { ok: false, msg: '部队并未行军' };
    a.order = null;
    return { ok: true };
  }
  function splitArmy(state, armyId, actor) {
    const a = state.armies.find(x => x.id === armyId);
    if (!a || a.dead) return { ok: false, msg: '部队不存在' };
    if (actor && a.owner !== actor) return { ok: false, msg: '只能指挥本国军队' };
    if (a.embarked || a.landing) return { ok: false, msg: '登陆行动中无法分兵' };
    if (armyRegs(a) < 2 || a.men < 2000) return { ok: false, msg: '兵力不足以分兵' };
    const halfMen = Math.floor(a.men / 2);
    const regs = { inf: Math.floor(a.reg.inf / 2), cav: Math.floor(a.reg.cav / 2), art: Math.floor(a.reg.art / 2), spec: Math.floor((a.reg.spec || 0) / 2) };
    if (regs.inf + regs.cav + regs.art + regs.spec < 1) return { ok: false, msg: '兵力不足以分兵' };
    a.reg.inf -= regs.inf; a.reg.cav -= regs.cav; a.reg.art -= regs.art; a.reg.spec = (a.reg.spec || 0) - regs.spec;
    a.men -= halfMen;
    const jnm = armySpecOnly(a) ? jaegerName(state, a.owner, null) : null;
    const b = createArmy(state, a.owner, a.loc, regs);
    if (jnm) b.name = jnm;
    b.men = halfMen; b.stance = a.stance || 'balanced'; b.morale = a.morale;
    if (a.cell != null) setArmyCell(state, b, a.cell);
    if (a.general && Math.random() < 0.5) { b.general = a.general; a.general = null; }
    return { ok: true, army: b };
  }
  function mergeArmies(state, armyId, targetId, actor) {
    const a = state.armies.find(x => x.id === armyId);
    const b = state.armies.find(x => x.id === targetId);
    if (!a || !b || a === b) return { ok: false, msg: '无效' };
    if (actor && (a.owner !== actor || b.owner !== actor)) return { ok: false, msg: '只能指挥本国军队' };
    if (a.owner !== b.owner || a.loc !== b.loc) return { ok: false, msg: '需同国同地' };
    if (a.embarked || b.embarked || a.landing || b.landing) return { ok: false, msg: '登陆行动中无法合并' };
    if (((a.reg.spec || 0) > 0) !== ((b.reg.spec || 0) > 0)) return { ok: false, msg: '山地猎兵团独立编成，不能与普通军团合编' };
    const sumRegs = armyRegs(a) + armyRegs(b);
    if (sumRegs > ARMY_MAX_REG) return { ok: false, msg: `合并后 ${sumRegs} 团，超过单军编制上限 ${ARMY_MAX_REG} 团；请用「整编」自动拆分/合编` };
    b.men += a.men;
    b.reg.inf += a.reg.inf; b.reg.cav += a.reg.cav; b.reg.art += a.reg.art; b.reg.spec = (b.reg.spec || 0) + (a.reg.spec || 0);
    b.stance = a.stance || b.stance || 'balanced';
    const aGen = a.general, bGen = b.general;
    if (aGen && bGen) {
      if (aGen.bonus > bGen.bonus) { a.general = null; b.general = aGen; stashGeneral(state, a.owner, bGen); }
      else { a.general = null; stashGeneral(state, a.owner, aGen); }
    } else if (aGen) { a.general = null; b.general = aGen; }
    a.dead = true;
    return { ok: true };
  }
  function disbandArmy(state, armyId, actor) {
    const a = state.armies.find(x => x.id === armyId);
    if (!a) return { ok: false, msg: '部队不存在' };
    if (actor && a.owner !== actor) return { ok: false, msg: '只能指挥本国军队' };
    if (a.landing) cleanupLandingFleet(state, a);
    if (a.general) { stashGeneral(state, a.owner, a.general); a.general = null; }
    a.dead = true;
    return { ok: true };
  }
  function recruit(state, provId, type, owner) {
    const p = state.provinces[provId];
    const n = nationOf(state, owner);
    if (!p || p.owner !== owner) return { ok: false, msg: '并非你的领土' };
    if (type === 'art' && n.tech.mil < 4) return { ok: false, msg: '需要军事科技 4 级' };
    if (type === 'spec') {
      if (n.tech.mil < 3) return { ok: false, msg: '山地猎兵需要军事科技 3 级' };
      const spCap = specialCap(state, owner), spCnt = specialCount(state, owner);
      if (spCnt >= spCap) return { ok: false, msg: `山地猎兵已达人口上限（${spCap} 团；每 5,000 人口可编 1 团）` };
    }
    if (!['inf', 'cav', 'art', 'spec'].includes(type)) return { ok: false, msg: '未知兵种' };
    if (regimentsOf(state, owner) >= forceLimit(state, owner)) return { ok: false, msg: '已到达部队上限' };
    const cost = armyCost(type);
    if (n.treasury < cost) return { ok: false, msg: '国库不足' };
    if (n.manpower < 1000) return { ok: false, msg: '人力不足' };
    n.treasury -= cost; n.manpower -= 1000;
    const a = addRegimentToForce(state, owner, provId, type);
    if (owner === state.playerId) tutorialMark(state, 'recruit');
    return { ok: true, army: a };
  }
  function recruitMany(state, provId, type, owner, count) {
    let done = 0, lastMsg = '';
    const n = Math.max(1, Math.min(20, Number(count) || 1));
    for (let i = 0; i < n; i++) {
      const r = recruit(state, provId, type, owner);
      if (!r.ok) { lastMsg = r.msg; break; }
      done++;
    }
    if (!done) return { ok: false, msg: lastMsg || '无法征募', count: 0 };
    return { ok: true, count: done, stopped: lastMsg || '' };
  }
  function generalCap(state, id) {
    // V23：每 30 团兵力可设 1 名在册将领，下限 2 人；让编制上限真正成为需要权衡的资源
    return Math.max(2, Math.floor(forceLimit(state, id) / 30));
  }
  function ensureGeneralId(state, g) {
    if (g && !g.id) g.id = 'g' + (state.nextGeneralId++);
    return g;
  }
  /* ============================================================
     V23：统帅体系 2.0
     · 四维属性：进攻 atk / 防守 def / 机动 man / 攻城 sie（1–6）
     · 资质星级 bonus（1–5 星，每星 +5% 战力）与等级 level（1–8）
     · 会战、围城积累经验；升级获得 1 点晋升点，可自由分配属性
     · 14 种特质；等级 4 时领悟第二种特质
     · 候选将领名册：每国 3 名候选，12 个月自动刷新，可花金币刷新与招募
     ============================================================ */
  const GEN_MAX_LEVEL = 8, GEN_MAX_STAT = 6, GEN_STAT_KEYS = ['atk', 'def', 'man', 'sie'];
  const GEN_STAT_NAMES = { atk: '进攻', def: '防守', man: '机动', sie: '攻城' };
  function genXpNeed(lvl) { return 70 + (Math.max(1, lvl) - 1) * 45; }
  function normalizeGeneral(g, state) {
    if (!g) return g;
    if (state) ensureGeneralId(state, g);
    if (!g.stats || typeof g.stats !== 'object') {
      const b = clamp(g.bonus || 1, 1, 5);
      g.stats = { atk: b, def: b, man: Math.max(1, b), sie: Math.max(1, b - 1) };
    }
    for (const k of GEN_STAT_KEYS) {
      if (g.stats[k] == null) g.stats[k] = 1;
      g.stats[k] = clamp(Math.round(Number(g.stats[k]) || 1), 1, GEN_MAX_STAT);
    }
    if (g.bonus == null) g.bonus = clamp(Math.round((g.stats.atk + g.stats.def + g.stats.man + g.stats.sie) / 4), 1, 5);
    g.bonus = clamp(Math.round(Number(g.bonus) || 1), 1, 5);
    g.level = clamp(Math.round(Number(g.level) || 1), 1, GEN_MAX_LEVEL);
    g.xp = Math.max(0, Math.round(Number(g.xp) || 0));
    g.pts = Math.max(0, Math.round(Number(g.pts) || 0));
    if (!Array.isArray(g.traits)) g.traits = [];
    g.traits = g.traits.filter((t, i) => (D.GENERAL_TRAITS || []).some(x => x.id === t) && g.traits.indexOf(t) === i);
    g.battles = Math.max(0, Math.round(Number(g.battles) || 0));
    g.wins = Math.max(0, Math.round(Number(g.wins) || 0));
    g.sieges = Math.max(0, Math.round(Number(g.sieges) || 0));
    return g;
  }
  function generalEffects(g) {
    if (!g) return null;
    normalizeGeneral(g);
    const st = g.stats;
    return {
      starPct: (g.bonus || 1) * 5,
      atkPct: (st.atk - 1) * 2.5,
      defPct: (st.def - 1) * 2.5,
      speedPct: (st.man - 1) * 4,
      siegePct: (st.sie - 1) * 6
    };
  }
  function generalPowerScore(g) {
    if (!g) return -1;
    const st = g.stats || { atk: 1, def: 1, man: 1, sie: 1 };
    return (g.bonus || 1) * 10 + (g.level || 1) * 2 + (st.atk || 1) + (st.def || 1) + (st.man || 1) + (st.sie || 1);
  }
  function pickGeneralName(state, n) {
    const pool = (D.GENERAL_NAMES && (D.GENERAL_NAMES[n.culture] || D.GENERAL_NAMES.ald)) || ['无名'];
    const used = new Set();
    for (const a of state.armies || []) if (a.owner === n.id && a.general) used.add(a.general.name);
    for (const g of n.generalPool || []) if (g) used.add(g.name);
    for (const g of n.generalCandidates || []) if (g) used.add(g.name);
    const avail = pool.filter(x => !used.has(x));
    if (avail.length) return avail[Math.floor(Math.random() * avail.length)];
    return pool[Math.floor(Math.random() * pool.length)] + '·' + (2 + Math.floor(Math.random() * 9));
  }
  function createGeneral(state, n, fixedBonus) {
    const trad = n.armyTradition || 0;
    const bonus = clamp(fixedBonus || (1 + Math.floor(Math.random() * 3) + Math.floor(trad / 45)), 1, 5);
    const g = ensureGeneralId(state, { name: pickGeneralName(state, n), bonus, traits: [], stats: null, level: 1, xp: 0, pts: 0, battles: 0, wins: 0, sieges: 0 });
    const stats = { atk: 1, def: 1, man: 1, sie: 1 };
    // 额外属性点随星级与军团传统增长，四项随机分配
    let left = Math.min(14, bonus + 2 + (trad >= 60 ? 1 : 0));
    let guard = 0;
    while (left > 0 && guard++ < 100) {
      const k = GEN_STAT_KEYS[Math.floor(Math.random() * GEN_STAT_KEYS.length)];
      const cap = 5 + (bonus >= 4 ? 1 : 0);
      if (stats[k] < cap) { stats[k]++; left--; }
    }
    g.stats = stats;
    // 初始 1 个特质，16% 概率天生具备 2 个
    const pool = (D.GENERAL_TRAITS || []).slice();
    const traitN = Math.random() < 0.16 ? 2 : 1;
    while (g.traits.length < traitN && pool.length) {
      g.traits.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
    }
    return normalizeGeneral(g, state);
  }
  function candidateCost(g) {
    const bonus = g && g.bonus ? g.bonus : 1;
    const tcnt = g && g.traits ? g.traits.length : 0;
    return gold(30 + bonus * 12 + (tcnt > 1 ? 10 : 0));
  }
  function ensureGeneralCandidates(state, n, force) {
    if (!n) return [];
    if (!Array.isArray(n.generalCandidates)) n.generalCandidates = [];
    if (n.candidateTurn == null) n.candidateTurn = -99;
    const stale = (state.turn - n.candidateTurn) >= 12;
    if (force || !n.generalCandidates.length || stale) {
      // 清空后重新掷出 3 名候选，名字在候选内部同样保持唯一
      n.generalCandidates = [];
      n.candidateTurn = state.turn;
      for (let i = 0; i < 3; i++) {
        const g = createGeneral(state, n);
        g.cost = candidateCost(g);
        n.generalCandidates.push(g);
      }
    } else {
      for (const g of n.generalCandidates) { normalizeGeneral(g, state); if (g.cost == null) g.cost = candidateCost(g); }
    }
    return n.generalCandidates;
  }
  function refreshGeneralCandidates(state, actor, opts) {
    const n = nationOf(state, actor);
    if (!n) return { ok: false, msg: '国家不存在' };
    const free = opts && opts.free;
    const cost = free ? 0 : gold(20);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（刷新候选需 ' + cost + ' 金币）' };
    n.treasury -= cost;
    const list = ensureGeneralCandidates(state, n, true);
    return { ok: true, candidates: list, cost };
  }
  function stashGeneral(state, ownerId, g) {
    if (!g) return;
    const n = nationOf(state, ownerId);
    if (!n) return;
    if (!Array.isArray(n.generalPool)) n.generalPool = [];
    ensureGeneralId(state, g);
    normalizeGeneral(g, state);
    if (!n.generalPool.some(x => x.id === g.id)) n.generalPool.push(g);
  }
  function leadersOf(state, id) {
    const n = nationOf(state, id);
    const out = [];
    if (!n) return out;
    if (!Array.isArray(n.generalPool)) n.generalPool = [];
    for (const a of state.armies) {
      if (a.owner === id && !a.dead && a.general) { normalizeGeneral(a.general, state); out.push({ general: a.general, armyId: a.id }); }
    }
    for (const g of n.generalPool) { normalizeGeneral(g, state); out.push({ general: g, armyId: null }); }
    return out;
  }
  function leaderCount(state, id) { return leadersOf(state, id).length; }
  function findGeneral(state, ownerId, generalId) {
    const n = nationOf(state, ownerId);
    if (!n) return null;
    if (Array.isArray(n.generalPool)) {
      const i = n.generalPool.findIndex(g => g.id === generalId);
      if (i >= 0) { normalizeGeneral(n.generalPool[i], state); return { g: n.generalPool[i], from: 'pool' }; }
    }
    for (const a of state.armies) {
      if (a.owner === ownerId && !a.dead && a.general && a.general.id === generalId) { normalizeGeneral(a.general, state); return { g: a.general, from: 'army', army: a }; }
    }
    return null;
  }
  function recruitCandidate(state, candidateId, actor, armyId) {
    if (!actor) return { ok: false, msg: '无效的招募对象' };
    const n = nationOf(state, actor);
    if (!n) return { ok: false, msg: '国家不存在' };
    ensureGeneralCandidates(state, n);
    const list = n.generalCandidates || [];
    const idx = list.findIndex(g => g.id === candidateId);
    if (idx < 0) return { ok: false, msg: '候选将领已不在名册中，请刷新候选' };
    let a = null;
    if (armyId) {
      a = state.armies.find(x => x.id === armyId && !x.dead);
      if (!a || a.owner !== actor) return { ok: false, msg: '目标军团不存在' };
      if (a.general) return { ok: false, msg: '该军团已有主将' };
    }
    if (leaderCount(state, actor) >= generalCap(state, actor)) return { ok: false, msg: '将领已达编制上限（' + generalCap(state, actor) + ' 人）' };
    const g = normalizeGeneral(list[idx], state);
    const cost = g.cost != null ? g.cost : candidateCost(g);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需 ' + cost + ' 金币）' };
    n.treasury -= cost;
    list.splice(idx, 1);
    delete g.cost;
    if (a) { a.general = g; return { ok: true, general: g, assigned: true, cost }; }
    if (!Array.isArray(n.generalPool)) n.generalPool = [];
    n.generalPool.push(g);
    return { ok: true, general: g, assigned: false, cost };
  }
  // 兼容旧入口：直接从候选名册中挑选最便宜且可负担的将领（可指定军团直接任命）
  function recruitGeneral(state, armyId, actor) {
    const a = armyId ? state.armies.find(x => x.id === armyId) : null;
    if (armyId && (!a || a.dead)) return { ok: false, msg: '部队不存在' };
    const ownerId = actor || (a && a.owner);
    if (!ownerId) return { ok: false, msg: '无效的招募对象' };
    if (a && actor && a.owner !== actor) return { ok: false, msg: '只能为本国军队招募将领' };
    const n = nationOf(state, ownerId);
    if (!n) return { ok: false, msg: '国家不存在' };
    if (a && a.general) return { ok: false, msg: '该部队已有将领' };
    if (leaderCount(state, ownerId) >= generalCap(state, ownerId)) return { ok: false, msg: '将领已达编制上限（' + generalCap(state, ownerId) + ' 人）' };
    const cands = ensureGeneralCandidates(state, n).slice().sort((x, y) => (x.cost != null ? x.cost : candidateCost(x)) - (y.cost != null ? y.cost : candidateCost(y)));
    if (!cands.length) return { ok: false, msg: '候选名册为空，请刷新候选' };
    const chosen = cands.find(g => n.treasury >= (g.cost != null ? g.cost : candidateCost(g)));
    if (!chosen) {
      const c0 = cands[0].cost != null ? cands[0].cost : candidateCost(cands[0]);
      return { ok: false, msg: '国库不足（最便宜的候选将领需 ' + c0 + ' 金币）' };
    }
    return recruitCandidate(state, chosen.id, ownerId, a ? a.id : null);
  }
  function assignGeneral(state, generalId, armyId, actor) {
    if (!actor) return { ok: false, msg: '无效的操作者' };
    const n = nationOf(state, actor);
    if (!n) return { ok: false, msg: '国家不存在' };
    const found = findGeneral(state, actor, generalId);
    if (!found) return { ok: false, msg: '将领不在本国麾下' };
    if (!armyId) {
      if (found.from === 'pool') return { ok: true, unchanged: true };
      found.army.general = null;
      stashGeneral(state, actor, found.g);
      return { ok: true, unassigned: true };
    }
    const a = state.armies.find(x => x.id === armyId && !x.dead && x.owner === actor);
    if (!a) return { ok: false, msg: '目标军团不存在' };
    if (found.from === 'army' && found.army === a) return { ok: true, unchanged: true };
    if (a.general) {
      if (found.from === 'army') {
        const old = a.general;
        a.general = found.army.general;
        found.army.general = old;
        return { ok: true, swapped: true };
      }
      stashGeneral(state, actor, a.general);
      a.general = null;
    }
    if (found.from === 'army') {
      found.army.general = null;
    } else {
      const i = n.generalPool.findIndex(g => g.id === generalId);
      if (i >= 0) n.generalPool.splice(i, 1);
    }
    a.general = found.g;
    return { ok: true };
  }
  function dismissGeneral(state, generalId, actor) {
    if (!actor) return { ok: false, msg: '无效的操作者' };
    const n = nationOf(state, actor);
    if (!n) return { ok: false, msg: '国家不存在' };
    const found = findGeneral(state, actor, generalId);
    if (!found) return { ok: false, msg: '将领不在本国麾下' };
    // V21：解职绝不删除将领——无论来自军团还是名册，都保留在待命名册中，可随时重新任命
    if (found.from === 'pool') return { ok: true, unchanged: true, general: found.g, msg: found.g.name + ' 已在待命名册中，可随时重新任命' };
    found.army.general = null;
    stashGeneral(state, actor, found.g);
    return { ok: true, general: found.g, msg: found.g.name + ' 已解职，转入待命名册，可随时重新任命' };
  }
  function spendGeneralPoint(state, generalId, stat, actor) {
    if (!actor) return { ok: false, msg: '无效的操作者' };
    if (!GEN_STAT_KEYS.includes(stat)) return { ok: false, msg: '未知的属性类型' };
    const found = findGeneral(state, actor, generalId);
    if (!found) return { ok: false, msg: '将领不在本国麾下' };
    const g = normalizeGeneral(found.g, state);
    if (g.pts <= 0) return { ok: false, msg: '没有可分配的晋升点（会战与围城获取经验，升级后获得）' };
    if (g.stats[stat] >= GEN_MAX_STAT) return { ok: false, msg: GEN_STAT_NAMES[stat] + ' 已达上限 ' + GEN_MAX_STAT };
    g.pts--; g.stats[stat]++;
    return { ok: true, general: g, stat, value: g.stats[stat], pts: g.pts, msg: g.name + ' 的' + GEN_STAT_NAMES[stat] + '提升至 ' + g.stats[stat] };
  }
  function awardGeneralXP(state, armyIds, baseXp, opts) {
    opts = opts || {};
    const out = [], seen = new Set();
    for (const id of armyIds || []) {
      const a = state.armies.find(x => x.id === id);
      if (!a || a.dead || !a.general) continue;
      const g = normalizeGeneral(a.general, state);
      if (seen.has(g.id)) continue; seen.add(g.id);
      let mul = 1;
      if (g.traits.includes('veteran')) mul *= 1.25;
      if (g.traits.includes('drill')) mul *= 1.15;
      const gain = Math.max(1, Math.round((baseXp || 0) * mul));
      if (opts.battle) g.battles = (g.battles || 0) + 1;
      if (opts.battle && opts.won) g.wins = (g.wins || 0) + 1;
      if (opts.siege) g.sieges = (g.sieges || 0) + 1;
      g.xp += gain;
      let ups = 0, newTrait = null;
      while (g.level < GEN_MAX_LEVEL && g.xp >= genXpNeed(g.level)) {
        g.xp -= genXpNeed(g.level); g.level++; g.pts = (g.pts || 0) + 1; ups++;
        if (g.level === 4 && g.traits.length < 2) {
          const avail = (D.GENERAL_TRAITS || []).filter(t => !g.traits.includes(t.id));
          if (avail.length) { newTrait = avail[Math.floor(Math.random() * avail.length)].id; g.traits.push(newTrait); }
        }
      }
      if (g.level >= GEN_MAX_LEVEL) g.xp = Math.min(g.xp, genXpNeed(GEN_MAX_LEVEL));
      out.push({ general: g, gain, gainRaw: baseXp || 0, ups, newTrait, ownerId: a.owner });
    }
    for (const r of out) {
      if (r.ownerId !== state.playerId) continue;
      if (r.ups > 0) {
        const g = r.general;
        let msg = '将领晋升：' + g.name + ' 升至 ' + g.level + ' 级，获得 ' + r.ups + ' 点晋升点';
        if (r.newTrait) { const t = (D.GENERAL_TRAITS || []).find(x => x.id === r.newTrait); if (t) msg += '，领悟特质「' + t.name + '」'; }
        pushToast(state, msg, 'good');
        pushLog(state, msg, 'battle');
      }
    }
    return out;
  }

  /* ---------- 战斗 ---------- */
  const WIDTH = { plains: 20, farmland: 20, hills: 10, forest: 12, mountains: 8, marsh: 10, desert: 14, tundra: 14 };
  function combatWidth(p) { return WIDTH[p.terrain] || 14; }
  function supplyLimit(state, p, id) {
    const base = 2000 + p.dev * 800 * (D.TERRAIN[p.terrain].mp || 1);
    const friendly = !id || p.controller === id || (nationOf(state, id) && areAllied(state, id, p.controller));
    return Math.round(base * (friendly ? 1.35 : 0.72) * (1 + (p.road || 0) * 0.04));
  }
  function sideStats(state, ids) {
    let men = 0, morale = 0, gen = 0, cnt = 0, cav = 0, art = 0, spec = 0, best = null, main = null, amphib = false;
    const owners = new Set();
    for (const id of ids) {
      const a = state.armies.find(x => x.id === id);
      if (!a || a.dead || a.men <= 0) continue;
      men += a.men; morale += a.morale; cnt++; cav += a.reg.cav || 0; art += a.reg.art || 0; spec += a.reg.spec || 0;
      if (!main || a.men > main.men) main = a;
      if (a.amphibTurn != null && a.amphibTurn === state.turn) amphib = true;
      if (a.general) {
        normalizeGeneral(a.general, state);
        if (!best || generalPowerScore(a.general) > generalPowerScore(best)) best = a.general;
      }
      owners.add(a.owner);
    }
    return {
      men, morale: cnt ? morale / cnt : 0, gen: best ? best.bonus : 0, owners, cnt, cav, art, spec,
      artShare: men > 0 ? clamp(art * 1000 / men, 0, 1) : 0,
      specShare: men > 0 ? clamp(spec * 1000 / men, 0, 1) : 0,
      traits: best && best.traits ? best.traits : [], generalObj: best,
      stance: main ? (main.stance || 'balanced') : 'balanced', amphib
    };
  }
  function powerOf(state, side, isDef, p, round, foeSpecShare) {
    const leader = Array.from(side.owners)[0];
    const n = nationOf(state, leader);
    const mods = n ? modsOf(state, n) : emptyMods();
    const ter = D.TERRAIN[p.terrain];
    // V27：全猎兵进攻方无视地形防御加成（按猎兵占比削减）
    let def = isDef ? ter.def * (1 - clamp(foeSpecShare || 0, 0, 1)) : 0;
    if (isDef) {
      if (n && n.id === 'highreach' && p.terrain === 'mountains') def += 0.10;
      if (n && n.id === 'tarsis' && p.terrain === 'hills') def += 0.10;
      if (n && n.id === 'drakenwald' && p.terrain === 'forest') def += 0.10;
      def += p.fort * 0.025 + mods.fortDef;
    }
    let eff = Math.min(side.men, combatWidth(p) * 1000 * 1.15);
    const tech = n ? n.tech.mil : 1;
    const cavShare = side.men > 0 ? clamp(side.cav * 1000 / side.men, 0, 0.5) : 0;
    // V23：将领星级（每星 +5%）+ 对应属性（进攻 / 防守 每点 +2.5%）
    const g = side.generalObj || null;
    const star = g ? (g.bonus || 1) * 0.05 : 0;
    const statMod = g ? Math.max(0, ((isDef ? (g.stats && g.stats.def) : (g.stats && g.stats.atk)) || 1) - 1) * 0.025 : 0;
    let v = (eff / 1000) * (1 + tech * 0.042) * (1 + star + statMod) *
      (1 + def) * (0.55 + 0.45 * side.morale / 100) * (1 + mods.discipline);
    v *= (1 + cavShare * mods.cavPower);
    if (n) v *= (1 + clamp(n.armyTradition || 0, 0, 100) * 0.0016);
    const traits = side.traits || [];
    const rd = round || 1;
    const artShare = side.art !== undefined && side.men > 0 ? clamp(side.art * 1000 / side.men, 0, 1) : (side.artShare || 0);
    if (traits.includes('siege') && !isDef) v *= 1.08;
    if (traits.includes('hold') && isDef) v *= 1.12;
    if (traits.includes('cav') && cavShare > 0.2) v *= 1.12;
    if (traits.includes('art') && !isDef && artShare > 0.15) v *= 1.12;
    if (traits.includes('trick') && !isDef && rd === 1) v *= 1.25;
    if (traits.includes('iron') && isDef && rd === 1) v *= 1.20;
    if (traits.includes('drill')) v *= 1.04;
    if (traits.includes('lucky')) v *= 1.06;
    if (traits.includes('veteran')) v *= 1.05;
    const specShare = clamp(side.specShare || 0, 0, 1);
    if (p.terrain !== 'plains' && p.terrain !== 'farmland') v *= (1 + mods.roughTerrain * (1 - specShare));
    if (specShare > 0) v *= (1 + specShare * 0.20);
    // V27：军团姿态的真实取舍（进攻/防御/驻防分别有加成与减益）
    const st = ARMY_STANCE_DEFS[side.stance] || ARMY_STANCE_DEFS.balanced;
    v *= 1 + (isDef ? st.def : st.atk);
    if (side.amphib && !isDef) v *= 0.70;
    return Math.max(0.2, v);
  }
  function applyLoss(state, ids, menLoss, moraleLoss) {
    const alive = ids.map(id => state.armies.find(a => a.id === id)).filter(a => a && !a.dead);
    const total = alive.reduce((s, a) => s + a.men, 0) || 1;
    for (const a of alive) {
      const share = a.men / total;
      a.men = Math.max(0, a.men - menLoss * share);
      a.morale = clamp(a.morale - moraleLoss * (0.85 + Math.random() * 0.3), 0, 100);
      syncRegiments(a);
      if (a.men < 120) {
        a.dead = true;
        if (a.general) { stashGeneral(state, a.owner, a.general); a.general = null; }
      }
    }
  }
  function startBattle(state, p, list, pair) {
    const A = pair[0].owner, B = pair[1].owner;
    const sideA = list.filter(a => a.owner === A || areAllied(state, a.owner, A)).map(a => a.id);
    const sideB = list.filter(a => a.owner === B || areAllied(state, a.owner, B)).map(a => a.id);
    if (!sideA.length || !sideB.length) return;
    p.battle = { A: { leader: A, ids: sideA }, B: { leader: B, ids: sideB }, round: 1, log: [] };
    for (const id of sideA.concat(sideB)) {
      const a = state.armies.find(x => x.id === id);
      if (a) { a.order = null; }
    }
    state.stats.battles++;
  }
  function endBattle(state, p, winner, loser) {
    const b = p.battle;
    if (!b) return;
    const winnerLeader = b[winner].leader, loserLeader = b[loser].leader;
    // 战争分
    for (const w of state.wars) {
      if (w.attackers.includes(winnerLeader) && w.defenders.includes(loserLeader)) w.battleScore += 5;
      else if (w.defenders.includes(winnerLeader) && w.attackers.includes(loserLeader)) w.battleScore -= 5;
    }
    // 撤退
    const retreatIds = b[loser].ids;
    let retreatTo = -1;
    const sample = state.armies.find(a => retreatIds.includes(a.id) && !a.dead);
    if (sample) {
      const src = state.provinces[sample.loc];
      const options = src.adj.map(id => state.provinces[id]).filter(t => {
        if (!(t.owner === sample.owner || t.controller === sample.owner || areAllied(state, sample.owner, t.controller))) return false;
        return !armiesAt(state, t.id).some(x => atWar(state, x.owner, sample.owner));
      });
      if (options.length) retreatTo = options[0].id;
    }
    const retreatProv = retreatTo >= 0 ? state.provinces[retreatTo] : null;
    const retreatCell = retreatProv ? provCenterCell(state, retreatProv) : -1;
    for (const id of retreatIds) {
      const a = state.armies.find(x => x.id === id);
      if (!a || a.dead) continue;
      // V25：登陆战败 → 登船撤回出发港，而非逃往邻省
      if (a.landingBack) {
        const bk = a.landingBack;
        a.order = null; a.landing = null; a.landingBack = null; a.embarked = false; a.amphibTurn = null;
        if (bk.cell != null && state.cells[bk.cell]) setArmyCell(state, a, bk.cell);
        else { a.loc = bk.prov; syncArmyCell(state, a); }
        a.morale = 34;
        continue;
      }
      if (retreatTo >= 0) {
        // V23：撤退后落到邻近省份的中心格；机动属性减少撤退时的士气损失
        a.order = null;
        if (!setArmyCell(state, a, retreatCell)) { a.loc = retreatTo; syncArmyCell(state, a); }
        const man = a.general && a.general.stats ? Math.max(0, (a.general.stats.man || 1) - 1) : 0;
        a.morale = Math.min(40, 25 + man * 4);
      }
      else {
        a.dead = true;
        if (a.general) { stashGeneral(state, a.owner, a.general); a.general = null; }
      }
    }
    // 日志
    const hasLog = ids => ids.some(id => {
      const a = state.armies.find(x => x.id === id);
      return a && a.general && (a.general.traits || []).includes('log');
    });
    const wName = nationOf(state, winnerLeader), lName = nationOf(state, loserLeader);
    if (wName) wName.armyTradition = clamp((wName.armyTradition || 0) + 2.4 * (hasLog(b[winner].ids) ? 1.25 : 1), 0, 100);
    if (lName) lName.armyTradition = clamp((lName.armyTradition || 0) + 0.9 * (hasLog(b[loser].ids) ? 1.25 : 1), 0, 100);
    const isPlayer = [winnerLeader, loserLeader].includes(state.playerId);
    const text = `${wName ? wName.short : '?'}军在${p.name}击败${lName ? lName.short : '?'}军`;
    pushLog(state, text, 'battle');
    if (isPlayer) {
      const won = winnerLeader === state.playerId;
      pushToast(state, (won ? '胜利：' : '战败：') + text, won ? 'good' : 'bad');
    }
    // V23：会战授予将领经验与战功（胜方更多；败方亦有所得）
    const wIds = b[winner].ids.slice(), lIds = b[loser].ids.slice();
    const sumMen = list => list.reduce((sum, id) => { const a = state.armies.find(x => x.id === id); return sum + (a && !a.dead ? a.men : 0); }, 0);
    const wMen = sumMen(wIds), lMen = sumMen(lIds);
    const rounds = Math.max(1, b.round || 1);
    awardGeneralXP(state, wIds, 38 + Math.min(42, Math.round(wMen / 1500)) + Math.min(30, rounds * 2), { battle: true, won: true });
    awardGeneralXP(state, lIds, 20 + Math.min(30, Math.round(lMen / 2000)) + Math.min(20, rounds), { battle: true, won: false });
    // 登陆成功的部队落地后清除登陆标记；胜方不再保留滩头回溯
    for (const id of b[winner].ids) {
      const a = state.armies.find(x => x.id === id);
      if (!a) continue;
      a.landingBack = null; a.amphibTurn = null; a.embarked = false;
    }
    p.battle = null;
  }
  function fightRound(state, p) {
    const b = p.battle;
    if (!b) return;
    b.A.ids = b.A.ids.filter(id => { const a = state.armies.find(x => x.id === id); return a && !a.dead && a.men > 0; });
    b.B.ids = b.B.ids.filter(id => { const a = state.armies.find(x => x.id === id); return a && !a.dead && a.men > 0; });
    if (!b.A.ids.length || !b.B.ids.length) { p.battle = null; return; }
    const sA = sideStats(state, b.A.ids), sB = sideStats(state, b.B.ids);
    if (!sA.cnt || !sB.cnt) { p.battle = null; return; }
    const owner = p.owner;
    const aDef = sA.owners.has(owner), bDef = sB.owners.has(owner);
    const pA = powerOf(state, sA, aDef, p, b.round, sB.specShare);
    const pB = powerOf(state, sB, bDef, p, b.round, sA.specShare);
    // V27：会战战损整体上调（基础 5.5% → 9.5%，上下限 1.8%–20%），并乘以姿态承受系数
    const stA = ARMY_STANCE_DEFS[sA.stance] || ARMY_STANCE_DEFS.balanced;
    const stB = ARMY_STANCE_DEFS[sB.stance] || ARMY_STANCE_DEFS.balanced;
    const lossA = sA.men * clamp(0.095 * Math.pow(pB / pA, 0.75), 0.018, 0.20) * (0.85 + Math.random() * 0.3) * (stA.loss || 1);
    const lossB = sB.men * clamp(0.095 * Math.pow(pA / pB, 0.75), 0.018, 0.20) * (0.85 + Math.random() * 0.3) * (stB.loss || 1);
    let morA = 28 * Math.pow(pB / pA, 0.6) * (0.85 + Math.random() * 0.3);
    let morB = 28 * Math.pow(pA / pB, 0.6) * (0.85 + Math.random() * 0.3);
    if ((sA.traits || []).includes('lucky')) morA *= 0.90;
    if ((sB.traits || []).includes('lucky')) morB *= 0.90;
    applyLoss(state, b.A.ids, lossA, morA);
    applyLoss(state, b.B.ids, lossB, morB);
    b.round++;
    const sA2 = sideStats(state, b.A.ids), sB2 = sideStats(state, b.B.ids);
    const routA = sA2.men < 300 || sA2.morale <= 1;
    const routB = sB2.men < 300 || sB2.morale <= 1;
    if (routA && routB) {
      // 防守方判定胜
      if (aDef) endBattle(state, p, 'A', 'B');
      else if (bDef) endBattle(state, p, 'B', 'A');
      else if (sA2.men >= sB2.men) endBattle(state, p, 'A', 'B');
      else endBattle(state, p, 'B', 'A');
    } else if (routA) endBattle(state, p, 'B', 'A');
    else if (routB) endBattle(state, p, 'A', 'B');
  }
  function resolveBattles(state) {
    const byLoc = new Map();
    for (const a of state.armies) {
      if (a.dead || a.men <= 0 || a.embarked) continue;
      if (!byLoc.has(a.loc)) byLoc.set(a.loc, []);
      byLoc.get(a.loc).push(a);
    }
    for (const [loc, list] of byLoc) {
      const p = state.provinces[loc];
      if (p.battle) { fightRound(state, p); continue; }
      if (list.length < 2) continue;
      let pair = null;
      for (let i = 0; i < list.length && !pair; i++) {
        for (let j = i + 1; j < list.length; j++) {
          if (atWar(state, list[i].owner, list[j].owner)) { pair = [list[i], list[j]]; break; }
        }
      }
      if (pair) startBattle(state, p, list, pair);
    }
  }

  /* ---------- 围城 ---------- */
  function resolveSieges(state) {
    const atMap = new Map();
    for (const a of state.armies) {
      if (a.dead || a.men <= 0 || a.embarked) continue;
      let list = atMap.get(a.loc);
      if (!list) { list = []; atMap.set(a.loc, list); }
      list.push(a);
    }
    for (const p of state.provinces) {
      if (p.battle) continue;
      const at = atMap.get(p.id) || EMPTY_PROVS;
      // 收复
      if (p.controller !== p.owner) {
        const loyal = at.find(a => a.owner === p.owner);
        const foe = at.find(a => atWar(state, a.owner, p.controller));
        if (loyal && !foe) {
          p.controller = p.owner;
          bumpCtrl(state);
          p.siege = null;
          if (p.owner === state.playerId) pushToast(state, '已收复 ' + p.name, 'good');
        }
      }
      // 围攻
      if (p.controller === p.owner) {
        const foes = at.filter(a => a.owner !== p.owner && atWar(state, a.owner, p.owner));
        if (!foes.length) {
          if (p.siege) p.siege.progress = Math.max(0, p.siege.progress - 12);
          continue;
        }
        foes.sort((a, b) => b.men - a.men);
        const by = foes[0].owner;
        const men = foes.filter(a => a.owner === by).reduce((s, a) => s + a.men, 0);
        if (p.fort <= 0) {
          captureProvince(state, p, by);
        } else {
          if (!p.siege || p.siege.by !== by) p.siege = { by, progress: 0 };
          // V23：攻城属性（每点 +6%）与攻坚 / 劫掠者特质加速围城
          let sMul = 1, bestSie = 1, hasRaid = false;
          for (const f of foes) {
            if (f.owner !== by || !f.general) continue;
            if (f.general.stats && (f.general.stats.sie || 1) > bestSie) bestSie = f.general.stats.sie;
            const tr = f.general.traits || [];
            if (tr.includes('siege')) sMul += 0.20;
            if (tr.includes('raid')) { sMul += 0.12; hasRaid = true; }
          }
          sMul += (bestSie - 1) * 0.06;
          const rate = (men / 1000 * 6 + 12) * sMul / (1 + p.fort * 1.2);
          p.siege.progress += rate;
          if (p.siege.progress >= 100) captureProvince(state, p, by, { hasRaid });
        }
      }
    }
  }
  function captureProvince(state, p, by, opts) {
    p.controller = by;
    bumpCtrl(state);
    p.siege = null;
    const n = nationOf(state, by);
    // V23：攻占省份给予围城将领经验与战功；劫掠者特质带来额外战利品
    const besiegers = state.armies.filter(a => !a.dead && a.owner === by && a.loc === p.id);
    awardGeneralXP(state, besiegers.map(a => a.id), 26, { siege: true });
    const raider = (opts && opts.hasRaid) || besiegers.some(a => a.general && (a.general.traits || []).includes('raid'));
    if (raider && n) {
      n.treasury += gold(18);
      if (by === state.playerId) pushToast(state, '劫掠者洗劫了 ' + p.name + '，获得 ' + gold(18) + ' 金币', 'good');
    }
    pushLog(state, `${n ? n.short : '?'}攻占了${p.name}`, 'siege');
    if (by === state.playerId || p.owner === state.playerId) {
      const good = by === state.playerId;
      pushToast(state, (good ? '攻占：' : '失守：') + p.name, good ? 'good' : 'bad');
      if (good) tutorialMark(state, 'siege');
    }
  }

  /* ---------- 战争 ---------- */
  function computeScore(state, war) {
    let score = war.battleScore;
    const atk = new Set(war.attackers), def = new Set(war.defenders);
    const idx = ctrlIndex(state).byCtrl;
    const tally = (controllers, enemySide, sign) => {
      for (const cid of controllers) {
        const list = idx[cid];
        if (!list) continue;
        for (const p of list) {
          if (!enemySide.has(p.owner)) continue;
          const on = state.nations[p.owner];
          const v = p.dev * 1.1 + (on && p.id === on.capital ? 6 : 0);
          score += sign * v;
        }
      }
    };
    tally(war.attackers, def, 1);
    tally(war.defenders, atk, -1);
    // V19：海战战果与海上封锁计入战争分
    score += (war.navalScore || 0);
    const avgBlock = side => {
      let s = 0, c = 0;
      for (const id of side) { if (state.nations[id] && state.nations[id].alive) { s += blockadeLevel(state, id); c++; } }
      return c ? s / c : 0;
    };
    const atkBlk = avgBlock(war.attackers), defBlk = avgBlock(war.defenders);
    score += clamp((defBlk - atkBlk) * 18, -18, 18);
    return clamp(score, -100, 100);
  }
  function declareWar(state, attacker, defender, cbProvince) {
    if (atWar(state, attacker, defender)) return { ok: false, msg: '已经处于战争状态' };
    if (areAllied(state, attacker, defender)) return { ok: false, msg: '不能对盟友宣战' };
    if (truceActive(state, attacker, defender)) return { ok: false, msg: '停战协定尚未到期' };
    if (!neighborsNations(state, attacker).includes(defender)) return { ok: false, msg: '两国并不接壤，无法宣战' };
    const war = {
      id: 'w' + (state.nextWarId++), attackers: [attacker], defenders: [defender],
      score: 0, battleScore: 0, navalScore: 0, startTurn: state.turn, lastOffer: -99
    };
    state.wars.push(war);
    joinAllies(state, war, 'atk');
    joinAllies(state, war, 'def');
    if (state.playerId && state.playerId !== attacker && state.playerId !== defender &&
        (war.attackers.includes(state.playerId) || war.defenders.includes(state.playerId))) {
      state.speed = 0;
      pushToast(state, '你因同盟条约被卷入了一场战争', 'war');
    }
    addRel(state, attacker, defender, -60);
    const an = nationOf(state, attacker);
    an.stability = clamp(an.stability - 1, -3, 3);
    const hasClaim = cbProvince != null && an.claims.includes(cbProvince);
    war.cb = hasClaim ? { type: 'claim', province: cbProvince } : { type: 'none' };
    an.ae = clamp((an.ae || 0) + (hasClaim ? 7 : 18), 0, 200);
    an.prestige = clamp(an.prestige + (hasClaim ? 2 : -8), 0, 100);
    for (const other of Object.values(state.nations)) {
      if (!other.alive || other.id === attacker || other.id === defender) continue;
      if (neighborsNations(state, attacker).includes(other.id) || Math.random() < 0.35) {
        addRel(state, attacker, other.id, -(hasClaim ? 5 : 12));
      }
    }
    war.score = computeScore(state, war);
    pushLog(state, `${an.short}向${nationOf(state, defender).short}宣战`, 'war');
    if (defender === state.playerId) pushToast(state, `${an.short}向你宣战！`, 'bad');
    if (attacker === state.playerId) { pushToast(state, `你向${nationOf(state, defender).short}宣战`, 'war'); tutorialMark(state, 'war'); }
    return { ok: true, war };
  }
  function joinAllies(state, war, side) {
    let changed = true, guard = 0;
    while (changed && guard++ < 8) {
      changed = false;
      const members = (side === 'atk' ? war.attackers : war.defenders).slice();
      const enemies = side === 'atk' ? war.defenders : war.attackers;
      for (const m of members) {
        const n = nationOf(state, m);
        if (!n) continue;
        for (const a of n.alliances) {
          if (!nationOf(state, a) || !nationOf(state, a).alive) continue;
          if (war.attackers.includes(a) || war.defenders.includes(a)) continue;
          if (enemies.some(e => truceActive(state, a, e))) continue;
          if (side === 'atk') war.attackers.push(a); else war.defenders.push(a);
          pushLog(state, `${nationOf(state, a).short}作为${nationOf(state, m).short}的盟友参战`, 'war');
          changed = true;
        }
      }
    }
  }
  function updateWarScores(state) {
    for (const w of state.wars) {
      // 随时间衰减战斗分
      w.score = computeScore(state, w);
    }
  }
  function truceAll(state, war) {
    for (const a of war.attackers) {
      for (const d of war.defenders) {
        state.truces[relKey(a, d)] = state.turn + 60;
      }
    }
  }
  function resetControllers(state, war) {
    const involved = new Set(war.attackers.concat(war.defenders));
    for (const p of state.provinces) {
      if (involved.has(p.controller)) p.controller = p.owner;
      p.siege = null;
    }
    bumpCtrl(state);
  }
  function ensureCapital(state, n) {
    const provs = provincesOf(state, n.id);
    if (!provs.length) return;
    if (!provs.some(p => p.id === n.capital)) {
      n.capital = provs.reduce((a, b) => a.dev >= b.dev ? a : b).id;
    }
  }
  function eliminate(state, id) {
    const n = nationOf(state, id);
    if (!n || !n.alive) return;
    if (provincesOf(state, id).length > 0) return;
    n.alive = false;
    state.armies = state.armies.filter(a => a.owner !== id);
    if (state.navies) { state.navies = state.navies.filter(f => f.owner !== id); bumpNavyRev(state); }
    for (const w of state.wars.slice()) {
      w.attackers = w.attackers.filter(x => x !== id);
      w.defenders = w.defenders.filter(x => x !== id);
      if (!w.attackers.length || !w.defenders.length) {
        resetControllers(state, w);
        state.wars = state.wars.filter(x => x !== w);
      }
    }
    pushLog(state, `${n.name}灭亡了`, 'nation');
    if (id === state.playerId) pushToast(state, '你的国家已经灭亡……', 'bad');
    else pushToast(state, `${n.short}已被灭国`, 'war');
  }
  function applyPeace(state, war, terms) {
    if (!state.wars.includes(war)) return { ok: false, msg: '战争已结束' };
    if (terms) {
      const to = nationOf(state, terms.to), from = nationOf(state, terms.from);
      if (!to || !from || !to.alive || !from.alive) return { ok: false, msg: '无效的谈判方' };
      for (const pid of terms.provinces || []) {
        const p = state.provinces[pid];
        if (!p) continue;
        p.owner = to.id;
        p.controller = to.id;
        p.siege = null;
        p.queue = null;
        bumpOwner(state); bumpCtrl(state);
        const old = nationOf(state, from.id);
        if (old) ensureCapital(state, old);
        from.claims = from.claims.filter(x => x !== pid);
        to.claims = to.claims.filter(x => x !== pid);
        to.prestige = clamp(to.prestige + p.dev * 0.18, 0, 100);
        to.ae = clamp((to.ae || 0) + p.dev * 0.35, 0, 200);
      }
      if (terms.gold) {
        const pay = Math.min(from.treasury, terms.gold);
        from.treasury -= pay;
        to.treasury += pay;
      }
    }
    truceAll(state, war);
    const an = nationOf(state, war.attackers[0]), dn = nationOf(state, war.defenders[0]);
    pushLog(state, `${an ? an.short : '?'}与${dn ? dn.short : '?'}缔结和约`, 'peace');
    if (war.attackers.includes(state.playerId) || war.defenders.includes(state.playerId)) {
      pushToast(state, '和平降临：与' + (war.attackers.includes(state.playerId) ? dn : an).short + '的战争结束', 'peace');
      tutorialMark(state, 'peace');
    }
    resetControllers(state, war);
    state.wars = state.wars.filter(w => w !== war);
    for (const id of Object.keys(state.nations)) eliminate(state, id);
    return { ok: true };
  }
  function whitePeace(state, warId, byNation) {
    const war = state.wars.find(w => w.id === warId);
    if (!war) return { ok: false, msg: '战争不存在' };
    const side = war.attackers.includes(byNation) ? 'atk' : 'def';
    const score = war.score * (side === 'atk' ? 1 : -1);
    if (Math.abs(score) > 30 && state.turn - war.startTurn < 48) {
      return { ok: false, msg: '对方拒绝白和平——战场形势尚未明朗' };
    }
    applyPeace(state, war, null);
    return { ok: true };
  }
  function provinceCost(p) { return Math.round(p.dev * 1.5 + p.fort * 2); }
  function peaceOptions(state, warId, id) {
    const war = state.wars.find(w => w.id === warId);
    if (!war) return null;
    const side = war.attackers.includes(id) ? 'atk' : 'def';
    const mySide = side === 'atk' ? war.attackers : war.defenders;
    const enemySide = side === 'atk' ? war.defenders : war.attackers;
    const enemies = enemySide.map(x => nationOf(state, x)).filter(n => n && n.alive);
    const score = war.score * (side === 'atk' ? 1 : -1);
    const provs = state.provinces.filter(p => enemySide.includes(p.owner) && mySide.includes(p.controller))
      .map(p => {
        const claimed = nationOf(state, id).claims.includes(p.id);
        return {
          id: p.id, name: p.name, dev: p.dev, fort: p.fort, claimed,
          cost: Math.round(provinceCost(p) * (claimed ? 1 : 1.5)), owner: nationOf(state, p.owner).short
        };
      });
    const maxGold = Math.min(200, Math.floor(enemies.reduce((s, n) => s + n.treasury, 0) * 0.35));
    return { war, side, score, provinces: provs, goldMax: maxGold, goldCost: 20, enemies };
  }
  function offerPeace(state, warId, id, demand) {
    const opt = peaceOptions(state, warId, id);
    if (!opt) return { ok: false, msg: '战争不存在' };
    const provinces = demand.provinces || [];
    const gold = demand.gold || 0;
    let cost = 0;
    for (const pid of provinces) {
      const item = opt.provinces.find(x => x.id === pid);
      if (!item) return { ok: false, msg: '无法索取该省份' };
      cost += item.cost;
    }
    if (gold > 0) cost += opt.goldCost;
    if (cost > Math.max(0, opt.score) + 5) return { ok: false, msg: '对方拒绝：战争分不足（需要 ' + cost + '，现有 ' + Math.max(0, Math.floor(opt.score)) + '）' };
    const from = opt.enemies[0].id;
    const terms = { to: id, from, provinces, gold: Math.min(gold, opt.goldMax) };
    applyPeace(state, opt.war, terms);
    return { ok: true };
  }
  function acceptOffer(state, offerId) {
    const idx = state.pendingOffers.findIndex(o => o.id === offerId);
    if (idx < 0) return { ok: false, msg: '提议已失效' };
    const offer = state.pendingOffers[idx];
    state.pendingOffers.splice(idx, 1);
    const war = state.wars.find(w => w.id === offer.warId);
    if (!war) return { ok: false, msg: '战争已结束' };
    if (offer.terms) applyPeace(state, war, offer.terms);
    else applyPeace(state, war, null);
    return { ok: true };
  }
  function declineOffer(state, offerId) {
    const idx = state.pendingOffers.findIndex(o => o.id === offerId);
    if (idx < 0) return;
    const offer = state.pendingOffers[idx];
    state.pendingOffers.splice(idx, 1);
    const n = nationOf(state, offer.from);
    if (n) addRel(state, offer.from, state.playerId, -8);
    pushToast(state, '你拒绝了' + (n ? n.short : '对方') + '的和平提议', 'war');
  }

  /* ---------- 外交 ---------- */
  function improveRelations(state, id, target) {
    const n = nationOf(state, id);
    if (n.treasury < 25) return { ok: false, msg: '国库不足' };
    n.treasury -= 25;
    const gain = 15 * (1 + n.tech.dip * 0.025) * (id === 'marenza' ? 1.4 : 1);
    addRel(state, id, target, gain);
    if (id === state.playerId) tutorialMark(state, 'diplomacy');
    return { ok: true, msg: '关系 +' + Math.round(gain) };
  }
  function sendGift(state, id, target) {
    const n = nationOf(state, id);
    if (n.treasury < 60) return { ok: false, msg: '国库不足' };
    n.treasury -= 60;
    addRel(state, id, target, 30);
    return { ok: true, msg: '关系 +30' };
  }
  function proposeAlliance(state, id, target) {
    if (areAllied(state, id, target)) return { ok: false, msg: '已经是盟友' };
    if (atWar(state, id, target)) return { ok: false, msg: '交战中无法结盟' };
    if (getRel(state, id, target) < 50) return { ok: false, msg: '关系不足（需 50）' };
    if (nationOf(state, id).ae > 55 && getRel(state, id, target) < 90) return { ok: false, msg: '你的扩张恶名令对方忌惮' };
    const t = nationOf(state, target);
    if (t.persona.aggr > 0.7 && getRel(state, id, target) < 75) return { ok: false, msg: '对方拒绝了结盟提议' };
    nationOf(state, id).alliances.push(target);
    t.alliances.push(id);
    addRel(state, id, target, 15);
    pushLog(state, `${nationOf(state, id).short}与${t.short}缔结同盟`, 'diplo');
    pushToast(state, '与' + t.short + '结盟成功', 'good');
    return { ok: true };
  }
  function breakAlliance(state, id, target) {
    const n = nationOf(state, id), t = nationOf(state, target);
    n.alliances = n.alliances.filter(x => x !== target);
    t.alliances = t.alliances.filter(x => x !== id);
    addRel(state, id, target, -40);
    return { ok: true };
  }
  function boostStability(state, id) {
    const n = nationOf(state, id);
    const max = id === 'holysee' ? 4 : 3;
    if (n.stability >= max) return { ok: false, msg: '稳定度已达上限' };
    const cost = stabCost(n);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需' + cost + '）' };
    n.treasury -= cost;
    n.stability = clamp(n.stability + 1, -3, max);
    return { ok: true };
  }
  function techCost(level, n) {
    const c = 210 * Math.pow(1.5, Math.max(0, level - 1)) * (1 + ((n && n.techPenalty) || 0) * TECH_PENALTY_RATE);
    return Math.round(c);
  }
  function buyTech(state, id, track) {
    const n = nationOf(state, id);
    if (!n || !n.tech || n.tech[track] == null) return { ok: false, msg: '科技领域不存在' };
    if (n.tech[track] >= TECH_MAX) return { ok: false, msg: '已达最高等级' };
    const cost = techCost(n.tech[track], n);
    if ((n.points[track] || 0) < cost) return { ok: false, msg: '点数不足（需要 ' + cost + ' 点）' };
    n.points[track] -= cost;
    n.tech[track]++;
    const entry = techLevelEntry(n, track, n.tech[track]);
    const tname = track === 'adm' ? '行政' : track === 'dip' ? '外交' : '军事';
    invalidateMods(state);
    pushLog(state, `${n.short}的${tname}科技提升至 ${n.tech[track]} 级「${entry ? entry.name : ''}」`, 'tech');
    if (id === state.playerId) pushToast(state, `${tname}科技 ${n.tech[track]} 级：${entry ? entry.name : ''} — ${entry ? entry.text : ''}`, 'good');
    return { ok: true, level: n.tech[track], entry };
  }
  function setFocus(state, id, track) {
    const n = nationOf(state, id);
    if (!n || !['adm', 'dip', 'mil'].includes(track)) return { ok: false, msg: '未知科技焦点' };
    n.focus = track;
    return { ok: true };
  }
  /* ---------- V21：理念组 ---------- */
  function ideaGroupDef(groupId) { return (D.IDEA_GROUPS || []).find(g => g.id === groupId) || null; }
  function ideaCost(gd, idx) { return (D.IDEA_COSTS && D.IDEA_COSTS[idx]) || Math.round(240 * (idx + 1) * (1 + idx * 0.25)); }
  function ideaReq(gd, idx) { return (D.IDEA_REQ && D.IDEA_REQ[idx]) || (2 + idx * 2); }
  function adoptIdeaGroup(state, id, groupId) {
    const n = nationOf(state, id), gd = ideaGroupDef(groupId);
    if (!n) return { ok: false, msg: '国家不存在' };
    if (!gd) return { ok: false, msg: '理念组不存在' };
    if (!Array.isArray(n.ideaGroups)) n.ideaGroups = [];
    if (n.ideaGroups.some(g => g.id === groupId)) return { ok: false, msg: '已采纳该理念组' };
    const slots = ideaSlots(n);
    if (n.ideaGroups.length >= slots) return { ok: false, msg: `理念组位已满（${n.ideaGroups.length}/${slots}），提高最高一系科技可解锁更多位置` };
    n.ideaGroups.push({ id: groupId, unlocked: 0 });
    invalidateMods(state);
    pushLog(state, `${n.short}采纳理念组「${gd.name}」`, 'tech');
    if (id === state.playerId) pushToast(state, `采纳理念组：${gd.name}（${slots} 个位置上已用 ${n.ideaGroups.length} 个）`, 'good');
    return { ok: true, group: gd };
  }
  function unlockIdea(state, id, groupId) {
    const n = nationOf(state, id), gd = ideaGroupDef(groupId);
    if (!n || !gd) return { ok: false, msg: '理念组不存在' };
    const gs = (n.ideaGroups || []).find(g => g.id === groupId);
    if (!gs) return { ok: false, msg: '尚未采纳该理念组' };
    if (gs.unlocked >= gd.ideas.length) return { ok: false, msg: '该理念组已全部点亮' };
    const idx = gs.unlocked, req = ideaReq(gd, idx), cost = ideaCost(gd, idx);
    if ((n.tech[gd.track] || 1) < req) return { ok: false, msg: `需要${gd.track === 'adm' ? '行政' : gd.track === 'dip' ? '外交' : '军事'}科技 ${req} 级` };
    if ((n.points[gd.track] || 0) < cost) return { ok: false, msg: `${gd.track === 'adm' ? '行政' : gd.track === 'dip' ? '外交' : '军事'}点数不足（需要 ${cost} 点）` };
    n.points[gd.track] -= cost;
    gs.unlocked++;
    invalidateMods(state);
    const idea = gd.ideas[idx];
    const completed = gs.unlocked >= gd.ideas.length;
    pushLog(state, `${n.short}点亮理念「${idea.name}」${completed ? `，完成${gd.name}组奖励` : ''}`, 'tech');
    if (id === state.playerId) pushToast(state, `理念点亮：${idea.name}${completed ? ' · 组奖励生效：' + gd.bonusText : ''}`, 'good');
    return { ok: true, idea, completed, unlocked: gs.unlocked };
  }
  function buildPrice(state, type, id) {
    const n = nationOf(state, id || state.playerId);
    const base = buildCost(type);
    return Math.round(base * (1 - 0.04 - (n.tech.adm - 1) * 0.018) * (1 + modsOf(state, n).buildCost));
  }
  function startBuild(state, provId, type) {
    const p = state.provinces[provId];
    if (!p) return { ok: false, msg: '省份不存在' };
    const n = nationOf(state, p.owner);
    if (p.owner !== state.playerId) return { ok: false, msg: '并非你的领土' };
    if (type === 'port' && !(seaGeo(state).provZones[p.id] || []).length) return { ok: false, msg: '只有沿海省份才能建造港口' };
    if (p.queue) return { ok: false, msg: '该省正在建造中' };
    if (type === 'fort' ? p.fort >= 4 : p.buildings[type]) return { ok: false, msg: '已有同类建筑' };
    if (p.controller !== p.owner) return { ok: false, msg: '省份被占领，无法建造' };
    let cost = buildPrice(state, type, p.owner);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需' + cost + '）' };
    n.treasury -= cost;
    p.queue = { type, left: type === 'fort' ? 12 : type === 'university' ? 9 : type === 'court' ? 8 : type === 'port' ? 10 : 6 };
    tutorialMark(state, 'build');
    return { ok: true, cost };
  }

  function roadCost(p) { return Math.round(gold(150) * (1 + (p.road || 0) * 1.1)); }
  function buildRoad(state, provId) {
    const p = state.provinces[provId];
    if (!p) return { ok: false, msg: '省份不存在' };
    if (p.owner !== state.playerId) return { ok: false, msg: '并非你的领土' };
    if (p.controller !== p.owner) return { ok: false, msg: '省份被占领' };
    if ((p.road || 0) >= 3) return { ok: false, msg: '道路已达最高等级' };
    const n = nationOf(state, p.owner);
    const cost = roadCost(p);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需' + cost + '）' };
    n.treasury -= cost;
    p.road = (p.road || 0) + 1;
    tutorialMark(state, 'build');
    return { ok: true, cost, level: p.road };
  }

  function buildGreatWork(state, id, key) {
    const n = nationOf(state, id);
    const gw = D.GREAT_WORKS[key];
    if (!n || !gw) return { ok: false, msg: '工程不存在' };
    n.greatWorks = n.greatWorks || [];
    if (n.greatWorks.includes(key)) return { ok: false, msg: '该工程已经建成' };
    if (n.treasury < gw.cost) return { ok: false, msg: '国库不足（需' + gw.cost + '）' };
    n.treasury -= gw.cost;
    n.greatWorks.push(key);
    n.prestige = clamp((n.prestige || 0) + 10, 0, 100);
    n.legitimacy = clamp((n.legitimacy || 50) + 3, 0, 100);
    if (key === 'cathedral') n.stability = clamp(n.stability + 1, -3, id === 'holysee' ? 4 : 3);
    if (key === 'palace') n.prestige = clamp(n.prestige + 5, 0, 100);
    invalidateMods(state);
    pushLog(state, `${n.short}建成${gw.name}`, 'build');
    if (id === state.playerId) pushToast(state, '宫廷工程落成：' + gw.name, 'good');
    tutorialMark(state, 'build');
    return { ok: true };
  }

  function devCost(p, mod) { return gold(Math.max(10, Math.round((70 + p.dev * 5) * (1 + (mod || 0))))); }
  function developProvince(state, provId, focus) {
    const p = state.provinces[provId];
    if (!p) return { ok: false, msg: '省份不存在' };
    if (p.owner !== state.playerId) return { ok: false, msg: '并非你的领土' };
    if (p.controller !== p.owner) return { ok: false, msg: '省份被占领' };
    if (p.dev >= DEV_CAP) return { ok: false, msg: '发展度已达上限（' + DEV_CAP + '）' };
    const n = nationOf(state, p.owner);
    const mods = modsOf(state, n);
    const cost = devCost(p, mods.devCost);
    if (n.treasury < cost) return { ok: false, msg: '国库不足（需' + cost + '）' };
    n.treasury -= cost;
    p.dev = Math.min(DEV_CAP, p.dev + DEV_STEP);
    if (focus !== 'prod' && focus !== 'mp') focus = 'tax';
    p.focus = p.focus || { tax: 0, prod: 0, mp: 0 };
    p.focus[focus] = (p.focus[focus] || 0) + 1;
    n.maxManpower = Math.round(totalDev(state, p.owner) * 175 * (1 + mods.manpower));
    tutorialMark(state, 'build');
    return { ok: true, cost };
  }

  function developMany(state, provId, focus, count) {
    let done = 0, spent = 0, lastMsg = '';
    const n = Math.max(1, Math.min(10, Number(count) || 1));
    for (let i = 0; i < n; i++) {
      const r = developProvince(state, provId, focus);
      if (!r.ok) { lastMsg = r.msg; break; }
      done++; spent += r.cost || 0;
    }
    if (!done) return { ok: false, msg: lastMsg || '无法开发', count: 0 };
    return { ok: true, count: done, cost: spent, stopped: lastMsg || '' };
  }

  /* ---------- 事件 ---------- */
  function pickEvent(state, n) {
    const war = warsOf(state, n.id).length > 0;
    const pool = D.EVENTS.filter(e => {
      if (e.when === 'war') return war;
      if (e.when === 'peace') return !war;
      if (e.when === 'lowStability') return n.stability <= -1;
      return true;
    });
    if (!pool.length) return null;
    let total = pool.reduce((s, e) => s + e.weight, 0);
    let r = Math.random() * total;
    for (const e of pool) { r -= e.weight; if (r <= 0) return e; }
    return pool[pool.length - 1];
  }
  function applyEventEffect(state, n, eff) {
    if (eff.gold) n.treasury = Math.max(0, n.treasury + eff.gold);
    if (eff.stability) n.stability = clamp(n.stability + eff.stability, -3, n.id === 'holysee' ? 4 : 3);
    if (eff.legitimacy) n.legitimacy = clamp(n.legitimacy + eff.legitimacy, 0, 100);
    if (eff.prestige) n.prestige = clamp(n.prestige + eff.prestige, 0, 100);
    if (eff.corruption) n.corruption = clamp(n.corruption + eff.corruption, 0, 60);
    if (eff.inflation) n.inflation = clamp(n.inflation + eff.inflation, 0, 30);
    if (eff.ae) n.ae = clamp((n.ae || 0) + eff.ae, 0, 200);
    if (eff.loyaltyAll) for (const k in n.estates) n.estates[k].loyalty = clamp(n.estates[k].loyalty + eff.loyaltyAll, 0, 100);
    if (eff.loyaltyNobles) n.estates.nobles.loyalty = clamp(n.estates.nobles.loyalty + eff.loyaltyNobles, 0, 100);
    if (eff.loyaltyClergy) n.estates.clergy.loyalty = clamp(n.estates.clergy.loyalty + eff.loyaltyClergy, 0, 100);
    if (eff.loyaltyBurghers) n.estates.burghers.loyalty = clamp(n.estates.burghers.loyalty + eff.loyaltyBurghers, 0, 100);
    if (eff.loyaltyCommons) n.estates.commons.loyalty = clamp(n.estates.commons.loyalty + eff.loyaltyCommons, 0, 100);
    if (eff.religiousUnity) {
      for (const p of state.provinces) if (p.owner === n.id && p.religion !== n.religion) p.unrest = clamp(p.unrest - eff.religiousUnity, 0, 100);
    }
    if (eff.manpower) n.manpower = clamp(n.manpower + eff.manpower, 0, n.maxManpower);
    if (eff.tech) n.points[n.focus] = (n.points[n.focus] || 0) + eff.tech;
    if (eff.morale) {
      for (const a of state.armies) if (a.owner === n.id) a.morale = clamp(a.morale + eff.morale, 0, 100);
    }
    if (eff.general) {
      const army = state.armies.filter(a => a.owner === n.id && !a.general)
        .sort((a, b) => b.men - a.men)[0];
      if (army) army.general = createGeneral(state, n, eff.general);
      else { if (!Array.isArray(n.generalPool)) n.generalPool = []; n.generalPool.push(createGeneral(state, n, eff.general)); }
    }
    if (eff.regiments) {
      let army = state.armies.find(a => a.owner === n.id && a.loc === n.capital && !a.order && !armySpecOnly(a) && !(a.reg.spec > 0));
      if (!army) army = createArmy(state, n.id, n.capital, { inf: 0, cav: 0, art: 0 });
      army.reg.inf += eff.regiments;
      army.men += eff.regiments * 1000;
    }
    if (eff.relationRandom) {
      const others = Object.values(state.nations).filter(x => x.alive && x.id !== n.id);
      if (others.length) {
        const t = others[Math.floor(Math.random() * others.length)];
        addRel(state, n.id, t.id, eff.relationRandom);
      }
    }
  }
  function resolveEvent(state, eventId, optionIndex) {
    const item = state.eventQueue.find(e => e.eventId === eventId && e.nationId === state.playerId);
    if (!item) return { ok: false };
    const ev = D.EVENTS.find(e => e.id === eventId);
    if (!ev) return { ok: false };
    const opt = ev.options[optionIndex];
    if (!opt) return { ok: false };
    const n = nationOf(state, state.playerId);
    applyEventEffect(state, n, opt.effects);
    if (eventId === 'heir_born' && !n.heir) n.heir = makeHeir(n.culture, null, 60 + Math.floor(Math.random() * 30));
    pushLog(state, `事件「${ev.title}」：${opt.label}`, 'event');
    state.eventQueue = state.eventQueue.filter(e => e !== item);
    return { ok: true };
  }
  function eventsTick(state) {
    for (const n of Object.values(state.nations)) {
      if (!n.alive) continue;
      if (state.turn - n.lastEvent < 8) continue;
      if (Math.random() > 0.04) continue;
      const ev = pickEvent(state, n);
      if (!ev) continue;
      n.lastEvent = state.turn;
      if (n.id === state.playerId) {
        state.eventQueue.push({ eventId: ev.id, nationId: n.id });
      } else {
        applyEventEffect(state, n, ev.options[Math.floor(Math.random() * ev.options.length)].effects);
        if (ev.id === 'heir_born' && !n.heir) n.heir = makeHeir(n.culture, null, 60 + Math.floor(Math.random() * 30));
      }
    }
  }

  /* ---------- AI ---------- */
  function powerRating(state, id) {
    const n = nationOf(state, id);
    if (!n) return 0;
    const mods = modsOf(state, n);
    return regimentsOf(state, id) * 10 * (1 + mods.discipline) + totalDev(state, id) * 0.6 + n.tech.mil * 6 + (n.prestige || 0) * 0.3;
  }
  function alliedPower(state, id) {
    const n = nationOf(state, id);
    let p = powerRating(state, id);
    for (const a of n.alliances) if (nationOf(state, a) && nationOf(state, a).alive) p += powerRating(state, a) * 0.5;
    return p;
  }
  function aiBuild(state, n) {
    if (n.treasury > gold(1300) && Math.random() < 0.22) {
      const geoB = seaGeo(state);
      const portCand = provincesOf(state, n.id).filter(p => p.owner === n.id && p.controller === p.owner && !p.queue && !(p.buildings && p.buildings.port) && (geoB.provZones[p.id] || []).length).sort((a, b) => b.dev - a.dev)[0];
      if (portCand && n.treasury > buildCost('port') * 3) { n.treasury -= buildCost('port'); portCand.queue = { type: 'port', left: 10 }; return; }
    }
    if (n.treasury > gold(700) && Math.random() < 0.20) {
      const roadProv = provincesOf(state, n.id).filter(p => p.owner === n.id && p.controller === p.owner && (p.road || 0) < 3)
        .sort((a, b) => (a.road || 0) - (b.road || 0) || b.dev - a.dev)[0];
      if (roadProv && n.treasury > roadCost(roadProv) * 2) { n.treasury -= roadCost(roadProv); roadProv.road = (roadProv.road || 0) + 1; return; }
    }
    if (n.treasury > gold(3000) && Math.random() < 0.10) {
      const keys = Object.keys(D.GREAT_WORKS || {}).filter(k => !(n.greatWorks || []).includes(k))
        .sort((a, b) => D.GREAT_WORKS[a].cost - D.GREAT_WORKS[b].cost);
      if (keys.length && n.treasury > D.GREAT_WORKS[keys[0]].cost * 2.2) { buildGreatWork(state, n.id, keys[0]); return; }
    }
    if (n.treasury > gold(1400) && Math.random() < 0.75) {
      const rich = provincesOf(state, n.id).filter(p => p.owner === n.id && p.controller === p.owner && !p.queue);
      if (rich.length) {
        rich.sort((a, b) => b.dev - a.dev);
        const p = rich[0];
        const wants = ['market', 'court', 'church', 'university', 'barracks'];
        const missing = wants.find(k => !p.buildings[k]);
        const cost = buildCost(missing);
        if (missing && n.treasury > cost * 2.5) { n.treasury -= cost; p.queue = { type: missing, left: 6 }; return; }
        const devP = rich.filter(x => x.dev < DEV_CAP).sort((a, b) => a.dev - b.dev)[0];
        const dc = devP ? devCost(devP, modsOf(state, n).devCost) : 0;
        if (devP && n.treasury > dc * 2.5) { n.treasury -= dc; devP.dev = Math.min(DEV_CAP, devP.dev + DEV_STEP); const f = Math.random() < 0.5 ? 'tax' : Math.random() < 0.5 ? 'prod' : 'mp'; devP.focus = devP.focus || { tax: 0, prod: 0, mp: 0 }; devP.focus[f]++; n.maxManpower = Math.round(totalDev(state, n.id) * 175 * (1 + modsOf(state, n).manpower)); return; }
      }
    }
    if (n.treasury > gold(420) && Math.random() < 0.18) {
      const own = provincesOf(state, n.id).filter(p => p.controller === p.owner && !p.queue && p.dev < DEV_CAP);
      if (own.length) {
        const dmod = modsOf(state, n).devCost;
        own.sort((a, b) => devCost(a, dmod) - devCost(b, dmod));
        const p = own[0];
        const cost = devCost(p, dmod);
        if (n.treasury >= cost) { n.treasury -= cost; p.dev = Math.min(DEV_CAP, p.dev + DEV_STEP); const f = Math.random() < 0.5 ? 'tax' : Math.random() < 0.5 ? 'prod' : 'mp'; p.focus = p.focus || { tax: 0, prod: 0, mp: 0 }; p.focus[f]++; n.maxManpower = Math.round(totalDev(state, n.id) * 175 * (1 + modsOf(state, n).manpower)); }
        return;
      }
    }
    if (n.treasury > gold(120) && n.treasury < gold(260) && Math.random() > 0.3) return;
    if (n.treasury < gold(120) || Math.random() > 0.30) return;
    const own = provincesOf(state, n.id).filter(p => p.owner === n.id && !p.queue && p.controller === p.owner);
    if (!own.length) return;
    const roll = Math.random();
    const want = n.manpower < n.maxManpower * 0.4 ? 'barracks' : roll < 0.28 ? 'market' : roll < 0.48 ? 'court' : roll < 0.68 ? 'church' : roll < 0.86 ? 'university' : 'barracks';
    const candidates = own.filter(p => !(want === 'fort' ? p.fort >= 3 : p.buildings[want]));
    if (!candidates.length) return;
    candidates.sort((a, b) => b.dev - a.dev);
    const p = candidates[Math.floor(Math.random() * Math.min(3, candidates.length))];
    const cost = buildCost(want);
    if (n.treasury < cost) return;
    n.treasury -= cost;
    p.queue = { type: want, left: want === 'fort' ? 12 : 6 };
  }
  function aiRecruit(state, n, force) {
    if (n.treasury < gold(70) || n.manpower < 1200) return;
    if (regimentsOf(state, n.id) >= forceLimit(state, n.id)) return;
    if (!force && Math.random() > 0.28) return;
    const cap = state.provinces[n.capital];
    if (!cap || cap.owner !== n.id || cap.controller !== n.id) return;
    const canSpec = n.tech.mil >= 3 && specialCount(state, n.id) < specialCap(state, n.id) && n.treasury > armyCost('spec') + gold(40);
    const type = canSpec && Math.random() < 0.12 ? 'spec' : (n.tech.mil >= 4 && Math.random() < 0.2 ? 'art' : (Math.random() < 0.3 ? 'cav' : 'inf'));
    if (n.treasury < armyCost(type)) return;
    n.treasury -= armyCost(type);
    n.manpower -= 1000;
    addRegimentToForce(state, n.id, cap.id, type);
  }
  function aiV2(state, n) {
    const mods = modsOf(state, n);
    if (n.corruption > 12 && n.treasury > gold(320) && Math.random() < 0.08) rootOutCorruption(state, n.id);
    if (n.loans.length && n.treasury > gold(900) && Math.random() < 0.25) repayLoan(state, n.id);
    if (n.treasury > gold(2200) && n.manpower > 8000 && regimentsOf(state, n.id) < forceLimit(state, n.id) * 0.9) {
      aiRecruit(state, n, true);
      if (n.treasury > gold(4000)) aiRecruit(state, n, true);
    }
    if (n.treasury < gold(40) && warsOf(state, n.id).length && n.loans.length < 3 && Math.random() < 0.10) takeLoan(state, n.id);
    for (const k in n.estates) {
      if (n.estates[k].loyalty < 32 && n.treasury > gold(180) && Math.random() < 0.06) pacifyEstate(state, n.id, k);
    }
    if (n.stability < 1 && n.treasury > gold(600) && Math.random() < 0.08) {
      const cost = stabCost(n);
      if (n.treasury >= cost) { n.treasury -= cost; n.stability = Math.min(3, n.stability + 1); }
    }
    if (state.turn > 48 && Math.random() < 0.012) {
      const aggressive = n.persona.aggr > 0.5;
      changeLaw(state, n.id, 'central', aggressive ? 'crown' : 'local');
      changeLaw(state, n.id, 'army', aggressive ? 'standing' : 'levy');
      changeLaw(state, n.id, 'faith', n.persona.diplo > 0.6 ? 'tolerant' : 'zeal');
    }
    if (warsOf(state, n.id).length === 0 && n.claims.length < 3 && n.treasury > gold(180) && Math.random() < 0.025) {
      const cand = neighborsNations(state, n.id).flatMap(id => provincesOf(state, id))
        .filter(p => p.controller === p.owner && !n.claims.includes(p.id));
      if (cand.length) fabricateClaim(state, n.id, cand[Math.floor(Math.random() * cand.length)].id);
    }
    if (n.treasury > gold(260) && Math.random() < 0.02) {
      const cand = provincesOf(state, n.id).filter(p => p.religion !== n.religion && p.controller === p.owner);
      if (cand.length) convertProvinceAI(state, n, cand[0]);
    }
  }
  function convertProvinceAI(state, n, p) {
    const cost = convertCost(p);
    if (n.treasury < cost) return;
    n.treasury -= cost;
    p.religion = n.religion;
    p.converted = true;
    p.autonomy = clamp(p.autonomy + 4, 0, 60);
    p.unrest = clamp(p.unrest + 8, 0, 100);
    n.prestige = clamp(n.prestige + 2, 0, 100);
    state.stats.conversions = (state.stats.conversions || 0) + 1;
  }
  function aiTech(state, n) {
    for (const inst of (D.INSTITUTIONS || [])) {
      if (!(n.institutionDone && n.institutionDone[inst.id]) && (n.institutions && n.institutions[inst.id] || 0) >= 100 &&
          n.treasury > inst.cost * 2) {
        embraceInstitution(state, n.id, inst.id);
        return;
      }
    }
    if (Math.random() < 0.5) {
      const order = [n.focus, ...['adm', 'dip', 'mil'].filter(t => t !== n.focus)];
      for (const tr of order) {
        if (n.tech[tr] < TECH_MAX && n.points[tr] >= techCost(n.tech[tr], n) && Math.random() < 0.45) {
          n.points[tr] -= techCost(n.tech[tr], n);
          n.tech[tr]++;
          break;
        }
      }
    }
    // AI 采纳理念组与逐条解锁
    if (Math.random() < 0.12 && (n.ideaGroups || []).length < ideaSlots(n)) {
      const avail = (D.IDEA_GROUPS || []).filter(g => !n.ideaGroups.some(x => x.id === g.id));
      if (avail.length) {
        const gd = avail[Math.floor(Math.random() * avail.length)];
        adoptIdeaGroup(state, n.id, gd.id);
      }
    }
    for (const gs of (n.ideaGroups || [])) {
      const gd = (D.IDEA_GROUPS || []).find(g => g.id === gs.id); if (!gd) continue;
      if (gs.unlocked >= gd.ideas.length) continue;
      const idx = gs.unlocked;
      if (n.tech[gd.track] >= ideaReq(gd, idx) && n.points[gd.track] >= ideaCost(gd, idx) && Math.random() < 0.10) {
        unlockIdea(state, n.id, gs.id);
        break;
      }
    }
    if (Math.random() < 0.12) {
      const opts = ['adm', 'dip', 'mil'].filter(t => n.tech[t] < TECH_MAX);
      if (opts.length && Math.random() < 0.4) n.focus = opts[Math.floor(Math.random() * opts.length)];
    }
  }
  const _neighCache = new WeakMap();
  function neighborsNations(state, id) {
    // 同一回合内被外交、包围网、AI 反复查询：按回合缓存，避免每次扫描全部边境省
    let c = _neighCache.get(state);
    if (!c || c.turn !== state.turn) { c = { turn: state.turn, map: {} }; _neighCache.set(state, c); }
    if (c.map[id]) return c.map[id].slice();
    const out = new Set();
    for (const p of provincesOf(state, id)) {
      for (const nid of p.adj) {
        const np = state.provinces[nid];
        if (np.owner !== id) out.add(np.owner);
      }
    }
    const arr = Array.from(out);
    c.map[id] = arr;
    return arr.slice();
  }
  function hasWarPath(state, a, b) {
    const start = nationOf(state, a).capital;
    const seen = new Set([start]);
    const q = [start];
    let head = 0;
    while (head < q.length) {
      const p = state.provinces[q[head++]];
      if (p.owner === b) return true;
      for (const nid of p.adj) {
        if (seen.has(nid)) continue;
        const np = state.provinces[nid];
        if (np.owner === a || np.owner === b || np.controller === a) { seen.add(nid); q.push(nid); }
      }
    }
    return false;
  }
  /* ---------- 包围网 ---------- */
  function coalitionThreat(state, targetId) {
    const neigh = neighborsNations(state, targetId).filter(id => {
      const o = nationOf(state, id);
      return o && o.alive && id !== targetId;
    });
    if (!neigh.length) return 1;
    const mine = powerRating(state, targetId);
    const avg = neigh.reduce((s, id) => s + powerRating(state, id), 0) / neigh.length;
    return avg > 0 ? mine / avg : 1;
  }
  function coalitionMembers(state, targetId) {
    const t = nationOf(state, targetId);
    if (!t || !t.alive) return [];
    const threat = coalitionThreat(state, targetId);
    if ((t.ae || 0) < 30 && threat < 1.32) return [];
    return neighborsNations(state, targetId).filter(id => {
      const o = nationOf(state, id);
      if (!o || !o.alive || id === targetId) return false;
      if (areAllied(state, id, targetId)) return false;
      if (truceActive(state, id, targetId)) return false;
      if (atWar(state, id, targetId)) return false;
      const rel = getRel(state, id, targetId);
      return rel <= (threat >= 1.45 ? -14 : -24);
    }).sort((a, b) => getRel(state, a, targetId) - getRel(state, b, targetId)).slice(0, 5);
  }
  function coalitionStatus(state, targetId) {
    const t = nationOf(state, targetId);
    const members = coalitionMembers(state, targetId);
    const ae = t ? Math.round(t.ae || 0) : 0;
    const threshold = 55;
    const threat = coalitionThreat(state, targetId);
    return { ae, members, threshold, threat, risk: ae >= threshold ? '高' : ae >= 40 || threat >= 1.45 ? '上升' : '低' };
  }
  function updateCoalitions(state) {
    if (state.turn > 0 && state.turn % 3 !== 0 && state.coalitions) return;
    state.coalitions = [];
    for (const n of Object.values(state.nations)) {
      if (!n.alive) continue;
      const members = coalitionMembers(state, n.id);
      if (members.length >= 2) state.coalitions.push({ target: n.id, members, turn: state.turn });
    }
  }
  function startCoalitionWar(state, targetId) {
    const target = nationOf(state, targetId);
    const threat = coalitionThreat(state, targetId);
    if (!target || !target.alive) return false;
    if ((target.ae || 0) < 38 && threat < 1.5) return false;
    if (warsOf(state, targetId).length) return false;
    if (targetId === state.playerId && state.turn < 120) return false;
    const members = coalitionMembers(state, targetId).filter(id => {
      const o = nationOf(state, id);
      return o && o.alive && warsOf(state, id).length === 0;
    });
    if (members.length < 2) return false;
    const attackers = members.slice(0, 4);
    const war = {
      id: 'w' + (state.nextWarId++), attackers, defenders: [targetId],
      score: 0, battleScore: 0, navalScore: 0, startTurn: state.turn, lastOffer: -99, coalition: true
    };
    state.wars.push(war);
    joinAllies(state, war, 'def');
    for (const id of attackers) addRel(state, id, targetId, -45);
    target.ae = clamp((target.ae || 0) - 12, 0, 200);
    war.score = computeScore(state, war);
    const names = attackers.map(id => nationOf(state, id).short).join('、');
    pushLog(state, `包围网：${names}联合向${target.short}宣战`, 'war');
    if (targetId === state.playerId) {
      state.speed = 0;
      pushToast(state, `包围网战争！${names}联合向你宣战`, 'bad');
    } else {
      pushToast(state, `包围网成形：${names}围攻${target.short}`, 'war');
    }
    return true;
  }
  function aiCoalition(state) {
    if (state.turn - (state.lastCoalitionTurn || -999) < 30) return;
    const targets = Object.values(state.nations).filter(n => n.alive && ((n.ae || 0) >= 38 || coalitionThreat(state, n.id) >= 1.5) && !warsOf(state, n.id).length)
      .sort((a, b) => (b.ae || 0) - (a.ae || 0));
    for (const t of targets) {
      if (startCoalitionWar(state, t.id)) { state.lastCoalitionTurn = state.turn; break; }
    }
  }

  function aiTrade(state, n) {
    if (Math.random() > 0.035) return;
    const active = Object.keys(n.merchants || {}).filter(k => n.merchants[k] > state.turn);
    if (active.length >= (n.merchantSlots || 2)) return;
    if (n.treasury < gold(500)) return;
    const stats = tradeStatsCached(state);
    const cands = Object.values(stats).filter(nd => !(n.merchants && n.merchants[nd.id] > state.turn) && nd.value > 1)
      .sort((a, b) => (b.value * (1 - (b.shares[n.id] || 0))) - (a.value * (1 - (a.shares[n.id] || 0))));
    if (cands.length) sendMerchant(state, n.id, cands[0].id);
  }

  function aiWar(state, n) {
    if (warsOf(state, n.id).length > 0) return;
    if (Math.random() > 0.030 * (0.6 + n.persona.aggr)) return;
    const cands = neighborsNations(state, n.id).filter(id => {
      const t = nationOf(state, id);
      if (!t || !t.alive || atWar(state, n.id, id) || areAllied(state, n.id, id) || truceActive(state, n.id, id)) return false;
      if (warsOf(state, id).length >= 2) return false;
      return hasWarPath(state, n.id, id);
    });
    if (!cands.length) return;
    cands.sort((a, b) => powerRating(state, a) - powerRating(state, b));
    const target = cands[0];
    if (target === state.playerId && state.turn < 120) return;
    const ratio = powerRating(state, n.id) / Math.max(20, alliedPower(state, target));
    if (ratio < 1.16) return;
    const claim = n.claims.find(pid => state.provinces[pid] && state.provinces[pid].owner === target);
    declareWar(state, n.id, target, claim != null ? claim : null);
  }
  function passableFor(state, id, p) {
    if (p.controller === id) return true;
    if (areAllied(state, id, p.controller)) return true;
    if (atWar(state, id, p.controller)) return true;
    return false;
  }
  const PATH_Q = new Int32Array(COLS * ROWS), PATH_FIRST = new Int32Array(COLS * ROWS), PATH_SEEN = new Uint32Array(COLS * ROWS);
  let PATH_STAMP = 0;
  function pathStep(state, id, fromId, targetIds) {
    let stamp = ++PATH_STAMP;
    if (stamp > 4000000000) { PATH_SEEN.fill(0); PATH_STAMP = 1; stamp = 1; }
    const Q = PATH_Q, FIRST = PATH_FIRST, SEEN = PATH_SEEN;
    let head = 0, tail = 0;
    Q[tail++] = fromId; SEEN[fromId] = stamp; FIRST[fromId] = -1;
    while (head < tail) {
      const cur = Q[head++];
      const first = FIRST[cur];
      if (cur !== fromId && targetIds.has(cur)) return first;
      const p = state.provinces[cur];
      const adj = p.adj;
      for (let i = 0; i < adj.length; i++) {
        const nid = adj[i];
        if (SEEN[nid] === stamp) continue;
        const np = state.provinces[nid];
        if (!passableFor(state, id, np)) continue;
        SEEN[nid] = stamp;
        FIRST[nid] = first === -1 ? nid : first;
        Q[tail++] = nid;
      }
    }
    return -1;
  }
  function aiArmy(state, n) {
    const rebelProv = provincesOf(state, n.id).find(p => p.rebel);
    if (rebelProv) {
      const own = state.armies.filter(x => x.owner === n.id && !x.dead && !x.order && x.men > 300)
        .sort((a, b) => b.men - a.men)[0];
      if (own) { orderArmy(state, own.id, rebelProv.id); return; }
    }
    const wars = warsOf(state, n.id);
    if (!wars.length) return;
    const enemyNations = new Set();
    for (const w of wars) {
      const foes = w.attackers.includes(n.id) ? w.defenders : w.attackers;
      foes.forEach(x => enemyNations.add(x));
    }
    const targets = new Set();
    for (const eid of enemyNations) {
      for (const p of provincesOf(state, eid)) if (p.controller !== n.id) targets.add(p.id);
    }
    if (!targets.size) return;
    const own = state.armies.filter(x => x.owner === n.id && !x.dead && !x.order && x.men > 300);
    const hasMain = own.some(x => x.men >= 5000);
    // 一次性算出被围/敌军的己方省份，避免每个军团重复全图扫描
    const myProvs = provincesOf(state, n.id);
    let rescue = myProvs.find(p => p.controller !== n.id);
    if (!rescue) {
      const warLoc = new Set();
      for (const a of state.armies) if (!a.dead && a.men > 0 && atWar(state, a.owner, n.id)) warLoc.add(a.loc);
      if (warLoc.size) rescue = myProvs.find(p => warLoc.has(p.id));
    }
    const enemyAt = new Set();
    for (const a of state.armies) if (!a.dead && a.men > 0 && enemyNations.has(a.owner)) enemyAt.add(a.loc);
    let rescueTargets = null;
    for (const a of own) {
      if (hasMain && a.men < 2600) continue; // 小股留守，避免添油
      const here = state.provinces[a.loc];
      if (here.battle) continue;
      // 已在敌境且无敌军，留下围城
      if (enemyNations.has(here.owner) && here.controller !== n.id && !enemyAt.has(here.id)) continue;
      // 优先救援被围省份
      if (rescue) {
        if (!rescueTargets) rescueTargets = new Set([rescue.id]);
        const step = pathStep(state, n.id, a.loc, rescueTargets);
        if (step >= 0) { orderArmy(state, a.id, step); continue; }
      }
      const step = pathStep(state, n.id, a.loc, targets);
      if (step >= 0) orderArmy(state, a.id, step);
    }
  }
  function aiDiplomacy(state, n) {
    if (Math.random() > 0.04) return;
    const neigh = neighborsNations(state, n.id).filter(x => nationOf(state, x).alive && !atWar(state, n.id, x));
    if (!neigh.length) return;
    const target = nationOf(state, neigh[Math.floor(Math.random() * neigh.length)]);
    if (areAllied(state, n.id, target.id)) {
      addRel(state, n.id, target.id, 1);
      return;
    }
    //  rivalry
    if (Math.random() < 0.14) {
      addRel(state, n.id, target.id, -6);
      return;
    }
    if (getRel(state, n.id, target.id) >= 60 && n.alliances.length < 2 && target.alliances.length < 2 &&
        n.persona.diplo > 0.5 && Math.random() < 0.15) {
      n.alliances.push(target.id);
      target.alliances.push(n.id);
      pushLog(state, `${n.short}与${target.short}缔结同盟`, 'diplo');
    } else {
      addRel(state, n.id, target.id, 2);
    }
  }
  function aiPeace(state, n) {
    // 长期僵持 -> 白和平
    for (const w of warsOf(state, n.id)) {
      if (state.turn - w.startTurn < 30) continue;
      const side0 = w.attackers.includes(n.id) ? 'atk' : 'def';
      const score0 = w.score * (side0 === 'atk' ? 1 : -1);
      if (Math.abs(score0) > 22) continue;
      if (Math.random() > 0.10) continue;
      if (state.turn - w.lastOffer < 10) continue;
      w.lastOffer = state.turn;
      const other = (side0 === 'atk' ? w.defenders : w.attackers);
      if (other.includes(state.playerId)) {
        if (!state.pendingOffers.some(o => o.warId === w.id)) {
          state.pendingOffers.push({ id: 'o' + (state.nextOfferId++), warId: w.id, from: n.id, terms: null, text: `${n.short}提议白和平` });
        }
      } else {
        applyPeace(state, w, null);
      }
    }
    for (const w of warsOf(state, n.id)) {
      if (state.turn - w.startTurn < 8) continue;
      const side = w.attackers.includes(n.id) ? 'atk' : 'def';
      const score = w.score * (side === 'atk' ? 1 : -1);
      if (score < 28) continue;
      if (Math.random() > 0.12) continue;
      if (state.turn - w.lastOffer < 10) continue;
      w.lastOffer = state.turn;
      const mySide = side === 'atk' ? w.attackers : w.defenders;
      const enemySide = side === 'atk' ? w.defenders : w.attackers;
      const enemies = enemySide.map(x => nationOf(state, x)).filter(x => x && x.alive);
      if (!enemies.length) continue;
      const provs = state.provinces.filter(p => enemySide.includes(p.owner) && mySide.includes(p.controller))
        .sort((a, b) => b.dev - a.dev);
      const from = enemies[0];
      const takeN = score >= 85 ? 3 : score >= 55 ? 2 : 1;
      const takes = provs.slice(0, takeN);
      const wantsPlayer = enemySide.includes(state.playerId);
      if (wantsPlayer) {
        if (state.pendingOffers.some(o => o.warId === w.id)) continue;
        const terms = { to: n.id, from: takes[0] ? takes[0].owner : from.id, provinces: takes.map(p => p.id), gold: takes.length ? 0 : Math.min(80, from.treasury) };
        state.pendingOffers.push({
          id: 'o' + (state.nextOfferId++), warId: w.id, from: n.id,
          terms, text: takes.length ? `${n.short}要求割让${takes.map(p => p.name).join('、')}` : `${n.short}要求赔款`
        });
      } else {
        if (takes.length) applyPeace(state, w, { to: n.id, from: takes[0].owner, provinces: takes.map(p => p.id), gold: 0 });
        else applyPeace(state, w, { to: n.id, from: from.id, provinces: [], gold: Math.min(80, from.treasury) });
      }
    }
    // 战败求和
    for (const w of warsOf(state, n.id)) {
      if (state.turn - w.startTurn < 10) continue;
      const side = w.attackers.includes(n.id) ? 'atk' : 'def';
      const score = w.score * (side === 'atk' ? 1 : -1);
      if (score > -35) continue;
      if (Math.random() > 0.05) continue;
      if (state.turn - w.lastOffer < 10) continue;
      w.lastOffer = state.turn;
      const mySide = side === 'atk' ? w.attackers : w.defenders;
      const enemySide = side === 'atk' ? w.defenders : w.attackers;
      const enemies = enemySide.map(x => nationOf(state, x)).filter(x => x && x.alive);
      if (!enemies.length) continue;
      const to = enemies[0];
      if (enemySide.includes(state.playerId)) {
        if (state.pendingOffers.some(o => o.warId === w.id)) continue;
        state.pendingOffers.push({
          id: 'o' + (state.nextOfferId++), warId: w.id, from: n.id,
          terms: null, text: `${n.short}请求白和平`
        });
      } else {
        applyPeace(state, w, { to: to.id, from: n.id, provinces: [], gold: Math.min(60, n.treasury) });
      }
    }
  }
  function aiTick(state) {
    for (const n of Object.values(state.nations)) {
      if (!n.alive || n.id === state.playerId) continue;
      aiBuild(state, n);
      aiRecruit(state, n);
      aiTech(state, n);
      aiTrade(state, n);
      aiV2(state, n);
      if (n.stability < 3 && n.treasury > gold(500) && Math.random() < 0.08) {
        n.treasury -= gold(150); n.stability = Math.min(3, n.stability + 1);
      }
      aiWar(state, n);
      aiArmy(state, n);
      aiNavy(state, n);
      aiDiplomacy(state, n);
      aiPeace(state, n);
      // 合并同地部队
      const groups = {};
      for (const a of state.armies) {
        if (a.owner !== n.id || a.dead) continue;
        (groups[a.loc] = groups[a.loc] || []).push(a);
      }
      for (const loc in groups) {
        // V30：普通军团与独立猎兵团各自合并，绝不混编
        for (const isSpec of [false, true]) {
          const list = groups[loc].filter(a => !a.dead && armySpecOnly(a) === isSpec).sort((x, y) => y.men - x.men);
          for (let i = 1; i < list.length; i++) {
            const t = list[0], src = list[i];
            if (armyRegs(t) + armyRegs(src) > ARMY_MAX_REG) continue;
            t.men += src.men;
            t.reg.inf += src.reg.inf; t.reg.cav += src.reg.cav; t.reg.art += src.reg.art;
            t.reg.spec = (t.reg.spec || 0) + (src.reg.spec || 0);
            if (src.general) {
              if (!t.general || src.general.bonus > t.general.bonus) {
                if (t.general) stashGeneral(state, n.id, t.general);
                t.general = src.general;
              } else stashGeneral(state, n.id, src.general);
              src.general = null;
            }
            src.dead = true;
          }
        }
      }
      // 收拢残部：同国、两格内、非交战的小股部队并入主力，减少地图碎片
      const mine = state.armies.filter(a => a.owner === n.id && !a.dead && !a.battle).sort((x, y) => y.men - x.men);
      const main = mine[0];
      if (main && main.men > 3000) {
        for (const a of mine.slice(1)) {
          if (a.men >= 2400 || a.order) continue;
          if (armySpecOnly(a) !== armySpecOnly(main)) continue; // V30：猎兵团独立，不与普通军合并
          const pa = state.provinces[a.loc], pm = state.provinces[main.loc];
          if (!pa || !pm) continue;
          const d = Math.abs(pa.c - pm.c) + Math.abs(pa.r - pm.r);
          if (d <= 2) {
            main.men += a.men;
            main.reg.inf += a.reg.inf; main.reg.cav += a.reg.cav; main.reg.art += a.reg.art;
            main.reg.spec = (main.reg.spec || 0) + (a.reg.spec || 0);
            if (a.general) {
              if (!main.general || a.general.bonus > main.general.bonus) {
                if (main.general) stashGeneral(state, n.id, main.general);
                main.general = a.general;
              } else stashGeneral(state, n.id, a.general);
              a.general = null;
            }
            a.dead = true;
          }
        }
      }
      for (const a of state.armies) {
        if (a.owner !== n.id || a.dead || a.battle || a.order) continue;
        if (a.men < 900 && warsOf(state, n.id).length === 0) {
          n.manpower = clamp(n.manpower + a.men * 0.7, 0, n.maxManpower);
          if (a.general) { stashGeneral(state, n.id, a.general); a.general = null; }
          a.dead = true;
        }
      }
      state.armies = state.armies.filter(a => !a.dead);
    }
  }

  function resolveRebels(state) {
    for (const p of state.provinces) {
      if (!p.rebel) continue;
      const n = nationOf(state, p.owner);
      if (!n || !n.alive) { p.rebel = null; continue; }
      p.rebel.months++;
      const gov = armiesAt(state, p.id).filter(a => a.owner === p.owner && !a.dead && a.men > 0)
        .sort((a, b) => b.men - a.men)[0];
      if (gov) {
        if (p.battle) continue;
        const tech = n.tech.mil || 1;
        const govPower = gov.men * (1 + tech * 0.028) * (1 + clamp(n.armyTradition || 0, 0, 100) * 0.0015);
        const rebPower = p.rebel.men * (1 + p.dev * 0.012);
        const govLoss = gov.men * clamp(0.045 * Math.pow(rebPower / govPower, 0.8), 0.012, 0.10);
        const rebLoss = p.rebel.men * clamp(0.10 * Math.pow(govPower / rebPower, 0.8), 0.03, 0.24);
        gov.men = Math.max(0, gov.men - govLoss);
        gov.morale = clamp(gov.morale - 3.5, 0, 100);
        syncRegiments(gov);
        p.rebel.men = Math.max(0, p.rebel.men - rebLoss);
        p.rebel.morale = clamp(p.rebel.morale - 4, 0, 100);
        if (gov.men < 120) { gov.dead = true; if (gov.general) { stashGeneral(state, gov.owner, gov.general); gov.general = null; } }
        if (p.rebel.men < 260 || p.rebel.morale <= 0) {
          p.rebel = null;
          p.unrest = clamp(p.unrest - 28, 0, 100);
          n.armyTradition = clamp((n.armyTradition || 0) + 1.2 * (gov.general && (gov.general.traits || []).includes('log') ? 1.25 : 1), 0, 100);
          n.prestige = clamp((n.prestige || 0) + 1, 0, 100);
          pushLog(state, `${n.short}平定${p.name}叛乱`, 'revolt');
          if (p.owner === state.playerId) pushToast(state, '叛乱已平定：' + p.name, 'good');
        } else {
          pushLog(state, `${n.short}军在${p.name}镇压叛军`, 'battle');
        }
      } else {
        p.devastation = clamp((p.devastation || 0) + 1.2, 0, 100);
        p.autonomy = clamp((p.autonomy || 0) + 1.6, 0, 60);
        n.treasury = Math.max(0, n.treasury - p.dev * 0.28);
        n.manpower = Math.max(0, n.manpower - 80);
        if (p.rebel.months >= 16) {
          p.dev = Math.max(2, p.dev - 1);
          p.rebel = null;
          n.stability = clamp(n.stability - 1, -3, 3);
          pushLog(state, `${p.name}叛军焚掠，发展度下降`, 'revolt');
          if (p.owner === state.playerId) pushToast(state, '叛军焚掠：' + p.name + ' 发展度 -1', 'bad');
        }
      }
    }
  }

  /* ---------- 每月推进 ---------- */
  function pushLog(state, text, type) {
    state.log.unshift({ turn: state.turn, text, type: type || 'info' });
    if (state.log.length > 120) state.log.pop();
  }
  function pushToast(state, text, type) {
    state.toasts.push({ id: 't' + Math.random().toString(36).slice(2), text, type: type || 'info' });
    if (state.toasts.length > 12) state.toasts.shift();
  }
  function tick(state) {
    if (state.finished) return;
    state.turn++;
    monthlyEconomy(state);
    focusTick(state);
    // 行军（V23：沿六角格逐格推进；一个月内可跨越多个短程格，剩余进度结转）
    for (const a of state.armies) {
      if (a.dead || !a.order || a.embarked) continue;
      syncArmyCell(state, a);
      let budget = 1, guard = 0;
      while (a.order && budget > 1e-9 && guard++ < 80) {
        const ord = a.order;
        const tc = state.cells && state.cells[ord.toCell];
        const tp = tc && tc.land ? state.provinces[tc.pid] : null;
        if (!tc || !tc.land || !tp || !canEnter(state, a.owner, tp)) { a.order = null; break; }
        const legMonths = Math.max(0.02, ord.months || cellMoveMonths(state, a.owner, ord.toCell, a.general, a.stance, armySpecOnly(a)));
        const left = legMonths * (1 - clamp(ord.progress || 0, 0, 1));
        if (budget + 1e-9 >= left) {
          budget = Math.max(0, budget - left);
          setArmyCell(state, a, ord.toCell);
          const rest = ord.path || [];
          const finalCell = ord.finalCell != null ? ord.finalCell : ord.toCell;
          a.order = null;
          if (rest.length) {
            const next = rest[0];
            const nc = state.cells[next];
            const np = nc && nc.land ? state.provinces[nc.pid] : null;
            if (nc && nc.land && np && canEnter(state, a.owner, np)) {
              a.order = { fromCell: a.cell, toCell: next, finalCell, path: rest.slice(1), progress: 0, months: cellMoveMonths(state, a.owner, next, a.general, a.stance, armySpecOnly(a)) };
            }
          }
        } else {
          ord.progress = clamp((ord.progress || 0) + budget / legMonths, 0, 1);
          budget = 0;
        }
      }
    }
    resolveBattles(state);
    resolveSieges(state);
    // V19：舰队航行、海战与海区维护
    advanceNavies(state);
    resolveNavalBattles(state);
    updateLandings(state);
    upkeepNavies(state);
    // 战斗后清理
    state.armies = state.armies.filter(a => !a.dead && a.men >= 120);
    // 士气恢复 & 损耗（V23：将领特质与攻城/后勤属性生效）
    for (const a of state.armies) {
      if (a.embarked) continue;
      const p = state.provinces[a.loc];
      if (!p) continue;
      const tr = (a.general && a.general.traits) || [];
      const friendly = p.controller === a.owner || areAllied(state, a.owner, p.controller);
      if (!p.battle) a.morale = clamp(a.morale + (friendly ? 4 : 1.5) * (tr.includes('beloved') ? 1.35 : 1), 0, 100);
      if (!p.battle) {
        // V27：非战斗减员上调（敌境/恶劣地形/超补给更致命）
        let lossRate = friendly ? 0.0026 : 0.012;
        if (p.terrain === 'desert') lossRate = (a.owner === 'zahrim' || a.owner === 'sahim') ? 0.005 : 0.025;
        if (p.terrain === 'mountains') lossRate = Math.max(lossRate, 0.018);
        let cap = supplyLimit(state, p, a.owner);
        if (tr.includes('qmaster')) cap = Math.round(cap * 1.2);
        if (a.men > cap) {
          lossRate += Math.min(0.085, (a.men / cap - 1) * 0.032);
        }
        if (tr.includes('log')) lossRate *= 0.85;
        if (tr.includes('beloved')) lossRate *= 0.90;
        if (tr.includes('qmaster')) lossRate *= 0.80;
        const an = nationOf(state, a.owner);
        if (an) lossRate *= (1 + modsOf(state, an).attrition);
        if (lossRate > 0) {
          a.men = Math.max(0, a.men - a.men * lossRate);
          a.morale = clamp(a.morale - (a.men > cap ? 1.2 : 0), 0, 100);
          syncRegiments(a);
        }
      }
    }
    state.armies = state.armies.filter(a => !a.dead && a.men >= 120);
    updateWarScores(state);
    aiCoalition(state);
    updateCoalitions(state);
    aiTick(state);
    aiLandings(state);
    eventsTick(state);
    // 关系自然回落
    if (state.turn % 12 === 0) {
      for (const k in state.relations) {
        const v = state.relations[k];
        if (v > 0) state.relations[k] = Math.max(0, v - 2);
        else if (v < 0) state.relations[k] = Math.min(0, v + 2);
      }
    }
    for (const id of Object.keys(state.nations)) eliminate(state, id);
    if (state.turn >= END_TURN && !state.sandbox) state.finished = true;
  }

  /* ---------- V25：陆军登陆作战（运兵 → 航渡 → 两栖突击） ---------- */
  const SHIP_TRANSPORT = { galley: 3, cog: 6, caravel: 5, carrack: 8, galleon: 12 };
  const LANDING_STAGE_NAMES = { march: '向港口行军', embark: '港口集结待运', sail: '海上航渡', assault: '抢滩突击' };
  function fleetTransportCap(f) {
    if (!f || f.dead) return 0;
    let cap = 0;
    for (const t of SHIP_ORDER) cap += (f.ships[t] || 0) * (SHIP_TRANSPORT[t] || 4);
    return cap;
  }
  function seaPathZones(state, from, to) {
    if (from === to) return [from];
    const geo = seaGeo(state); const prev = {}; const q = [from]; prev[from] = null; let head = 0;
    while (head < q.length && prev[to] === undefined) {
      const cur = q[head++]; const z = geo.zoneById[cur]; if (!z) continue;
      for (const nb of z.adjacent) { if (!(nb in prev)) { prev[nb] = cur; q.push(nb); } }
    }
    if (prev[to] === undefined) return null;
    const path = []; let cur = to; while (cur !== null) { path.unshift(cur); cur = prev[cur]; }
    return path;
  }
  function landingCellOfProvince(state, prov, nearCell) {
    const cells = state.cells, geo = seaGeo(state);
    const zset = new Set(geo.provZones[prov.id] || []);
    if (!zset.size) return -1;
    let best = -1, bd = 1e9;
    const nc = nearCell != null && cells[nearCell] ? cells[nearCell] : null;
    for (const ci of prov.cells || []) {
      const cc = cells[ci]; if (!cc || !cc.land) continue;
      let coastal = false;
      for (let k = 0; k < 6; k++) {
        const ni = NB6[ci * 6 + k]; if (ni < 0) continue;
        const nb = cells[ni];
        if (nb && !nb.land) {
          const zid2 = SEA_ZONE_DEFS[geo.zmap[ni]] && SEA_ZONE_DEFS[geo.zmap[ni]].id;
          if (zset.has(zid2)) { coastal = true; break; }
        }
      }
      if (!coastal) continue;
      const d = nc ? hexDist(cc.c, cc.r, nc.c, nc.r) : 0;
      if (d < bd) { bd = d; best = ci; }
    }
    if (best < 0) { const c = provCenterCell(state, prov); return c != null ? c : -1; }
    return best;
  }
  function cleanupLandingFleet(state, a) {
    if (!a || !a.landing || !a.landing.fleetId) return;
    const f = (state.navies || []).find(x => x.id === a.landing.fleetId && !x.dead);
    if (f && f.landingArmy === a.id) f.landingArmy = null;
  }
  function failLanding(state, a, msg) {
    const L = a.landing; if (!L) return;
    cleanupLandingFleet(state, a);
    if (a.embarked) {
      a.embarked = false;
      const bk = state.cells[L.portCell];
      if (bk && bk.land && bk.pid === L.portProv) setArmyCell(state, a, L.portCell);
      else { a.loc = L.portProv; syncArmyCell(state, a); }
    }
    a.landing = null;
    if (a.owner === state.playerId && msg) pushToast(state, msg, 'bad');
  }
  function tryEmbarkLanding(state, a) {
    const L = a.landing; if (!L || L.stage !== 'embark') return false;
    const geo = seaGeo(state);
    const fromZones = geo.provZones[L.portProv] || [];
    if (!fromZones.length) { failLanding(state, a, '出发港无法进入海域，登陆取消'); return false; }
    const need = armyRegs(a);
    let best = null, bestCap = 1e9;
    for (const f of state.navies || []) {
      if (f.dead || f.owner !== a.owner || f.order || f.landingArmy || !fromZones.includes(f.loc)) continue;
      const cap = fleetTransportCap(f); if (cap < need) continue;
      if (cap < bestCap) { best = f; bestCap = cap; }
    }
    if (!best) {
      const zn = fromZones.map(zid => (SEA_ZONE_BY_ID[zid] || {}).name || zid).join(' / ');
      L.msg = `等待运力：需 ${need} 团，请在「${zn}」部署空闲舰队（当前舰队运力不足或正在航行）`;
      return false;
    }
    const tzCandidates = (geo.provZones[L.targetProv] || []).filter(z => seaPathZones(state, best.loc, z));
    if (!tzCandidates.length) { L.msg = '没有通往目标海域的航线'; return false; }
    tzCandidates.sort((z1, z2) => (seaPathZones(state, best.loc, z1) || []).length - (seaPathZones(state, best.loc, z2) || []).length);
    const tz = tzCandidates[0];
    if (best.loc !== tz) {
      const mv = moveNavy(state, best.id, tz, a.owner);
      if (!mv.ok) { L.msg = mv.msg || '运输舰队无法启航'; return false; }
    }
    best.landingArmy = a.id; best.mission = null;
    L.stage = 'sail'; L.fleetId = best.id; L.fromZone = best.loc; L.targetZone = tz; L.msg = null;
    a.order = null; a.embarked = true;
    if (a.owner === state.playerId) pushToast(state, `${a.name} 在 ${(state.provinces[L.portProv] || {}).name || '港口'} 登船，由 ${best.name} 运往 ${(SEA_ZONE_BY_ID[tz] || {}).name || tz}`, 'info');
    return true;
  }
  function startLanding(state, armyId, targetCell, actor) {
    const a = state.armies.find(x => x.id === armyId && !x.dead);
    if (!a) return { ok: false, msg: '部队不存在' };
    if (actor && a.owner !== actor) return { ok: false, msg: '只能指挥本国军队' };
    if (a.embarked || a.landing) return { ok: false, msg: '该军正在登陆行动中，请先取消' };
    const tc = state.cells && state.cells[targetCell];
    if (!tc || !tc.land || tc.pid < 0) return { ok: false, msg: '登陆目标必须是沿海陆地地块' };
    const tp = state.provinces[tc.pid];
    if (!tp) return { ok: false, msg: '目标省份无效' };
    if (tp.controller === a.owner || areAllied(state, a.owner, tp.controller) || tp.owner === a.owner) return { ok: false, msg: '目标须为敌国控制的沿海省份' };
    if (!atWar(state, a.owner, tp.controller) && !atWar(state, a.owner, tp.owner)) return { ok: false, msg: '必须与目标国处于战争状态才能登陆' };
    if (tp.battle) return { ok: false, msg: '目标正在陆战，无法登陆' };
    const geo = seaGeo(state);
    if (!(geo.provZones[tp.id] || []).length) return { ok: false, msg: '目标省份不靠海，无法登陆' };
    const landCell = landingCellOfProvince(state, tp, targetCell);
    if (landCell < 0) return { ok: false, msg: '目标省份没有可登陆的滩头' };
    const curP = state.provinces[a.loc];
    let portProv = -1, portCell = -1;
    if (curP && (curP.controller === a.owner || areAllied(state, a.owner, curP.controller)) && (geo.provZones[curP.id] || []).length) {
      portProv = curP.id; portCell = a.cell;
    } else {
      const cands = [];
      for (const p of state.provinces) {
        if (!p || !(p.controller === a.owner || areAllied(state, a.owner, p.controller))) continue;
        if (!(geo.provZones[p.id] || []).length) continue;
        const cc = provCenterCell(state, p); if (cc == null) continue;
        cands.push({ p, cc, d: hexDist(tc.c, tc.r, p.c, p.r) });
      }
      cands.sort((x, y) => x.d - y.d);
      let chosen = null;
      for (let i = 0; i < Math.min(cands.length, 24); i++) {
        const pl = marchPlanCell(state, a.owner, a.cell, cands[i].cc, a.general, a.stance, armySpecOnly(a));
        if (pl && pl.ok) { chosen = cands[i]; break; }
      }
      if (!chosen) return { ok: false, msg: '没有可到达的友方港口作为登陆出发地' };
      portProv = chosen.p.id; portCell = chosen.cc;
    }
    const targetZones = geo.provZones[tp.id] || [];
    a.landing = { stage: 'embark', portProv, portCell, targetCell: landCell, targetProv: tp.id, targetOwner: tp.owner, targetZone: targetZones[0], fleetId: null, startTurn: state.turn, msg: null };
    if (portCell !== a.cell) {
      const ord = orderArmy(state, a.id, null, { cell: portCell, actor: a.owner, keepLanding: true });
      if (!ord.ok) { a.landing = null; return { ok: false, msg: ord.msg || '无法前往出发港' }; }
      a.landing = a.landing || { stage: 'march', portProv, portCell, targetCell: landCell, targetProv: tp.id, targetOwner: tp.owner, targetZone: targetZones[0], fleetId: null, startTurn: state.turn, msg: null };
      a.landing.stage = 'march';
      return { ok: true, landing: a.landing, march: true, msg: `${a.name} 向 ${state.provinces[portProv].name} 出发港行军，随后运往 ${tp.name}` };
    }
    tryEmbarkLanding(state, a);
    return { ok: true, landing: a.landing, msg: a.landing.msg || `${a.name} 启程登陆 ${tp.name}` };
  }
  function cancelLanding(state, armyId, actor) {
    const a = state.armies.find(x => x.id === armyId && !x.dead);
    if (!a) return { ok: false, msg: '部队不存在' };
    if (actor && a.owner !== actor) return { ok: false, msg: '只能指挥本国军队' };
    if (!a.landing) return { ok: false, msg: '该军没有登陆行动' };
    const L = a.landing;
    cleanupLandingFleet(state, a);
    a.landing = null;
    if (a.embarked) {
      a.embarked = false;
      const bk = state.cells[L.portCell];
      if (bk && bk.land && bk.pid === L.portProv) setArmyCell(state, a, L.portCell);
      else { a.loc = L.portProv; syncArmyCell(state, a); }
    } else if (L.stage === 'march') a.order = null;
    return { ok: true, msg: '已取消登陆行动' };
  }
  function assaultLanding(state, a) {
    const L = a.landing; if (!L) return;
    const tc = state.cells[L.targetCell];
    const tp = tc && tc.land ? state.provinces[tc.pid] : null;
    if (!tp) { failLanding(state, a, '登陆目标失效，行动取消'); return; }
    cleanupLandingFleet(state, a);
    a.order = null; a.embarked = false; a.landing = null;
    a.landingBack = { cell: L.portCell, prov: L.portProv };
    a.amphibTurn = state.turn + 1;
    if (!setArmyCell(state, a, L.targetCell)) { a.loc = tp.id; syncArmyCell(state, a); }
    const defenders = state.armies.filter(x => !x.dead && !x.embarked && x.loc === a.loc && x.men > 0 && x.owner !== a.owner && atWar(state, x.owner, a.owner));
    if (a.owner === state.playerId) {
      pushToast(state, defenders.length ? `抢滩！${a.name} 在 ${tp.name} 遭遇守军，两栖突击打响` : `登陆成功：${a.name} 登上 ${tp.name} 滩头`, defenders.length ? 'info' : 'good');
      pushLog(state, `${nationOf(state, a.owner).short}军 ${a.name} 登陆 ${tp.name}`, 'battle');
    }
    if (!defenders.length && tp.fort <= 0) {
      captureProvince(state, tp, a.owner);
      a.landingBack = null; a.amphibTurn = null;
    }
  }
  function updateLandings(state) {
    for (const a of state.armies) {
      if (a.dead || !a.landing) continue;
      const L = a.landing;
      if (a.men < 120) { failLanding(state, a, null); continue; }
      if (L.stage === 'march') {
        if (a.order) continue;
        if (a.cell === L.portCell) { L.stage = 'embark'; }
        else {
          const curP = state.provinces[a.loc]; const geo = seaGeo(state);
          if (curP && (curP.controller === a.owner || areAllied(state, a.owner, curP.controller)) && (geo.provZones[curP.id] || []).length) {
            L.portProv = curP.id; L.portCell = a.cell; L.stage = 'embark';
          } else {
            const retry = orderArmy(state, a.id, null, { cell: L.portCell, actor: a.owner, keepLanding: true });
            if (!retry.ok) { failLanding(state, a, '登陆部队行军受阻，行动取消'); continue; }
            continue;
          }
        }
      }
      if (L.stage === 'embark') {
        if (a.cell !== L.portCell) {
          const pc = state.cells[L.portCell];
          if (!pc || !pc.land || pc.pid !== a.loc) { L.stage = 'march'; orderArmy(state, a.id, null, { cell: L.portCell, actor: a.owner, keepLanding: true }); continue; }
          L.portCell = a.cell;
        }
        if (!tryEmbarkLanding(state, a)) continue;
      }
      if (L.stage === 'sail') {
        const f = (state.navies || []).find(x => x.id === L.fleetId && !x.dead);
        if (!f || fleetShips(f) <= 0) { failLanding(state, a, '运输舰队覆灭，登陆失败'); continue; }
        if (f.landingArmy !== a.id) f.landingArmy = a.id;
        if (f.order) continue;
        if (f.loc === L.targetZone) { assaultLanding(state, a); continue; }
        const mv = moveNavy(state, f.id, L.targetZone, a.owner);
        if (!mv.ok) failLanding(state, a, '运输舰队失去航线，登陆取消');
      }
    }
  }
  function atWarWithAnyone(state, id) {
    for (const w of state.wars) { if (w.attackers.includes(id) || w.defenders.includes(id)) return true; }
    return false;
  }
  function aiLandings(state) {
    if (state.turn % 3 !== 0) return;
    const defByProv = {};
    for (const a of state.armies) { if (!a.dead && !a.embarked && a.men > 0) defByProv[a.loc] = (defByProv[a.loc] || 0) + a.men; }
    const geo = seaGeo(state);
    for (const n of Object.values(state.nations)) {
      if (!n.alive || n.id === state.playerId) continue;
      if (!atWarWithAnyone(state, n.id)) continue;
      if (state.armies.some(a => !a.dead && a.owner === n.id && a.landing)) continue;
      const fleets = (state.navies || []).filter(f => !f.dead && f.owner === n.id && !f.order && !f.landingArmy && fleetShips(f) > 0);
      if (!fleets.length) continue;
      const maxCap = Math.max(...fleets.map(fleetTransportCap));
      const armies = state.armies.filter(a => !a.dead && a.owner === n.id && !a.landing && !a.embarked && !a.order && !a.battle && armyRegs(a) <= maxCap).sort((x, y) => armyRegs(y) - armyRegs(x));
      if (!armies.length) continue;
      const arm = armies[0];
      let target = null, tscore = -1e9;
      const armProv = state.provinces[arm.loc];
      for (const p of state.provinces) {
        if (!p || !(atWar(state, n.id, p.controller) || atWar(state, n.id, p.owner))) continue;
        if (p.battle || !(geo.provZones[p.id] || []).length) continue;
        if (p.owner === n.id || p.controller === n.id) continue;
        const defs = defByProv[p.id] || 0;
        const d = armProv ? hexDist(armProv.c, armProv.r, p.c, p.r) : 100;
        const score = -defs * 0.012 - d * 0.35 + (p.dev || 0) * 0.5 + (p.owner === p.controller ? 0 : 8);
        if (score > tscore) { tscore = score; target = p; }
      }
      if (!target) continue;
      const cell = landingCellOfProvince(state, target, null);
      if (cell < 0) continue;
      startLanding(state, arm.id, cell, n.id);
    }
  }

  function ranking(state) {
    return Object.values(state.nations).filter(n => n.alive).map(n => {
      const dev = totalDev(state, n.id);
      const prov = provincesOf(state, n.id).length;
      const tech = n.tech.adm + n.tech.dip + n.tech.mil;
      const score = Math.round(dev * 3 + prov * 3 + tech * 10 + Math.min(n.treasury, 2000) * 0.05 + regimentsOf(state, n.id) * 2);
      return { id: n.id, name: n.name, short: n.short, color: n.color, dev, prov, tech, score };
    }).sort((a, b) => b.score - a.score);
  }

  /* ---------- 紧凑存档：1.85 万省的完整状态压缩到约 1MB，避免超出浏览器 localStorage 配额 ---------- */
  const PK_BASE_KEYS = new Set(['id','c','r','cells','name','terrain','owner','controller','dev','fort','road','focus','buildings','queue','siege','battle','adj','religion','culture','autonomy','unrest','unrestSeen','tradeGood','node','devastation','converted','rebel']);
  function pkDict(values) {
    const dict = [], index = Object.create(null), codes = [];
    for (const v of values) {
      let i = index[v];
      if (i === undefined) { i = dict.length; index[v] = i; dict.push(v); }
      codes.push(i);
    }
    const w = dict.length <= 36 ? 1 : dict.length <= 1296 ? 2 : 3;
    let str = '';
    for (const i of codes) str += i.toString(36).padStart(w, '0');
    return { dict, w, s: str };
  }
  function pkReadDict(o, n) {
    const arr = new Array(n), dict = o.dict, w = o.w || 1, s = o.s || '';
    for (let i = 0; i < n; i++) arr[i] = dict[parseInt(s.substr(i * w, w), 36)];
    return arr;
  }
  function packState(state) {
    if (!state) return state;
    const out = Object.assign({}, state);
    delete out.cells; delete out.provinces; delete out._mods; delete out._tradeStats; delete out._ownRev; delete out._ctrlRev; delete out._blockadeCache;
    const provs = state.provinces || [], n = provs.length;
    const cats = { terrain: [], owner: [], controller: [], religion: [], culture: [], tradeGood: [], node: [] };
    const names = [], pos = [], mem = [], dev = [], fort = [], road = [], autonomy = [], unrest = [], unrestSeen = [], devastation = [], converted = [];
    const focusRows = [], bldgRows = [], sparse = {};
    let focusMax = 0, bldgMax = 0, hasExtra = false;
    const BKEYS = ['market', 'barracks', 'church', 'court', 'university', 'port'];
    for (let i = 0; i < n; i++) {
      const p = provs[i];
      cats.terrain.push(p.terrain); cats.owner.push(p.owner); cats.controller.push(p.controller);
      cats.religion.push(p.religion); cats.culture.push(p.culture); cats.tradeGood.push(p.tradeGood); cats.node.push(p.node);
      names.push(p.name == null ? '' : p.name);
      pos.push((p.r * COLS + p.c).toString(36));
      mem.push(((p.cells && p.cells.length) ? p.cells : [p.r * COLS + p.c]).map(ci => ci.toString(36)).join('.'));
      dev.push(p.dev == null ? 0 : p.dev); fort.push(p.fort || 0); road.push(p.road || 0);
      const f = p.focus || {}; const fv = [f.tax || 0, f.prod || 0, f.mp || 0];
      focusRows.push(fv); for (const v of fv) if (v > focusMax) focusMax = v;
      const b = p.buildings || {}; const bv = BKEYS.map(k => b[k] || 0);
      bldgRows.push(bv); for (const v of bv) if (v > bldgMax) bldgMax = v;
      autonomy.push(Math.round((p.autonomy || 0) * 100) / 100);
      unrest.push(Math.round((p.unrest || 0) * 100) / 100);
      unrestSeen.push(Math.round((p.unrestSeen || 0) * 100) / 100);
      devastation.push(Math.round((p.devastation || 0) * 100) / 100);
      converted.push(p.converted ? '1' : '0');
      const ex = {};
      if (p.queue) ex.q = p.queue;
      if (p.siege) ex.si = p.siege;
      if (p.battle) ex.b = p.battle;
      if (p.rebel) ex.re = p.rebel;
      for (const k in p) if (k.charAt(0) !== '_' && !PK_BASE_KEYS.has(k)) { ex.x = ex.x || {}; ex.x[k] = p[k]; hasExtra = true; }
      if (ex.q || ex.si || ex.b || ex.re || ex.x) sparse[i] = ex;
    }
    const fw = focusMax <= 35 ? 1 : 2, bw = bldgMax <= 35 ? 1 : 2;
    let focusStr = '', bldgStr = '';
    for (const row of focusRows) for (const v of row) focusStr += (v | 0).toString(36).padStart(fw, '0');
    for (const row of bldgRows) for (const v of row) bldgStr += (v | 0).toString(36).padStart(bw, '0');
    const CTKEYS = ['plains', 'farmland', 'forest', 'hills', 'mountains', 'marsh', 'desert', 'tundra'];
    let cellTerr = '', cellIsl = '';
    for (const cell of state.cells || []) {
      if (!cell.land || cell.pid < 0) continue;
      const ti = CTKEYS.indexOf(cell.terrain);
      cellTerr += (ti >= 0 ? ti : 0).toString(36);
      cellIsl += (cell.island >= 0 ? cell.island + 1 : 0).toString(36);
    }
    out._p = {
      n, fw, bw, bv: 2,
      terr: pkDict(cats.terrain), own: pkDict(cats.owner), ctl: pkDict(cats.controller),
      rel: pkDict(cats.religion), cul: pkDict(cats.culture), tg: pkDict(cats.tradeGood), nd: pkDict(cats.node),
      names: names.join('\n'), pos: pos.join(','), mem: mem.join('|'), ct: cellTerr, ci: cellIsl,
      dev: dev.join(','), fort: fort.join(','), road: road.join(','),
      foc: focusStr, bld: bldgStr,
      aut: autonomy.join(','), unr: unrest.join(','), urs: unrestSeen.join(','), deva: devastation.join(','),
      conv: converted.join(''), sparse
    };
    return out;
  }
  function unpackState(data) {
    if (!data || !data._p) return data;
    const p = data._p, n = p.n | 0;
    const out = Object.assign({}, data);
    delete out._p;
    const terr = pkReadDict(p.terr, n), own = pkReadDict(p.own, n), ctl = pkReadDict(p.ctl, n);
    const rel = pkReadDict(p.rel, n), cul = pkReadDict(p.cul, n), tg = pkReadDict(p.tg, n), nd = pkReadDict(p.nd, n);
    const names = (p.names || '').split('\n'), poss = (p.pos || '').split(',');
    const mems = p.mem ? p.mem.split('|') : null;
    const numArr = key => { const s = p[key]; return s === '' || s == null ? [] : s.split(',').map(Number); };
    const dev = numArr('dev'), fort = numArr('fort'), road = numArr('road');
    const aut = numArr('aut'), unr = numArr('unr'), urs = numArr('urs'), deva = numArr('deva');
    const fw = p.fw || 1, bw = p.bw || 1, foc = p.foc || '', bld = p.bld || '', conv = p.conv || '';
    const sparse = p.sparse || {};
    const BK = ['market', 'barracks', 'church', 'court', 'university', 'port'];
    const nbk = (p.bv || 1) >= 2 ? 6 : 5;
    const provinces = new Array(n);
    for (let i = 0; i < n; i++) {
      const cellIdx = parseInt(poss[i], 36);
      const c = cellIdx % COLS, r = Math.floor(cellIdx / COLS);
      const focus = { tax: parseInt(foc.substr(i * 3 * fw, fw), 36) || 0, prod: parseInt(foc.substr(i * 3 * fw + fw, fw), 36) || 0, mp: parseInt(foc.substr(i * 3 * fw + 2 * fw, fw), 36) || 0 };
      const buildings = {};
      for (let k = 0; k < 6; k++) buildings[BK[k]] = k < nbk ? (parseInt(bld.substr(i * nbk * bw + k * bw, bw), 36) || 0) : 0;
      let members;
      if (mems && mems[i]) members = mems[i].split('.').map(x => parseInt(x, 36)).filter(x => x >= 0 && x < COLS * ROWS);
      if (!members || !members.length) members = [cellIdx];
      const prov = {
        id: i, c, r, cells: members, name: names[i] || '', terrain: terr[i], owner: own[i], controller: ctl[i],
        dev: dev[i] || 0, fort: fort[i] || 0, road: road[i] || 0, focus, buildings, queue: null,
        siege: null, battle: null, adj: [], religion: rel[i], culture: cul[i],
        autonomy: aut[i] || 0, unrest: unr[i] || 0, unrestSeen: urs[i] || 0,
        tradeGood: tg[i], node: nd[i], devastation: deva[i] || 0, converted: conv.charAt(i) === '1', rebel: null
      };
      const ex = sparse[i];
      if (ex) {
        if (ex.q) prov.queue = ex.q;
        if (ex.si) prov.siege = ex.si;
        if (ex.b) prov.battle = ex.b;
        if (ex.re) prov.rebel = ex.re;
        if (ex.x) Object.assign(prov, ex.x);
      }
      provinces[i] = prov;
    }
    // V22：按成员格重建单元格网格（含每格地形与岛屿）与多格省份邻接
    const CTKEYS = ['plains', 'farmland', 'forest', 'hills', 'mountains', 'marsh', 'desert', 'tundra'];
    const total = COLS * ROWS;
    const cells = new Array(total);
    for (let i = 0; i < total; i++) cells[i] = { idx: i, c: i % COLS, r: Math.floor(i / COLS), land: false, terrain: 'sea', pid: -1, island: -1 };
    for (const q of provinces) {
      for (const mi of q.cells) {
        const cell = cells[mi];
        if (!cell) continue;
        cell.land = true; cell.terrain = q.terrain; cell.pid = q.id; cell.island = -1;
      }
    }
    if (p.ct) {
      let k = 0;
      for (let i = 0; i < total; i++) {
        const cell = cells[i];
        if (!cell.land) continue;
        const ti = parseInt(p.ct.charAt(k), 36), il = parseInt((p.ci || '').charAt(k) || '0', 36);
        if (ti >= 0 && ti < CTKEYS.length) cell.terrain = CTKEYS[ti];
        cell.island = il - 1;
        k++;
      }
    }
    const adjSets = provinces.map(() => new Set());
    for (const q of provinces) {
      for (const mi of q.cells) {
        const cell = cells[mi];
        if (!cell || !cell.land) continue;
        const dirs = (cell.r & 1) ? DIRS_ODD : DIRS_EVEN;
        for (const d of dirs) {
          const nc = cell.c + d[0], nr = cell.r + d[1];
          if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
          const nb = cells[nr * COLS + nc];
          if (nb && nb.land && nb.pid >= 0 && nb.pid !== q.id) { adjSets[q.id].add(nb.pid); adjSets[nb.pid].add(q.id); }
        }
      }
    }
    for (const q of provinces) q.adj = Array.from(adjSets[q.id]).sort((a, b) => a - b);
    // 重建岛国—大陆海峡的邻接
    for (const s of out.straits || []) {
      const a = provinces[s.a], b = provinces[s.b];
      if (!a || !b) continue;
      if (!a.adj.includes(s.b)) a.adj.push(s.b);
      if (!b.adj.includes(s.a)) b.adj.push(s.a);
    }
    out.provinces = provinces;
    out.cells = cells;
    out._mods = {}; out._modsTurn = -1; out._tradeStats = null; out._ownRev = 0; out._ctrlRev = 0; out._blockadeCache = null;
    return out;
  }

  // V28：道路状态辅助（普通军队仅可进入 road≥1 的省份；全猎兵无视）
  function provinceHasRoad(state, pid) { const p = state && state.provinces ? state.provinces[pid] : null; return !!(p && p.road > 0); }
  function cellHasRoad(state, ci) { const c = state && state.cells ? state.cells[ci] : null; return !!(c && state.provinces[c.pid] && state.provinces[c.pid].road > 0); }

  const Engine = {
    provinceHasRoad, cellHasRoad, initStartingRoads,
    COLS, ROWS, HEX, MARGIN, WORLD_W, WORLD_H, END_TURN, GOLD, gold, buildCost, stabCost, PROV_TARGET, DEV_STEP, DEV_CAP, fleetShips,
    newGame, generateMap, upgradeState, ARMY_MAX_REG, ARMY_STANCE_DEFS, SPECIAL_NAME, armyRegs, armySpecOnly, specialCap, specialCount, setArmyStance, reorganizeArmies, buildStartingArmies, seaGeo,
    FOCUS_TIER_MONTHS, FOCUS_KIND_NAMES, FOCUS_KIND_COLORS, ensureFocusTree, focusTreeOf, focusNodeById, focusNodeAvailable, focusNodeExcluded, startFocus, applyFocusEffects, focusTick,
    packState, unpackState,
    tick, dateOf, dateStr, ranking,
    nationOf, provincesOf, totalDev, regimentsOf, forceLimit, getRel, areAllied, atWar, warBetween,
    warsOf, truceActive, computeIncome, techCost, provinceCost,
    armiesAt, armyName, armyVisibleTo, provinceVisibleTo, provinceBaseVisible, provinceIntelLevel, moveMonths, canEnter, buildPrice, convertCost,
    INTEL, INTEL_OPS, intelOpDef, ensureIntel, intelOf, intelVisibilityMap, networkOf, networkPower, networkGrowthRates, revealActive, intelLevel,
    agentCap, intelAssigned, intelFreeAgents, intelOpSlots, intelSetAgents, intelSetCounter, intelOpChance, intelStartOp, intelCancelOp, intelTick, counterIntelReport,
    marchPlan, marchPlanCell, findCellPath, computeCellStraits, provCenterCell, provinceCenterCell: provCenterCell, syncArmyCell, setArmyCell, cellMoveMonths, orderArmy, armyRoute, cancelArmyOrder, splitArmy, mergeArmies, disbandArmy, recruit, recruitMany, recruitGeneral, recruitCandidate, refreshGeneralCandidates, ensureGeneralCandidates, candidateCost, spendGeneralPoint, awardGeneralXP, normalizeGeneral, generalEffects, genXpNeed, GEN_MAX_LEVEL, GEN_MAX_STAT, GEN_STAT_KEYS, GEN_STAT_NAMES, assignGeneral, dismissGeneral, generalCap, leaderCount, leadersOf, armyCost,
    improveRelations, sendGift, proposeAlliance, breakAlliance,
    declareWar, neighborsNations, startCoalitionWar, coalitionMembers, coalitionStatus, peaceOptions, offerPeace, whitePeace, acceptOffer, declineOffer,
    boostStability, buyTech, setFocus, startBuild, buildRoad, buildGreatWork, developProvince, developMany, devCost, roadCost, embraceInstitution,
    TECH_MAX, TECH_PENALTY_RATE, techLevelEntry, techTrackDef, techUnlockMods, ideaSlots, ideaGroupDef, ideaCost, ideaReq, adoptIdeaGroup, unlockIdea,
    resolveEvent, pushToast, pushLog,
    applyPeace, computeScore, powerRating, alliedPower,
    modsOf, ideasUnlocked, emptyMods, invalidateMods,
    taxOf, productionOf, tradeNodeStats, sendMerchant, addLoan, takeLoan, repayLoan, rootOutCorruption,
    makeAdvisor, refreshAdvisorPool, hireAdvisor, dismissAdvisor,
    convertProvince, changeLaw, pacifyEstate, callDiet, royalMarriage,
    fabricateClaim, disinherit, missionProgress, claimMission, tutorialMark,
    combatWidth, supplyLimit, updateUnrest, monthlyPolitics, succeedRuler, addRel,
    SEA_ZONE_DEFS, SHIP_TYPES, SHIP_ORDER, shipCost, seaZoneIndex, seaZones, provinceSeaZones, isCoastal, coastalCount, homePort,
    navalCap, fleetCap, admiralCap, totalShips, naviesOf, fleetStrength, createFleet, makeAdmiral, admiralCount, portCount,
    recruitAdmiral, dismissAdmiral, assignAdmiral, admiralsOf, admiralHasTrait, disbandNavy, setFleetMission, emptyShips, INLAND_ZONES, buildShip, moveNavy, cancelNavyOrder, navalRoute, navyVisibleTo,
    blockadeLevel, zoneBlockadeInfo, resolveNavalBattles, advanceNavies, upkeepNavies, mergeNaviesAt,
    NAVAL_INTEL_LEVELS, ensureNavalIntel, navalWatchActive, navalRevealActive, observerNavalVision, zoneNavalIntel, navalIntelLevel, fleetIntelLevel, fleetIntelContact, navalIntelReport, fleetIntelCanSee,
    SHIP_TRANSPORT, LANDING_STAGE_NAMES, fleetTransportCap, seaPathZones, landingCellOfProvince, startLanding, cancelLanding, updateLandings, aiLandings
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.Engine = Engine;
})(typeof window !== 'undefined' ? window : globalThis);