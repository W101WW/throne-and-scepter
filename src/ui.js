/* ============================================================
   王座与权杖 · 界面与渲染
   ============================================================ */
(function () {
  'use strict';

  const D = window.DATA, E = window.Engine;
  const COLS = E.COLS, ROWS = E.ROWS, HEX = E.HEX, MARGIN = E.MARGIN;
  const WORLD_W = E.WORLD_W, WORLD_H = E.WORLD_H;
  const SEED = 14440715;
  const SAVE_AUTO = 'throne_scepter_v4_auto';
  const SAVE_MANUAL = 'throne_scepter_v4_manual';
  const LEGACY_SAVES = ['throne_scepter_v2_auto', 'throne_scepter_v2_manual', 'throne_scepter_v3_auto', 'throne_scepter_v3_manual'];
  const DIRS_EVEN = [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
  const DIRS_ODD = [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]];
  const NB6 = new Int32Array(COLS * ROWS * 6);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const dirs = (r & 1) ? DIRS_ODD : DIRS_EVEN, base = (r * COLS + c) * 6;
    for (let k = 0; k < 6; k++) {
      const nc = c + dirs[k][0], nr = r + dirs[k][1];
      NB6[base + k] = (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS) ? nr * COLS + nc : -1;
    }
  }

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = n => Math.round(n).toLocaleString('zh-CN');
  const fmt1 = n => (Math.round(n * 10) / 10).toFixed(1);
  function generalTraitHtml(g) {
    const list = ((g && g.traits) || []).map(id => {
      const t = (D.GENERAL_TRAITS || []).find(x => x.id === id);
      return `<span class="gen-trait" title="${t ? t.name + '：' + (t.desc || '') : id}">${t ? t.name : id}</span>`;
    }).join('');
    return list || '<span class="gen-trait muted">无特质</span>';
  }
  const GEN_STATS_META = [
    ['atk', '攻', '进攻', '进攻时全军战力'], ['def', '防', '防守', '防守时全军战力'],
    ['man', '机', '机动', '行军速度与撤退士气'], ['sie', '城', '攻城', '围城推进速度']
  ];
  function genStatEffect(k, v) {
    return k === 'atk' || k === 'def' ? '+' + ((v - 1) * 2.5).toFixed(1).replace('.0', '') + '% 战力'
      : k === 'man' ? '+' + ((v - 1) * 4) + '% 行军' : '+' + ((v - 1) * 6) + '% 围城';
  }
  function generalStatsHtml(g, compact) {
    const st = (g && g.stats) || { atk: 1, def: 1, man: 1, sie: 1 };
    return `<span class="gen-stats${compact ? ' compact' : ''}">` + GEN_STATS_META.map(([k, ch, name]) => {
      const v = st[k] || 1;
      return `<span class="gs gs-${k}" title="${name} ${v} 点 · ${genStatEffect(k, v)}"><i>${ch}</i><b>${v}</b></span>`;
    }).join('') + '</span>';
  }
  function generalXpHtml(g) {
    if (!g) return '';
    const lvl = g.level || 1, need = E.genXpNeed(lvl);
    const maxed = lvl >= (E.GEN_MAX_LEVEL || 8);
    const pct = maxed ? 100 : clamp((g.xp || 0) / need * 100, 0, 100);
    return `<div class="gen-xp">
      <span class="gen-lv" title="将领等级：会战与围城获取经验，升级获得 1 点晋升点">Lv.${lvl}${maxed ? ' · 满级' : ''}</span>
      <span class="gen-xpbar"><i style="width:${pct}%"></i></span>
      <span class="gen-xpnum">${maxed ? '经验已满' : (g.xp || 0) + ' / ' + need + ' 经验'}</span>
      ${g.pts > 0 ? `<span class="gen-pts" title="可在统帅府中分配晋升点">${g.pts} 晋升点</span>` : ''}
    </div>`;
  }
  function fmtMonths(m) { return (Math.round(m * 10) / 10).toFixed(1).replace(/\.0$/, '') + ' 个月'; }
  function armyCellIdx(a) {
    if (!a || !state || !state.cells) return -1;
    if (a.cell != null && state.cells[a.cell] && state.cells[a.cell].land) return a.cell;
    return E.syncArmyCell(state, a);
  }
  function cellCoordText(ci) {
    const cl = state && state.cells ? state.cells[ci] : null;
    return cl ? `格(${cl.c},${cl.r})` : '未知格';
  }

  let state = null, preview = null;
  let selectedProv = null, selectedArmy = null, selectedNavy = null, selectedZone = null, hoverProv = null, hoverCell = null, autoFit = true, landingMode = false;
  let moveMode = false;
  let mapMode = 'political';
  let activeTab = 'nation';
  let intelExpanded = null;
  let focusBoardOpen = false, focusSel = null, focusTabSel = null;
  let outMode = 'army', outCollapsed = false;
  let view = { scale: 1, panX: 0, panY: 0 };
  let canvas, ctx, dpr = 1, W = 0, H = 0;
  let dirty = true, lastTs = 0, tickTimer = 0;
  let isModal = false;
  let lastSpeed = 1;
  let nationHighlight = null, pickedNation = null;
  let armyRects = [];
  let navyRects = [];
  let miniVisible = window.innerWidth > 860;
  let mode = 'menu';
  let introSeen = false;
  let pointers = new Map();
  let drag = null;
  let pinch = null;

  /* ---------------- 颜色 ---------------- */
  function hex2rgb(h) {
    h = (h || '#888888').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgb2hex(r, g, b) {
    const f = v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return '#' + f(r) + f(g) + f(b);
  }
  function mix(a, b, t) {
    const A = hex2rgb(a), B = hex2rgb(b);
    return rgb2hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  }
  function shade(a, amt) {
    const A = hex2rgb(a);
    return rgb2hex(A[0] * (1 + amt), A[1] * (1 + amt), A[2] * (1 + amt));
  }
  function mute(hex, sat = 0.15, val = 0.03) {
    const [r, g, b] = hex2rgb(hex);
    const avg = (r + g + b) / 3;
    return rgb2hex(
      (avg + (r - avg) * (1 - sat)) * (1 - val),
      (avg + (g - avg) * (1 - sat)) * (1 - val),
      (avg + (b - avg) * (1 - sat)) * (1 - val)
    );
  }
  function rgba(hex, al) {
    const c = hex2rgb(hex);
    return `rgba(${c[0]},${c[1]},${c[2]},${al})`;
  }
  function hash(c, r, s) {
    let h = (c * 374761393 + r * 668265263 + s * 1442695040) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /* ---------------- 地图几何 ---------------- */
  const SQ3 = Math.sqrt(3);
  const HEX_CX = [], HEX_CY = [];
  for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i + 30); HEX_CX.push(Math.cos(a)); HEX_CY.push(Math.sin(a)); }
  // V24 性能：一次性预计算全部地块/省份中心的精确世界坐标，每帧热点不再做几十万次三角函数与对象分配
  let _geoPos = { key: '', cx: null, cy: null, px: null, py: null, provPath: null, pbox: null };
  function ensureGeo(st) {
    const key = (st.seed || 0) + '|' + st.cells.length + '|' + st.provinces.length;
    if (_geoPos.key === key && _geoPos.cx && _geoPos.cx.length === st.cells.length) return _geoPos;
    const n = st.cells.length;
    const cx = new Float64Array(n), cy = new Float64Array(n);
    for (let r = 0; r < ROWS; r++) {
      const y = MARGIN + 1.5 * HEX * r + HEX;
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        cx[i] = MARGIN + SQ3 * HEX * (c + 0.5 * (r & 1)) + SQ3 * HEX / 2;
        cy[i] = y;
      }
    }
    const px = new Float64Array(st.provinces.length), py = new Float64Array(st.provinces.length);
    for (const p of st.provinces) {
      const idx = p.r * COLS + p.c;
      px[p.id] = cx[idx] != null ? cx[idx] : (MARGIN + SQ3 * HEX * (p.c + 0.5 * (p.r & 1)) + SQ3 * HEX / 2);
      py[p.id] = cy[idx] != null ? cy[idx] : (MARGIN + 1.5 * HEX * p.r + HEX);
    }
    // V24：每个省的六边形并集预先烘焙为 Path2D（只算一次），底图/占领/小地图直接 fill(path)，避免大路径逐格拼装
    const provPath = new Array(st.provinces.length);
    const pbox = new Float32Array(st.provinces.length * 4);
    for (const p of st.provinces) {
      const pa = new Path2D();
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const ci of provCells(p)) {
        const cell = st.cells[ci];
        if (!cell || !cell.land) continue;
        const x = cx[ci], y = cy[ci];
        if (x - HEX < x0) x0 = x - HEX;
        if (y - HEX < y0) y0 = y - HEX;
        if (x + HEX > x1) x1 = x + HEX;
        if (y + HEX > y1) y1 = y + HEX;
        const rad = HEX + 0.55;
        for (let i = 0; i < 6; i++) {
          const qx = x + HEX_CX[i] * rad, qy = y + HEX_CY[i] * rad;
          if (i === 0) pa.moveTo(qx, qy); else pa.lineTo(qx, qy);
        }
      }
      provPath[p.id] = pa;
      pbox[p.id * 4] = x0; pbox[p.id * 4 + 1] = y0; pbox[p.id * 4 + 2] = x1; pbox[p.id * 4 + 3] = y1;
    }
    _geoPos = { key, cx, cy, px, py, provPath, pbox };
    return _geoPos;
  }
  function worldCenter(c, r) {
    return {
      x: MARGIN + SQ3 * HEX * (c + 0.5 * (r & 1)) + SQ3 * HEX / 2,
      y: MARGIN + 1.5 * HEX * r + HEX
    };
  }
  function hexPath(x, y, rad) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const px = x + HEX_CX[i] * rad, py = y + HEX_CY[i] * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  function cellAt(c, r) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
    const st = state || preview;
    return st ? st.cells[r * COLS + c] : null;
  }
  function neighborCell(c, r, i) {
    const dirs = (r & 1) ? DIRS_ODD : DIRS_EVEN;
    const d = dirs[i];
    return cellAt(c + d[0], r + d[1]);
  }
  function screenToHex(sx, sy) {
    const wx = (sx - view.panX) / view.scale;
    const wy = (sy - view.panY) / view.scale;
    const ox = MARGIN + Math.sqrt(3) * HEX / 2;
    const oy = MARGIN + HEX;
    const q0 = (Math.sqrt(3) / 3 * (wx - ox) - 1 / 3 * (wy - oy)) / HEX;
    const r0 = (2 / 3 * (wy - oy)) / HEX;
    let x = q0, z = r0, y = -x - z;
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    const col = rx + (rz - (rz & 1)) / 2;
    return { c: col, r: rz };
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    bindSheetDrag();
    canvas = $('#mapCanvas');
    ctx = canvas.getContext('2d');
    preview = E.newGame(null, SEED);
    if (!isMobile() && window.innerWidth < 1200) document.body.classList.add('left-collapsed');
    bindEvents();
    resize();
    fitView();
    renderStart();
    requestAnimationFrame(frame);
  }

  function resize() {
    if (!isMobile()) closeSheets();
    const area = $('#mapArea');
    if (!area) return;
    const r = area.getBoundingClientRect();
    const oldW = W, oldH = H;
    const cx = oldW ? (oldW / 2 - view.panX) / view.scale : 0;
    const cy = oldH ? (oldH / 2 - view.panY) / view.scale : 0;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(300, Math.round(r.width));
    H = Math.max(200, Math.round(r.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    if (autoFit) {
      fitView();
    } else if (oldW && oldH) {
      view.panX = W / 2 - cx * view.scale;
      view.panY = H / 2 - cy * view.scale;
      clampView();
    }
    dirty = true;
  }

  function visibleMapLeft() {
    if (isMobile() || document.body.classList.contains('left-collapsed')) return 0;
    const lp = $('#leftPanel');
    return lp ? lp.offsetWidth : 0;
  }
  function visibleMapWidth() {
    const rp = $('#rightPanel');
    const left = visibleMapLeft();
    const right = (document.body.classList.contains('right-overlay') && rp) ? rp.offsetWidth : 0;
    return Math.max(320, W - left - right);
  }
  function clampView() {
    const w = WORLD_W * view.scale, h = WORLD_H * view.scale;
    const left = visibleMapLeft();
    const visW = visibleMapWidth();
    view.panX = w <= visW ? left + (visW - w) / 2 : clamp(view.panX, left + visW - w, left);
    view.panY = h <= H ? (H - h) / 2 : clamp(view.panY, H - h, 0);
  }

  function fitView() {
    if (isMobile()) {
      const base = Math.max(W / WORLD_W, H / WORLD_H);
      view.scale = clamp(base * 1.42, 0.5, 1.6);
      let cx = WORLD_W / 2, cy = WORLD_H / 2;
      if (state && state.playerId && state.nations[state.playerId]) {
        const cap = state.provinces[state.nations[state.playerId].capital];
        if (cap) { const ctr = worldCenter(cap.c, cap.r); cx = ctr.x; cy = ctr.y; }
      }
      view.panX = W / 2 - cx * view.scale;
      view.panY = H / 2 - cy * view.scale;
    } else {
      const left = visibleMapLeft();
      const visW = visibleMapWidth();
      // 大战略开局：近距离落在首都周边，而不是把整块大陆缩成一张邮票
      const base = Math.max(visW / WORLD_W, H / WORLD_H) * 0.98;
      view.scale = clamp(base * 1.95, 0.82, 2.1);
      let cx = WORLD_W / 2, cy = WORLD_H / 2;
      if (state && state.playerId && state.nations[state.playerId]) {
        const cap = state.provinces[state.nations[state.playerId].capital];
        if (cap) { const ctr = worldCenter(cap.c, cap.r); cx = ctr.x; cy = ctr.y; }
      }
      view.panX = left + visW / 2 - cx * view.scale;
      view.panY = H / 2 - cy * view.scale;
    }
    autoFit = true;
    clampView();
    dirty = true;
  }

  function zoomAt(sx, sy, factor) {
    markViewMove();
    autoFit = false;
    const wx = (sx - view.panX) / view.scale;
    const wy = (sy - view.panY) / view.scale;
    const minS = Math.min(Math.max(W / WORLD_W, H / WORLD_H) * 0.9, 0.9);
    const ns = clamp(view.scale * factor, minS, 2.6);
    view.panX = sx - wx * ns;
    view.panY = sy - wy * ns;
    view.scale = ns;
    clampView();
    dirty = true;
  }

  /* ---------------- 绘制 ---------------- */
  function currentState() { return state || preview; }
  let _visCache = { key: '', lvls: null };
  function invalidateVisCache() { _visCache.key = ''; }
  function visLevels(st) {
    if (mode !== 'game' || !st || !st.playerId || st !== state) return null;
    const me = st.nations[st.playerId];
    if (!me) return null;
    let key = 'v|' + st.playerId + '|' + (st._ownRev || 0) + '|' + (st._ctrlRev || 0) + '|' + (me.alliances || []).join(',') + '|' + st.wars.map(w => w.att + '>' + w.def).join(',') + '|';
    for (const a of st.armies) if (a.owner === st.playerId && !a.dead) key += a.loc + ',';
    const nets = me.intel && me.intel.networks ? me.intel.networks : {};
    const revs = me.intel && me.intel.reveals ? me.intel.reveals : {};
    for (const k in nets) key += k + ':' + Math.round(nets[k].power || 0) + ':' + (revs[k] > st.turn ? 1 : 0) + ';';
    if (_visCache.key === key) return _visCache.lvls;
    const lvls = E.intelVisibilityMap ? E.intelVisibilityMap(st, st.playerId) : null;
    _visCache = { key, lvls };
    return lvls;
  }
  let _frameVisState = null, _frameVisLvls = null;
  function intelLv(st, p) {
    const lv = st === _frameVisState ? _frameVisLvls : visLevels(st);
    return lv ? (lv[p.id] == null ? 3 : lv[p.id]) : 3;
  }

  const GROUP_COLORS = { west: '#c9a45c', north: '#7f9fb5', east: '#a58bb5', south: '#c08a63', isles: '#4fb6c4' };
  function fillOf(p) {
    const st = currentState();
    const owner = st.nations[p.owner];
    const instCount = owner ? Object.keys(owner.institutionDone || {}).length : 0;
    const lvl = intelLv(st, p);
    const key = mapMode + '|' + p.owner + '|' + lvl + '|' + st.wars.length + ':' + (owner ? owner.alliances.length : 0) + '|' + p.dev + '|' + p.terrain + '|' + p.religion + '|' + p.culture + '|' + p.tradeGood + '|' + p.node + '|' + Math.round(p.unrest / 5) + '|' + instCount;
    if (p._fk === key) return p._fill;
    const ter = D.TERRAIN[p.terrain];
    let col;
    const intelMode = ['dev', 'religion', 'culture', 'trade', 'unrest', 'inst'].includes(mapMode);
    const needFull = ['dev', 'trade', 'unrest', 'inst'].includes(mapMode);
    const fogged = intelMode && (needFull ? lvl < 3 : lvl < 2);
    if (fogged) {
      col = mix('#343c44', ter.color, 0.20);
    } else if (mapMode === 'terrain') {
      col = mix(ter.color, owner.color, 0.10);
    } else if (mapMode === 'dev') {
      const t = clamp((p.dev - 20) / 120, 0, 1);
      col = t < 0.5 ? mix('#43382c', '#a8844f', t * 2) : mix('#a8844f', '#f0d79a', (t - 0.5) * 2);
    } else if (mapMode === 'religion') {
      const r = D.RELIGIONS[p.religion] || D.RELIGIONS.light;
      col = mix(r.color, ter.color, 0.18);
    } else if (mapMode === 'culture') {
      const c = D.CULTURES[p.culture] || D.CULTURES.ald;
      col = mix(GROUP_COLORS[c.group] || '#999', ter.color, 0.20);
    } else if (mapMode === 'node') {
      const nd = (D.TRADE_NODES || []).find(x => x.id === p.node);
      col = mix(nd ? nd.color : '#999', ter.color, 0.18);
    } else if (mapMode === 'trade') {
      const g = D.TRADE_GOODS[p.tradeGood] || D.TRADE_GOODS.grain;
      col = mix(g.color, ter.color, 0.18);
    } else if (mapMode === 'inst') {
      col = ['#4a3b2f', '#6f8f84', '#7fa8c4', '#d8b96a'][clamp(instCount, 0, 3)];
    } else if (mapMode === 'war') {
      const me = st.playerId;
      if (p.owner === me) col = mix('#d9b15f', ter.color, 0.15);
      else if (E.atWar(st, me, p.owner)) col = mix('#b85046', ter.color, 0.14);
      else if (E.areAllied(st, me, p.owner)) col = mix('#6f9d82', ter.color, 0.18);
      else col = mix('#5d6a72', ter.color, 0.30);
    } else if (mapMode === 'unrest') {
      const t = clamp(p.unrest / 55, 0, 1);
      col = mix('#3c6a50', '#c25a4f', t);
    } else {
      col = mute(owner.color, 0.13, 0.062);
    }
    col = shade(col, 0);
    p._fk = key; p._fill = col;
    return col;
  }


  let _riverCache = { key: '', paths: [], smooth: [] };
  function hexCorners(x, y, rad) {
    const out = [];
    for (let i = 0; i < 6; i++) out.push([x + HEX_CX[i] * rad, y + HEX_CY[i] * rad]);
    return out;
  }
  function starPath(x, y, outer, inner, points = 5, rot = -Math.PI / 2) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? inner : outer;
      const a = rot + i * Math.PI / points;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // V19：预烘焙海域分界线（两片海域之间的海上六角边）
  function drawSeaZoneLines(st) {
    const em = [[5, 0], [4, 5], [3, 4], [2, 3], [1, 2], [0, 1]];
    const geo = ensureGeo(st);
    ctx.save();
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const idx = r * COLS + c;
        const cell = st.cells[idx];
        if (cell && cell.land) continue;
        const zi = E.seaZoneIndex(c, r);
        const x = geo.cx[idx], y = geo.cy[idx];
        for (let i = 0; i < 6; i++) {
          const nb = neighborCell(c, r, i);
          if (!nb || nb.land) continue;
          const zj = E.seaZoneIndex(nb.c, nb.r);
          if (zj <= zi) continue;
          const [e0, e1] = em[i];
          ctx.moveTo(x + HEX_CX[e0] * HEX, y + HEX_CY[e0] * HEX);
          ctx.lineTo(x + HEX_CX[e1] * HEX, y + HEX_CY[e1] * HEX);
        }
      }
    }
    ctx.strokeStyle = 'rgba(190,224,232,.105)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([6, 8]);
    ctx.stroke();
    ctx.restore();
  }

  function drawOcean(st) {
    const geo = ensureGeo(st), gx = geo.cx, gy = geo.cy;
    // 大块深海色斑，不再按六边形平铺，避免“补丁海”
    for (const cell of st.cells) {
      if (cell.land) continue;
      const i = cell.idx, cx = gx[i], cy = gy[i];
      const h = hash(cell.c, cell.r, 31);
      if (h < 0.28) continue;
      ctx.beginPath();
      ctx.ellipse(cx, cy, HEX * (1.5 + h * 1.5), HEX * (0.9 + h * 0.7), h * Math.PI, 0, Math.PI * 2);
      ctx.fillStyle = h > 0.66 ? 'rgba(46,102,116,.065)' : 'rgba(1,7,11,.045)';
      ctx.fill();
    }
    // 经纬网：让海面像旧地图，而不是纯色
    ctx.save();
    ctx.strokeStyle = 'rgba(173,208,214,.055)';
    ctx.lineWidth = 0.65 / view.scale;
    ctx.beginPath();
    for (let x = MARGIN + HEX * 3; x < WORLD_W; x += HEX * 6) { ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_H); }
    for (let y = MARGIN + HEX * 3; y < WORLD_H; y += HEX * 6) { ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); }
    ctx.stroke();
    ctx.restore();
    // 远海暗流：长而缓的曲线，避免海面纯色空洞
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const y0 = 110 + i * 122;
      ctx.beginPath();
      ctx.moveTo(-40, y0);
      ctx.bezierCurveTo(WORLD_W * 0.3, y0 - 45, WORLD_W * 0.62, y0 + 52, WORLD_W + 40, y0 - 10);
      ctx.strokeStyle = i % 2 ? 'rgba(95,166,182,.045)' : 'rgba(140,198,208,.035)';
      ctx.lineWidth = i % 2 ? 1.4 / view.scale : 0.8 / view.scale;
      ctx.stroke();
    }
    ctx.restore();

    // 稀疏而有方向的浪纹
    ctx.save();
    ctx.strokeStyle = 'rgba(124,190,204,.13)';
    ctx.lineWidth = 1 / view.scale;
    for (const cell of st.cells) {
      if (cell.land) continue;
      const i = cell.idx, x = gx[i], y = gy[i];
      const h = hash(cell.c, cell.r, 11);
      if (h < 0.56) continue;
      ctx.beginPath();
      const wy = y + (h - 0.72) * HEX * 0.9;
      ctx.moveTo(x - HEX * 0.38, wy);
      ctx.quadraticCurveTo(x - HEX * 0.17, wy - 2.8, x + HEX * 0.03, wy);
      ctx.quadraticCurveTo(x + HEX * 0.21, wy + 2.5, x + HEX * 0.4, wy);
      ctx.stroke();
      if (h > 0.84) {
        ctx.beginPath();
        ctx.moveTo(x - HEX * 0.18, wy + 5);
        ctx.quadraticCurveTo(x, wy + 3, x + HEX * 0.2, wy + 5);
        ctx.strokeStyle = 'rgba(124,190,204,.055)';
        ctx.lineWidth = 0.8 / view.scale;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(124,190,204,.13)';
        ctx.lineWidth = 1 / view.scale;
      }
    }
    ctx.restore();
  }

  function drawSeaDecor() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const seas = [
      ['OCEANUS BOREALIS', 970, 92, 0, 30],
      ['MARE OCCIDENTALE', 148, 624, -Math.PI / 2, 26],
      ['MARE MERIDIANUM', 910, 1108, 0, 27],
      ['MARE ORIENTALE', 1846, 640, Math.PI / 2, 22]
    ];
    for (const [label, x, y, rot, size] of seas) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.font = `600 ${size}px "Cinzel","Noto Serif SC",serif`;
      ctx.strokeStyle = 'rgba(3,9,12,.14)';
      ctx.lineWidth = 2.5;
      ctx.strokeText(label, 0, 0);
      ctx.fillStyle = 'rgba(196,224,228,.095)';
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
    // 罗盘玫瑰
    const cx = 226, cy = 1014;
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(203,225,226,.14)';
    ctx.fillStyle = 'rgba(203,225,226,.10)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const long = i % 4 === 0 ? 32 : i % 2 === 0 ? 22 : 13;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * long, Math.sin(a) * long);
      ctx.stroke();
    }
    starPath(0, 0, 17, 4.5, 4, -Math.PI / 2);
    ctx.fillStyle = 'rgba(218,232,228,.20)';
    ctx.fill();
    ctx.fillStyle = 'rgba(218,232,228,.40)';
    ctx.font = '10px "Cinzel",serif';
    ctx.fillText('N', 0, -46);
    ctx.restore();
  }

  function drawRivers(st) {
    const key = st.seed + '|' + st.provinces.length + '|' + st.cells.length;
    if (_riverCache.key !== key) {
      const geo = ensureGeo(st);
      const byId = {}, coastal = new Set();
      for (const p of st.provinces) byId[p.id] = p;
      for (const cell of st.cells) {
        if (!cell.land || cell.pid < 0) continue;
        const dirs = (cell.r & 1) ? DIRS_ODD : DIRS_EVEN;
        for (let i = 0; i < 6; i++) {
          const d = dirs[i];
          const nr = cell.r + d[1], nc = cell.c + d[0];
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          const nb = st.cells[nr * COLS + nc];
          if (nb && !nb.land) { coastal.add(cell.pid); break; }
        }
      }
      const sources = st.provinces
        .filter(p => (p.terrain === 'mountains' || p.terrain === 'hills' || p.terrain === 'forest') && hash(p.c, p.r, 77) > 0.42)
        .sort((a, b) => hash(a.c, a.r, 91) - hash(b.c, b.r, 91))
        .slice(0, 20);
      const used = new Set(), paths = [], smooth = [];
      for (const src of sources) {
        if (used.has(src.id) || paths.length >= 14) continue;
        const parent = { [src.id]: -1 }, q = [src.id];
        let target = -1;
        while (q.length) {
          const cur = q.shift();
          if (cur !== src.id && coastal.has(cur)) { target = cur; break; }
          for (const nid of byId[cur].adj) {
            if (parent[nid] !== undefined || !byId[nid] || used.has(nid)) continue;
            parent[nid] = cur; q.push(nid);
          }
        }
        if (target < 0) continue;
        const path = [];
        for (let cur = target; cur !== -1; cur = parent[cur]) path.push(byId[cur]);
        path.reverse();
        if (path.length < 2) continue;
        path.forEach(p => used.add(p.id));
        const pi = paths.length;
        const raw = path.map(p => ({ x: geo.px[p.id], y: geo.py[p.id] }));
        paths.push(raw);
        smooth.push(raw.map((pt, i) => {
          if (i === 0 || i === raw.length - 1) return pt;
          const a = raw[i - 1], b = raw[i + 1];
          const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
          const off = (hash(i, pi, 61) - .5) * HEX * 0.62;
          return { x: pt.x - dy / len * off, y: pt.y + dx / len * off };
        }));
      }
      _riverCache = { key, paths, smooth };
    }
    if (!_riverCache.smooth.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of _riverCache.smooth) {
      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length - 1; i++) {
        const mx = (path[i].x + path[i + 1].x) / 2;
        const my = (path[i].y + path[i + 1].y) / 2;
        ctx.quadraticCurveTo(path[i].x, path[i].y, mx, my);
      }
      ctx.lineTo(path[path.length - 1].x, path[path.length - 1].y);
      ctx.strokeStyle = 'rgba(58,132,146,.13)';
      ctx.lineWidth = 4.6 / view.scale;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(82,140,154,.52)';
      ctx.lineWidth = 1.8 / view.scale;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(222,244,242,.13)';
      ctx.lineWidth = 0.66 / view.scale;
      ctx.stroke();
    }
    ctx.restore();
  }

  let _roadCache = { key: '', roads: [], nodes: [] };
  function roadCityRadius(lv) { return lv >= 3 ? 12.8 : lv === 2 ? 10.6 : 8.6; }
  function roadCityZoomFactor() { return 0.62 + 0.38 * clamp(view.scale, 0.45, 2.2); }
  function roadCityScreenR(lv) { return roadCityRadius(lv) * roadCityZoomFactor(); }
  function roadCityPeak(lv) { const R = roadCityRadius(lv); return R * (lv >= 3 ? 2.50 : lv === 2 ? 1.87 : 1.36); }
  function drawRoads(st) {
    let rc = 0, rsum = 0, rhash = 0;
    for (const p of st.provinces) if (p.road) { rc++; rsum += p.road; rhash = (rhash + p.road * ((p.id * 17 + 5) % 997)) | 0; }
    if (!rc) return;
    const key = st.seed + '|' + st.cells.length + '|' + rc + '|' + rsum + '|' + rhash;
    if (_roadCache.key !== key) {
      const geo = ensureGeo(st), roads = [], nodes = [];
      for (const p of st.provinces) {
        if (!p.road) continue;
        nodes.push([geo.px[p.id], geo.py[p.id], Math.min(3, p.road), p.id]);
        for (const nid of p.adj) {
          if (nid <= p.id) continue;
          const q = st.provinces[nid];
          if (q && q.road) roads.push([geo.px[p.id], geo.py[p.id], geo.px[q.id], geo.py[q.id], Math.min(3, Math.min(p.road, q.road))]);
        }
      }
      _roadCache = { key, roads, nodes };
    }
    if (!_roadCache.roads.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    // V28：道路是普通军队的生命线 —— 深色路bed + 浅金虚线，等级越高越粗
    for (let pass = 0; pass < 2; pass++) {
      for (const [ax, ay, bx, by, lv] of _roadCache.roads) {
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by);
        if (pass === 0) {
          ctx.setLineDash([]);
          ctx.strokeStyle = 'rgba(10,12,10,.42)';
          ctx.lineWidth = (2.0 + lv * 0.55) / view.scale;
        } else {
          ctx.setLineDash([4.5 / view.scale, 3.2 / view.scale]);
          ctx.strokeStyle = lv >= 2 ? 'rgba(248,226,176,.62)' : 'rgba(232,208,158,.46)';
          ctx.lineWidth = (0.95 + lv * 0.32) / view.scale;
        }
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // V29：每一个道路节点都是一座城 —— 城墙、箭楼、主堡与城门随道路等级（Lv.1 村镇 / Lv.2 堡垒城镇 / Lv.3 王城）升级
  function drawRoadCity(x, y, lv, s) {
    const R = roadCityRadius(lv);
    const dark = 'rgba(13,10,7,.9)';
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    const cy = -R * 0.08, rx = R * 0.94, ry = R * 0.35, h = R * 0.48;
    const roofCol = lv >= 3 ? '#bd5a3d' : lv === 2 ? '#a9513b' : '#8f5f4b';
    // 三级王城的暖色光晕
    if (lv >= 3) {
      const gl = ctx.createRadialGradient(0, -R * 0.35, 1, 0, -R * 0.1, R * 1.75);
      gl.addColorStop(0, 'rgba(255,214,132,.22)');
      gl.addColorStop(1, 'rgba(255,214,132,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, -R * 0.1, R * 1.75, 0, Math.PI * 2); ctx.fill();
    }
    // 落地阴影（遮住道路在城心的交汇点）
    ctx.beginPath(); ctx.ellipse(0, cy + h + ry * 0.62, rx * 1.10, ry * 0.74, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(3,7,9,.52)'; ctx.fill();

    const tower = (tx, baseY, w, hh, rh, gold) => {
      const tg = ctx.createLinearGradient(tx - w / 2, 0, tx + w / 2, 0);
      tg.addColorStop(0, '#e2cfa3'); tg.addColorStop(.52, '#cbb384'); tg.addColorStop(1, '#8e7657');
      ctx.fillStyle = tg; ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.65, R * 0.075);
      ctx.beginPath(); ctx.rect(tx - w / 2, baseY - hh, w, hh); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(48,34,20,.20)';
      ctx.fillRect(tx + w * 0.06, baseY - hh + w * 0.10, w * 0.44, hh - w * 0.10);
      // 尖顶
      ctx.beginPath(); ctx.moveTo(tx - w * 0.66, baseY - hh); ctx.lineTo(tx, baseY - hh - rh); ctx.lineTo(tx + w * 0.66, baseY - hh); ctx.closePath();
      ctx.fillStyle = roofCol; ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.6, R * 0.065); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx - w * 0.52, baseY - hh); ctx.lineTo(tx, baseY - hh - rh); ctx.lineTo(tx - w * 0.05, baseY - hh); ctx.closePath();
      ctx.fillStyle = 'rgba(255,214,160,.30)'; ctx.fill();
      if (gold) {
        ctx.beginPath(); ctx.arc(tx, baseY - hh - rh - R * 0.05, Math.max(1, R * 0.10), 0, Math.PI * 2);
        ctx.fillStyle = '#f4d489'; ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.45, R * 0.05); ctx.stroke();
      }
      // 亮灯窗
      ctx.fillStyle = 'rgba(255,224,150,.96)';
      ctx.fillRect(tx - w * 0.13, baseY - hh * 0.56, w * 0.26, Math.max(1.2, w * 0.34));
    };

    // 后排建筑（在城墙之后）
    if (lv >= 2) {
      tower(-R * 0.58, cy + ry * 0.25, R * 0.27, lv >= 3 ? R * 1.34 : R * 1.08, lv >= 3 ? R * 0.46 : R * 0.40, false);
      tower( R * 0.58, cy + ry * 0.25, R * 0.27, lv >= 3 ? R * 1.34 : R * 1.08, lv >= 3 ? R * 0.46 : R * 0.40, false);
    } else {
      tower(-R * 0.43, cy + ry * 0.22, R * 0.31, R * 0.72, R * 0.34, false);
      tower( R * 0.43, cy + ry * 0.22, R * 0.31, R * 0.68, R * 0.32, false);
    }
    const keepW = R * (lv >= 3 ? 0.50 : lv === 2 ? 0.46 : 0.44);
    const keepH = R * (lv >= 3 ? 1.76 : lv === 2 ? 1.36 : 0.94);
    const keepRoof = R * (lv >= 3 ? 0.58 : lv === 2 ? 0.48 : 0.40);
    tower(0, cy + ry * 0.28, keepW, keepH, keepRoof, lv >= 3);
    // 三级王城：主堡旗杆
    if (lv >= 3) {
      const topY = cy + ry * 0.28 - keepH - keepRoof;
      ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.55, R * 0.055);
      ctx.beginPath(); ctx.moveTo(0, topY - R * 0.02); ctx.lineTo(0, topY - R * 0.42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, topY - R * 0.40); ctx.lineTo(R * 0.32, topY - R * 0.31); ctx.lineTo(0, topY - R * 0.20); ctx.closePath();
      ctx.fillStyle = '#e8b75f'; ctx.fill(); ctx.strokeStyle = 'rgba(58,34,10,.6)'; ctx.lineWidth = Math.max(.35, R * 0.04); ctx.stroke();
    }

    // 城墙主体（圆弧带）
    const wg = ctx.createLinearGradient(0, cy, 0, cy + h + ry);
    wg.addColorStop(0, '#dcc89c'); wg.addColorStop(.55, '#b79d72'); wg.addColorStop(1, '#77613f');
    ctx.beginPath();
    ctx.ellipse(0, cy + h, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(-rx, cy); ctx.lineTo(rx, cy); ctx.closePath();
    ctx.fillStyle = wg; ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.7, R * 0.075); ctx.stroke();
    // 砖缝
    ctx.strokeStyle = 'rgba(62,45,27,.24)'; ctx.lineWidth = Math.max(.4, R * 0.04);
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath(); ctx.ellipse(0, cy + h * i / 3, rx, ry, 0, 0.16, Math.PI - 0.16); ctx.stroke();
    }
    // 城墙顶面 + 内院
    ctx.beginPath(); ctx.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#e8d6ae'; ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.7, R * 0.075); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, cy, rx * 0.80, ry * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#7d6848'; ctx.fill();

    // 城垛
    const nC = lv >= 3 ? 9 : lv === 2 ? 7 : 5;
    for (let i = 0; i < nC; i++) {
      const a = Math.PI * (0.10 + 0.80 * i / (nC - 1));
      const bx = Math.cos(a) * rx * 0.96, by = cy + Math.sin(a) * ry * 0.86;
      ctx.fillStyle = '#e4d1a8'; ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.45, R * 0.048);
      ctx.beginPath(); ctx.rect(bx - R * 0.085, by - R * 0.14, R * 0.17, R * 0.19); ctx.fill(); ctx.stroke();
    }
    // 城门（拱门 + 木门 + 门栅）
    const gy = cy + h + ry * 0.86;
    const gw = R * (lv >= 3 ? 0.40 : 0.34), gh = R * (lv >= 3 ? 0.46 : lv === 2 ? 0.42 : 0.38);
    ctx.beginPath();
    ctx.moveTo(-gw / 2, gy); ctx.lineTo(-gw / 2, gy - gh * 0.46);
    ctx.quadraticCurveTo(0, gy - gh * 1.24, gw / 2, gy - gh * 0.46);
    ctx.lineTo(gw / 2, gy); ctx.closePath();
    ctx.fillStyle = '#241b12'; ctx.fill(); ctx.strokeStyle = 'rgba(244,214,154,.42)'; ctx.lineWidth = Math.max(.45, R * 0.045); ctx.stroke();
    ctx.fillStyle = 'rgba(112,78,44,.85)'; ctx.fillRect(-gw * 0.32, gy - gh * 0.42, gw * 0.64, gh * 0.42);
    ctx.strokeStyle = 'rgba(30,20,10,.55)'; ctx.lineWidth = Math.max(.35, R * 0.035);
    for (const k of [-0.16, 0, 0.16]) { ctx.beginPath(); ctx.moveTo(gw * k, gy - gh * 0.42); ctx.lineTo(gw * k, gy); ctx.stroke(); }

    // 两侧角楼（Lv.2+）
    if (lv >= 2) {
      const turret = (tx, ty) => {
        const tg = ctx.createLinearGradient(tx - R * 0.16, 0, tx + R * 0.16, 0);
        tg.addColorStop(0, '#e0cca0'); tg.addColorStop(.55, '#c7af80'); tg.addColorStop(1, '#8c7455');
        ctx.fillStyle = tg; ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.6, R * 0.065);
        ctx.beginPath(); ctx.rect(tx - R * 0.15, ty - R * 0.40, R * 0.30, R * 0.48); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(tx, ty - R * 0.40, R * 0.15, R * 0.075, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#e8d6ae'; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(tx - R * 0.20, ty - R * 0.42); ctx.lineTo(tx, ty - R * 0.82); ctx.lineTo(tx + R * 0.20, ty - R * 0.42); ctx.closePath();
        ctx.fillStyle = roofCol; ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = Math.max(.55, R * 0.06); ctx.stroke();
        ctx.fillStyle = 'rgba(255,224,150,.95)'; ctx.fillRect(tx - R * 0.06, ty - R * 0.30, R * 0.12, Math.max(1, R * 0.15));
      };
      const ty = cy + h * 0.78 + ry * 0.72;
      turret(-rx * 0.84, ty); turret(rx * 0.84, ty);
    }
    ctx.restore();
  }

  function drawRoadCities(st) {
    if (view.scale < 0.42 || !_roadCache.nodes || !_roadCache.nodes.length) return;
    const s = roadCityZoomFactor() / view.scale;
    const x0 = (-view.panX) / view.scale - 28, x1 = (W - view.panX) / view.scale + 28;
    const y0 = (48 - view.panY) / view.scale - 28, y1 = (H - view.panY) / view.scale + 28;
    for (const [x, y, lv] of _roadCache.nodes) {
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      drawRoadCity(x, y, lv, s);
    }
  }

  function drawCapitals(st) {
    const showName = view.scale > 0.50;
    const placed = [];
    const fsS = 8.6;
    const geo = ensureGeo(st);
    const capList = Object.values(st.nations).filter(n => n.alive && st.provinces[n.capital]);
    if (st.playerId && st.nations[st.playerId]) capList.sort((a, b) => (b.id === st.playerId ? 1 : 0) - (a.id === st.playerId ? 1 : 0));
    for (const n of capList) {
      const p = st.provinces[n.capital];
      const s = 1 / view.scale;
      const hasCity = (p.road || 0) > 0;
      const cityR = hasCity ? roadCityScreenR(Math.min(3, p.road)) : 0;
      const cityPeak = hasCity ? roadCityPeak(Math.min(3, p.road)) * roadCityZoomFactor() : 0;
      const x = hasCity ? geo.px[p.id] : geo.px[p.id] - HEX * 0.38;
      const y = hasCity ? geo.py[p.id] - (cityPeak + 8.5) / view.scale : geo.py[p.id] - HEX * 0.42;
      const labelY = hasCity ? geo.py[p.id] + (cityR * 0.62 + 9.5) / view.scale : y + 12 * s;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 7.5 * s, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,12,14,.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(244,218,158,.55)';
      ctx.lineWidth = 0.9 * s;
      ctx.stroke();
      starPath(x, y, 4.4 * s, 1.9 * s);
      ctx.fillStyle = 'rgba(248,226,172,.96)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,42,18,.55)';
      ctx.lineWidth = 0.45 * s;
      ctx.stroke();
      if (showName || n.id === st.playerId) {
        const label = p.name;
        const sx = x * view.scale + view.panX, sy = labelY * view.scale + view.panY;
        const tw = Math.max(22, label.length * fsS * 0.98 + 8), th = fsS + 5;
        const rect = [sx - tw / 2, sy - th / 2, sx + tw / 2, sy + th / 2];
        const collide = placed.some(q => rect[0] < q[2] && rect[2] > q[0] && rect[1] < q[3] && rect[3] > q[1]);
        if (!collide || n.id === st.playerId) {
          if (collide) {
            const i = placed.findIndex(q => rect[0] < q[2] && rect[2] > q[0] && rect[1] < q[3] && rect[3] > q[1]);
            if (i >= 0) placed.splice(i, 1);
          }
          placed.push(rect);
          ctx.font = `600 ${fsS * s}px "Noto Serif SC","Songti SC",serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(3,8,10,.75)';
          ctx.lineWidth = 1.8 * s;
          ctx.strokeText(label, x, labelY);
          ctx.fillStyle = 'rgba(246,236,214,.86)';
          ctx.fillText(label, x, labelY);
        }
      }
      ctx.restore();
    }
  }


  function drawTowns(st) {
    if (view.scale < 0.50) return;
    const geo = ensureGeo(st);
    const caps = new Set();
    for (const n of Object.values(st.nations)) if (n.alive && n.capital != null) caps.add(n.capital);
    const occupied = new Set();
    for (const a of st.armies) if (!a.dead && (!st.playerId || E.armyVisibleTo(st, st.playerId, a))) occupied.add(a.loc);
    const s = 1 / view.scale;
    const detailed = view.scale > 0.92;
    const twx0 = (-view.panX) / view.scale - HEX, twx1 = (W - view.panX) / view.scale + HEX;
    const twy0 = (48 - view.panY) / view.scale - HEX, twy1 = (H - view.panY) / view.scale + HEX;
    const visibleP = st.playerId != null;
    for (const p of st.provinces) {
      const cx = geo.px[p.id], cy = geo.py[p.id];
      if (cx < twx0 || cx > twx1 || cy < twy0 || cy > twy1) continue;
      if (caps.has(p.id) || occupied.has(p.id)) continue;
      if (p.road) continue; // V29：道路节点已绘制为城池
      if (visibleP && intelLv(st, p) < 3) continue;
      const x = cx + HEX * 0.12, y = cy + HEX * 0.10;
      const sx = x * view.scale + view.panX, sy = y * view.scale + view.panY;
      if (sx < 4 || sx > W - 4 || sy < 50 || sy > H - 4) continue;
      if (!detailed || p.dev < 30) {
        ctx.beginPath();
        ctx.arc(x, y, (detailed ? 2.1 : 1.55) * s, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244,228,194,.46)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(8,14,15,.45)';
        ctx.lineWidth = .5 * s;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(10,15,16,.62)';
        roundRect(ctx, x - 4.2 * s, y - 1.2 * s, 8.4 * s, 4.6 * s, .7 * s);
        ctx.fill();
        ctx.fillStyle = 'rgba(241,226,195,.80)';
        ctx.fillRect(x - 2.7 * s, y, 1.9 * s, 2.0 * s);
        ctx.fillRect(x - .3 * s, y - 1.1 * s, 2.9 * s, 3.1 * s);
        ctx.fillStyle = 'rgba(230,199,132,.85)';
        ctx.fillRect(x + .4 * s, y - .3 * s, .8 * s, .8 * s);
      }
    }
  }


  function drawProvinceNames(st) {
    if (view.scale < 0.50) return;
    const caps = new Set();
    for (const n of Object.values(st.nations)) if (n.alive && n.capital != null) caps.add(n.capital);
    const occupied = new Set(st.armies.filter(a => !a.dead && (!st.playerId || E.armyVisibleTo(st, st.playerId, a))).map(a => a.loc));
    const maxLabels = view.scale < 0.9 ? 90 : 230;
    const fsScreen = view.scale > 1.0 ? 7.4 : 7.1;
    const fs = fsScreen / view.scale;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `500 ${fs}px "Noto Serif SC","Songti SC",serif`;
    const placed = [];
    const lowZoom = view.scale < 1.0;
    const nwx0 = (-view.panX) / view.scale - HEX * 2, nwx1 = (W - view.panX) / view.scale + HEX * 2;
    const nwy0 = (46 - view.panY) / view.scale - HEX * 2, nwy1 = (H - view.panY) / view.scale + HEX * 2;
    const geo = ensureGeo(st);
    const candidates = [];
    for (const p of st.provinces) {
      const cx = geo.px[p.id], cy = geo.py[p.id];
      if (cx < nwx0 || cx > nwx1 || cy < nwy0 || cy > nwy1) continue;
      if (caps.has(p.id) || occupied.has(p.id) || p.dev < (lowZoom ? 45 : 22)) continue;
      if (st.playerId && intelLv(st, p) < 2) continue;
      candidates.push(p);
    }
    candidates.sort((a, b) => b.dev - a.dev);
    for (const p of candidates) {
      if (placed.length >= maxLabels) break;
      const cx = geo.px[p.id], cy = geo.py[p.id];
      const sx = cx * view.scale + view.panX, sy = cy * view.scale + view.panY;
      if (sx < 28 || sx > W - 28 || sy < 58 || sy > H - 26) continue;
      const tw = Math.max(13, p.name.length * fsScreen * 0.96);
      const th = fsScreen + 3;
      const r = [sx - tw / 2, sy - th / 2, sx + tw / 2, sy + th / 2];
      let hit = false;
      for (const q of placed) {
        if (r[0] < q[2] && r[2] > q[0] && r[1] < q[3] + .8 && r[3] > q[1] - .8) { hit = true; break; }
      }
      if (hit) continue;
      placed.push(r);
      const y = cy + (p.road ? (roadCityScreenR(Math.min(3, p.road)) * 0.62 + 8.2) : 4.2) / view.scale;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(3,8,10,.58)';
      ctx.lineWidth = 1.6 / view.scale;
      ctx.strokeText(p.name, cx, y);
      ctx.fillStyle = view.scale > 1.0 ? 'rgba(247,238,216,.70)' : 'rgba(247,238,216,.66)';
      ctx.fillText(p.name, cx, y);
    }
  }

  let _landCache = { key: '', canvas: null };
  function hexPathOn(c, x, y, rad) {
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const px = x + HEX_CX[i] * rad, py = y + HEX_CY[i] * rad;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
  }
  function addHexPath(c, x, y, rad) {
    for (let i = 0; i < 6; i++) {
      const px = x + HEX_CX[i] * rad, py = y + HEX_CY[i] * rad;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
  }
  /* ===== V22 多格省份地图辅助 ===== */
  const CELL_EM = [[5, 0], [4, 5], [3, 4], [2, 3], [1, 2], [0, 1]];
  function provCells(p) { return (p.cells && p.cells.length) ? p.cells : [p.r * COLS + p.c]; }
  function cellNeighbor(st, cell, i) {
    const d = (cell.r & 1) ? DIRS_ODD : DIRS_EVEN;
    const nc = cell.c + d[i][0], nr = cell.r + d[i][1];
    if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) return null;
    return st.cells[nr * COLS + nc];
  }
  // 把一个省的全部成员格加入当前路径
  function fillProvincePath(g, st, p, grow) {
    const growBy = grow || 0, geo = ensureGeo(st);
    for (const ci of provCells(p)) {
      const cell = st.cells[ci];
      if (!cell || !cell.land) continue;
      addHexPath(g, geo.cx[ci], geo.cy[ci], HEX + growBy);
    }
  }
  // 沿邻省边界描出多格省份的外轮廓（不暴露内部蜂窝线）
  function traceProvinceOutline(g, st, p) {
    const geo = ensureGeo(st), cx = geo.cx, cy = geo.cy;
    for (const ci of provCells(p)) {
      const cell = st.cells[ci];
      if (!cell || !cell.land) continue;
      const x = cx[ci], y = cy[ci];
      for (let i = 0; i < 6; i++) {
        const nb = cellNeighbor(st, cell, i);
        if (nb && nb.land && nb.pid === p.id) continue;
        const [a, b] = CELL_EM[i];
        g.moveTo(x + HEX_CX[a] * HEX, y + HEX_CY[a] * HEX);
        g.lineTo(x + HEX_CX[b] * HEX, y + HEX_CY[b] * HEX);
      }
    }
  }
  // 某国全部陆地外沿（海岸 + 国界）边段，用于地图选国高亮
  function ownerBorderSegs(st, ownerId) {
    const out = [], geo = ensureGeo(st), cx = geo.cx, cy = geo.cy;
    for (const cell of st.cells) {
      if (!cell.land || cell.pid < 0) continue;
      const p = st.provinces[cell.pid];
      if (!p || p.owner !== ownerId) continue;
      const ci = cell.idx, x = cx[ci], y = cy[ci];
      for (let i = 0; i < 6; i++) {
        const nb = cellNeighbor(st, cell, i);
        const np = nb && nb.land && nb.pid >= 0 ? st.provinces[nb.pid] : null;
        if (np && np.owner === ownerId) continue;
        const [a, b] = CELL_EM[i];
        out.push([x + HEX_CX[a] * HEX, y + HEX_CY[a] * HEX, x + HEX_CX[b] * HEX, y + HEX_CY[b] * HEX]);
      }
    }
    return out;
  }
  // 省界短虚线：版图几何静态，烘焙成 Path2D 一次，每帧只描边
  let _provEdge = { key: '', path: null };
  function provinceEdgePath(st) {
    const key = (st.seed || 0) + '|' + st.cells.length + '|' + st.provinces.length;
    if (_provEdge.key === key && _provEdge.path) return _provEdge.path;
    const path = new Path2D(), geo = ensureGeo(st), cx = geo.cx, cy = geo.cy;
    for (const cell of st.cells) {
      if (!cell.land || cell.pid < 0) continue;
      const ci = cell.idx, x = cx[ci], y = cy[ci];
      for (let i = 0; i < 6; i++) {
        const nb = cellNeighbor(st, cell, i);
        if (!nb || !nb.land || nb.pid <= cell.pid) continue;
        const [a, b] = CELL_EM[i];
        const ax = x + HEX_CX[a] * HEX, ay = y + HEX_CY[a] * HEX;
        const bx = x + HEX_CX[b] * HEX, by = y + HEX_CY[b] * HEX;
        path.moveTo(ax + (bx - ax) * .26, ay + (by - ay) * .26);
        path.lineTo(ax + (bx - ax) * .74, ay + (by - ay) * .74);
      }
    }
    _provEdge = { key, path };
    return path;
  }
  // V24：省界短虚线只随地图几何变化，每局烘焙一次成世界画布；各模式/归属/视口重建静态场景时只贴一张图，不再反复处理 4 万段路径
  let _provEdgeLayer = { key: '', canvas: null };
  function provinceEdgeLayer(st) {
    const key = (st.seed || 0) + '|' + st.cells.length + '|' + st.provinces.length;
    if (_provEdgeLayer.key === key && _provEdgeLayer.canvas) return _provEdgeLayer.canvas;
    const S = 0.8;
    const cv = document.createElement('canvas');
    cv.width = Math.round(WORLD_W * S); cv.height = Math.round(WORLD_H * S);
    const c = cv.getContext('2d');
    c.scale(S, S);
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(7,12,15,.17)';
    c.lineWidth = 0.58;
    c.stroke(provinceEdgePath(st));
    _provEdgeLayer = { key, canvas: cv };
    return cv;
  }

  // ===== V24：底图拆分缓存 =====
  // 政治/地形等底图仅随归属变化重烘；地貌晕染+山脊+纸纹是静态细节层只烘一次；占领斜纹单独低分辨率叠加，不再随每次占领变动重做全图。
  const LAND_LS = 0.70;
  const DETAIL_S = 0.64;
  let _landLayers = [];
  let _landPool = [];
  let _lastLandPatch = null;
  let _landUse = 0;
  let _landDetailCache = { key: '', canvas: null };
  let _occCache = { key: '', canvas: null, ctx: null, w: 0, h: 0 };

  function landDetailLayer(st) {
    const key = st.seed + '|' + st.cells.length + '|' + st.provinces.length + '|d4';
    if (_landDetailCache.key === key && _landDetailCache.canvas) return _landDetailCache.canvas;
    const geo = ensureGeo(st), gx = geo.cx, gy = geo.cy;
    const ds = DETAIL_S;
    const cv = document.createElement('canvas');
    cv.width = Math.round(WORLD_W * ds); cv.height = Math.round(WORLD_H * ds);
    const c = cv.getContext('2d');
    c.scale(ds, ds);
    // 地貌色斑与山脊晕染（先在 0.38 低分辨率画布上绘制，保留柔和质感）
    const WASH = {
      mountains: [['rgba(54,54,46,.24)', 1, 3.8]],
      forest: [['rgba(25,58,38,.21)', 1, 3.4]],
      hills: [['rgba(103,87,56,.17)', 1, 3.1]],
      farmland: [['rgba(201,181,96,.13)', 1, 3.0]],
      marsh: [['rgba(37,87,84,.18)', 1, 3.1]],
      desert: [['rgba(189,149,86,.15)', 1, 3.3]],
      tundra: [['rgba(214,228,222,.13)', 1, 3.0]],
      plains: [['rgba(120,142,78,.08)', 1, 2.8]]
    };
    const WS2 = 0.38;
    const wcv = document.createElement('canvas');
    wcv.width = Math.round(WORLD_W * WS2); wcv.height = Math.round(WORLD_H * WS2);
    const wg = wcv.getContext('2d');
    wg.scale(WS2, WS2);
    wg.globalAlpha = 0.58;
    for (const cell of st.cells) {
      if (!cell.land || cell.pid < 0) continue;
      if (hash(cell.c, cell.r, 599) > 0.22) continue;
      const ci = cell.idx, cx = gx[ci], cy = gy[ci];
      const wash = WASH[cell.terrain] || [['rgba(120,140,80,.06)', 2, 1.25]];
      for (const [col, num, scale] of wash) {
        for (let k = 0; k < num; k++) {
          const ox = cx + (hash(cell.c, cell.r, 501 + k) - .5) * HEX * 1.1;
          const oy = cy + (hash(cell.c, cell.r, 511 + k) - .5) * HEX * 1.1;
          const rx = HEX * scale * (0.65 + hash(cell.c, cell.r, 521 + k) * .65);
          const ry = rx * (0.58 + hash(cell.c, cell.r, 531 + k) * .42);
          const rr = Math.max(rx, ry);
          const grd = wg.createRadialGradient(ox, oy, 0, ox, oy, rr);
          const clear = col.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgba($1,$2,$3,0)');
          grd.addColorStop(0, col);
          grd.addColorStop(.55, col);
          grd.addColorStop(1, clear);
          wg.fillStyle = grd;
          wg.beginPath();
          wg.ellipse(ox, oy, rx, ry, hash(cell.c, cell.r, 541 + k) * Math.PI, 0, Math.PI * 2);
          wg.fill();
        }
      }
    }
    wg.globalAlpha = 1;
    wg.lineCap = 'round';
    for (const cell of st.cells) {
      if (!cell.land || cell.terrain !== 'mountains') continue;
      const ci = cell.idx, ax = gx[ci], ay = gy[ci];
      for (const di of [0, 5]) {
        const nb = cellNeighbor(st, cell, di);
        if (!nb || !nb.land || nb.terrain !== 'mountains') continue;
        const ni = nb.r * COLS + nb.c;
        if (ni <= ci) continue;
        const bx = gx[ni], by = gy[ni];
        wg.beginPath();
        wg.moveTo(ax, ay);
        wg.quadraticCurveTo((ax + bx) / 2 + (hash(ci, ni, 9) - .5) * HEX * .4, (ay + by) / 2 + (hash(ci, ni, 19) - .5) * HEX * .4, bx, by);
        wg.strokeStyle = 'rgba(34,35,29,.13)'; wg.lineWidth = 17; wg.stroke();
        wg.strokeStyle = 'rgba(34,35,29,.07)'; wg.lineWidth = 7; wg.stroke();
        wg.strokeStyle = 'rgba(238,229,204,.09)'; wg.lineWidth = 2.4; wg.stroke();
      }
    }
    c.imageSmoothingEnabled = true;
    c.drawImage(wcv, 0, 0, WORLD_W, WORLD_H);
    // 纸面颗粒
    for (const cell of st.cells) {
      if (!cell.land || cell.pid < 0) continue;
      const ci = cell.idx, cx = gx[ci], cy = gy[ci];
      const nDots = 1 + Math.floor(hash(cell.c, cell.r, 42) * 2);
      for (let i = 0; i < nDots; i++) {
        const hx = hash(cell.c, cell.r, 50 + i), hy = hash(cell.c, cell.r, 70 + i);
        c.beginPath();
        c.arc(cx + (hx - 0.5) * HEX * 1.45, cy + (hy - 0.5) * HEX * 1.45, 0.8 + hx * 1.6, 0, Math.PI * 2);
        c.fillStyle = hx > 0.52 ? 'rgba(255,246,220,.095)' : 'rgba(7,13,12,.09)';
        c.fill();
      }
    }
    _landDetailCache = { key, canvas: cv };
    return cv;
  }

  function occupationLayer(st) {
    if (st !== state || !st.nations) return null;
    let hasOcc = false;
    for (const p of st.provinces) {
      if (p.controller === p.owner) continue;
      if (st.playerId && intelLv(st, p) < 2) continue;
      hasOcc = true; break;
    }
    if (!hasOcc) return null;
    const key = st.seed + '|' + (st._ownRev || 0) + '|' + (st._ctrlRev || 0) + '|' + (st.playerId || '') + '|' + (_visCache.key || '');
    if (_occCache.key === key && _occCache.canvas) return _occCache.canvas;
    const OS = 0.55;
    const cw = Math.round(WORLD_W * OS), ch = Math.round(WORLD_H * OS);
    if (!_occCache.canvas || _occCache.w !== cw || _occCache.h !== ch) {
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      _occCache = { key: '', canvas: cv, ctx: cv.getContext('2d'), w: cw, h: ch };
    }
    const c = _occCache.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cw, ch);
    c.setTransform(OS, 0, 0, OS, 0, 0);
    const geo = ensureGeo(st), provPath = geo.provPath, pbox = geo.pbox;
    c.lineWidth = 1.6;
    for (const p of st.provinces) {
      if (p.controller === p.owner) continue;
      if (st.playerId && intelLv(st, p) < 2) continue;
      const cn = st.nations[p.controller];
      if (!cn) continue;
      const b = p.id * 4;
      const x0 = pbox[b] - (pbox[b + 3] - pbox[b + 1]), y0 = pbox[b + 1], x1 = pbox[b + 2], y1 = pbox[b + 3];
      c.save();
      c.clip(provPath[p.id]);
      c.strokeStyle = rgba(cn.color, 0.34);
      c.beginPath();
      for (let x = x0; x <= x1; x += 6.5) { c.moveTo(x, y0); c.lineTo(x + (y1 - y0), y1); }
      c.stroke();
      c.restore();
    }
    _occCache.key = key;
    return _occCache.canvas;
  }

  let _ownerPathCache = { key: '', paths: null };
  function _ownerPathFor(st, ownerId, geo) {
    const key = st.seed + '|' + (st._ownRev || 0) + '|' + st.provinces.length + '|' + st.cells.length;
    if (_ownerPathCache.key !== key || !_ownerPathCache.paths) {
      const map = new Map();
      for (const p of st.provinces) {
        if (!p.cells || !p.cells.length) continue;
        let pa = map.get(p.owner);
        if (!pa) { pa = new Path2D(); map.set(p.owner, pa); }
        pa.addPath(geo.provPath[p.id]);
      }
      _ownerPathCache = { key, paths: map };
    }
    return _ownerPathCache.paths.get(ownerId) || new Path2D();
  }

  function landLayer(st) {
    _lastLandPatch = null;
    const intelMode = ['dev', 'religion', 'culture', 'trade', 'unrest', 'inst'].includes(mapMode);
    if (intelMode && st === state) visLevels(st);
    let sig;
    if (mapMode === 'dev') sig = st.provinces.map(p => p.dev).join(',');
    else if (mapMode === 'religion') sig = st.provinces.map(p => p.religion).join(',');
    else if (mapMode === 'culture') sig = st.provinces.map(p => p.culture).join(',');
    else if (mapMode === 'trade') sig = st.provinces.map(p => p.tradeGood).join(',');
    else if (mapMode === 'node') sig = st.provinces.map(p => p.node).join(',');
    else if (mapMode === 'unrest') sig = st.provinces.map(p => Math.round(p.unrest / 5)).join(',');
    else if (mapMode === 'inst') sig = Object.values(st.nations).map(n => Object.keys(n.institutionDone || {}).length).join('') + '|' + (st._ownRev || 0);
    else if (mapMode === 'war') sig = (st._ownRev || 0) + '|' + st.playerId + '|' + st.wars.map(w => w.att + '>' + w.def).join(',') + '|' + Object.values(st.nations).map(n => (n.alliances || []).join(',')).join('|');
    else if (mapMode === 'political') sig = 'own' + (st._ownRev || 0);
    else if (mapMode === 'terrain') sig = 'own' + (st._ownRev || 0);
    else sig = 'own' + (st._ownRev || 0);
    const ownOnly = mapMode === 'political' || mapMode === 'terrain';
    const key = st.seed + '|' + mapMode + '|' + st.provinces.length + '|' + (ownOnly ? '' : (st.playerId || '')) + '|' + (intelMode ? (_visCache.key || '') : '') + '|' + sig;
    for (const ent of _landLayers) if (ent.key === key) { ent.used = ++_landUse; return ent.canvas; }
    const geo = ensureGeo(st), gx = geo.cx, gy = geo.cy;
    const LS = LAND_LS;
    const lw = Math.round(WORLD_W * LS), lh = Math.round(WORLD_H * LS);
    // V24：政治图按省增量修补——和约割让通常只改动若干省，无需重烘整张 2960×1730 底图
    if (mapMode === 'political') {
      const baseKey = st.seed + '|political|' + st.provinces.length + '|||';
      let prev = null;
      for (const ent of _landLayers) if (ent.polyBase === baseKey && ent.owners && ent.owners.length === st.provinces.length) { if (!prev || ent.used > prev.used) prev = ent; }
      if (prev) {
        const changed = [];
        const ownersOld = prev.owners;
        for (const p of st.provinces) if (ownersOld[p.id] !== p.owner) changed.push(p.id);
        if (changed.length > 0 && changed.length <= 140) {
          let pbx0 = 1e9, pby0 = 1e9, pbx1 = -1e9, pby1 = -1e9;
          for (const pid of changed) {
            const b0 = pid * 4;
            if (geo.pbox[b0] < pbx0) pbx0 = geo.pbox[b0];
            if (geo.pbox[b0 + 1] < pby0) pby0 = geo.pbox[b0 + 1];
            if (geo.pbox[b0 + 2] > pbx1) pbx1 = geo.pbox[b0 + 2];
            if (geo.pbox[b0 + 3] > pby1) pby1 = geo.pbox[b0 + 3];
          }
          _lastLandPatch = { rev: st._ownRev || 0, ids: changed.slice(), box: [pbx0, pby0, pbx1, pby1] };
          const pc = prev.canvas.getContext('2d');
          pc.setTransform(1, 0, 0, 1, 0, 0);
          pc.globalAlpha = 1; pc.globalCompositeOperation = 'source-over'; pc.shadowBlur = 0;
          pc.scale(LS, LS);
          const detail = landDetailLayer(st);
          const provPath = geo.provPath;
          const shadeCache = {};
          const shadeOf = (oid) => {
            if (oid in shadeCache) return shadeCache[oid];
            let cx = 0, cy = 0, cnt = 0, minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
            for (const q of st.provinces) {
              if (q.owner !== oid || !q.cells || !q.cells.length) continue;
              cx += geo.px[q.id]; cy += geo.py[q.id]; cnt++;
              const b = q.id * 4;
              if (geo.pbox[b] < minx) minx = geo.pbox[b];
              if (geo.pbox[b + 1] < miny) miny = geo.pbox[b + 1];
              if (geo.pbox[b + 2] > maxx) maxx = geo.pbox[b + 2];
              if (geo.pbox[b + 3] > maxy) maxy = geo.pbox[b + 3];
            }
            if (!cnt) return (shadeCache[oid] = null);
            cx /= cnt; cy /= cnt;
            const rad = Math.max(Math.hypot(maxx - cx, maxy - cy), Math.hypot(minx - cx, maxy - cy), Math.hypot(maxx - cx, miny - cy), Math.hypot(minx - cx, miny - cy), HEX);
            return (shadeCache[oid] = { cx, cy, rad });
          };
          for (const pid of changed) {
            const p = st.provinces[pid];
            const path = provPath[pid];
            const b0 = pid * 4;
            const x0 = geo.pbox[b0], y0 = geo.pbox[b0 + 1], w0 = geo.pbox[b0 + 2] - x0, h0 = geo.pbox[b0 + 3] - y0;
            pc.save();
            pc.clip(path);
            pc.globalAlpha = 1; pc.globalCompositeOperation = 'source-over';
            pc.fillStyle = fillOf(p) || '#667066';
            pc.fillRect(x0, y0, w0, h0);
            const sh = shadeOf(p.owner);
            if (sh) {
              const gr = pc.createRadialGradient(sh.cx, sh.cy, HEX, sh.cx, sh.cy, sh.rad);
              gr.addColorStop(0, 'rgba(255,248,226,.10)');
              gr.addColorStop(.52, 'rgba(255,255,255,0)');
              gr.addColorStop(1, 'rgba(4,8,7,.22)');
              pc.fillStyle = gr;
              pc.fillRect(x0, y0, w0, h0);
            }
            pc.globalCompositeOperation = 'source-atop';
            // 只取细节层上该省包围盒对应的小块（避免整张 2500×1500 纹理在复杂裁剪下重采样）
            const DS = DETAIL_S;
            const sx0 = Math.max(0, Math.floor(x0 * DS) - 2), sy0 = Math.max(0, Math.floor(y0 * DS) - 2);
            const sx1 = Math.min(detail.width, Math.ceil((x0 + w0) * DS) + 2), sy1 = Math.min(detail.height, Math.ceil((y0 + h0) * DS) + 2);
            if (sx1 > sx0 && sy1 > sy0) pc.drawImage(detail, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0 / DS, sy0 / DS, (sx1 - sx0) / DS, (sy1 - sy0) / DS);
            pc.restore();
            ownersOld[pid] = p.owner;
          }
          prev.key = key; prev.used = ++_landUse;
          return prev.canvas;
        }
      }
    }
    let cv = _landPool.pop();
    if (!cv) cv = document.createElement('canvas');
    if (cv.width !== lw || cv.height !== lh) { cv.width = lw; cv.height = lh; }
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.shadowBlur = 0; c.shadowColor = 'rgba(0,0,0,0)';
    c.lineCap = 'butt'; c.lineJoin = 'miter'; c.setLineDash([]); c.lineWidth = 1;
    c.clearRect(0, 0, lw, lh);
    c.scale(LS, LS);
    // V24：按省直接填充预烘焙 Path2D（2609 次小路径，而非 4 万格拼巨型路径——后者在 Canvas 路径构建上呈平方级退化）
    const provPath = geo.provPath;
    for (const p of st.provinces) {
      const col = fillOf(p);
      if (!col) continue;
      c.fillStyle = col;
      c.fill(provPath[p.id]);
    }
    // 国内明暗：中心略亮、边缘略暗，低分辨率裁剪绘制后合成（按国合并预烘焙省路径）
    {
      const ownerProvinces = new Map();
      for (const p of st.provinces) {
        if (!p.cells || !p.cells.length) continue;
        let arr = ownerProvinces.get(p.owner);
        if (!arr) { arr = []; ownerProvinces.set(p.owner, arr); }
        arr.push(p);
      }
      const VS = 0.3;
      const vw = Math.max(2, Math.round(WORLD_W * VS)), vh = Math.max(2, Math.round(WORLD_H * VS));
      const vc = document.createElement('canvas'); vc.width = vw; vc.height = vh;
      const vg = vc.getContext('2d');
      vg.scale(VS, VS);
      for (const [ownerId, provs] of ownerProvinces) {
        let cx = 0, cy = 0, rad = HEX * 3, cnt = 0;
        for (const p of provs) { cx += geo.px[p.id]; cy += geo.py[p.id]; cnt++; }
        cx /= cnt; cy /= cnt;
        const op = _ownerPathFor(st, ownerId, geo);
        let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
        for (const p of provs) {
          const b = p.id * 4;
          if (geo.pbox[b] < minx) minx = geo.pbox[b];
          if (geo.pbox[b + 1] < miny) miny = geo.pbox[b + 1];
          if (geo.pbox[b + 2] > maxx) maxx = geo.pbox[b + 2];
          if (geo.pbox[b + 3] > maxy) maxy = geo.pbox[b + 3];
        }
        rad = Math.max(Math.hypot(maxx - cx, maxy - cy), Math.hypot(minx - cx, maxy - cy), Math.hypot(maxx - cx, miny - cy), Math.hypot(minx - cx, miny - cy), HEX);
        const gr = vg.createRadialGradient(cx, cy, HEX, cx, cy, rad);
        gr.addColorStop(0, 'rgba(255,248,226,.10)');
        gr.addColorStop(.52, 'rgba(255,255,255,0)');
        gr.addColorStop(1, 'rgba(4,8,7,.22)');
        vg.save();
        vg.clip(op);
        vg.fillStyle = gr;
        vg.fillRect(minx, miny, maxx - minx, maxy - miny);
        vg.restore();
      }
      c.save();
      c.globalCompositeOperation = 'source-atop';
      c.imageSmoothingEnabled = true;
      c.drawImage(vc, 0, 0, WORLD_W, WORLD_H);
      c.restore();
    }
    // 静态细节层（地貌晕染 + 山脊 + 纸面颗粒）：所有地图模式共用，只烘一次
    const detail = landDetailLayer(st);
    c.save();
    c.globalCompositeOperation = 'source-atop';
    c.drawImage(detail, 0, 0, WORLD_W, WORLD_H);
    c.restore();
    _landLayers.push({ key, canvas: cv, used: ++_landUse, polyBase: mapMode === 'political' ? st.seed + '|political|' + st.provinces.length + '|||' : null, owners: mapMode === 'political' ? st.provinces.map(p => p.owner) : null });
    if (_landLayers.length > 2) {
      _landLayers.sort((a, b) => a.used - b.used);
      const ev = _landLayers.shift();
      if (_landPool.length < 2) _landPool.push(ev.canvas);
    }
    return cv;
  }

  let _terrainCache = { key: '', canvas: null };
  function terrainLayer(st) {
    const key = st.seed + '|' + st.cells.length + '|t3';
    if (_terrainCache.key === key && _terrainCache.canvas) return _terrainCache.canvas;
    // V22：按地块（而非省份中心）绘制地形，多格省份的每格仍保留各自地貌
    const S = 0.70;
    const cv = document.createElement('canvas');
    cv.width = Math.round(WORLD_W * S); cv.height = Math.round(WORLD_H * S);
    const c = cv.getContext('2d');
    c.scale(S, S);
    c.lineCap = 'round'; c.lineJoin = 'round';
    const geo = ensureGeo(st);
    for (const cell of st.cells) {
      if (!cell.land || cell.pid < 0) continue;
      const t = cell.terrain || 'plains';
      if (t !== 'mountains' && hash(cell.c, cell.r, 7) > 0.86) continue;
      const ctr = { x: geo.cx[cell.idx], y: geo.cy[cell.idx] };
      const R = k => hash(cell.c, cell.r, k);
      if (t === 'forest') {
        const n = 2 + Math.floor(R(1) * 3);
        for (let i = 0; i < n; i++) {
          const x = ctr.x + (R(10 + i) - .5) * HEX * 1.35;
          const y = ctr.y + (R(60 + i) - .5) * HEX * 1.30;
          if (Math.hypot(x - ctr.x, y - ctr.y) > HEX * .86) continue;
          const h = 4.6 + R(110 + i) * 3.2;
          c.fillStyle = i % 4 === 0 ? 'rgba(38,74,50,.34)' : 'rgba(47,84,57,.27)';
          c.beginPath(); c.moveTo(x, y - h); c.lineTo(x - h * .40, y + h * .30); c.lineTo(x + h * .40, y + h * .30); c.closePath(); c.fill();
          c.beginPath(); c.moveTo(x, y - h * 1.22); c.lineTo(x - h * .28, y - h * .10); c.lineTo(x + h * .28, y - h * .10); c.closePath(); c.fill();
          c.strokeStyle = 'rgba(48,34,22,.42)'; c.lineWidth = .7;
          c.beginPath(); c.moveTo(x, y + h * .26); c.lineTo(x, y + h * .58); c.stroke();
        }
      } else if (t === 'mountains') {
        const peaks = R(2) > 0.48 ? 2 : 1;
        for (let i = 0; i < peaks; i++) {
          const x = ctr.x + (i - (peaks - 1) / 2) * 10.5 + (R(20 + i) - .5) * 4;
          const y = ctr.y + 8 + (R(30 + i) - .5) * 4;
          const h = 12 + R(40 + i) * 10;
          const w = 11 + R(50 + i) * 7;
          c.beginPath();
          c.moveTo(x - w / 2, y); c.lineTo(x - w * .12, y - h * .62); c.lineTo(x, y - h);
          c.lineTo(x + w * .16, y - h * .56); c.lineTo(x + w / 2, y); c.closePath();
          c.fillStyle = 'rgba(58,54,45,.62)'; c.fill();
          c.beginPath();
          c.moveTo(x, y - h); c.lineTo(x + w * .16, y - h * .56); c.lineTo(x + w / 2, y); c.lineTo(x + w * .04, y); c.closePath();
          c.fillStyle = 'rgba(238,224,192,.30)'; c.fill();
          c.strokeStyle = 'rgba(20,23,19,.46)'; c.lineWidth = .8;
          c.beginPath(); c.moveTo(x - w / 2, y); c.lineTo(x, y - h); c.lineTo(x + w / 2, y); c.stroke();
          if (R(70 + i) > .55) {
            c.beginPath();
            c.moveTo(x - w * .12, y - h * .64); c.lineTo(x, y - h); c.lineTo(x + w * .15, y - h * .60); c.lineTo(x + w * .04, y - h * .66); c.closePath();
            c.fillStyle = 'rgba(247,245,234,.85)'; c.fill();
          }
        }
      } else if (t === 'hills') {
        for (let i = 0; i < 2; i++) {
          const x = ctr.x + (-8 + i * 8 + (R(10 + i) - .5) * 3);
          const y = ctr.y + 6 - (i % 2) * 4 + (R(20 + i) - .5) * 3;
          const w = 6 + R(30 + i) * 3;
          c.beginPath(); c.arc(x, y, w, Math.PI, 0);
          c.strokeStyle = 'rgba(33,38,28,.30)'; c.lineWidth = 1.05; c.stroke();
          c.beginPath(); c.arc(x, y - 1, w * .7, Math.PI, 0);
          c.strokeStyle = 'rgba(235,226,196,.16)'; c.lineWidth = .75; c.stroke();
        }
      } else if (t === 'farmland') {
        for (let i = 0; i < 3; i++) {
          const x = ctr.x + (R(30 + i) - .5) * HEX * 1.35;
          const y = ctr.y + (R(50 + i) - .5) * HEX * 1.25;
          const w = 4.5 + R(70 + i) * 6, h = 2.8 + R(90 + i) * 3.2;
          c.fillStyle = i % 3 === 0 ? 'rgba(210,191,112,.20)' : i % 3 === 1 ? 'rgba(112,137,74,.16)' : 'rgba(170,140,78,.17)';
          c.fillRect(x, y, w, h);
          c.strokeStyle = 'rgba(58,51,31,.16)'; c.lineWidth = .55; c.strokeRect(x, y, w, h);
        }
        for (let i = 0; i < 2; i++) {
          const y = ctr.y + (i - 0.5) * 7;
          c.beginPath(); c.moveTo(ctr.x - HEX * .62, y); c.lineTo(ctr.x + HEX * .62, y);
          c.strokeStyle = i % 2 ? 'rgba(104,84,47,.24)' : 'rgba(231,217,166,.20)'; c.lineWidth = .8; c.stroke();
        }
      } else if (t === 'desert') {
        for (let i = 0; i < 2; i++) {
          const y = ctr.y + (i - 0.5) * 6 + R(20 + i) * 2;
          c.beginPath(); c.moveTo(ctr.x - HEX * .66, y);
          c.quadraticCurveTo(ctr.x + (R(30 + i) - .5) * 8, y - 5, ctr.x + HEX * .66, y + (R(40 + i) - .5) * 2);
          c.strokeStyle = 'rgba(129,97,54,.30)'; c.lineWidth = 1.1; c.stroke();
        }
        for (let i = 0; i < 3; i++) {
          c.beginPath(); c.arc(ctr.x + (R(50 + i) - .5) * HEX * 1.35, ctr.y + (R(60 + i) - .5) * HEX * 1.25, .8, 0, Math.PI * 2);
          c.fillStyle = 'rgba(96,73,43,.30)'; c.fill();
        }
      } else if (t === 'tundra') {
        for (let i = 0; i < 4; i++) {
          c.beginPath(); c.arc(ctr.x + (R(70 + i) - .5) * HEX * 1.4, ctr.y + (R(90 + i) - .5) * HEX * 1.3, .7 + R(110 + i) * .7, 0, Math.PI * 2);
          c.fillStyle = 'rgba(233,241,238,.46)'; c.fill();
        }
        c.strokeStyle = 'rgba(70,88,86,.25)'; c.lineWidth = .8;
        c.beginPath(); c.moveTo(ctr.x - 8, ctr.y + 6); c.lineTo(ctr.x - 1, ctr.y + 1); c.lineTo(ctr.x + 6, ctr.y + 6); c.stroke();
      } else if (t === 'marsh') {
        for (let i = 0; i < 2; i++) {
          const x = ctr.x + (-5 + i * 10);
          const y = ctr.y + 4 - (i % 2) * 6;
          c.beginPath(); c.ellipse(x, y, 6 + i, 2.6, 0, 0, Math.PI * 2);
          c.fillStyle = 'rgba(54,104,106,.30)'; c.fill();
          c.strokeStyle = 'rgba(184,217,208,.22)'; c.lineWidth = .7; c.stroke();
        }
        for (let i = 0; i < 3; i++) {
          const x = ctr.x + (R(120 + i) - .5) * HEX * 1.25, y = ctr.y + (R(140 + i) - .5) * HEX * 1.15;
          c.beginPath(); c.moveTo(x, y + 4); c.lineTo(x, y - 4);
          c.strokeStyle = 'rgba(50,80,55,.38)'; c.lineWidth = .8; c.stroke();
        }
      } else if (t === 'plains') {
        for (let i = 0; i < 3; i++) {
          const x = ctr.x + (R(30 + i) - .5) * HEX * 1.4, y = ctr.y + (R(60 + i) - .5) * HEX * 1.3;
          c.beginPath();
          c.moveTo(x, y + 3); c.quadraticCurveTo(x - 1.5, y, x + .8, y - 3.2);
          c.strokeStyle = i % 3 === 0 ? 'rgba(58,77,46,.24)' : 'rgba(224,219,171,.18)';
          c.lineWidth = .8; c.stroke();
        }
      }
    }
    _terrainCache = { key, canvas: cv };
    return cv;
  }

  function boundaryPaths(list) {
    if (!list.length) return [];
    const keyOf = (x, y) => Math.round(x * 100) * 1000000 + Math.round(y * 100);
    const adj = new Map();
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const a = keyOf(s[0], s[1]), b = keyOf(s[2], s[3]);
      let la = adj.get(a); if (!la) { la = []; adj.set(a, la); } la.push(i);
      if (b !== a) { let lb = adj.get(b); if (!lb) { lb = []; adj.set(b, lb); } lb.push(i); }
    }
    const used = new Uint8Array(list.length);
    const paths = [];
    for (let i = 0; i < list.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const seg = list[i];
      let sx = seg[0], sy = seg[1], ex = seg[2], ey = seg[3];
      let pts = [[sx, sy], [ex, ey]];
      const head = [];
      // 向后延伸
      for (;;) {
        const arr = adj.get(keyOf(ex, ey));
        if (!arr) break;
        let found = -1;
        for (let k = 0; k < arr.length; k++) if (!used[arr[k]]) { found = arr[k]; break; }
        if (found < 0) break;
        used[found] = 1;
        const q = list[found];
        if (keyOf(q[0], q[1]) === keyOf(ex, ey)) { ex = q[2]; ey = q[3]; } else { ex = q[0]; ey = q[1]; }
        pts.push([ex, ey]);
      }
      // 向前延伸（与旧实现一致，两端都尽量接上）
      for (;;) {
        const arr = adj.get(keyOf(sx, sy));
        if (!arr) break;
        let found = -1;
        for (let k = 0; k < arr.length; k++) if (!used[arr[k]]) { found = arr[k]; break; }
        if (found < 0) break;
        used[found] = 1;
        const q = list[found];
        if (keyOf(q[0], q[1]) === keyOf(sx, sy)) { sx = q[2]; sy = q[3]; } else { sx = q[0]; sy = q[1]; }
        head.push([sx, sy]);
      }
      if (head.length) pts = head.reverse().concat(pts);
      const closed = pts.length > 2 && keyOf(pts[0][0], pts[0][1]) === keyOf(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      if (closed) pts = pts.slice(0, -1);
      paths.push({ pts, closed });
    }
    return paths;
  }

  function traceBoundary(path, closePath, target) {
    const c = target || ctx;
    const pts = path.pts;
    if (pts.length < 2) return;
    const n = pts.length;
    if (path.closed) {
      const m0 = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
      c.moveTo(m0[0], m0[1]);
      for (let i = 1; i <= n; i++) {
        const p = pts[i % n], next = pts[(i + 1) % n];
        c.quadraticCurveTo(p[0], p[1], (p[0] + next[0]) / 2, (p[1] + next[1]) / 2);
      }
      if (closePath) c.closePath();
    } else {
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < n - 1; i++) {
        c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      }
      c.lineTo(pts[n - 1][0], pts[n - 1][1]);
    }
  }

  function strokeSmooth(list, color, width, dash, target, scale) {
    if (!list.length) return;
    const c = target || ctx;
    const sc = scale || view.scale;
    const paths = boundaryPaths(list);
    c.beginPath();
    for (const path of paths) traceBoundary(path, false, c);
    c.strokeStyle = color;
    c.lineWidth = width / sc;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    if (dash) c.setLineDash([dash[0] / sc, dash[1] / sc]);
    c.stroke();
    c.setLineDash([]);
  }

  let _oceanCache = { key: '', canvas: null };
  function oceanLayer(st) {
    const key = st.seed + '|' + st.provinces.length + '|' + WORLD_W.toFixed(1);
    if (_oceanCache.key === key && _oceanCache.canvas) return _oceanCache.canvas;
    const OS = st.provinces.length > 24000 ? 0.48 : 0.55;
    const cv = document.createElement('canvas');
    cv.width = Math.round(WORLD_W * OS); cv.height = Math.round(WORLD_H * OS);
    const oc = cv.getContext('2d');
    oc.scale(OS, OS);
    const keepCtx = ctx, keepScale = view.scale;
    ctx = oc; view.scale = 0.8;
    drawOcean(st);
    drawSeaZoneLines(st);
    ctx = keepCtx; view.scale = keepScale;
    _oceanCache = { key, canvas: cv };
    return cv;
  }

  let _geoCache = { key: '', coastPaths: null, natPaths: null, playerPaths: null };
  let _edgeStatic = { key: '', coastPaths: null, ax: null, ay: null, bx: null, by: null, pa: null, pb: null };
  function staticEdges(st) {
    const key = st.seed + '|' + st.provinces.length + '|' + st.cells.length;
    if (_edgeStatic.key === key) return _edgeStatic;
    const geo = ensureGeo(st), gx = geo.cx, gy = geo.cy;
    const coast = [], ax = [], ay = [], bx = [], by = [], pa = [], pb = [];
    for (const cell of st.cells) {
      if (!cell.land || cell.pid < 0) continue;
      const ci = cell.idx, x = gx[ci], y = gy[ci], base = ci * 6;
      for (let i = 0; i < 6; i++) {
        const ni = NB6[base + i];
        const [e0, e1] = CELL_EM[i];
        const x0 = x + HEX_CX[e0] * HEX, y0 = y + HEX_CY[e0] * HEX;
        const x1 = x + HEX_CX[e1] * HEX, y1 = y + HEX_CY[e1] * HEX;
        if (ni < 0) { coast.push([x0, y0, x1, y1]); continue; }
        const nb = st.cells[ni];
        if (!nb.land || nb.pid < 0) { coast.push([x0, y0, x1, y1]); continue; }
        if (nb.pid === cell.pid) continue;
        if (ci > ni) continue;
        ax.push(x0); ay.push(y0); bx.push(x1); by.push(y1); pa.push(cell.pid); pb.push(nb.pid);
      }
    }
    _edgeStatic = { key, coastPaths: boundaryPaths(coast), ax, ay, bx, by, pa, pb };
    return _edgeStatic;
  }
  function borderGeo(st) {
    // V24：国界/海岸只取决于归属（_ownRev）；跨省陆缘列表是静态几何，只按归属筛一次
    const key = st.seed + '|' + st.provinces.length + '|' + (st._ownRev || 0) + '|' + st.cells.length + '|' + (st.playerId || '');
    if (_geoCache.key === key) return _geoCache;
    const se = staticEdges(st);
    const provs = st.provinces, pid = st.playerId;
    const natIdx = [], playerSegs = [];
    const ax = se.ax, ay = se.ay, bx = se.bx, by = se.by, pa = se.pa, pb = se.pb;
    for (let i = 0, n = pa.length; i < n; i++) {
      const oa = (provs[pa[i]] || {}).owner, ob = (provs[pb[i]] || {}).owner;
      if (oa === ob) continue;
      natIdx.push(i);
      if (pid != null && (oa === pid || ob === pid)) playerSegs.push([ax[i], ay[i], bx[i], by[i]]);
    }
    _geoCache = { key, se, coastPaths: se.coastPaths, natIdx, playerPaths: boundaryPaths(playerSegs) };
    return _geoCache;
  }
  function strokeNatEdges(geo, color, width, dash, c, sc) {
    const se = geo.se, idxs = geo.natIdx;
    if (!idxs.length) return;
    const ax = se.ax, ay = se.ay, bx = se.bx, by = se.by;
    c.beginPath();
    for (let k = 0; k < idxs.length; k++) {
      const i = idxs[k];
      c.moveTo(ax[i], ay[i]);
      c.lineTo(bx[i], by[i]);
    }
    c.strokeStyle = color; c.lineWidth = width / sc;
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (dash) c.setLineDash([dash[0] / sc, dash[1] / sc]);
    c.stroke();
    c.setLineDash([]);
  }
  function strokePaths(paths, color, width, dash, target, sc) {
    const c = target || ctx;
    if (!paths.length) return;
    c.beginPath();
    for (const path of paths) traceBoundary(path, false, c);
    c.strokeStyle = color; c.lineWidth = width / sc;
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (dash) c.setLineDash([dash[0] / sc, dash[1] / sc]);
    c.stroke();
    c.setLineDash([]);
  }
  let _coastCanvas = { key: '', cv: null };
  let _borderCanvas = { key: '', cv: null };
  function borderCanvasFor(st, geo) {
    const LS = 0.75;
    const w = Math.round(WORLD_W * LS), h = Math.round(WORLD_H * LS);
    const coastKey = st.seed + '|' + st.provinces.length + '|' + st.cells.length + '|' + w + 'x' + h;
    if (_coastCanvas.key !== coastKey || !_coastCanvas.cv) {
      let cv = _coastCanvas.cv;
      if (!cv) { cv = document.createElement('canvas'); _coastCanvas.cv = cv; }
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const bc = cv.getContext('2d');
      bc.setTransform(1, 0, 0, 1, 0, 0);
      bc.globalAlpha = 1; bc.globalCompositeOperation = 'source-over'; bc.shadowBlur = 0;
      bc.clearRect(0, 0, w, h);
      bc.setTransform(LS, 0, 0, LS, 0, 0);
      bc.lineCap = 'round'; bc.lineJoin = 'round';
      // 海岸：深墨主线 + 浅浪线（只随海岸几何变化，跨 _ownRev 复用）
      strokePaths(geo.coastPaths, 'rgba(60,143,158,.10)', 13, null, bc, LS);
      strokePaths(geo.coastPaths, 'rgba(60,143,158,.10)', 30, null, bc, LS);
      strokePaths(geo.coastPaths, 'rgba(2,8,11,.90)', 1.55, null, bc, LS);
      strokePaths(geo.coastPaths, 'rgba(205,235,235,.24)', 0.75, [1.2, 8], bc, LS);
      _coastCanvas.key = coastKey;
    }
    const key = st.seed + '|' + st.provinces.length + '|' + (st._ownRev || 0) + '|' + st.cells.length + '|' + w + 'x' + h;
    if (_borderCanvas.key === key && _borderCanvas.cv) return _borderCanvas.cv;
    let cv = _borderCanvas.cv;
    if (!cv) { cv = document.createElement('canvas'); _borderCanvas.cv = cv; }
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const bc = cv.getContext('2d');
    bc.setTransform(1, 0, 0, 1, 0, 0);
    bc.globalAlpha = 1; bc.globalCompositeOperation = 'source-over'; bc.shadowBlur = 0;
    bc.clearRect(0, 0, w, h);
    bc.drawImage(_coastCanvas.cv, 0, 0); // 1:1 像素拷贝海岸底图
    bc.setTransform(LS, 0, 0, LS, 0, 0);
    bc.lineCap = 'round'; bc.lineJoin = 'round';
    // 国界：暗部 + 深墨主笔 + 内侧微光（随归属变化，只重描 3 遍国界；直接描六角陆缘，免去每次合并路径的开销）
    strokeNatEdges(geo, 'rgba(2,7,10,.17)', 3.4, null, bc, LS);
    strokeNatEdges(geo, 'rgba(4,9,12,.88)', 1.5, null, bc, LS);
    strokeNatEdges(geo, 'rgba(244,232,202,.13)', 0.55, null, bc, LS);
    _borderCanvas.key = key;
    return cv;
  }

  // 与归属无关的视口叠加层（河流/地形/省界；道路）：缩放/平移/视野参数不变时跨 _ownRev 复用，重建静态场景时 1:1 贴回
  let _ovBelow = { key: '', canvas: null, cssW: 0, cssH: 0 };
  let _ovAbove = { key: '', canvas: null, cssW: 0, cssH: 0 };
  function roadTotal(st) {
    // 只统计玩家道路：AI 修路不触发整张静态场景重烘（其路网待下次重烘时一并出现）
    let n = 0, pid = st.playerId;
    for (let i = 0; i < st.provinces.length; i++) { const p = st.provinces[i]; if (p.owner === pid && p.road) n += p.road; }
    return n;
  }
  function buildImmOverlay(st, kind, cssW, cssH, cs) {
    const slot = kind === 'below' ? _ovBelow : _ovAbove;
    const key = [W, H, cs, view.scale.toFixed(4), view.panX.toFixed(2), view.panY.toFixed(2), cssW, cssH,
      st.seed, st.cells.length, st.provinces.length, kind === 'above' ? roadTotal(st) : 0, 'o2'].join('|');
    if (slot.key === key && slot.canvas && slot.cssW === cssW && slot.cssH === cssH) return slot.canvas;
    const pw = Math.max(2, Math.round(cssW * cs)), ph = Math.max(2, Math.round(cssH * cs));
    let cv = slot.canvas;
    if (!cv) { cv = document.createElement('canvas'); slot.canvas = cv; }
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    const oc = cv.getContext('2d');
    oc.setTransform(1, 0, 0, 1, 0, 0);
    oc.globalAlpha = 1; oc.globalCompositeOperation = 'source-over';
    oc.shadowBlur = 0; oc.shadowColor = 'rgba(0,0,0,0)';
    oc.lineCap = 'butt'; oc.lineJoin = 'miter'; oc.setLineDash([]); oc.lineWidth = 1;
    oc.textAlign = 'start'; oc.textBaseline = 'alphabetic';
    if ('letterSpacing' in oc) oc.letterSpacing = '0px';
    oc.clearRect(0, 0, pw, ph);
    oc.setTransform(cs, 0, 0, cs, 0, 0);
    const keepCtx = ctx;
    ctx = oc;
    try {
      ctx.save();
      ctx.translate(view.panX, view.panY);
      ctx.scale(view.scale, view.scale);
      if (kind === 'below') {
        drawRivers(st);
        if (view.scale > 0.40) {
          const terrain = terrainLayer(st);
          ctx.globalAlpha = clamp((view.scale - 0.55) / 0.50 + 0.14, 0.56, 0.90);
          ctx.drawImage(terrain, 0, 0, WORLD_W, WORLD_H);
          ctx.globalAlpha = 1;
        }
        if (view.scale > 0.62) ctx.drawImage(provinceEdgeLayer(st), 0, 0, WORLD_W, WORLD_H);
      } else {
        drawRoads(st);
        drawRoadCities(st);
        if (view.scale > 0.45) drawRegionLabels();
        if (view.scale > 0.38) drawSeaZoneLabels(st);
      }
      ctx.restore();
    } finally { ctx = keepCtx; }
    slot.key = key; slot.cssW = cssW; slot.cssH = cssH;
    return cv;
  }

  function drawStaticScene(st, skipBg, ov) {
    // 海底
    if (!skipBg) {
      const bg = ctx.createRadialGradient(W * 0.5, H * 0.48, 40, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
      bg.addColorStop(0, '#1b3d49');
      bg.addColorStop(0.55, '#102833');
      bg.addColorStop(1, '#071821');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.save();
    ctx.translate(view.panX, view.panY);
    ctx.scale(view.scale, view.scale);
    // 海洋：深海色斑、经纬网、浪纹（预烘焙成一张离屏画布）
    ctx.drawImage(oceanLayer(st), 0, 0, WORLD_W, WORLD_H);
    drawSeaDecor();
    ctx.restore();

    // 陆地：离屏按成员格合并填充后直接贴图（不再逐帧做全图模糊滤镜，V22 性能关键）
    const layer = landLayer(st);
    ctx.save();
    ctx.globalAlpha = 0.985;
    ctx.drawImage(layer, view.panX, view.panY, WORLD_W * view.scale, WORLD_H * view.scale);
    ctx.restore();

    // 河流/地形/近景省界：视口叠加层（与归属无关，可在 _ownRev 变化时复用）
    if (ov) {
      ctx.drawImage(ov.below, 0, 0, ov.cssW, ov.cssH);
    } else {
      ctx.save();
      ctx.translate(view.panX, view.panY);
      ctx.scale(view.scale, view.scale);
      drawRivers(st);
      if (view.scale > 0.40) {
        const terrain = terrainLayer(st);
        ctx.globalAlpha = clamp((view.scale - 0.55) / 0.50 + 0.14, 0.56, 0.90);
        ctx.drawImage(terrain, 0, 0, WORLD_W, WORLD_H);
        ctx.globalAlpha = 1;
      }
      if (view.scale > 0.62) ctx.drawImage(provinceEdgeLayer(st), 0, 0, WORLD_W, WORLD_H);
      ctx.restore();
    }

    // 边界：几何按版图版本缓存，海岸与国界烘焙成画布，每帧只贴图 + 单独描玩家金边
    const geo = borderGeo(st);
    ctx.save();
    ctx.translate(view.panX, view.panY);
    ctx.scale(view.scale, view.scale);
    ctx.drawImage(borderCanvasFor(st, geo), 0, 0, WORLD_W, WORLD_H);
    if (geo.playerPaths.length) {
      ctx.save();
      ctx.shadowColor = 'rgba(238,203,128,.55)';
      ctx.shadowBlur = 0;
      strokePaths(geo.playerPaths, 'rgba(242,207,136,.74)', 1.5, null, ctx, view.scale);
      ctx.restore();
      strokePaths(geo.playerPaths, 'rgba(255,243,205,.26)', 0.6, null, ctx, view.scale);
    }
    ctx.restore();

    // 道路
    if (ov) {
      ctx.drawImage(ov.above, 0, 0, ov.cssW, ov.cssH);
    } else {
      ctx.save();
      ctx.translate(view.panX, view.panY);
      ctx.scale(view.scale, view.scale);
      drawRoads(st);
      drawRoadCities(st);
      ctx.restore();
    }

    // 首都与区域题字
    ctx.save();
    ctx.translate(view.panX, view.panY);
    ctx.scale(view.scale, view.scale);
    drawCapitals(st);
    if (!ov) {
      if (view.scale > 0.45) drawRegionLabels();
      if (view.scale > 0.38) drawSeaZoneLabels(st);
    }
    ctx.restore();
  }


  function drawDynamicScene(st) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 占领斜纹单独低分辨率图层：随控制权变化独立更新，不再导致整张静态底图重烘
    const occLayer = occupationLayer(st);
    if (occLayer) {
      ctx.save();
      ctx.globalAlpha = 0.985;
      ctx.drawImage(occLayer, view.panX, view.panY, WORLD_W * view.scale, WORLD_H * view.scale);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(view.panX, view.panY);
    ctx.scale(view.scale, view.scale);
    drawTowns(st);
    drawProvinceNames(st);
    // 围城、会战与叛军标记
    if (view.scale > 0.5) drawConflictMarks(st);


    // V23 行军路线预览：精确到六角格 —— 逐格路径、目标格高亮与预计抵达牌
    if (selectedArmy && hoverCell != null && st.cells[hoverCell]) {
      const a = st.armies.find(x => x.id === selectedArmy && !x.dead);
      const hc = st.cells[hoverCell];
      if (a && a.owner === st.playerId && hc.land && hc.pid >= 0) {
        const aci = armyCellIdx(a);
        const tgt = st.provinces[hc.pid];
        const tc = worldCenter(hc.c, hc.r);
        // 指针停在当前行军目的地时，只保留正式路线的抵达牌，避免与预览牌重叠
        const activeDest = a.order ? (E.armyRoute(st, a) || {}).destCell : null;
        if (aci >= 0 && hoverCell !== aci && hoverCell !== activeDest) {
          const plan = cachedMarchPlan(st, a.owner, aci, hoverCell, a.general, E.armySpecOnly(a));
          if (plan.ok) {
            const hostile = E.atWar(st, a.owner, tgt.controller) || E.atWar(st, a.owner, tgt.owner);
            const col = hostile ? 'rgba(238,148,110,.96)' : 'rgba(244,214,143,.96)';
            const sc0 = st.cells[aci], sctr = worldCenter(sc0.c, sc0.r);
            const pts = [{ x: sctr.x, y: sctr.y }].concat(plan.path.map(ci => {
              const cl = st.cells[ci], q = worldCenter(cl.c, cl.r); return { x: q.x, y: q.y };
            }));
            ctx.save();
            ctx.lineJoin = 'round'; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.strokeStyle = 'rgba(5,9,11,.60)'; ctx.lineWidth = 7.2 / view.scale; ctx.stroke();
            ctx.strokeStyle = col; ctx.lineWidth = 2.6 / view.scale;
            ctx.setLineDash([8 / view.scale, 5 / view.scale]);
            ctx.shadowColor = hostile ? 'rgba(220,100,64,.7)' : 'rgba(240,205,130,.7)'; ctx.shadowBlur = 10;
            ctx.stroke();
            ctx.setLineDash([]); ctx.shadowBlur = 0;
            // 逐格节点：每个六角格中心落一颗小圆点，清楚显示逐格路线
            for (let i = 1; i < pts.length - 1; i++) {
              ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, 2.5 / view.scale, 0, Math.PI * 2);
              ctx.fillStyle = col; ctx.fill();
              ctx.strokeStyle = 'rgba(8,12,14,.78)'; ctx.lineWidth = .9 / view.scale; ctx.stroke();
            }
            // 目标格：精确六角格高亮
            hexPath(tc.x, tc.y, HEX * 0.98);
            ctx.fillStyle = hostile ? 'rgba(220,120,84,.25)' : 'rgba(244,214,143,.22)';
            ctx.fill();
            hexPath(tc.x, tc.y, HEX * 0.98);
            ctx.strokeStyle = col; ctx.lineWidth = 2.5 / view.scale;
            ctx.shadowColor = hostile ? 'rgba(220,100,64,.75)' : 'rgba(240,205,130,.75)'; ctx.shadowBlur = 10; ctx.stroke(); ctx.shadowBlur = 0;
            // 起点格：淡金环
            hexPath(sctr.x, sctr.y, HEX * 0.82);
            ctx.strokeStyle = 'rgba(244,214,143,.55)'; ctx.lineWidth = 1.4 / view.scale; ctx.stroke();
            // 路径末端箭头
            const p0 = pts[pts.length - 2], p1 = pts[pts.length - 1];
            const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
            const ax = p1.x - Math.cos(ang) * (HEX * 0.78), ay = p1.y - Math.sin(ang) * (HEX * 0.78);
            ctx.beginPath();
            ctx.moveTo(ax + Math.cos(ang) * 5.5, ay + Math.sin(ang) * 5.5);
            ctx.lineTo(ax - Math.cos(ang - .58) * 8.2, ay - Math.sin(ang - .58) * 8.2);
            ctx.lineTo(ax - Math.cos(ang + .58) * 8.2, ay - Math.sin(ang + .58) * 8.2);
            ctx.closePath(); ctx.fillStyle = col; ctx.fill();
            // 抵达耗时小牌
            const eta = '≈' + fmtMonths(plan.months) + ' · ' + plan.hops + ' 格';
            ctx.font = `700 ${10 / view.scale}px "Noto Serif SC", serif`;
            const tw = ctx.measureText(eta).width + 10 / view.scale;
            const bx = tc.x - tw / 2, by = tc.y - HEX * 1.85;
            ctx.fillStyle = 'rgba(8,13,16,.90)';
            roundRect(ctx, bx, by, tw, 15 / view.scale, 2.5 / view.scale); ctx.fill();
            ctx.strokeStyle = col; ctx.lineWidth = 1 / view.scale;
            roundRect(ctx, bx, by, tw, 15 / view.scale, 2.5 / view.scale); ctx.stroke();
            ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(eta, tc.x, by + 7.6 / view.scale);
            ctx.restore();
          } else if (!plan.same) {
            ctx.save();
            hexPath(tc.x, tc.y, HEX * 0.98);
            ctx.fillStyle = 'rgba(170,60,48,.22)'; ctx.fill();
            hexPath(tc.x, tc.y, HEX * 0.98);
            ctx.strokeStyle = 'rgba(228,112,96,.92)'; ctx.lineWidth = 2 / view.scale;
            ctx.setLineDash([5 / view.scale, 4 / view.scale]); ctx.stroke(); ctx.setLineDash([]);
            const sz = HEX * .42;
            ctx.beginPath();
            ctx.moveTo(tc.x - sz, tc.y - sz); ctx.lineTo(tc.x + sz, tc.y + sz);
            ctx.moveTo(tc.x + sz, tc.y - sz); ctx.lineTo(tc.x - sz, tc.y + sz);
            ctx.strokeStyle = 'rgba(242,134,116,.96)'; ctx.lineWidth = 2.4 / view.scale; ctx.stroke();
            ctx.restore();
          }
        } else if (aci >= 0 && hoverCell === aci) {
          hexPath(tc.x, tc.y, HEX * 0.92);
          ctx.strokeStyle = 'rgba(244,214,143,.65)'; ctx.lineWidth = 1.5 / view.scale; ctx.stroke();
        }
      }
    }

    // 高亮 / 选中
    if (nationHighlight && st.nations[nationHighlight]) {
      const lit = ownerBorderSegs(st, nationHighlight);
      ctx.beginPath();
      for (const cell of st.cells) {
        if (!cell.land || cell.pid < 0) continue;
        const p = st.provinces[cell.pid];
        if (!p || p.owner !== nationHighlight) continue;
        const ctr = worldCenter(cell.c, cell.r);
        addHexPath(ctx, ctr.x, ctr.y, HEX - .5);
      }
      ctx.fillStyle = 'rgba(244,216,150,.09)';
      ctx.fill();
      ctx.save();
      ctx.shadowColor = 'rgba(238,203,128,.45)'; ctx.shadowBlur = 10;
      strokeSmooth(lit, 'rgba(244,216,150,.82)', 1.1);
      ctx.restore();
    }
    if (hoverProv != null && st.provinces[hoverProv]) {
      const p = st.provinces[hoverProv];
      ctx.beginPath(); fillProvincePath(ctx, st, p, -1);
      ctx.fillStyle = 'rgba(255,244,214,.055)';
      ctx.fill();
      ctx.beginPath(); traceProvinceOutline(ctx, st, p);
      ctx.strokeStyle = 'rgba(250,228,170,.62)';
      ctx.lineWidth = 1.1 / view.scale;
      ctx.shadowColor = 'rgba(238,203,128,.42)';
      ctx.shadowBlur = 9;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    // V23：指针所在六角格的精确高亮（即使未选中军团也能看出具体地块）
    if (hoverCell != null && st.cells[hoverCell]) {
      const hc = st.cells[hoverCell];
      const hq = worldCenter(hc.c, hc.r);
      hexPath(hq.x, hq.y, HEX * 0.94);
      ctx.fillStyle = 'rgba(255,240,205,.10)'; ctx.fill();
      hexPath(hq.x, hq.y, HEX * 0.94);
      ctx.strokeStyle = 'rgba(255,234,184,.72)'; ctx.lineWidth = 1.15 / view.scale; ctx.stroke();
    }
    if (selectedProv != null && st.provinces[selectedProv]) {
      const p = st.provinces[selectedProv];
      ctx.beginPath(); fillProvincePath(ctx, st, p, -1.5);
      ctx.fillStyle = 'rgba(232,202,135,.09)';
      ctx.fill();
      ctx.beginPath(); traceProvinceOutline(ctx, st, p);
      ctx.strokeStyle = 'rgba(240,210,140,.95)';
      ctx.lineWidth = 2.4 / view.scale;
      ctx.shadowColor = 'rgba(232,202,135,.65)';
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.restore();

    if (mapMode === 'dev') drawDevNumbers(st);
    if (mapMode === 'node' || mapMode === 'trade') drawTradeLinks(st);
    drawLabels(st);
    drawNodeLabels(st);
    updateLegend(st);
    drawArmies(st);
    drawNavies(st);
    drawMiniMap(st);
    }

  // ===== V24：带缓冲边距的视口静态场景缓存 =====
  // 静态地图（海洋/陆地/地貌/河流/省界/国界/道路/首都/区域题字）只烘焙一次；拖拽与缩放期间直接平移/缩放这张位图，
  // 动态层（占领、城镇、省名、悬停高亮、军团、舰队、国名、小地图）每帧单独叠加，停手 200ms 后重烘清晰缓存。
  let _sceneCache = { key: '', canvas: null, scale: 0, cbx: 0, cby: 0, padX: 0, padY: 0, cssW: 0, cssH: 0 };
  let _viewMoveAt = 0;
  let _warmTimer = 0;
  function markViewMove() { _viewMoveAt = performance.now(); }
  function ensureCacheWarm() {
    if (_warmTimer) clearTimeout(_warmTimer);
    _warmTimer = setTimeout(() => { _warmTimer = 0; dirty = true; }, 200);
  }
  function buildSceneCache(st, key, baseKey) {
    // 场景缓存分辨率：桌面略降采样（0.86×）换取更快的重烘；高分屏封顶 1.6×，避免 4K 像素爆炸
    const cs = dpr > 1.2 ? Math.min(dpr, 1.6) : dpr * 0.86;
    let padX = Math.round(W * 0.24), padY = Math.round(H * 0.24);
    while (padX > 12 && (W + 2 * padX) * (H + 2 * padY) * cs * cs > 7.5e6) {
      padX = Math.round(padX * 0.6); padY = Math.round(padY * 0.6);
    }
    if (padX < 12) { padX = 0; padY = 0; }
    const cssW = W + 2 * padX, cssH = H + 2 * padY;
    const pw = Math.max(2, Math.round(cssW * cs)), ph = Math.max(2, Math.round(cssH * cs));
    let cv = _sceneCache.canvas;
    // V24：仅归属变化（和约割地）且视口/模式未变时，在旧缓存上只重绘受影响省份的包围盒区域
    {
      const prev = _sceneCache;
      const canTry = cv && prev.baseKey === baseKey && prev.scale === view.scale && prev.padX === padX && prev.padY === padY &&
        prev.cssW === cssW && prev.cssH === cssH && Math.abs(prev.cbx - (view.panX + padX)) < 0.01 && Math.abs(prev.cby - (view.panY + padY)) < 0.01 &&
        mapMode === 'political' && cv.width === pw && cv.height === ph;
      if (canTry) {
        const keepPanX0 = view.panX, keepPanY0 = view.panY;
        view.panX = keepPanX0 + padX; view.panY = keepPanY0 + padY;
        const layer0 = landLayer(st);
        const patch = _lastLandPatch;
        if (patch && patch.rev === (st._ownRev || 0) && layer0) {
          const ovBelow = buildImmOverlay(st, 'below', cssW, cssH, cs);
          const ovAbove = buildImmOverlay(st, 'above', cssW, cssH, cs);
          const ov = { below: ovBelow, above: ovAbove, cssW, cssH };
          const bx = patch.box;
          const M = 18;
          let cx0 = bx[0] * view.scale + prev.cbx - M, cy0 = bx[1] * view.scale + prev.cby - M;
          let cx1 = bx[2] * view.scale + prev.cbx + M, cy1 = bx[3] * view.scale + prev.cby + M;
          cx0 = Math.max(0, Math.floor(cx0 * cs)), cy0 = Math.max(0, Math.floor(cy0 * cs));
          cx1 = Math.min(pw, Math.ceil(cx1 * cs)), cy1 = Math.min(ph, Math.ceil(cy1 * cs));
          if (cx1 > cx0 && cy1 > cy0) {
            const sc = cv.getContext('2d');
            sc.setTransform(1, 0, 0, 1, 0, 0);
            sc.clearRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
            sc.setTransform(cs, 0, 0, cs, 0, 0);
            sc.save();
            sc.beginPath();
            sc.rect(cx0 / cs, cy0 / cs, (cx1 - cx0) / cs, (cy1 - cy0) / cs);
            sc.clip();
            sc.globalAlpha = 1; sc.globalCompositeOperation = 'source-over'; sc.shadowBlur = 0; sc.setLineDash([]);
            const prevCtx = ctx;
            ctx = sc;
            try { drawStaticScene(st, true, ov); } finally { ctx = prevCtx; view.panX = keepPanX0; view.panY = keepPanY0; }
            sc.restore();
            prev.key = key; prev.baseKey = baseKey;
            return;
          }
        }
        view.panX = keepPanX0; view.panY = keepPanY0;
      }
    }
    if (!cv) { cv = document.createElement('canvas'); _sceneCache.canvas = cv; }
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    const sc = cv.getContext('2d');
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.globalAlpha = 1; sc.globalCompositeOperation = 'source-over';
    sc.shadowBlur = 0; sc.shadowColor = 'rgba(0,0,0,0)';
    sc.lineCap = 'butt'; sc.lineJoin = 'miter'; sc.setLineDash([]); sc.lineWidth = 1;
    sc.textAlign = 'start'; sc.textBaseline = 'alphabetic';
    if ('letterSpacing' in sc) sc.letterSpacing = '0px';
    sc.clearRect(0, 0, pw, ph);
    sc.setTransform(cs, 0, 0, cs, 0, 0);
    // 填充缓冲边距区的深海底色（与视口背景同一径向渐变，中心对准视口中心）
    const bg = sc.createRadialGradient(padX + W * 0.5, padY + H * 0.48, 40, padX + W * 0.5, padY + H * 0.5, Math.max(W, H) * 0.8);
    bg.addColorStop(0, '#1b3d49'); bg.addColorStop(0.55, '#102833'); bg.addColorStop(1, '#071821');
    sc.fillStyle = bg;
    sc.fillRect(0, 0, cssW, cssH);
    const keepPanX = view.panX, keepPanY = view.panY, keepCtx = ctx, keepScale = view.scale;
    view.panX = keepPanX + padX;
    view.panY = keepPanY + padY;
    const ovBelow = buildImmOverlay(st, 'below', cssW, cssH, cs);
    const ovAbove = buildImmOverlay(st, 'above', cssW, cssH, cs);
    const ov = { below: ovBelow, above: ovAbove, cssW, cssH };
    ctx = sc;
    try { drawStaticScene(st, true, ov); } finally { ctx = keepCtx; view.panX = keepPanX; view.panY = keepPanY; view.scale = keepScale; }
    _sceneCache = { key, baseKey, canvas: cv, scale: keepScale, cbx: keepPanX + padX, cby: keepPanY + padY, padX, padY, cssW, cssH };
  }
  function draw() {
    const st = currentState();
    if (!st || !ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (mode === 'menu') return;
    _frameVisState = (mode === 'game' && st === state) ? st : null;
    _frameVisLvls = _frameVisState ? visLevels(st) : null;
    try {
      if (_frameVisState) {
        const simpleMode = mapMode === 'political' || mapMode === 'terrain';
        const useVis = mapMode === 'dev' || mapMode === 'religion' || mapMode === 'culture' || mapMode === 'trade' || mapMode === 'unrest' || mapMode === 'inst';
        const common = [W, H, dpr, mapMode, st.seed, st.cells.length, st.provinces.length].join('|');
        const tail = [simpleMode ? 0 : (st._ctrlRev || 0), st.playerId || '', useVis ? ((_visCache && _visCache.key) || '') : '',
          simpleMode ? roadTotal(st) : st.turn].join('|');
        const baseKey = common + '|' + tail;
        const key = common + '|' + (st._ownRev || 0) + '|' + tail;
        const moving = !!drag || (performance.now() - _viewMoveAt < 190);
        let c = _sceneCache;
        let needBuild = !c.canvas || c.key !== key;
        if (!needBuild) {
          const k = view.scale / c.scale;
          const zoomed = Math.abs(k - 1) > 0.002;
          const inPad = !zoomed &&
            Math.abs(view.panX - (c.cbx - c.padX)) <= Math.max(0, c.padX - 2) &&
            Math.abs(view.panY - (c.cby - c.padY)) <= Math.max(0, c.padY - 2);
          if (zoomed) {
            // 缩放中：先拉伸/压缩当前缓存保持 60 帧跟手，停手后重烘清晰图
            if (!moving) needBuild = true; else ensureCacheWarm();
          } else if (!inPad) {
            needBuild = true;
          }
        }
        if (needBuild) buildSceneCache(st, key, baseKey);
        c = _sceneCache;
        const kk = view.scale / c.scale;
        const offX = view.panX - c.cbx * kk, offY = view.panY - c.cby * kk;
        // 缩放导致缓存覆盖不到视口时（缩小/大幅拉远），立即重烘一帧，避免出现空边
        if (kk !== 1 && (offX > 1 || offY > 1 || offX + c.cssW * kk < W - 1 || offY + c.cssH * kk < H - 1)) {
          buildSceneCache(st, key, baseKey);
          c = _sceneCache;
        }
        const k2 = view.scale / c.scale;
        const ox = view.panX - c.cbx * k2, oy = view.panY - c.cby * k2;
        ctx.setTransform(dpr * k2, 0, 0, dpr * k2, dpr * ox, dpr * oy);
        ctx.drawImage(c.canvas, 0, 0, c.cssW, c.cssH);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawDynamicScene(st);
      } else {
        drawStaticScene(st, false);
        drawDynamicScene(st);
      }
    } finally {
      _frameVisState = null; _frameVisLvls = null;
    }
  }

  const TRADE_LINKS = [['north','frost'],['north','amber'],['frost','west'],['frost','gold'],['west','gold'],['west','sun'],['sun','south'],['gold','south'],['gold','east'],['gold','north'],['east','amber'],['east','pilgrim'],['east','incense'],['south','pilgrim'],['pilgrim','incense']];
  function tradeNodeCenter(nd) {
    const c = Math.round((nd.nx != null ? nd.nx : (nd.c || 35) / 35) * (COLS - 1));
    const r = Math.round((nd.ny != null ? nd.ny : (nd.r || 23) / 23) * (ROWS - 1));
    return worldCenter(c, r);
  }
  function drawConflictMarks(st) {
    ctx.save();
    for (const p of st.provinces) {
      if (!p.siege && !p.battle && !p.rebel) continue;
      if (st.playerId && intelLv(st, p) < 3) continue;
      const ctr = worldCenter(p.c, p.r);
      if (p.siege) {
        const prog = clamp(p.siege.progress || 0, 0, 100);
        ctx.beginPath();
        ctx.arc(ctr.x, ctr.y, HEX * 0.62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog / 100);
        ctx.strokeStyle = 'rgba(232,202,135,.78)';
        ctx.lineWidth = 2 / view.scale;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ctr.x, ctr.y, HEX * 0.62, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(8,14,20,.45)';
        ctx.lineWidth = 0.8 / view.scale;
        ctx.stroke();
        ctx.fillStyle = 'rgba(232,202,135,.8)';
        ctx.font = `700 ${Math.max(9, 11 / view.scale)}px "Noto Serif SC",serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⌂', ctr.x, ctr.y - HEX * 0.08);
      }
      if (p.battle) {
        ctx.beginPath();
        ctx.arc(ctr.x, ctr.y, HEX * 0.54, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(120,24,20,.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(223,127,113,.9)';
        ctx.lineWidth = 1.4 / view.scale;
        ctx.stroke();
        ctx.fillStyle = '#e8b0a5';
        ctx.font = `700 ${Math.max(10, 13 / view.scale)}px "Noto Serif SC",serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⚔', ctr.x, ctr.y);
      } else if (p.rebel) {
        ctx.beginPath();
        ctx.arc(ctr.x, ctr.y, HEX * 0.48, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(194,90,79,.55)';
        ctx.lineWidth = 1.1 / view.scale;
        ctx.setLineDash([3 / view.scale, 3 / view.scale]);
        ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(223,127,113,.85)';
        ctx.font = `700 ${Math.max(9, 11 / view.scale)}px "Noto Serif SC",serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⚑', ctr.x, ctr.y);
      }
    }
    ctx.restore();
  }

  function drawRegionLabels() {
    const regions = [['北 境', 0.50, 0.125], ['西 海', 0.11, 0.46], ['中 央 平 原', 0.50, 0.50], ['东 境', 0.89, 0.54], ['南 陆', 0.33, 0.875], ['内 海', 0.598, 0.545]].map(r => [r[0], Math.round(r[1] * (COLS - 1)), Math.round(r[2] * (ROWS - 1))]);
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [label, c, r] of regions) {
      const ctr = worldCenter(c, r);
      ctx.font = '600 24px "Cinzel","Noto Serif SC",serif';
      ctx.fillStyle = 'rgba(238,222,186,.10)';
      ctx.strokeStyle = 'rgba(4,9,13,.20)'; ctx.lineWidth = 3;
      ctx.strokeText(label, ctr.x, ctr.y);
      ctx.fillText(label, ctr.x, ctr.y);
    }
    ctx.restore();
  }

  function drawTradeLinks(st) {
    const nodes = {};
    for (const nd of (D.TRADE_NODES || [])) {
      const ctr = tradeNodeCenter(nd);
      nodes[nd.id] = { ...nd, x: ctr.x * view.scale + view.panX, y: ctr.y * view.scale + view.panY };
    }
    ctx.save();
    for (const [a, b] of TRADE_LINKS) {
      const na = nodes[a], nb = nodes[b];
      if (!na || !nb) continue;
      const mx = (na.x + nb.x) / 2, my = (na.y + nb.y) / 2;
      const dx = nb.x - na.x, dy = nb.y - na.y;
      const len = Math.hypot(dx, dy) || 1;
      const cx = mx - dy / len * 34, cy = my + dx / len * 34;
      ctx.beginPath();
      ctx.moveTo(na.x, na.y);
      ctx.quadraticCurveTo(cx, cy, nb.x, nb.y);
      ctx.strokeStyle = 'rgba(232,202,135,.42)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const id in nodes) {
      const nd = nodes[id];
      ctx.beginPath();
      ctx.arc(nd.x, nd.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,14,20,.8)';
      ctx.fill();
      ctx.strokeStyle = nd.color; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(nd.x, nd.y, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = nd.color; ctx.fill();
    }
    ctx.restore();
  }

  let _miniCache = { key: '', canvas: null };
  function drawMiniMap(st) {
    const wrap = $('#miniWrap'), cv = $('#miniMap');
    if (!wrap || !cv) return;
    const hide = mode === 'menu' || !miniVisible;
    wrap.classList.toggle('hidden', hide);
    const toggle = $('#miniToggle');
    if (toggle) toggle.classList.toggle('active', !!miniVisible && !hide);
    if (hide) return;
    const c2 = cv.getContext('2d');
    const mw = cv.width / 2, mh = cv.height / 2;
    c2.setTransform(2, 0, 0, 2, 0, 0);
    c2.clearRect(0, 0, mw, mh);
    c2.fillStyle = '#0a1319';
    c2.fillRect(0, 0, mw, mh);
    const pad = 4, iw = mw - pad * 2, ih = mh - pad * 2;
    const mx = x => pad + (x / WORLD_W) * iw;
    const my = y => pad + (y / WORLD_H) * ih;
    // 底图缓存：V24 改用已烘焙的省 Path2D 一次性填充，不再逐格重画 4 万个六边形
    const mkey = st.seed + '|' + st.provinces.length + '|' + (st._ownRev || 0) + '|' + st.playerId + '|' + WORLD_W.toFixed(1) + '|' + mw + 'x' + mh + '|' + mapMode;
    if (_miniCache.key !== mkey) {
      let base = _miniCache.canvas;
      const bw = Math.round(mw * 2), bh = Math.round(mh * 2);
      if (!base) { base = document.createElement('canvas'); _miniCache.canvas = base; }
      if (base.width !== bw || base.height !== bh) { base.width = bw; base.height = bh; }
      const b = base.getContext('2d');
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.globalAlpha = 1; b.clearRect(0, 0, bw, bh);
      b.setTransform(2, 0, 0, 2, 0, 0);
      b.fillStyle = '#0a1319'; b.fillRect(0, 0, mw, mh);
      const geo = ensureGeo(st);
      const sx = iw / WORLD_W, sy = ih / WORLD_H;
      // V24：直接缩小贴入当前底图（含地形纹理与国色），不再逐省重填 2609 次路径
      b.save();
      b.imageSmoothingEnabled = true;
      b.globalAlpha = 0.96;
      b.drawImage(landLayer(st), pad, pad, iw, ih);
      b.globalAlpha = 1;
      b.restore();
      // 国界与海岸：直接缩小贴入已烘焙的边界画布（免去每次重描上万段海岸/陆缘）
      const bgeo = borderGeo(st);
      b.save();
      b.imageSmoothingEnabled = true;
      b.globalAlpha = 0.72;
      b.drawImage(borderCanvasFor(st, bgeo), pad, pad, iw, ih);
      b.globalAlpha = 1;
      b.restore();
      _miniCache.key = mkey;
    }
    c2.drawImage(_miniCache.canvas, 0, 0, mw, mh);
    // 军团：玩家金色，可见的他国军队红色
    for (const a of st.armies) {
      if (a.dead || a.men <= 0) continue;
      if (!E.armyVisibleTo(st, st.playerId, a)) continue;
      const p = st.provinces[a.loc];
      if (!p) continue;
      const ctr = worldCenter(p.c, p.r);
      c2.beginPath();
      c2.arc(mx(ctr.x), my(ctr.y), a.owner === st.playerId ? 2 : 1.4, 0, Math.PI * 2);
      c2.fillStyle = a.owner === st.playerId ? '#f3d695' : '#c46f61';
      c2.fill();
    }
    // 舰队：玩家青金色，可见的他国舰队淡蓝
    if (st.navies && st.navies.length) {
      const zById = {};
      for (const z of E.seaZones(st)) zById[z.id] = z;
      for (const f of st.navies) {
        if (f.dead || !E.navyVisibleTo(st, st.playerId, f)) continue;
        const z = zById[f.loc]; if (!z) continue;
        c2.beginPath();
        c2.arc(mx(z.center.x), my(z.center.y), f.owner === st.playerId ? 2.1 : 1.4, 0, Math.PI * 2);
        c2.fillStyle = f.owner === st.playerId ? '#8ed8e8' : '#c9b396';
        c2.fill();
      }
    }
    // 视窗范围
    const x0 = clamp((-view.panX) / view.scale, 0, WORLD_W);
    const y0 = clamp((-view.panY) / view.scale, 0, WORLD_H);
    const x1 = clamp((W - view.panX) / view.scale, 0, WORLD_W);
    const y1 = clamp((H - view.panY) / view.scale, 0, WORLD_H);
    c2.fillStyle = 'rgba(243,214,149,.08)';
    c2.fillRect(mx(x0), my(y0), Math.max(2, mx(x1) - mx(x0)), Math.max(2, my(y1) - my(y0)));
    c2.strokeStyle = 'rgba(246,224,169,.92)';
    c2.lineWidth = 1;
    c2.strokeRect(mx(x0) + .5, my(y0) + .5, Math.max(1, mx(x1) - mx(x0)), Math.max(1, my(y1) - my(y0)));
    c2.strokeStyle = 'rgba(201,164,92,.18)';
    c2.strokeRect(.5, .5, mw - 1, mh - 1);
  }

  function drawDevNumbers(st) {
    if (view.scale < 0.5) return;
    const fs = clamp(9 * Math.max(0.9, view.scale), 9, 13);
    ctx.font = `600 ${fs}px "Noto Serif SC", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of st.provinces) {
      if (p.dev < 20) continue;
      if (st.playerId && intelLv(st, p) < 3) continue;
      const ctr = worldCenter(p.c, p.r);
      const x = ctr.x * view.scale + view.panX;
      const y = ctr.y * view.scale + view.panY;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
      ctx.fillStyle = 'rgba(12,14,10,.82)';
      ctx.fillText(p.dev, x, y + 0.5);
    }
  }

  let _legendKey = '';
  function updateLegend(st) {
    let el = document.getElementById('mapLegend');
    if (!el) {
      el = document.createElement('div');
      el.id = 'mapLegend';
      el.className = 'map-legend';
      $('#mapArea').appendChild(el);
    }
    if (st !== state && st !== preview) return;
    let html = '';
    if (mapMode === 'political') html = `<b>政治</b><span><i style="background:#c9a45c"></i>国色 = 疆域</span><span><i style="background:repeating-linear-gradient(45deg,#c9a45c 0 2px,#2a2018 2px 4px)"></i>斜纹 = 被占领</span><span>★ 首都</span><span>金边 = 你的国家</span><span>数字 = 军团（千）</span>`;
    else if (mapMode === 'terrain') html = '<b>地形</b> ' + ['plains','farmland','forest','hills','mountains','marsh','desert','tundra'].map(t => `<span><i style="background:${D.TERRAIN[t].color}"></i>${D.TERRAIN[t].name}</span>`).join('');
    else if (mapMode === 'dev') html = '<b>发展度</b><span class="grad"></span> 20 → 220';
    else if (mapMode === 'religion') html = '<b>宗教</b> ' + Object.values(D.RELIGIONS).map(r => `<span><i style="background:${r.color}"></i>${r.short}</span>`).join('');
    else if (mapMode === 'culture') html = '<b>文化圈</b> ' + [['west','西方'],['north','北方'],['east','东方'],['south','南方'],['isles','海岛']].map(([k, v]) => `<span><i style="background:${GROUP_COLORS[k]}"></i>${v}</span>`).join('');
    else if (mapMode === 'trade') html = '<b>贸易品</b> ' + Object.values(D.TRADE_GOODS).map(g => `<span><i style="background:${g.color}"></i>${g.name}</span>`).join('');
    else if (mapMode === 'node') html = '<b>商路</b> ' + (D.TRADE_NODES || []).map(nd => `<span><i style="background:${nd.color}"></i>${nd.name}</span>`).join('');
    else if (mapMode === 'inst') html = '<b>思潮</b><span class="grad inst"></span> 未接纳 → 已接纳 3 项';
    else if (mapMode === 'war') html = '<b>战争</b><span><i style="background:#d9b15f"></i>你的领土</span><span><i style="background:#b85046"></i>交战国</span><span><i style="background:#6f9d82"></i>盟友</span><span><i style="background:#5d6a72"></i>中立</span>';
    else if (mapMode === 'unrest') html = '<b>动乱</b><span class="grad unrest"></span> 安定 → 叛乱';
    if (state && state.playerId && ['dev', 'religion', 'culture', 'trade', 'unrest', 'inst'].includes(mapMode)) html += '<span class="fog-key"><i></i>情报未及</span><span class="fog-key">谍网 25 概略 / 60 完整</span>';
    if (html === _legendKey) return;
    _legendKey = html;
    el.innerHTML = html;
  }

  let _labelGeo = { key: '', map: null };
  function labelCentroids(st) {
    const key = st.seed + '|' + st.cells.length + '|' + st.provinces.length + '|' + (st._ownRev || 0);
    if (_labelGeo.key === key && _labelGeo.map) return _labelGeo.map;
    const geo = ensureGeo(st), acc = {};
    for (const p of st.provinces) {
      let a = acc[p.owner];
      if (!a) a = acc[p.owner] = { cx: 0, cy: 0, nc: 0, pc: 0 };
      a.pc++;
    }
    for (let i = 0; i < st.cells.length; i++) {
      const cell = st.cells[i];
      if (!cell.land || cell.pid < 0) continue;
      const p = st.provinces[cell.pid];
      if (!p) continue;
      const a = acc[p.owner];
      if (!a) continue;
      a.cx += geo.cx[i]; a.cy += geo.cy[i]; a.nc++;
    }
    _labelGeo = { key, map: acc };
    return acc;
  }

  function drawLabels(st) {
    if (mode === 'menu' || mapMode === 'node') return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fs = clamp(17 * Math.max(0.78, view.scale), 13, 20);
    const mainFont = `600 ${fs}px "Cinzel","Noto Serif SC","Songti SC",serif`;
    ctx.font = mainFont;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '1.2px';
    // V24 性能：国家质心按归属版本缓存一次（40k 格一次而非每帧 44×60k），可见军团坐标每帧只算一次
    const acc = labelCentroids(st);
    const geo = ensureGeo(st);
    const armyPts = [];
    for (const a of st.armies) {
      if (!E.armyVisibleTo(st, st.playerId, a)) continue;
      const ap = st.provinces[a.loc];
      if (!ap) continue;
      armyPts.push(geo.px[ap.id] * view.scale + view.panX, geo.py[ap.id] * view.scale + view.panY);
    }
    const cands = [];
    for (const n of Object.values(st.nations)) {
      if (!n.alive) continue;
      const a = acc[n.id];
      if (!a || a.pc < 4 || !a.nc) continue;
      let x = a.cx / a.nc * view.scale + view.panX;
      let y = a.cy / a.nc * view.scale + view.panY - Math.max(17, fs * 1.12);
      for (let k = 0; k < armyPts.length; k += 2) {
        if (Math.abs(armyPts[k] - x) < 52 && Math.abs(armyPts[k + 1] - y) < 34) { y -= 24; break; }
      }
      if (x < -90 || x > W + 90 || y < -50 || y > H + 50) continue;
      const label = n.short;
      const tw = ctx.measureText(label).width;
      const bw = tw + 18, bh = fs + 9;
      if (x - bw / 2 < 14 || x + bw / 2 > W - 14) continue;
      cands.push({ n, x, y, label, tw, bw, bh, priority: (n.id === state?.playerId ? 1e6 : 0) + a.pc * 10 + (n.capital ? 3 : 0) });
    }
    cands.sort((a, b) => b.priority - a.priority);
    const placed = [];
    const placedLabels = [];
    const hits = (x, y, bw, bh) => placed.some(r => x < r.x + r.w + 3 && x + bw + 3 > r.x && y < r.y + r.h + 3 && y + bh + 3 > r.y);
    for (const c of cands) {
      const offsets = [
        [0, 0], [0, -(c.bh + 5)], [0, c.bh + 5],
        [0, -(c.bh * 2 + 10)], [0, c.bh * 2 + 10],
        [-(c.bw * .40), 0], [c.bw * .40, 0],
        [-(c.bw * .40), -(c.bh + 5)], [c.bw * .40, -(c.bh + 5)]
      ];
      let px = null, py = null;
      for (const [dx, dy] of offsets) {
        const tx = c.x + dx, ty = c.y + dy;
        if (tx - c.bw / 2 < 14 || tx + c.bw / 2 > W - 14 || ty - c.bh / 2 < 54 || ty + c.bh / 2 > H - 14) continue;
        if (!hits(tx - c.bw / 2, ty - c.bh / 2, c.bw, c.bh)) { px = tx; py = ty; break; }
      }
      if (px == null) continue;
      placed.push({ x: px - c.bw / 2, y: py - c.bh / 2, w: c.bw, h: c.bh });
      const left = px - c.tw / 2 - 3;
      placedLabels.push({ c, px, py, left, sx: left - 5.2, sy: py - .5, tx: px + 4.5 });
    }
    // 盾徽
    ctx.font = '700 4.8px "Cinzel",serif';
    ctx.strokeStyle = 'rgba(246,226,181,.62)';
    ctx.lineWidth = .5;
    for (const q of placedLabels) {
      const sx = q.sx, sy = q.sy;
      ctx.beginPath();
      ctx.moveTo(sx - 4.4, sy - 5.4);
      ctx.lineTo(sx + 4.4, sy - 5.4);
      ctx.lineTo(sx + 4.4, sy + 1.4);
      ctx.lineTo(sx, sy + 5.4);
      ctx.lineTo(sx - 4.4, sy + 1.4);
      ctx.closePath();
      ctx.fillStyle = rgba(q.c.n.color, .92);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(7,11,14,.9)';
      ctx.fillText(q.c.n.emblem || '', sx, sy - .2);
    }
    // 文字：深墨描边 + 暖白填充；不再每国 save/restore/shadowBlur
    ctx.font = mainFont;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(3,8,10,.76)';
    ctx.lineWidth = 1.9;
    ctx.fillStyle = 'rgba(251,245,231,.97)';
    for (const q of placedLabels) {
      ctx.strokeText(q.c.label, q.tx, q.py + .5);
      ctx.fillText(q.c.label, q.tx, q.py + .5);
    }
    // 金色细线
    ctx.strokeStyle = 'rgba(231,201,137,.42)';
    ctx.lineWidth = .65;
    ctx.beginPath();
    for (const q of placedLabels) {
      const y = q.py + fs * .67;
      ctx.moveTo(q.left + 1, y);
      ctx.lineTo(q.left + q.c.tw, y);
    }
    ctx.stroke();
  }


  function drawNodeLabels(st) {
    if (mode === 'menu' || mapMode !== 'node') return;
    const stats = E.tradeNodeStats(st);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const nd of D.TRADE_NODES || []) {
      const ctr = tradeNodeCenter(nd);
      const x = ctr.x * view.scale + view.panX;
      const y = ctr.y * view.scale + view.panY;
      if (x < -90 || x > W + 90 || y < -50 || y > H + 50) continue;
      const info = stats[nd.id] || { value: 0, shares: {} };
      const top = Object.entries(info.shares || {}).sort((a, b) => b[1] - a[1])[0];
      const topName = top && top[1] > 0.001 && st.nations[top[0]] ? st.nations[top[0]].short : '无主';
      const l1 = nd.name;
      const l2 = `${Math.round(info.value || 0)} 金 · ${topName}`;
      const fs1 = clamp(13 * Math.max(0.85, view.scale), 11, 16);
      const fs2 = clamp(10 * Math.max(0.85, view.scale), 9, 12);
      ctx.font = `700 ${fs1}px "Noto Serif SC", "Songti SC", serif`;
      const w = Math.max(ctx.measureText(l1).width, 80) + 18;
      ctx.fillStyle = 'rgba(4,10,14,.72)';
      ctx.fillRect(x - w / 2, y - 26, w, 42);
      ctx.strokeStyle = 'rgba(232,202,135,.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - w / 2, y - 26, w, 42);
      ctx.fillStyle = '#f0d79a';
      ctx.fillText(l1, x, y - 13);
      ctx.font = `500 ${fs2}px "Noto Serif SC", "Songti SC", serif`;
      ctx.fillStyle = 'rgba(235,240,244,.72)';
      ctx.fillText(l2, x, y + 5);
    }
  }

  /* ---------------- V19：海域标签与舰队标牌 ---------------- */
  function drawSeaZoneLabels(st) {
    const zones = E.seaZones(st);
    const selFleet = selectedNavy ? (st.navies || []).find(f => f.id === selectedNavy && !f.dead) : null;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const z of zones) {
      const sx = z.center.x * view.scale + view.panX, sy = z.center.y * view.scale + view.panY;
      if (sx < -140 || sx > W + 140 || sy < -90 || sy > H + 90) continue;
      const hot = selectedZone === z.id || (selFleet && selFleet.loc === z.id);
      ctx.save();
      ctx.font = '600 14px "Noto Serif SC", serif';
      ctx.fillStyle = hot ? 'rgba(244,224,178,.62)' : 'rgba(206,232,238,.20)';
      ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 7;
      ctx.fillText(z.icon + ' ' + z.name, sx, sy - 26);
      ctx.restore();
    }
    ctx.restore();
  }
  function navyMarkerAt(st, f, sx, sy, own, active) {
    const n = st.nations[f.owner];
    if (!n) return;
    const contact = E.fleetIntelContact(st, st.playerId, f);
    if (!contact) return;
    const lvl = contact.level;
    const bw = 46, bh = 16;
    const x = Math.round(sx - bw / 2), y = Math.round(sy - bh / 2);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    ctx.fillStyle = lvl === 1 ? 'rgba(16,18,22,.82)' : 'rgba(8,18,25,.88)';
    roundRect(ctx, x, y, bw, bh, 3); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = lvl === 1 ? 'rgba(150,140,120,.14)' : rgba(n.color, .26);
    roundRect(ctx, x, y, bw, bh, 3); ctx.fill();
    ctx.fillStyle = lvl === 1 ? 'rgba(160,150,130,.6)' : n.color;
    ctx.fillRect(x, y, 3, bh);
    ctx.fillStyle = 'rgba(245,236,214,.9)';
    ctx.font = '5.6px Cinzel, serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(n.emblem || '', x + 6.2, y + bh / 2 + .4);
    ctx.fillStyle = lvl === 1 ? '#cfc4ad' : '#f2ead2';
    ctx.font = '700 8.4px "Noto Serif SC", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const shipTxt = lvl === 1 ? '⚓ ?' : ('⚓' + (contact.ships != null ? contact.ships : E.SHIP_ORDER.reduce((sum, t) => sum + (f.ships[t] || 0), 0)));
    ctx.fillText(shipTxt, x + bw / 2 + 3, y + bh / 2 + .3);
    ctx.strokeStyle = active ? 'rgba(246,218,150,.98)' : lvl === 1 ? 'rgba(170,160,140,.55)' : own ? 'rgba(232,202,135,.52)' : rgba(n.color, .68);
    ctx.lineWidth = active ? 1.5 : .85;
    if (lvl === 1) ctx.setLineDash([3, 2]);
    roundRect(ctx, x + .5, y + .5, bw - 1, bh - 1, 3); ctx.stroke();
    ctx.setLineDash([]);
    if (lvl >= 2 && contact.admiral) {
      ctx.fillStyle = 'rgba(240,210,140,.95)';
      ctx.font = '7px serif'; ctx.textAlign = 'right';
      ctx.fillText('★', x + bw - 3, y + 5.4);
    }
    if (lvl >= 3 && contact.morale != null) {
      const mw = (bw - 8) * clamp(contact.morale / 100, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.fillRect(x + 4, y + bh - 2.4, bw - 8, 1.2);
      ctx.fillStyle = contact.morale < 40 ? 'rgba(205,98,86,.95)' : 'rgba(128,196,212,.92)';
      ctx.fillRect(x + 4, y + bh - 2.4, mw, 1.2);
    }
    ctx.restore();
    navyRects.push({ id: f.id, x, y, w: bw, h: bh, zone: f.loc });
  }
  function drawNavies(st) {
    navyRects = [];
    if (mode === 'menu' || mapMode === 'node' || mapMode === 'inst') return;
    const zones = E.seaZones(st);
    const zById = {};
    for (const z of zones) zById[z.id] = z;
    const scr = z => ({ x: z.center.x * view.scale + view.panX, y: z.center.y * view.scale + view.panY });
    const visible = (st.navies || []).filter(f => !f.dead && E.SHIP_ORDER.reduce((sum, t) => sum + (f.ships[t] || 0), 0) > 0 && E.navyVisibleTo(st, st.playerId, f));
    const ownId = state?.playerId;
    // 航线：仅绘制情报等级足够（≥2 级）的航行舰队；1 级踪迹不泄露航线与目的地
    for (const f of visible) {
      if (!f.order) continue;
      const fc = E.fleetIntelContact(st, st.playerId, f);
      if (!fc || (f.owner !== ownId && fc.level < 2)) continue;
      const route = E.navalRoute(st, f);
      if (!route) continue;
      const pts = route.chain.map(zid => { const z = zById[zid]; return z ? scr(z) : null; }).filter(Boolean);
      if (pts.length < 2) continue;
      // 从舰队当前插值位置开始画
      const cur = pts[0], nxt = pts[1];
      const pr = clamp(f.order.progress || 0, 0, 1);
      const start = { x: cur.x + (nxt.x - cur.x) * pr, y: cur.y + (nxt.y - cur.y) * pr };
      const isOwn = f.owner === ownId, active = selectedNavy === f.id;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      if (pr > 0) ctx.lineTo(nxt.x, nxt.y); else ctx.lineTo(nxt.x, nxt.y);
      for (let i = 2; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      const col = isOwn ? (active ? 'rgba(246,218,150,.96)' : 'rgba(140,206,220,.62)') : 'rgba(196,180,160,.26)';
      if (isOwn) { ctx.strokeStyle = 'rgba(4,10,14,.48)'; ctx.lineWidth = active ? 5 : 3.4; ctx.stroke(); }
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(nxt.x, nxt.y);
      for (let i = 2; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = col; ctx.lineWidth = active ? 2.2 : 1.3; ctx.setLineDash(active ? [8, 5] : [5, 6]);
      if (active) { ctx.shadowColor = 'rgba(240,205,130,.55)'; ctx.shadowBlur = 8; }
      ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
      const end = pts[pts.length - 1];
      ctx.beginPath(); ctx.arc(end.x, end.y, active ? 9 : 6, 0, Math.PI * 2);
      ctx.strokeStyle = col; ctx.lineWidth = active ? 1.8 : 1.1; ctx.stroke();
      const canLabel = active && (isOwn || (fc.level >= 3));
      if (canLabel) {
        const label = route.turnsLeft + ' 月抵达';
        ctx.font = '700 9px "Noto Serif SC", serif';
        const tw = ctx.measureText(label).width + 12;
        const bx = end.x - tw / 2, by = end.y - 29;
        ctx.fillStyle = 'rgba(7,14,19,.9)';
        roundRect(ctx, bx, by, tw, 17, 2); ctx.fill();
        ctx.strokeStyle = 'rgba(240,210,140,.78)'; ctx.lineWidth = 1;
        roundRect(ctx, bx, by, tw, 17, 2); ctx.stroke();
        ctx.fillStyle = '#f0d79a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, end.x, by + 8.8);
      }
      ctx.restore();
    }
    // 停泊舰队按海域聚合并排布
    const groups = {};
    for (const f of visible) {
      if (f.order && f.order.path && f.order.path.length) {
        const route = E.navalRoute(st, f);
        const z0 = zById[route.chain[0]], z1 = zById[route.chain[1]];
        if (z0 && z1) {
          const a = scr(z0), b = scr(z1), pr = clamp(f.order.progress || 0, 0, 1);
          navyMarkerAt(st, f, a.x + (b.x - a.x) * pr, a.y + (b.y - a.y) * pr, f.owner === ownId, selectedNavy === f.id);
        }
        continue;
      }
      (groups[f.loc] = groups[f.loc] || []).push(f);
    }
    for (const zid in groups) {
      const z = zById[zid];
      if (!z) continue;
      const base = scr(z);
      if (base.x < -100 || base.x > W + 100 || base.y < -80 || base.y > H + 80) continue;
      const list = groups[zid].slice().sort((a, b) => {
        const ao = a.owner === ownId ? 1 : 0, bo = b.owner === ownId ? 1 : 0;
        if (ao !== bo) return bo - ao;
        return E.fleetStrength(st, b) - E.fleetStrength(st, a);
      });
      const cols = list.length <= 1 ? 1 : list.length === 2 ? 2 : 3;
      const rows = Math.ceil(list.length / cols);
      list.forEach((f, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const dx = (col - (cols - 1) / 2) * 56;
        const dy = (row - (rows - 1) / 2) * 21 + 4;
        navyMarkerAt(st, f, base.x + dx, base.y + dy, f.owner === ownId, selectedNavy === f.id);
      });
    }
  }

  function drawArmies(st) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    armyRects = [];
    if (mode === 'menu' || mapMode === 'node' || mapMode === 'inst') return;
    const groups = {};
    for (const a of st.armies) {
      if (a.dead || a.men <= 0 || a.embarked) continue;
      if (!E.armyVisibleTo(st, st.playerId, a)) continue;
      // V23：按精确六角格编组 —— 同一省份内不同格位的军团各自成牌
      const ci = E.syncArmyCell(st, a);
      const key = ci >= 0 ? ci : ('p' + a.loc);
      (groups[key] = groups[key] || []).push(a);
    }
    // 行军路线：路径、每段箭头、当前进度光点、终点环与抵达月牌（仅绘制情报可见的军队）
    for (const a of st.armies) {
      if (!a.order || a.dead || a.embarked) continue;
      if (!E.armyVisibleTo(st, st.playerId, a)) continue;
      const route = E.armyRoute(st, a);
      if (!route) continue;
      const pts = route.cells.map(ci => { const cl = st.cells[ci]; if (!cl) return null; const ctr = worldCenter(cl.c, cl.r); return { x: ctr.x * view.scale + view.panX, y: ctr.y * view.scale + view.panY }; }).filter(Boolean);
      if (pts.length < 2) continue;
      const own = a.owner === state?.playerId;
      const active = selectedArmy === a.id;
      const col = own ? (active ? 'rgba(246,218,150,.96)' : 'rgba(232,202,135,.60)') : 'rgba(205,178,150,.22)';
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (own) {
        ctx.strokeStyle = 'rgba(5,9,11,.48)'; ctx.lineWidth = active ? 5.2 : 3.6; ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = col; ctx.lineWidth = active ? 2.2 : 1.4;
      ctx.setLineDash(active ? [8, 5] : [5, 5]);
      if (active) { ctx.shadowColor = 'rgba(240,205,130,.55)'; ctx.shadowBlur = 8; }
      ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
      // V23：逐格路线 —— 每隔一两格画方向箭头，避免逐格小箭头挤成一团
      if (own) {
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i], p1 = pts[i + 1];
          const dx = p1.x - p0.x, dy = p1.y - p0.y;
          const len = Math.hypot(dx, dy);
          if (len < 8) continue;
          if ((i & 1) === 1 && i !== pts.length - 2) continue;
          const ang = Math.atan2(dy, dx);
          const mx = p0.x + dx * .60, my = p0.y + dy * .60;
          const asz = active ? 6.4 : 4.8;
          ctx.beginPath();
          ctx.moveTo(mx + Math.cos(ang) * asz * .55, my + Math.sin(ang) * asz * .55);
          ctx.lineTo(mx - Math.cos(ang - .55) * asz, my - Math.sin(ang - .55) * asz);
          ctx.lineTo(mx - Math.cos(ang + .55) * asz, my - Math.sin(ang + .55) * asz);
          ctx.closePath(); ctx.fillStyle = col; ctx.fill();
        }
        // 当前格内行进光点（体现连续推进而非一格一格跳）
        const px = pts[0].x + (pts[1].x - pts[0].x) * route.progress;
        const py = pts[0].y + (pts[1].y - pts[0].y) * route.progress;
        ctx.beginPath(); ctx.arc(px, py, 6.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244,214,143,.20)'; ctx.fill();
        ctx.beginPath(); ctx.arc(px, py, 3.1, 0, Math.PI * 2);
        ctx.fillStyle = '#f6e2b0'; ctx.fill();
        ctx.strokeStyle = 'rgba(20,14,8,.85)'; ctx.lineWidth = 1; ctx.stroke();
        // 目标格六角框 + 抵达月牌
        const end = pts[pts.length - 1];
        hexPath(end.x, end.y, HEX * view.scale * 0.95);
        ctx.strokeStyle = col; ctx.lineWidth = active ? 1.8 : 1.2; ctx.stroke();
        if (active) {
          const label = route.turnsLeft + ' 月抵达 · ' + route.hopsLeft + ' 格';
          ctx.font = '700 9px "Noto Serif SC", serif';
          const tw = ctx.measureText(label).width + 12;
          const bx = end.x - tw / 2, by = end.y - 30;
          ctx.fillStyle = 'rgba(7,12,15,.88)';
          roundRect(ctx, bx, by, tw, 17, 2); ctx.fill();
          ctx.strokeStyle = 'rgba(240,210,140,.78)'; ctx.lineWidth = 1;
          roundRect(ctx, bx, by, tw, 17, 2); ctx.stroke();
          ctx.fillStyle = '#f0d79a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(label, end.x, by + 8.8);
        }
      } else {
        // 他国行军：仅保留极淡的轨迹
        const end = pts[pts.length - 1];
        ctx.beginPath(); ctx.arc(end.x, end.y, 5, 0, Math.PI * 2);
        ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.restore();
    }
    // V25：登陆路线与目标标记（选中己方军团时）
    for (const a of st.armies) {
      if (a.dead || !a.landing || a.owner !== st.playerId) continue;
      const ld = a.landing;
      const tcl = st.cells[ld.targetCell];
      if (!tcl) continue;
      const aci2 = E.syncArmyCell(st, a);
      const fromCl = aci2 >= 0 ? st.cells[aci2] : null;
      const tc = worldCenter(tcl.c, tcl.r);
      const tx = tc.x * view.scale + view.panX, ty = tc.y * view.scale + view.panY;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(tx, ty, 9 + Math.sin(performance.now() / 320) * 2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(110,200,235,.9)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(tx, ty, 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(140,220,250,.95)'; ctx.fill();
      if (fromCl) {
        const fc = worldCenter(fromCl.c, fromCl.r);
        const fx = fc.x * view.scale + view.panX, fy = fc.y * view.scale + view.panY;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx, ty);
        ctx.strokeStyle = 'rgba(110,200,235,.55)'; ctx.lineWidth = 1.6; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.font = '700 9px "Noto Serif SC", serif';
      const lt = '⚓ 登陆 ' + ((E.LANDING_STAGE_NAMES[ld.stage] || '').slice(0, 4));
      const lw = ctx.measureText(lt).width + 12;
      ctx.fillStyle = 'rgba(7,18,26,.9)'; roundRect(ctx, tx - lw / 2, ty - 30, lw, 16, 2); ctx.fill();
      ctx.strokeStyle = 'rgba(120,205,240,.75)'; ctx.lineWidth = 1; roundRect(ctx, tx - lw / 2, ty - 30, lw, 16, 2); ctx.stroke();
      ctx.fillStyle = '#bfe6f7'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lt, tx, ty - 21.8);
      ctx.restore();
    }
    // 部队标牌（精确落在所在地块中心）
    for (const key in groups) {
      const gcell = st.cells[Number(key)];
      if (!gcell || !gcell.land || gcell.pid < 0) continue;
      const p = st.provinces[gcell.pid];
      if (!p) continue;
      const ctr = worldCenter(gcell.c, gcell.r);
      const sx = ctr.x * view.scale + view.panX;
      const sy = ctr.y * view.scale + view.panY;
      const list = groups[key].slice().sort((a, b) => a.owner.localeCompare(b.owner));
      // 同一地块的军队合并为一枚计数器，避免叠牌遮住地图
      const main = list.find(a => a.owner === state?.playerId) || list.slice().sort((a, b) => b.men - a.men)[0];
      const totalMen = list.reduce((sum, a) => sum + a.men, 0);
      const n = st.nations[main.owner];
      if (n) {
        if (totalMen < 1600 && main.owner !== state?.playerId && selectedArmy !== main.id && view.scale < 0.85) {
          // 小股部队在远景不显示
        } else {
          const bw = 44, bh = 16;
          const x = Math.round(sx - bw / 2);
          const y = Math.round(sy + 9);
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
          ctx.fillStyle = 'rgba(9,14,19,.82)';
          roundRect(ctx, x, y, bw, bh, 2); ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = rgba(n.color, .20);
          roundRect(ctx, x, y, bw, bh, 2); ctx.fill();
          ctx.fillStyle = n.color;
          ctx.fillRect(x, y, 3, bh);
          ctx.fillStyle = 'rgba(245,236,214,.88)';
          ctx.font = '5.8px Cinzel, serif';
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(n.emblem || '', x + 6.5, y + bh / 2 + .5);
          const own = main.owner === state?.playerId;
          ctx.strokeStyle = selectedArmy === main.id ? 'rgba(240,210,140,.98)' : own ? 'rgba(232,202,135,.46)' : rgba(n.color, .60);
          ctx.lineWidth = selectedArmy === main.id ? 1.4 : .85;
          roundRect(ctx, x + .5, y + .5, bw - 1, bh - 1, 2); ctx.stroke();
          ctx.fillStyle = '#f7eed9';
          ctx.font = '700 8.8px "Noto Serif SC", serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(totalMen >= 1000 ? (totalMen / 1000).toFixed(1) + 'k' : Math.round(totalMen), x + bw / 2 + 2, y + bh / 2 + .3);
          if (list.length > 1) {
            ctx.fillStyle = 'rgba(232,202,135,.9)';
            ctx.font = '600 6.4px Georgia, serif';
            ctx.textAlign = 'right';
            ctx.fillText('×' + list.length, x + bw - 3, y + 5.4);
          }
          if (main.general) {
            ctx.fillStyle = 'rgba(232,202,135,.95)';
            ctx.font = '7px serif';
            ctx.textAlign = 'right';
            ctx.fillText('★', x + bw - 3, y + bh - 4.5);
          }
          const morale = list.reduce((sum, a) => sum + a.morale, 0) / list.length;
          const mw = (bw - 8) * clamp(morale / 100, 0, 1);
          ctx.fillStyle = 'rgba(0,0,0,.42)';
          ctx.fillRect(x + 4, y + bh - 2.4, bw - 8, 1.2);
          ctx.fillStyle = morale < 45 ? 'rgba(201,92,79,.95)' : 'rgba(150,190,160,.9)';
          ctx.fillRect(x + 4, y + bh - 2.4, mw, 1.2);
          ctx.restore();
          armyRects.push({ id: main.id, x, y, w: bw, h: bh, loc: main.loc, cell: gcell.idx, ids: list.filter(a => a.owner === state?.playerId && !a.dead).map(a => a.id) });
        }
      }
      // 叛乱标记（仅情报可见省份）
      if (p.rebel && (!st.playerId || intelLv(st, p) >= 3)) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx - 26, sy - 27, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(122,47,40,.94)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(232,155,145,.9)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#f3d8c8';
        ctx.font = '10px "Noto Serif SC", serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('叛', sx - 26, sy - 26);
        ctx.restore();
      }
      // 战斗标记
      if (p.battle) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx + 26, sy - 27, 11, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(120,35,28,.92)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(240,180,160,.8)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#f3d8c8';
        ctx.font = '11px serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⚔', sx + 26, sy - 26);
        ctx.restore();
      }
    }
  }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  /* ---------------- 顶栏 ---------------- */
  function renderTop() {
    if (!state) return;
    const n = state.nations[state.playerId];
    if (!n) return;
    $('#flagBox').style.background = n.color;
    $('#flagText').textContent = n.emblem;
    $('#countryName').textContent = n.name;
    $('#countrySub').textContent = n.alive ? '伊利里亚大陆 · ' + E.dateStr(state.turn) : '已灭亡';
    $('#dateLabel').textContent = E.dateStr(state.turn);
    const inc = E.computeIncome(state, n.id);
    $('#resGold').textContent = fmt(n.treasury);
    $('#resIncome').textContent = (inc.net >= 0 ? '+' : '') + fmt1(inc.net);
    $('#resIncome').className = 'res-sub ' + (inc.net >= 0 ? '' : 'neg');
    $('#resMp').textContent = fmt(n.manpower / 1000) + 'k';
    $('#resMpGain').textContent = '+' + fmt1(inc.mpGain / 1000) + 'k';
    $('#resStab').textContent = (n.stability >= 0 ? '+' : '') + n.stability;
    $('#resStabSub').textContent = n.stability >= 2 ? '安定' : n.stability >= 0 ? '稳固' : n.stability >= -1 ? '动摇' : '动荡';
    $('#resStabSub').className = 'res-sub ' + (n.stability < 0 ? 'neg' : n.stability >= 2 ? '' : 'dim');
    $('#resWe').textContent = fmt1(n.warExhaustion);
    $('#resWeSub').textContent = n.warExhaustion > 10 ? '厌战' : n.warExhaustion > 3 ? '疲惫' : '安宁';
    $('#resWeSub').className = 'res-sub ' + (n.warExhaustion > 10 ? 'neg' : 'dim');
    const pres = $('#resPrestige');
    if (pres) {
      pres.textContent = Math.round(n.prestige || 0);
      $('#resPrestigeSub').textContent = n.prestige >= 70 ? '赫赫' : n.prestige >= 40 ? '有声' : n.prestige >= 20 ? '初显' : '无名';
      $('#resPrestigeSub').className = 'res-sub ' + (n.prestige >= 40 ? '' : 'dim');
    }
    $('#countrySub').textContent = n.alive ? (n.ruler ? n.ruler.name + ' · ' + (D.GOVERNMENTS[n.government] || {}).name : '伊利里亚大陆') : '已灭亡';
    $$('#speedBox .spd').forEach(b => b.classList.toggle('active', Number(b.dataset.speed) === state.speed));
    const cycle = $('#speedCycle');
    if (cycle) {
      cycle.textContent = state.speed > 0 ? state.speed + '×' : '继续';
      cycle.classList.toggle('running', state.speed > 0);
    }
  }

  /* ---------------- 移动端抽屉 ---------------- */
  const TAB_NAMES = { nation: '国情', court: '宫廷', economy: '经济', military: '军事', diplo: '外交', intel: '情报', tech: '科技', focus: '国策' };
  const PAGE_META = {
    nation: { kicker: 'THE CROWN & THE REALM', title: '王座与国土', sub: '你的王朝、领地与财政，一页总览。' },
    court: { kicker: 'COURT & ESTATES', title: '宫廷与阶层', sub: '君主、枢密顾问、四大阶层与国家法令。' },
    economy: { kicker: 'TREASURY & TRADE', title: '国库与商路', sub: '税收、贸易节点、借贷与物价。' },
    military: { kicker: 'ARMIES & WAR', title: '军团与战争', sub: '兵力、传统、战事与征募。' },
    diplo: { kicker: 'DIPLOMACY & POWERS', title: '外交与列强', sub: '关系、同盟、宣称与包围网。' },
    intel: { kicker: 'SHADOWS & SECRETS', title: '密探院', sub: '密探、列国谍网、反谍戒备与秘密行动。' },
    tech: { kicker: 'KNOWLEDGE & TIME', title: '知识与时代', sub: '科技、时代思潮与国家理念。' },
    focus: { kicker: 'NATIONAL FOCUS', title: '国策', sub: '五大分支、二十七项国策与两项互斥终章，决定王国的道路。' }
  };
  function isMobile() { return window.innerWidth <= 860; }
  function syncMobileSheet() {
    const scrim = $('#mobileScrim');
    if (!scrim) return;
    const open = $('#leftPanel')?.classList.contains('open') || $('#rightPanel')?.classList.contains('open');
    scrim.classList.toggle('show', isMobile() && !!open);
  }
  function bindSheetDrag() {
    $$('.sheet-head').forEach(head => {
      const panel = head.closest('#leftPanel, #rightPanel');
      if (!panel) return;
      let startY = 0, startH = 0, dragging = false;
      head.addEventListener('pointerdown', e => {
        if (e.target.closest('button')) return;
        dragging = true; startY = e.clientY; startH = panel.getBoundingClientRect().height;
        panel.classList.add('dragging');
        head.setPointerCapture?.(e.pointerId);
      });
      head.addEventListener('pointermove', e => {
        if (!dragging) return;
        const h = clamp(startH + (startY - e.clientY), 140, window.innerHeight * 0.84);
        panel.style.height = h + 'px';
      });
      const end = () => {
        if (!dragging) return;
        dragging = false;
        panel.classList.remove('dragging');
        const h = panel.getBoundingClientRect().height;
        panel.style.height = '';
        if (h < 180) closeSheets();
      };
      head.addEventListener('pointerup', end);
      head.addEventListener('pointercancel', end);
    });
  }

  function openSheet(side) {
    if (!isMobile()) return;
    const left = $('#leftPanel'), right = $('#rightPanel');
    if (side === 'left') {
      right.classList.remove('open');
      left.classList.add('open');
    } else {
      left.classList.remove('open');
      right.classList.add('open');
    }
    syncMobileSheet();
  }
  function closeSheets() {
    $('#leftPanel')?.classList.remove('open');
    $('#rightPanel')?.classList.remove('open');
    syncMobileSheet();
  }
  function setActiveTab(tab) {
    activeTab = tab;
    $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === tab));
    $$('#mobileNav button').forEach(x => x.classList.toggle('active', x.dataset.nav === tab));
    const title = $('#sheetTitle');
    if (title) title.textContent = TAB_NAMES[tab] || '国情';
    if (tab !== 'focus' && focusBoardOpen) closeFocusBoard();
  }

  /* ---------------- 桌面态势 outliner ---------------- */
  function renderOutliner() {
    const panel = $('#outliner');
    if (!panel) return;
    if (!state || mode !== 'game' || isMobile()) { panel.classList.add('hidden'); return; }
    const me = state.nations[state.playerId];
    if (!me) { panel.classList.add('hidden'); return; }
    const armies = state.armies.filter(a => a.owner === me.id && !a.dead).sort((a, b) => b.men - a.men);
    const wars = E.warsOf(state, me.id);
    const rebels = E.provincesOf(state, me.id).filter(p => p.rebel);
    panel.classList.remove('hidden');
    panel.classList.toggle('collapsed', outCollapsed);
    panel.querySelectorAll('[data-out]').forEach(b => b.classList.toggle('active', b.dataset.out === outMode));
    let html = '';
    if (outMode === 'army') {
      html = armies.length ? armies.slice(0, 8).map(a => {
        const p = state.provinces[a.loc];
        const oRoute = a.order ? E.armyRoute(state, a) : null;
        const oDest = oRoute ? state.provinces[oRoute.destId] : null;
        const oSub = oRoute ? `→ ${oDest ? oDest.name : '?'} · ${oRoute.hopsLeft}格 · ${oRoute.turnsLeft} 月` : `${p ? p.name : ''} · 驻扎`;
        return `<button class="out-row" data-kind="army" data-id="${a.id}">
          <i class="out-dot" style="background:${me.color}"></i>
          <span class="out-main"><span class="out-name">${a.name}</span><span class="out-sub">${oSub}</span></span>
          <span class="out-meta">${fmt1(a.men / 1000)}k</span>
        </button>`;
      }).join('') : '<div class="out-empty">没有可用军团</div>';
    } else if (outMode === 'navy') {
      const fleets = E.naviesOf(state, me.id).sort((a, b) => E.fleetStrength(state, b) - E.fleetStrength(state, a));
      html = fleets.length ? fleets.slice(0, 8).map(f => {
        const z = E.SEA_ZONE_DEFS.find(q => q.id === f.loc) || { name: '海域' };
        const rt = f.order ? E.navalRoute(state, f) : null;
        const dz = rt ? E.SEA_ZONE_DEFS.find(q => q.id === rt.destId) : null;
        const ships = E.SHIP_ORDER.reduce((sum, t) => sum + (f.ships[t] || 0), 0);
        return `<button class="out-row" data-kind="navy" data-id="${f.id}">
          <i class="out-dot" style="background:${me.color}"></i>
          <span class="out-main"><span class="out-name">⚓ ${f.name}</span><span class="out-sub">${rt && dz ? `→ ${dz.name} · ${rt.turnsLeft} 月` : z.name + ' · 驻泊'}</span></span>
          <span class="out-meta">⚓ ${ships}</span>
        </button>`;
      }).join('') : '<div class="out-empty">没有可用舰队</div>';
    } else if (outMode === 'war') {
      html = wars.length ? wars.map(w => {
        const mineAtk = w.attackers.includes(me.id);
        const foes = mineAtk ? w.defenders : w.attackers;
        const names = foes.map(x => state.nations[x]?.short || '').filter(Boolean).join('、');
        const rel = mineAtk ? (w.score || 0) : -(w.score || 0);
        return `<button class="out-row" data-kind="war" data-id="${w.id}">
          <i class="out-dot" style="background:#b46e50"></i>
          <span class="out-main"><span class="out-name">对 ${names || '敌国'} 的战争</span><span class="out-sub">第 ${Math.max(1, state.turn - w.startTurn)} 个月</span></span>
          <span class="out-meta" style="color:${rel >= 0 ? '#a9c9b1' : '#df9a91'}">${rel > 0 ? '+' : ''}${Math.round(rel)}</span>
        </button>`;
      }).join('') : '<div class="out-empty">没有进行中的战争</div>';
    } else {
      html = rebels.length ? rebels.slice(0, 8).map(p => `<button class="out-row" data-kind="rebel" data-id="${p.id}">
          <i class="out-dot" style="background:#c25a4f"></i>
          <span class="out-main"><span class="out-name">${p.name}叛军</span><span class="out-sub">动乱 ${Math.round(p.unrest)} · ${p.rebel.months || 0} 个月</span></span>
          <span class="out-meta" style="color:#df9a91">${fmt1(p.rebel.men / 1000)}k</span>
        </button>`).join('') : '<div class="out-empty">境内没有叛军</div>';
    }
    const body = $('#outBody');
    const sc = body.scrollTop;
    body.innerHTML = html;
    body.scrollTop = sc;
    const labels = { army: '军队', navy: '海军', war: '战争', rebel: '叛乱' };
    const fleetCnt = E.naviesOf(state, me.id).length;
    panel.querySelectorAll('[data-out]').forEach(b => { b.textContent = labels[b.dataset.out] + (b.dataset.out === 'army' ? ` ${armies.length}` : b.dataset.out === 'navy' ? ` ${fleetCnt}` : b.dataset.out === 'war' ? ` ${wars.length}` : ` ${rebels.length}`); });
  }

  /* ---------------- 左面板 ---------------- */
  function renderLeft() {
    const el = $('#leftContent');
    if (!state) { el.innerHTML = ''; return; }
    $$('#mobileNav button').forEach(x => x.classList.toggle('active', x.dataset.nav === activeTab));
    const title = $('#sheetTitle');
    if (title) title.textContent = TAB_NAMES[activeTab] || '国情';
    const sc = el.scrollTop;
    let html = '';
    if (activeTab === 'nation') html = nationTab();
    else if (activeTab === 'court') html = courtTab();
    else if (activeTab === 'economy') html = economyTab();
    else if (activeTab === 'military') html = militaryTab();
    else if (activeTab === 'diplo') html = diploTab();
    else if (activeTab === 'intel') html = intelTab();
    else if (activeTab === 'tech') html = techTab();
    else if (activeTab === 'focus') html = focusTab();
    const meta = PAGE_META[activeTab];
    if (meta) html = `<div class="page-head"><div class="ph-kicker">${meta.kicker}</div><div class="ph-title">${meta.title}</div><div class="ph-sub">${meta.sub}</div></div>` + html;
    el.innerHTML = html;
    el.scrollTop = sc;
  }

  function rulerCard(n) {
    const r = n.ruler;
    if (!r) return '';
    const heir = n.heir;
    const traits = (r.traits || []).map(id => (D.RULER_TRAITS || []).find(t => t.id === id)).filter(Boolean);
    const traitHtml = traits.length ? `<div class="ruler-traits">${traits.map(t => `<span class="ruler-trait ${t.good ? 'good' : 'bad'}" title="${t.name}：${t.desc}">${t.name}</span>`).join('')}</div>` : '';
    return `<div class="ruler-card">
      <div class="ruler-main">
        <div class="ruler-portrait" style="--rc:${n.color}">
          <span class="rp-crown">♛</span>
          <b>${(r.name || '?').slice(0, 1)}</b>
          <i class="rp-ring"></i>
        </div>
        <div class="ruler-copy">
          <div class="ruler-name">${r.name}</div>
          <div class="ruler-house">${n.dynasty || '无名王朝'}</div>
          <div class="ruler-meta">${(D.GOVERNMENTS[n.government] || {}).name || '君主'} · ${r.age} 岁 · ${(D.RELIGIONS[n.religion] || {}).name || ''}</div>
          ${traitHtml}
        </div>
      </div>
      <div class="ruler-stats"><span>行政<b>${r.adm}</b></span><span>外交<b>${r.dip}</b></span><span>军事<b>${r.mil}</b></span></div>
      <div class="heir-line">${heir ? `王储：<b>${heir.name}</b> · ${heir.age} 岁 · 继承权 ${Math.round(heir.claim)}` : '王储：<b style="color:#df9a91">空缺</b> · 王朝继承存在风险'}</div>
    </div>`;
  }

  function tutCard(n) {
    const tut = n.tutorial;
    if (!tut || !tut.active) return '';
    if (tut.step >= D.TUTORIAL.length) return `<div class="tut-card"><div class="tut-step">序章完成</div><div class="tut-title">王座已经稳固</div><div class="tut-desc">你掌握了统治的基本工具。接下来的一个半世纪，由你自己书写。</div></div>`;
    const step = D.TUTORIAL[tut.step];
    const dots = D.TUTORIAL.map((t, i) => `<i class="${i < tut.step ? 'on' : ''}"></i>`).join('');
    return `<div class="tut-card">
      <div class="tut-step">序章 · 第 ${tut.step + 1} / ${D.TUTORIAL.length} 步</div>
      <div class="tut-title">${step.title}</div>
      <div class="tut-desc">${step.desc}</div>
      <div class="tut-dots">${dots}</div>
    </div>`;
  }

  function nationTab() {
    const n = state.nations[state.playerId];
    const rank = E.ranking(state);
    const pos = rank.findIndex(r => r.id === n.id) + 1;
    const inc = E.computeIncome(state, n.id);
    const prov = E.provincesOf(state, n.id).length;
    const dev = E.totalDev(state, n.id);
    const avgUnrest = Math.round(E.provincesOf(state, n.id).reduce((s, p) => s + p.unrest, 0) / Math.max(1, prov));
    let html = `<div class="stat-grid">
      <div class="stat"><span class="lbl">省份 / 发展</span><span class="val">${prov}<small> / ${dev}</small></span></div>
      <div class="stat"><span class="lbl">军队 / 上限</span><span class="val">${E.regimentsOf(state, n.id)}<small> / ${E.forceLimit(state, n.id)} 团</small></span></div>
      <div class="stat"><span class="lbl">国力排名</span><span class="val">${pos}<small> / ${rank.length}</small></span></div>
      <div class="stat"><span class="lbl">平均动乱</span><span class="val" style="color:${avgUnrest > 35 ? '#df9a91' : avgUnrest > 20 ? '#e0c08a' : '#a9c9b1'}">${avgUnrest}</span></div>
    </div>
    <div class="section-title">王座</div>
    ${rulerCard(n)}
    <div class="section-title">宫廷工程</div>
    <div class="great-grid">${Object.entries(D.GREAT_WORKS || {}).map(([key, gw]) => {
      const built = (n.greatWorks || []).includes(key);
      const poor = n.treasury < gw.cost;
      return `<div class="great-card ${built ? 'built' : ''}">
        <div class="gc-icon">${gw.icon}</div>
        <div class="gc-name">${gw.name}</div>
        <div class="gc-desc">${gw.desc}</div>
        ${built ? '<div class="gc-built">已落成</div>' : `<button class="btn small" data-act="great-work" data-key="${key}" ${poor ? 'disabled' : ''} title="${gw.desc} · 造价 ${gw.cost} 金币">${poor ? '金币不足' : gw.cost + ' 金币'}</button>`}
      </div>`;
    }).join('')}</div>
    <div class="section-title">财政</div>
    <div class="ledger">
      <div class="ledger-row"><span>税收</span><span class="pos">+${fmt1(inc.tax)}</span></div>
      <div class="ledger-row"><span>生产</span><span class="pos">+${fmt1(inc.prod)}</span></div>
      <div class="ledger-row"><span>贸易</span><span class="pos">+${fmt1(inc.trade)}</span></div>
      ${inc.occ > 0 ? `<div class="ledger-row"><span>占领区收入</span><span class="pos">+${fmt1(inc.occ)}</span></div>` : ''}
      <div class="ledger-row"><span>军费与维护</span><span class="neg">-${fmt1(inc.upkeep)}</span></div>
      <div class="ledger-row"><span>宫廷与债务</span><span class="neg">-${fmt1(inc.court + inc.interest)}</span></div>
      <div class="ledger-row total"><span>月净收入</span><span class="${inc.net >= 0 ? 'pos' : 'neg'}">${inc.net >= 0 ? '+' : ''}${fmt1(inc.net)}</span></div>
    </div>
    <button class="btn block" data-act="open-ledger" style="margin-top:6px">打开账本与图表</button>
    <div class="section-title">稳定与秩序</div>
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
      <div class="pips">`;
    for (let i = -3; i <= 3; i++) {
      const lit = n.stability >= 0 ? (i >= 0 && i <= n.stability) : (i < 0 && i >= n.stability);
      html += `<span class="pip ${lit ? 'on' : ''} ${i < 0 ? 'neg' : ''}"></span>`;
    }
    const scost = E.stabCost(n), smax = n.stability >= 3, spoor = n.treasury < scost;
    html += `</div><span style="font-size:11px;color:var(--dim)">${n.stability >= 2 ? '国泰民安' : n.stability >= 0 ? '秩序尚可' : '暗流涌动'}</span></div>
      <button class="btn block" data-act="boost-stab" ${smax || spoor ? 'disabled' : ''} title="${smax ? '稳定度已达上限' : spoor ? '国库不足' : '提升 1 点稳定度'}">${smax ? '稳定度已满' : '提升稳定度 · ' + scost + ' 金币'}</button>
    <div style="margin-top:8px">
      <span class="chip">合法性 ${Math.round(n.legitimacy)}</span>
      <span class="chip">威望 ${Math.round(n.prestige)}</span>
      <span class="chip ${n.corruption > 15 ? 'bad' : ''}">腐败 ${Math.round(n.corruption)}</span>
      <span class="chip ${n.inflation > 6 ? 'bad' : ''}">通胀 ${fmt1(n.inflation)}%</span>
      <span class="chip ${n.ae > 30 ? 'bad' : ''}">扩张恶名 ${Math.round(n.ae)}</span>
      ${(() => { const c = E.coalitionStatus(state, n.id); return c.members.length ? `<span class="chip bad" title="${c.members.map(id => state.nations[id] ? state.nations[id].short : id).join('、')}">包围网 ${c.members.length} 国</span>` : ''; })()}
    </div>
    <div class="section-title">编年史</div>
    <div class="log">`;
    for (const l of state.log.slice(0, 30)) {
      html += `<div class="log-entry ${l.type}"><span class="ld">${E.dateStr(l.turn)}</span>${l.text}</div>`;
    }
    html += `</div>`;
    return html;
  }

  function courtTab() {
    const n = state.nations[state.playerId];
    const advCount = (n.advisors || []).filter(Boolean).length;
    const roleIcon = r => (D.ADVISOR_ROLES[r] || {}).icon || '◇';
    const advisorSlot = (a, i) => {
      if (!a) return `<div class="advisor-slot empty"><span class="adv-vac">空 缺</span><small>任命一位枢密顾问</small></div>`;
      return `<div class="advisor-slot filled">
        <div class="adv-top"><span class="adv-icon">${roleIcon(a.role)}</span><span class="adv-lv">${'I'.repeat(a.level)}</span></div>
        <div class="adv-name">${a.name}</div>
        <div class="adv-title">${a.title}</div>
        <div class="adv-bonus">${a.bonus}</div>
        <div class="adv-foot"><span>${a.salary.toFixed(1)}/月</span><button class="adv-x" data-act="dismiss-advisor" data-slot="${i}" title="解除此顾问的职务">✕</button></div>
      </div>`;
    };
    let html = `${rulerCard(n)}
    <div class="section-title">枢密顾问 <span class="sec-count">${advCount} / 3</span></div>
    <div class="advisor-grid">${[0,1,2].map(i => advisorSlot((n.advisors || [])[i], i)).join('')}</div>
    <div class="advisor-pool-head"><span>候选顾问</span><button class="btn small" data-act="refresh-advisors" ${n.treasury < E.gold(20) ? 'disabled' : ''} title="花费 ${E.gold(20)} 金币，更换一批候选顾问">刷新 · ${E.gold(20)}</button></div>
    <div class="advisor-pool">${(n.advisorPool || []).map((a, i) => `<div class="adv-cand">
      <span class="adv-icon">${roleIcon(a.role)}</span>
      <div class="adv-cand-main"><b>${a.name}</b><small>${a.title} · 等级 ${a.level} · ${a.trait}</small><em>${a.bonus}</em></div>
      <button class="btn small" data-act="hire-advisor" data-idx="${i}" ${advCount >= 3 || n.treasury < a.cost ? 'disabled' : ''}>任命 · ${a.cost}</button>
    </div>`).join('')}</div>
    <div class="section-title">正统性</div>
    <div class="bar-row"><span>合法性</span><div class="bar gold"><i style="width:${clamp(n.legitimacy, 0, 100)}%"></i></div><b>${Math.round(n.legitimacy)}</b></div>
    <div class="bar-row"><span>威望</span><div class="bar gold"><i style="width:${clamp(n.prestige, 0, 100)}%"></i></div><b>${Math.round(n.prestige)}</b></div>
    <div style="display:flex;gap:5px;margin-top:6px">
      ${n.heir ? '<button class="btn small danger" data-act="disinherit">废黜王储</button>' : '<span class="chip bad">无继承人 · 合法性每月流失</span>'}
    </div>
    <div class="section-title">四大阶层</div>`;
    for (const e of D.ESTATES) {
      const es = n.estates[e.id];
      const loy = Math.round(es.loyalty), inf = Math.round(es.influence);
      html += `<div class="estate-row">
        <div class="estate-head"><span class="ei">${e.icon}</span><span>${e.name}</span><span class="est-loy">${loy >= 60 ? '忠诚' : loy >= 40 ? '观望' : '不满'}</span></div>
        <div class="bar-row"><span>忠诚</span><div class="bar loyal"><i style="width:${loy}%"></i></div><b>${loy}</b></div>
        <div class="bar-row"><span>影响</span><div class="bar"><i style="width:${inf}%"></i></div><b>${inf}</b></div>
        <div class="estate-desc" title="忠诚影响税收、兵源与叛乱；影响力影响阶层特权与宫廷事件。忠诚低于 40 时可能引发动乱。">${e.desc}</div>
        <div class="estate-actions"><button class="btn small" data-act="pacify" data-estate="${e.id}" ${n.treasury < E.gold(60) ? 'disabled' : ''}>安抚 · ${E.gold(60)}</button></div>
      </div>`;
    }
    html += `<button class="btn block" data-act="diet" ${n.treasury < E.gold(100) ? 'disabled' : ''}>召开三级会议 · ${E.gold(100)} 金币</button>
    <div style="font-size:9px;color:var(--dim2);margin-top:4px;line-height:1.5">三级会议：全阶层忠诚 +15、合法性 +3，每五年一次。</div>
    <div class="section-title">国家法令</div>`;
    for (const key in D.LAWS) {
      const law = D.LAWS[key];
      html += `<div class="law-block"><div class="law-title">${law.name}</div><div class="law-opts">`;
      for (const opt of law.options) {
        html += `<button class="btn small ${n.laws[key] === opt.id ? 'on' : ''}" data-act="law" data-law="${key}" data-opt="${opt.id}" title="${opt.desc} · 花费 ${E.gold(100)} 金币" ${n.treasury < E.gold(100) || n.laws[key] === opt.id ? 'disabled' : ''}>${opt.name}</button>`;
      }
      html += `</div><div class="estate-desc">${(law.options.find(o => o.id === n.laws[key]) || {}).desc || ''}</div></div>`;
    }
    return html;
  }

  function economyTab() {
    const n = state.nations[state.playerId];
    const inc = E.computeIncome(state, n.id);
    const debt = (n.loans || []).reduce((s, l) => s + l.amount, 0);
    const activeMerchants = Object.keys(n.merchants || {}).filter(k => (n.merchants[k] || 0) > state.turn).length;
    let html = `<div class="stat-grid">
      <div class="stat"><span class="lbl">国库</span><span class="val">${fmt(n.treasury)}</span></div>
      <div class="stat"><span class="lbl">月净收入</span><span class="val ${inc.net < 0 ? 'neg' : ''}">${inc.net >= 0 ? '+' : ''}${fmt1(inc.net)}</span></div>
      <div class="stat"><span class="lbl">债务</span><span class="val" style="color:${debt > 800 ? '#df9a91' : '#efe2c4'}">${fmt(debt)}</span></div>
      <div class="stat"><span class="lbl">利息 / 月</span><span class="val">${fmt1(inc.interest)}</span></div>
    </div>
    <div class="section-title">收支明细</div>
    <div class="ledger">
      <div class="ledger-row"><span>税收</span><span class="pos">+${fmt1(inc.tax)}</span></div>
      <div class="ledger-row"><span>生产</span><span class="pos">+${fmt1(inc.prod)}</span></div>
      <div class="ledger-row"><span>贸易</span><span class="pos">+${fmt1(inc.trade)}</span></div>
      <div class="ledger-row"><span>黄金与占领</span><span class="pos">+${fmt1(inc.gold + inc.occ)}</span></div>
      <div class="ledger-row"><span>军费</span><span class="neg">-${fmt1(inc.upkeep)}</span></div>
      <div class="ledger-row"><span>宫廷</span><span class="neg">-${fmt1(inc.court)}</span></div>
      <div class="ledger-row"><span>债务利息</span><span class="neg">-${fmt1(inc.interest)}</span></div>
      <div class="ledger-row total"><span>净收入</span><span class="${inc.net >= 0 ? 'pos' : 'neg'}">${inc.net >= 0 ? '+' : ''}${fmt1(inc.net)}</span></div>
    </div>
    <button class="btn block" data-act="open-ledger" style="margin-top:6px">账本与三十年趋势</button>
    <div class="section-title">贸易节点 <span style="float:right;color:var(--dim2);font-size:9.5px;letter-spacing:0">商人 ${activeMerchants} / ${n.merchantSlots || 2}</span></div>
    <div class="trade-nodes">${(() => {
      const nodes = E.tradeNodeStats(state);
      return Object.values(nodes).map(nd => {
        const share = Math.round((nd.shares[n.id] || 0) * 100);
        const active = n.merchants && n.merchants[nd.id] > state.turn;
        const top = nd.top ? state.nations[nd.top[0]] : null;
        return `<div class="trade-node-row" title="${nd.name}：全节点产值 ${fmt1(nd.value)}，你的份额 ${share}%。份额来自发展度、集市、道路与商人。">
          <span class="tn-dot" style="background:${nd.color}"></span>
          <span class="tn-name">${nd.name}<small>${top ? '主导：' + top.short : '无人主导'}</small></span>
          <span class="tn-value">${fmt1(nd.value)}</span>
          <span class="tn-share">${share}%</span>
          ${active ? '<span class="tn-active">商人</span>' : `<button class="btn small" data-act="merchant" data-node="${nd.id}" ${n.treasury < E.gold(80) ? 'disabled' : ''} title="派驻商人：${E.gold(80)} 金币，持续 120 个月，提升本节点贸易份额">${n.treasury < E.gold(80) ? '缺钱' : '派驻 ' + E.gold(80)}</button>`}
        </div>`;
      }).join('');
    })()}</div>
    <div style="font-size:9px;color:var(--dim2);line-height:1.5;margin:3px 0 7px">节点产值由全区域生产决定；你的份额来自发展度、集市、道路与商人。最多同时派驻 ${n.merchantSlots || 2} 名商人，每名持续 10 年。</div>
    <div class="section-title">货币与吏治</div>
    <div class="bar-row"><span>通胀</span><div class="bar infl"><i style="width:${clamp(n.inflation / 30 * 100, 0, 100)}%"></i></div><b>${fmt1(n.inflation)}%</b></div>
    <div class="bar-row"><span>腐败</span><div class="bar corr"><i style="width:${clamp(n.corruption / 60 * 100, 0, 100)}%"></i></div><b>${Math.round(n.corruption)}</b></div>
    <div style="font-size:9px;color:var(--dim2);line-height:1.5;margin:4px 0 7px">通胀降低税收；腐败按比例吞噬各省税收。借款可解燃眉之急，但会推高通胀。</div>
    <div class="btn-row">
      <button class="btn small" data-act="loan" ${(n.loans || []).length >= 6 ? 'disabled' : ''} title="${(n.loans || []).length >= 6 ? '债务已达 6 笔上限' : '向银行团借款 1200 金币；通胀 +1.5，每月付息'}">借款 1200</button>
      <button class="btn small" data-act="repay" ${debt <= 0 ? 'disabled' : ''} title="${debt <= 0 ? '当前没有未偿债务' : '用国库偿还全部债务'}">偿还债务</button>
      <button class="btn small" data-act="anti-corruption" ${n.treasury < E.gold(120) || n.corruption <= 0 ? 'disabled' : ''} title="${n.corruption <= 0 ? '当前没有可整肃的腐败' : n.treasury < E.gold(120) ? '需要 ' + E.gold(120) + ' 金币' : '花费 ' + E.gold(120) + ' 金币，降低腐败并提高合法性'}">整肃吏治 · ${E.gold(120)}</button>
    </div>
    <div class="section-title">物价与贸易品</div>
    <div class="trade-grid">`;
    const sorted = Object.keys(D.TRADE_GOODS).sort((a, b) => (state.prices[b] || 1) - (state.prices[a] || 1));
    for (const gid of sorted) {
      const g = D.TRADE_GOODS[gid];
      const price = state.prices[gid] || 1;
      html += `<div class="trade-item"><span class="ti-name">${g.icon} ${g.name}</span><span class="ti-price">${(price * 100).toFixed(0)}%</span></div>`;
    }
    html += `</div>
    <div class="section-title">主要税收省份</div>`;
    const provs = E.provincesOf(state, n.id).filter(p => p.controller === p.owner).sort((a, b) => E.taxOf(state, b, n.id) - E.taxOf(state, a, n.id)).slice(0, 6);
    for (const p of provs) {
      html += `<div class="building-row"><span class="b-name">${p.name}${p.religion !== n.religion ? ' <span class="chip bad">异教</span>' : ''}</span><span class="b-lv">+${fmt1(E.taxOf(state, p, n.id))}</span></div>`;
    }
    return html;
  }

  function militaryTab() {
    const n = state.nations[state.playerId];
    const armies = state.armies.filter(a => a.owner === n.id && !a.dead).sort((a, b) => b.men - a.men);
    const totalMen = armies.reduce((s, a) => s + a.men, 0);
    let html = `<div class="stat-grid">
      <div class="stat"><span class="lbl">总兵力</span><span class="val">${fmt1(totalMen / 1000)}k</span></div>
      <div class="stat"><span class="lbl">总团数 / 上限</span><span class="val">${E.regimentsOf(state, n.id)}<small> / ${E.forceLimit(state, n.id)}</small></span></div>
      <div class="stat"><span class="lbl">人力</span><span class="val">${fmt(n.manpower / 1000)}k<small> / ${fmt(n.maxManpower / 1000)}k</small></span></div>
      <div class="stat"><span class="lbl">战争疲惫</span><span class="val" style="color:${n.warExhaustion > 8 ? '#df9a91' : '#efe2c4'}">${fmt1(n.warExhaustion)}</span></div>
    </div>
    <div style="margin-top:7px">
      <span class="chip" title="军纪由兵役法、政体、理念与统治者军事能力共同决定；征召兵纪律较低，但人力更充足。">纪律 ${Math.round((E.modsOf(state, n).discipline) * 100)}%</span>
      <span class="chip">军团传统 ${Math.round(n.armyTradition || 0)}</span>
      <span class="chip">军事科技 ${n.tech.mil}</span>
      <span class="chip" title="山地猎兵独立成军：每支猎兵团皆为全猎兵，无视地形与道路限制，可穿越未通路省份；数量按人口上限（每 5,000 人口 1 团）">⛰ 猎兵 ${E.specialCount(state, n.id)} / ${E.specialCap(state, n.id)}</span>
      <span class="chip">战斗宽度 8–20k</span>
    </div>
    <div class="bar-row" style="margin-top:7px"><span>军团传统</span><div class="bar"><i style="width:${clamp((n.armyTradition || 0), 0, 100)}%"></i></div><b>${Math.round(n.armyTradition || 0)}</b></div>
    <div style="font-size:9px;color:var(--dim2);line-height:1.5;margin-top:2px">传统由战斗积累，提高战力，并让新将领更容易获得特质。</div>
    <div style="font-size:9px;color:var(--dim2);line-height:1.5;margin-top:5px">地形决定战场宽度：山地只能展开 8k，平原可展开 20k。超过省份补给上限的部队会持续减员。<b style="color:#9ec9c0">普通军团只能沿已通道路的省份行军与进攻，未通路省份须先修路（省份面板「道路」）；山地猎兵独立成军、全猎兵无视地形与道路，可穿越任何陆地，编制上限由国家人口决定。</b></div>`;
    const overArmies = armies.filter(a => E.armyRegs(a) > E.ARMY_MAX_REG);
    const landingArmies = armies.filter(a => a.landing);
    const stanceCount = { balanced: 0, offensive: 0, defensive: 0, garrison: 0 };
    for (const a of armies) stanceCount[a.stance || 'balanced'] = (stanceCount[a.stance || 'balanced'] || 0) + 1;
    html += `<div class="corps-command">
      <div class="hc-head">
        <div><div class="hc-kicker">军团编制 · ARMY COMMAND</div><b>每军 ${E.ARMY_MAX_REG} 团上限 · 军团指挥</b><small>超编军团必须拆分或整编；可将同一地块的军合编（≤${E.ARMY_MAX_REG} 团）。每个军独立配将并下达姿态。</small></div>
        <button class="btn small ${overArmies.length ? 'primary' : ''}" data-act="reorg-armies" title="自动拆分超过 ${E.ARMY_MAX_REG} 团的军团，并把同地块未满编的同袍合编，补足空缺将领">整编军团</button>
      </div>
      <div class="hc-stats">
        <span>军团 <b>${armies.length}</b> 支</span>
        <span class="${overArmies.length ? 'bad' : 'ok'}">超编 <b>${overArmies.length}</b></span>
        <span>登陆中 <b>${landingArmies.length}</b></span>
        <span class="hc-stance-inline">${Object.keys(E.ARMY_STANCE_DEFS).map(k => `${E.ARMY_STANCE_DEFS[k].icon} ${E.ARMY_STANCE_DEFS[k].name} <b>${stanceCount[k] || 0}</b>`).join(' · ')}</span>
      </div>
      <div class="hc-note">在下方军团卡或军团详情中切换姿态、分兵、合并；选中沿海军团后可点击「登陆作战」再点敌国沿海省份，实施跨海运兵与两栖抢滩。</div>
    </div>`;
    const leaders = E.leadersOf(state, n.id);
    const genCap = E.generalCap(state, n.id);
    const reserveCnt = (n.generalPool || []).length;
    html += `<div class="section-title">将领 <span class="sec-count">${leaders.length} / ${genCap}</span></div>
      <div class="gen-strip">
        <div class="gen-strip-copy"><b>统率 ${leaders.filter(x => x.armyId).length} 支军团</b><small>待命 ${reserveCnt} 人 · 每星 +5% 战力 · 四维与特质影响行军 / 会战 / 围城</small></div>
        <button class="btn small" data-act="open-generals">统帅府 · 将领管理</button>
      </div>`;
    if (leaders.length) html += `<div class="gen-chip-row">${leaders.map(x => {
      const a = x.armyId ? state.armies.find(y => y.id === x.armyId) : null;
      return `<span class="gen-chip">★${x.general.bonus} ${x.general.name}<em>${a ? a.name : '待命'}</em></span>`;
    }).join('')}</div>`;
    html += `<div class="section-title">你的军团</div>`;
    if (!armies.length) html += `<div style="font-size:11px;color:var(--dim);padding:8px 0">你没有军队。在领地上征募士兵。</div>`;
    for (const a of armies) {
      const p = state.provinces[a.loc];
      const ratio = clamp(a.morale / 100, 0, 1);
      const cap = p ? E.supplyLimit(state, p, n.id) : 0;
      const over = p && !a.embarked && a.men > cap;
      const regs = E.armyRegs(a);
      const overReg = regs > E.ARMY_MAX_REG;
      const st = E.ARMY_STANCE_DEFS[a.stance || 'balanced'] || E.ARMY_STANCE_DEFS.balanced;
      const ldT = a.landing ? state.provinces[a.landing.targetProv] : null;
      const phase = a.embarked ? '海运中' : a.landing ? '登陆 · ' + (E.LANDING_STAGE_NAMES[a.landing.stage] || '准备') : a.order ? '行军中' : '';
      const locTxt = a.embarked ? '随舰队 → ' + (ldT ? ldT.name : '登陆目标') : (p ? p.name : '行军途中') + (phase ? ' · ' + phase : '');
      const specOnly = E.armySpecOnly(a);
      html += `<div class="army-card ${selectedArmy === a.id ? 'selected' : ''} ${overReg ? 'over-reg' : ''}" data-act="select-army" data-army="${a.id}">
        <div class="ac-top"><span class="ac-name">${a.name} <em class="ac-stance" title="${st.desc}">${st.icon} ${st.name}</em>${specOnly ? ' <em class="ac-spec" title="独立山地猎兵团：全军皆为猎兵，无视地形防御、地形损耗与道路限制">⛰ 独立猎兵</em>' : ''}${overReg ? ' <em class="ac-over">超编</em>' : ''}</span><span class="ac-men">${fmt1(a.men / 1000)}k</span></div>
        <div class="ac-sub"><span>${locTxt}</span><span>${a.general ? '★ ' + a.general.name : '无将领'}</span></div>
        <div class="ac-comp"><span>步 ${a.reg.inf || 0}</span><span>骑 ${a.reg.cav || 0}</span><span>炮 ${a.reg.art || 0}</span><span class="sp">猎 ${a.reg.spec || 0}</span><span style="color:${overReg ? '#df9a91' : 'inherit'}">${regs} / ${E.ARMY_MAX_REG} 团</span></div>
        <div class="reg-bar"><i class="rb-inf" style="width:${(a.reg.inf || 0) / Math.max(1, regs) * 100}%"></i><i class="rb-cav" style="width:${(a.reg.cav || 0) / Math.max(1, regs) * 100}%"></i><i class="rb-art" style="width:${(a.reg.art || 0) / Math.max(1, regs) * 100}%"></i><i class="rb-spec" style="width:${(a.reg.spec || 0) / Math.max(1, regs) * 100}%"></i></div>
        <div class="bar morale"><i style="width:${ratio * 100}%"></i></div>
        <div class="ac-sub" style="margin:4px 0 0"><span>士气 ${Math.round(a.morale)}</span><span style="color:${over ? '#df9a91' : 'var(--dim2)'}">${overReg ? '编制超过 ' + E.ARMY_MAX_REG + ' 团 · 请整编' : over ? '超出补给 · 减员中' : a.embarked ? '海上航行' : '补给 ' + fmt(cap / 1000) + 'k'}</span></div>
      </div>`;
    }
    const wars = E.warsOf(state, n.id);
    html += `<div class="section-title">战争</div>`;
    if (!wars.length) {
      html += `<div class="peace-note">王国目前处于和平。外交页可以寻找宣战理由，或等待邻国露出破绽。</div>`;
    } else {
      for (const w of wars) {
        const mineAtk = w.attackers.includes(n.id);
        const foes = (mineAtk ? w.defenders : w.attackers).map(id => state.nations[id] ? state.nations[id].short : '').filter(Boolean).join('、');
        const rel = mineAtk ? (w.score || 0) : -(w.score || 0);
        html += `<div class="war-row">
          <div class="war-main"><span class="war-name">对 ${foes || '敌国'} 的战争</span><span class="war-sub">第 ${Math.max(1, state.turn - w.startTurn)} 个月 · 战争分 ${rel > 0 ? '+' : ''}${Math.round(rel)}</span></div>
          <button class="btn small" data-act="diplo-peace" data-war="${w.id}">和谈</button>
        </div>`;
      }
    }
    // V19：海军与海战
    const ships = E.totalShips(state, n.id), ncap = E.navalCap(state, n.id);
    const fleets = E.naviesOf(state, n.id), trad = n.navalTradition || 0;
    const blk = E.blockadeLevel(state, n.id);
    const hp = E.homePort(state, n.id);
    const hpZone = hp ? (E.provinceSeaZones(state, hp.id)[0] || null) : null;
    html += `<div class="section-title">海军 · 大洋与封锁 <span class="sec-count">${ships} / ${ncap} 艘</span></div>`;
    if (!hp) {
      html += `<div class="peace-note">内陆国度没有海岸，无法建立海军与舰队。海洋仍可供邻国通商，也可能成为他们封锁你的通道。</div>`;
    } else {
      html += `<div class="stat-grid navy-stats">
        <div class="stat"><span class="lbl">舰船 / 上限</span><span class="val">${ships}<small> / ${ncap}</small></span></div>
        <div class="stat"><span class="lbl">舰队 / 编制</span><span class="val">${fleets.length}<small> / ${E.fleetCap(state, n.id)}</small></span></div>
        <div class="stat"><span class="lbl">海军传统</span><span class="val">${Math.round(trad)}</span></div>
        <div class="stat"><span class="lbl">被封锁</span><span class="val" style="color:${blk > 0.05 ? '#df9a91' : '#efe2c4'}">${Math.round(blk * 100)}%</span></div>
      </div>
      <div style="margin-top:6px">
        <span class="chip">海权战力 +${Math.round((E.modsOf(state, n).navyPower || 0) * 100)}%</span>
        <span class="chip">造船费用 ${Math.round((1 + (E.modsOf(state, n).navyCost || 0)) * 100)}%</span>
        <span class="chip">提督 ${E.admiralCount(state, n.id)} / ${E.admiralCap(state, n.id)}</span>
        <span class="chip">母港 ${hpZone ? (E.seaZones(state).find(z => z.id === hpZone) || {}).name || hpZone : '—'}（${hp.name}）</span>
      </div>
      <div class="bar-row" style="margin-top:6px"><span>海军传统</span><div class="bar navy"><i style="width:${clamp(trad, 0, 100)}%"></i></div><b>${Math.round(trad)}</b></div>`;
      if (blk > 0.01) html += `<div class="navy-alert">⚠ 我方海岸正被封锁 ${Math.round(blk * 100)}%：贸易收入下降 ${Math.round(blk * 55)}%，战争疲惫加剧。击败或驱逐敌方舰队可解除封锁。</div>`;
      const admiralsList = E.admiralsOf ? E.admiralsOf(state, n.id) : [];
      const admReserve = (n.admiralPool || []).length;
      html += `<div class="gen-strip navy-strip" style="margin-top:8px">
        <div class="gen-strip-copy"><b>统率 ${admiralsList.filter(x => x.navyId).length} 支舰队 · 待命提督 ${admReserve} 人</b><small>每星 +8% 海战战力 · 提督特质影响炮击 / 接舷 / 封锁 · 解职后回到提督名册，可随时重新任命</small></div>
        <button class="btn small" data-act="open-admirals">提督府 · 提督管理</button>
      </div>`;
      if (admiralsList.length) html += `<div class="gen-chip-row">${admiralsList.map(x => {
        const ff = x.navyId ? state.navies.find(y => y.id === x.navyId) : null;
        return `<span class="gen-chip adm-chip">★${x.admiral.bonus} ${x.admiral.name}<em>${ff ? ff.name : '待命'}</em></span>`;
      }).join('')}</div>`;
      const myPorts = E.provincesOf(state, n.id).filter(p => p.controller === n.id && p.buildings && p.buildings.port).length;
      const hpHasPort = !!(hp && hp.buildings && hp.buildings.port);
      html += `<div class="section-title navy-sub">船坞 · 建造舰船 <span class="sec-count">港口 ${myPorts} 座 · 海军容量 +${myPorts * 3}</span></div>`;
      if (!myPorts) html += `<div class="navy-alert">⚠ 尚无港口：需先在沿海省份的「建设」中建造<b>港口（船坞）</b>，才能建造舰船。港口还会提供海军容量 +3 与贸易竞争力 +12%。</div>`;
      html += `<div class="ship-build-row">`;
      for (const t of E.SHIP_ORDER) {
        const sd = E.SHIP_TYPES[t], cost = E.shipCost(t, E.modsOf(state, n).navyCost || 0);
        const dis = !myPorts || n.tech.mil < sd.tech || n.treasury < cost || ships >= ncap;
        const why = !myPorts ? '尚无港口：先在沿海省份建造港口' : n.tech.mil < sd.tech ? `${sd.name}需要军事科技 ${sd.tech} 级（当前 ${n.tech.mil} 级）` : ships >= ncap ? '舰船已达上限' : n.treasury < cost ? '国库不足' : `花费 ${cost} 金币，在 ${hp.name}${hpHasPort ? '港口' : ''} 所在海域加入舰队。${sd.role}：${sd.desc}`;
        html += `<button class="btn small ship-btn" data-act="build-ship" data-type="${t}" ${dis ? 'disabled' : ''} title="${why}">
          <span class="sb-ico">${sd.glyph}</span><span class="sb-name">${sd.name}</span><em>${cost} 金</em></button>`;
      }
      html += `</div><div style="font-size:9px;color:var(--dim2);line-height:1.55;margin-top:4px">舰船在母港（${hp.name}${hpHasPort ? ' · 已建港口' : ' · 尚无港口'}）建造，并入泊于 ${hpZone ? (E.seaZones(state).find(z => z.id === hpZone) || {}).name || '' : '母港海域'} 的舰队；若当地无舰队则新建。每座港口 +3 海军容量、+12% 贸易竞争力，并每月消耗 0.22 金币维护费。舰种随军事科技解锁：4 级卡拉克、6 级卡拉维尔、10 级盖伦。</div>`;
      if (!fleets.length) html += `<div style="font-size:11px;color:var(--dim);padding:6px 0">你还没有舰队。点击上方船坞按钮建造第一艘舰船。</div>`;
      for (const f of fleets) {
        const z = E.SEA_ZONE_DEFS.find(x => x.id === f.loc) || { name: '海域' };
        const sc = E.SHIP_ORDER.reduce((sum, t) => sum + (f.ships[t] || 0), 0);
        const rt = f.order ? E.navalRoute(state, f) : null;
        const dz = rt ? E.SEA_ZONE_DEFS.find(x => x.id === rt.destId) : null;
        const ratio = clamp(f.morale / 100, 0, 1);
        const mLabel = { blockade: '· 封锁中', patrol: '· 巡航中', repair: '· 休整中' }[f.mission] || '';
        const compHtml = E.SHIP_ORDER.filter(t => (f.ships[t] || 0) > 0).map(t => `${E.SHIP_TYPES[t].short} ${f.ships[t]}`).join(' ') || '空舰队';
        const tcap = E.fleetTransportCap(f);
        const lArmy = f.landingArmy ? state.armies.find(x => x.id === f.landingArmy && !x.dead) : null;
        html += `<div class="army-card navy-card ${selectedNavy === f.id ? 'selected' : ''}" data-act="select-navy" data-navy="${f.id}">
          <div class="ac-top"><span class="ac-name">⚓ ${f.name}</span><span class="ac-men">⚓ ${sc}</span></div>
          <div class="ac-sub"><span>${z.name}${rt && dz ? ' → ' + dz.name + ' · 余 ' + rt.turnsLeft + ' 月' : ' · 驻泊'} ${mLabel}</span><span>${f.admiral ? '★' + f.admiral.bonus + ' ' + f.admiral.name + ((f.admiral.traits || []).length ? ' · ' + (f.admiral.traits || []).map(tid => (D.NAVAL_TRAITS.find(x => x.id === tid) || { name: tid }).name.slice(0, 2)).join('/') : '') : '无提督'}</span></div>
          <div class="ac-comp"><span>${compHtml}</span><span>战力 ${Math.round(E.fleetStrength(state, f))}</span></div>
          <div class="bar navy"><i style="width:${ratio * 100}%"></i></div>
          <div class="ac-sub" style="margin:4px 0 0"><span>士气 ${Math.round(f.morale)}</span><span>${f.admiral ? '提督 +' + Math.round(f.admiral.bonus * 8) + '% 战力' : '未任命提督'}</span></div>
          <div class="ac-sub" style="margin:3px 0 0"><span>运力 ${tcap} 团 · 每团 1,000 人</span><span style="color:${lArmy ? '#e8ca87' : 'var(--dim2)'}">${lArmy ? '运载 ' + lArmy.name + ' 登陆中' : '可承接登陆'}</span></div>
        </div>`;
      }
    }
    // 边境要地：玩家视角下的防线
    const border = E.provincesOf(state, n.id).filter(p => p.owner === n.id && p.adj.some(id => state.provinces[id].owner !== n.id))
      .sort((a, b) => (b.fort * 100 + b.dev) - (a.fort * 100 + a.dev)).slice(0, 4);
    html += `<div class="section-title">边境要地</div>`;
    if (!border.length) {
      html += `<div class="peace-note">你的领土没有陆地邻国。海洋是唯一的边界。</div>`;
    } else {
      for (const p of border) {
        const foes = [...new Set(p.adj.map(id => state.provinces[id]).filter(x => x.owner !== n.id).map(x => state.nations[x.owner]?.short).filter(Boolean))];
        html += `<div class="border-row">
          <span class="br-dot" style="background:${D.TERRAIN[p.terrain].color}"></span>
          <span class="br-main"><b>${p.name}</b><small>${D.TERRAIN[p.terrain].name} · 要塞 ${p.fort} · 补给 ${fmt(E.supplyLimit(state, p, n.id) / 1000)}k</small></span>
          <span class="br-foe">${foes.slice(0, 2).join('、') || '边疆'}</span>
          <button class="btn small" data-act="view-prov" data-prov="${p.id}">查看</button>
        </div>`;
      }
    }
    const cap = state.provinces[n.capital];
    const atLimit = E.regimentsOf(state, n.id) >= E.forceLimit(state, n.id);
    const specCnt = E.specialCount(state, n.id), specCap = E.specialCap(state, n.id);
    const recruitBtn = (type, label) => {
      const cost = E.armyCost(type);
      const locked = (type === 'art' && n.tech.mil < 4) || (type === 'spec' && n.tech.mil < 3);
      const full = type === 'spec' && specCnt >= specCap;
      const disabled = !cap || atLimit || n.manpower < 1000 || n.treasury < cost || locked || full;
      const why = !cap ? '没有首都' : atLimit ? '部队已达上限' : locked ? (type === 'spec' ? '需要军事科技 3 级' : '需要军事科技 4 级') : full ? `猎兵已达人口上限（${specCap} 团）` : n.manpower < 1000 ? '人力不足' : n.treasury < cost ? '国库不足' : type === 'spec' ? '独立组建 1 团山地猎兵：新编或补入独立猎兵团（不与普通军团混编，全猎兵无视地形与道路）' : '在首都征募 1 团' + label;
      return `<button class="btn small recruit-btn spec-btn" data-act="recruit" data-prov="${n.capital}" data-type="${type}" ${disabled ? 'disabled' : ''} title="${why}">${type === 'spec' ? '⛰ 组建 1 团' : label} <em>${cost}</em></button>`;
    };
    const recruitManyBtn = (type, label) => {
      const cost = E.armyCost(type) * 5;
      const locked = (type === 'art' && n.tech.mil < 4) || (type === 'spec' && n.tech.mil < 3);
      const full = type === 'spec' && specCnt >= specCap;
      const disabled = !cap || atLimit || n.manpower < 1000 || n.treasury < E.armyCost(type) || locked || full;
      return `<button class="btn small recruit-btn" data-act="recruit-many" data-prov="${n.capital}" data-type="${type}" data-count="5" ${disabled ? 'disabled' : ''} title="${type === 'spec' ? '独立组建至多 5 团山地猎兵（每团 ' + E.armyCost(type) + ' 金币、1,000 人力），编成独立猎兵团，不与普通军团混编' : '一次征募至多 5 团' + label + '（每团 ' + E.armyCost(type) + ' 金币、1,000 人力），资源不足时自动停止'}">${type === 'spec' ? '⛰ 组建 ×5' : label + ' ×5'} <em>${cost}</em></button>`;
    };
    html += `<div class="section-title">征募 · ${cap ? cap.name : '首都'}</div>
      <div class="recruit-row">${recruitBtn('inf', '步兵')}${recruitBtn('cav', '骑兵')}${recruitBtn('art', '炮兵')}</div>
      <div class="recruit-row recruit-many-row">${recruitManyBtn('inf', '步兵')}${recruitManyBtn('cav', '骑兵')}${recruitManyBtn('art', '炮兵')}</div>
      <div style="font-size:9px;color:var(--dim2);line-height:1.55;margin-top:5px">每团 1,000 人力，费用以金币计。普通步/骑/炮团优先补入首都所在地块<b>未满 ${E.ARMY_MAX_REG} 团</b>的空闲普通军团，满编则自动组建新军。可一次征募 5 团（资源不足时自动停止），也可选中任意直属省份在右侧征募；按住 <b>Shift</b> 点击单团按钮同样连征 5 团。炮兵需要军事科技 4 级。</div>
      <div class="jaeger-recruit">
        <div class="jr-head"><span>⛰ 独立山地猎兵团</span><em>独立成军 · 不与普通军团混编</em></div>
        <div class="jr-info">当前 <b>${specCnt} / ${specCap}</b> 团 · 按人口上限（每 5,000 人口 1 团）· 需要军事科技 3 级<br>全猎兵无视地形与未通路省份；普通军团只能沿道路行军与进攻。</div>
        <div class="recruit-row recruit-row-2">${recruitBtn('spec', '猎兵')}${recruitManyBtn('spec', '猎兵')}</div>
      </div>`;
    return html;
  }

  function diploTab() {
    const me = state.nations[state.playerId];
    const others = Object.values(state.nations).filter(n => n.alive && n.id !== me.id);
    others.sort((a, b) => {
      const wa = E.atWar(state, me.id, a.id) ? 0 : 1;
      const wb = E.atWar(state, me.id, b.id) ? 0 : 1;
      if (wa !== wb) return wa - wb;
      return E.getRel(state, me.id, b.id) - E.getRel(state, me.id, a.id);
    });
    let html = `<div style="margin-bottom:7px">
      <span class="chip ${me.ae > 40 ? 'bad' : ''}">扩张恶名 ${Math.round(me.ae)}</span>
      <span class="chip">王朝联姻 ${me.marriages.length} / 3</span>
      <span class="chip ${me.claims.length ? 'gold' : ''}">宣称 ${me.claims.length}</span>
    </div>
    <div style="font-size:10px;color:var(--dim);line-height:1.6;margin-bottom:6px">宣称让战争名正言顺：有宣称时宣战恶名更低，和谈索取宣称省份只需 2/3 战争分。</div>`;
    const coal = E.coalitionStatus(state, me.id);
    if (coal.members.length || coal.ae >= 32) {
      const names = coal.members.map(id => state.nations[id] ? state.nations[id].short : id).join('、') || '暂无';
      html += `<div class="section-title">包围网</div>
        <div class="coalition-card ${coal.ae >= coal.threshold ? 'danger' : ''}">
          <div class="coalition-head"><span>扩张恶名</span><b>${coal.ae} / ${coal.threshold}</b></div>
          <div class="bar coalition"><i style="width:${Math.min(100, coal.ae / coal.threshold * 100)}%"></i></div>
          <div class="coalition-note">${coal.ae >= coal.threshold ? '列强已无法容忍你的扩张——他们可能联合宣战。' : coal.ae >= 40 ? '恶名正在上升。继续夺取省份会加速包围网成形。' : '目前尚未形成真正的包围网。'}</div>
          <div class="coalition-members">潜在成员：${names}</div>
        </div>`;
    }
    if (me.claims.length) {
      html += `<div class="section-title">你的宣称</div>`;
      for (const pid of me.claims.slice(0, 8)) {
        const p = state.provinces[pid];
        if (!p) continue;
        html += `<div class="building-row"><span class="b-name">${p.name} <span style="font-size:9px;color:var(--dim2)">· ${state.nations[p.owner] ? state.nations[p.owner].short : ''}</span></span><button class="btn small" data-act="view-prov" data-prov="${p.id}">查看</button></div>`;
      }
    }
    const neighbors = E.neighborsNations(state, me.id);
    for (const n of others) {
      const rel = E.getRel(state, me.id, n.id);
      const allied = E.areAllied(state, me.id, n.id);
      const war = E.warBetween(state, me.id, n.id);
      const truce = E.truceActive(state, me.id, n.id);
      const neighbor = neighbors.includes(n.id);
      const relColor = rel >= 50 ? 'var(--green)' : rel <= -50 ? 'var(--red)' : 'var(--dim)';
      const claims = me.claims.filter(pid => state.provinces[pid] && state.provinces[pid].owner === n.id);
      const netP = Math.round(E.networkPower(state, me.id, n.id));
      html += `<div class="diplo-row">
        <div class="diplo-head">
          <span class="flag sm" style="background:${n.color}"><span>${n.emblem}</span></span>
          <span class="diplo-name">${n.short}</span>
          ${war ? '<span class="tag war">交战</span>' : allied ? '<span class="tag ally">同盟</span>' : truce ? '<span class="tag truce">停战</span>' : ''}
          ${claims.length ? `<span class="tag">宣称×${claims.length}</span>` : ''}
          ${netP > 0 ? `<span class="tag intel" title="对${n.short}的谍网 ${netP}/100 · 情报等级 ${INTEL_TIER_NAMES[E.intelLevel(state, me.id, n.id)]}">谍网 ${netP}</span>` : ''}
          <span class="diplo-rel" style="color:${relColor}">${rel > 0 ? '+' : ''}${Math.round(rel)}</span>
          ${!war && !allied ? `<button class="btn small ${neighbor && !truce ? 'danger' : ''}" style="margin-left:auto" data-act="diplo-war" data-nation="${n.id}" data-claim="${claims.length ? claims[0] : ''}" ${truce || !neighbor ? 'disabled' : ''} title="${!neighbor ? '两国并不接壤' : truce ? '停战协定尚未到期' : claims.length ? '以宣称宣战' : '无宣称宣战，恶名更高'}">${!neighbor ? '不接壤' : truce ? '停战' : claims.length ? '宣战' : '宣战'}</button>` : ''}
        </div>
        <div class="diplo-actions">
          <button class="btn small" data-act="open-intel" data-nation="${n.id}" title="打开密探院并展开对${n.short}的秘密行动">情报</button>`;
      if (!war) {
        html += `<button class="btn small" data-act="diplo-improve" data-nation="${n.id}" ${me.treasury < 25 ? 'disabled' : ''}>改善 · 25</button>
          <button class="btn small" data-act="diplo-gift" data-nation="${n.id}" ${me.treasury < 60 ? 'disabled' : ''}>赠礼 · 60</button>`;
        if (!me.marriages.includes(n.id)) html += `<button class="btn small" data-act="marriage" data-nation="${n.id}" ${me.treasury < E.gold(50) || me.marriages.length >= 3 ? 'disabled' : ''}>联姻 · ${E.gold(50)}</button>`;
        if (allied) html += `<button class="btn small danger" data-act="diplo-break" data-nation="${n.id}">解除同盟</button>`;
        else {
          html += `<button class="btn small" data-act="diplo-ally" data-nation="${n.id}" ${rel < 50 ? 'disabled' : ''} title="${rel < 50 ? '关系需达到 +50 才能结盟（当前 ' + Math.round(rel) + '）' : '缔结同盟：共同防御，关系会随时间加深'}">结盟</button>`;
        }
      } else {
        html += `<button class="btn small primary" data-act="diplo-peace" data-war="${war.id}">和谈</button>
          <button class="btn small" data-act="diplo-view" data-nation="${n.id}">查看</button>`;
      }
      html += `</div></div>`;
    }
    return html;
  }

  const INTEL_TIER_NAMES = ['未及', '接触', '渗透', '掌控'];
  function intelTierHtml(lvl) {
    const i = clamp(lvl, 0, 3);
    const desc = ['谍网未及：仅见公开疆域与接壤省份', '谍网接触（12+）：眼线初立，对该国秘密行动成功率略增', '谍网渗透（25+）：全境省份显示概略情报', '全面掌控（60+ / 战争 / 同盟 / 兵要图）：精确数据与军团动向'][i];
    return `<span class="intel-tier t${i}" title="${desc}">${INTEL_TIER_NAMES[i]}</span>`;
  }

  function intelTab() {
    const me = state.nations[state.playerId];
    const I = E.intelOf(state, me.id);
    const cap = E.agentCap(state, me.id);
    const free = E.intelFreeAgents(state, me.id);
    const counter = I.counter || 0;
    const usedField = Object.keys(I.networks).reduce((sum, tid) => {
      const t = state.nations[tid];
      return sum + (t && t.alive ? (I.networks[tid].agents || 0) : 0);
    }, 0);
    const ops = I.ops || [];
    const slots = E.intelOpSlots(state, me.id);
    const reports = I.log || [];
    const threats = E.counterIntelReport(state, me.id);
    const nrep = E.navalIntelReport(state, me.id);
    let tokens = '';
    for (let i = 0; i < cap; i++) {
      const cls = i < counter ? 'counter' : i < counter + usedField ? 'field' : 'free';
      const label = cls === 'counter' ? '反谍密探' : cls === 'field' ? '驻外密探' : '空闲密探';
      tokens += `<span class="agent-token ${cls}" title="${label}">${cls === 'counter' ? '盾' : cls === 'field' ? '谍' : '闲'}</span>`;
    }
    let html = `<div class="intel-banner">
      <div class="ib-head">
        <div><div class="ib-kicker">SHADOW COUNCIL · 密探院</div><div class="ib-title">暗影与密信</div></div>
        <div class="ib-free"><b>${free}</b><span>可用密探 / 共 ${cap} 名</span></div>
      </div>
      <div class="intel-agent-bar"><div class="agent-tokens">${tokens}</div><span class="agent-legend">驻外 ${usedField} · 反谍 ${counter} · 空闲 ${free}</span></div>
      <div class="intel-counter-row">
        <div class="icr-label"><b>反谍戒备</b><small>每名反谍密探压制敌国谍网增速、拉高其暴露与行动失败率</small></div>
        <div class="counter-btns">${[0, 1, 2, 3].map(n => `<button class="btn small counter-btn ${counter === n ? 'on' : ''}" data-act="intel-counter" data-count="${n}" ${n > counter && n - counter > free ? 'disabled' : ''} title="投入 ${n} 名密探从事反谍">${n}</button>`).join('')}</div>
      </div>
      <div class="ib-note">每名驻外密探每月提升目标谍网，同时累积暴露度；<b>谍网 25</b> 解锁全境概略情报，<b>60</b> 解锁精确数据与军团动向。暴露度满 100 谍网即被破获。</div>
    </div>
    <div class="intel-summary-row">
      <span><b>${E.INTEL_OPS.length}</b> 种秘密行动</span>
      <span>行动槽 <b>${ops.length} / ${slots}</b></span>
      <span>外交科技 <b>${me.tech.dip}</b> 级</span>
      <span>谍网覆盖 <b>${Object.values(state.nations).filter(t => t.alive && t.id !== me.id && E.networkPower(state, me.id, t.id) >= E.INTEL.REVEAL).length}</b> 国</span>
      <span>海军瞭望 <b>${nrep.coverage || 0}</b> 海域</span>
    </div>`;

    /* 反谍态势 */
    html += `<div class="section-title">反谍态势 <span class="sec-count">外国在我方的谍网</span></div>
      <div class="intel-threat-strip">${threats.length ? threats.slice(0, 12).map(t => `<span class="intel-threat lv-${t.level === '高' ? 'hi' : t.level === '中' ? 'mid' : 'lo'}" title="被渗透强度 ${t.power || 0} · 驻外密探 ${t.agents || 0}${t.ops ? ' · ' + t.ops + ' 项秘密行动指向我国' : ''}">${t.short}<em>${t.level}</em></span>`).join('') : '<span class="intel-safe">未发现外国谍网在我国活动</span>'}</div>`;

    /* 进行中的行动 */
    html += `<div class="section-title">进行中的秘密行动 <span class="sec-count">${ops.length} / ${slots}</span></div>`;
    if (ops.length) {
      for (const op of ops) {
        const def = E.intelOpDef(op.type);
        if (!def) continue;
        const t = state.nations[op.target];
        const pn = op.provId != null && state.provinces[op.provId] ? ` · ${state.provinces[op.provId].name}` : '';
        const pct = clamp((op.total - op.left) / Math.max(1, op.total) * 100, 0, 100);
        html += `<div class="intel-op-card">
          <div class="ioc-head">
            <span class="ioc-icon">${def.icon}</span>
            <div class="ioc-copy"><b>${def.name} <em>→ ${t ? t.short : '?'}</em></b>
              <small>${pn ? pn.replace(' · ', '') + ' · ' : ''}成功率 ${Math.round(op.chance * 100)}% · 余 ${op.left} 个月</small></div>
            <button class="btn small" data-act="intel-cancel" data-op="${op.id}" title="中止行动：已消耗的谍网与金币不返还">中止</button>
          </div>
          <div class="bar intel-op-bar"><i style="width:${pct}%"></i></div>
        </div>`;
      }
    } else {
      html += `<div class="intel-empty">行动槽 ${slots} 个，当前没有进行中的秘密行动。为某国建立谍网后，展开「秘密行动」即可派遣密探。</div>`;
    }

    /* V25：海军情报 */
    const nWatch = I.navalWatch || {}, nRev = I.navalReveals || {};
    html += `<div class="section-title">海军情报 <span class="sec-count">瞭望覆盖 ${nrep.coverage} / ${nrep.zones.length} 海域</span></div>
      <div class="naval-intel-summary">
        <div class="nis-levels">${E.NAVAL_INTEL_LEVELS.map(l => `<span class="intel-lv-badge lv-${l.lv}" title="${l.desc}">${l.lv}级「${l.name}」</span>`).join('')}</div>
        <div class="nis-note">海军情报分四级：<b>盲区</b>无踪迹；<b>踪迹</b>仅知规模区间；<b>识别</b>可见舰种、提督与所在海域；<b>透视</b>掌握士气、任务、航线与运兵。己方/盟国沿海与舰队所在及相邻海域提供基础瞭望；谍网 ≥25 识别、≥55 透视；海军行动可定向提升。</div>
      </div>
      <div class="naval-zone-grid">`;
    for (const z of nrep.zones) {
      const zmeta = E.NAVAL_INTEL_LEVELS[z.level] || E.NAVAL_INTEL_LEVELS[0];
      const knownHtml = z.known && z.known.length ? z.known.slice(0, 4).map(c => {
        const cn = state.nations[c.owner] || { short: '?', color: '#888', emblem: '?' };
        return `<div class="nzg-fleet lv-${c.level}"><span class="flag xs" style="background:${cn.color}"><span>${cn.emblem}</span></span><span>${c.name}${c.level >= 2 ? ' · ⚓' + (c.ships != null ? c.ships : '?') : ' · ⚓' + (c.shipsBand || '?')}</span><em class="intel-lv-badge lv-${c.level}">${c.level}级</em></div>`;
      }).join('') : `<div class="nzg-empty">${z.level ? '未见舰队踪迹' : '情报盲区'}</div>`;
      html += `<button class="naval-zone-card lv-${z.level}" data-act="select-zone" data-zone="${z.id}" title="点击在地图查看 ${z.name}">
        <div class="nzc-head"><b>${z.name}</b><em class="intel-lv-badge lv-${z.level}">${z.level}级·${zmeta.name}</em></div>
        <div class="nzc-known">${knownHtml}</div>
      </button>`;
    }
    html += `</div>`;
    const ntgt = nrep.targets.slice(0, 12);
    html += `<div class="naval-target-list">`;
    if (!ntgt.length) html += `<div class="intel-empty">尚无任何国家进入海军情报视野。在沿海驻泊舰队、提升谍网或执行海军行动即可获取海军情报。</div>`;
    for (const t of ntgt) {
      const tn = state.nations[t.id] || { short: '?', color: '#888', emblem: '?' };
      const tm = E.NAVAL_INTEL_LEVELS[t.level] || E.NAVAL_INTEL_LEVELS[0];
      const watchLeft = Math.max(0, (nWatch[t.id] || 0) - state.turn);
      const revLeft = Math.max(0, (nRev[t.id] || 0) - state.turn);
      const fleetsHtml = t.knownFleets && t.knownFleets.length ? t.knownFleets.slice(0, 3).map(k => `${k.name}（${(E.SEA_ZONE_DEFS.find(z => z.id === k.zone) || {}).name || k.zone} · ${k.ships}艘${k.sailing ? ' · 航行' : ''}）`).join('；') : (t.quiet ? '未发现舰队踪迹' : `踪迹象约 ${t.band || 0} 艘（规模估算）`);
      const power = E.networkPower(state, me.id, t.id);
      const activeHere = ops.some(o => o.target === t.id);
      const slotOk = ops.length < slots && !activeHere;
      const opBtn = (type, label) => {
        const op = E.intelOpDef(type);
        if (!op) return '';
        const can = power >= op.min && me.treasury >= op.gold && slotOk;
        const why = power < op.min ? `需谍网 ${op.min}` : me.treasury < op.gold ? `需 ${op.gold} 金币` : !slotOk ? (activeHere ? '该国已有行动' : '行动槽已满') : `成功率 ${Math.round(E.intelOpChance(state, me.id, type, t.id) * 100)}% · ${op.months} 月 · ${op.gold} 金`;
        return `<button class="btn tiny ni-op-btn" data-act="intel-start" data-type="${type}" data-nation="${t.id}" ${can ? '' : 'disabled'} title="${op.desc}${can ? '' : ' · ' + why}">${label}${can ? '' : ' · ' + why}</button>`;
      };
      html += `<div class="naval-target-card lv-${t.level}">
        <div class="ntc-head">
          <span class="flag xs" style="background:${tn.color}"><span>${tn.emblem}</span></span>
          <b>${tn.short}</b>
          <em class="intel-lv-badge lv-${t.level}">${t.level}级·${tm.name}</em>
          <span class="ntc-meta">已知舰队 ${t.fleets} 支${t.ships ? ' · ' + t.ships + ' 艘' : ''}${t.band ? ' · 踪迹象约 ' + t.band + ' 艘' : ''}</span>
        </div>
        <div class="ntc-fleets">${fleetsHtml}</div>
        <div class="ntc-status">${watchLeft ? `⚓ 港务线人：海域瞭望强化，余 ${watchLeft} 个月` : ''}${watchLeft && revLeft ? ' · ' : ''}${revLeft ? `🗺 海图已窃取：全国透视，余 ${revLeft} 个月` : ''}${!watchLeft && !revLeft ? `对${tn.short}谍网 ${Math.round(power)} / 100` : ''}</div>
        <div class="ntc-ops">${opBtn('harbor_watch', '⚓ 收买港务官')}${opBtn('steal_charts', '🗺 窃取海图')}</div>
      </div>`;
    }
    html += `</div>`;

    /* 列国谍网 */
    html += `<div class="section-title">列国谍网 <span class="sec-count">25 概略 · 60 完整</span></div>`;
    const neighbors = new Set(E.neighborsNations(state, me.id));
    const others = Object.values(state.nations).filter(n => n.alive && n.id !== me.id);
    const pv = t => (I.networks[t.id] ? (I.networks[t.id].power || 0) : 0);
    others.sort((a, b) => pv(b) - pv(a) || (neighbors.has(b.id) ? 1 : 0) - (neighbors.has(a.id) ? 1 : 0) || E.getRel(state, me.id, b.id) - E.getRel(state, me.id, a.id));
    for (const t of others) {
      const net = I.networks[t.id] || { power: 0, agents: 0, heat: 0 };
      const rawPower = net.power || 0;
      const power = Math.round(rawPower);
      const agents = net.agents || 0;
      const heat = Math.round(net.heat || 0);
      const tier = rawPower >= E.INTEL.DEEP ? 3 : rawPower >= E.INTEL.REVEAL ? 2 : rawPower >= 12 ? 1 : 0;
      const rates = E.networkGrowthRates(state, me.id, t.id);
      const war = E.atWar(state, me.id, t.id);
      const allied = E.areAllied(state, me.id, t.id);
      const revealLeft = (I.reveals[t.id] || 0) > state.turn ? (I.reveals[t.id] || 0) - state.turn : 0;
      const expanded = intelExpanded === t.id;
      const canPlus = free > 0 && agents < E.INTEL.MAX_AGENTS_PER_NET;
      const growthText = agents > 0
        ? `谍网 +${rates.powerRate.toFixed(1)}/月 · 暴露 ${rates.heatRate >= 0 ? '+' : ''}${rates.heatRate.toFixed(1)}/月`
        : power > 0 ? '无人驻守 · 谍网 -0.4/月' : '尚未布网';
      const heatCls = heat >= 70 ? 'hot' : heat >= 40 ? 'warm' : '';
      html += `<div class="net-card ${expanded ? 'expanded' : ''}" data-net="${t.id}">
        <div class="net-head">
          <span class="flag sm" style="background:${t.color}"><span>${t.emblem}</span></span>
          <div class="net-title"><b>${t.short}</b><small>${war ? '交战' : allied ? '同盟' : neighbors.has(t.id) ? '接壤' : '远方'} · 关系 ${E.getRel(state, me.id, t.id) > 0 ? '+' : ''}${Math.round(E.getRel(state, me.id, t.id))}</small></div>
          <span class="net-badges">${intelTierHtml(tier)}${revealLeft ? `<span class="intel-reveal" title="窃取兵要图或渗透宫廷生效中">兵要图 ${revealLeft}月</span>` : ''}</span>
          <span class="net-power">${power}<small>/100</small></span>
        </div>
        <div class="net-bar"><i style="width:${clamp(power, 0, 100)}%"></i><span class="nb-mark m25" title="25：概略情报"></span><span class="nb-mark m60" title="60：完整情报"></span></div>
        <div class="net-sub"><span>暴露度 <b class="${heatCls}">${heat}</b></span><span>${agents ? '驻外密探 ' + agents : '无驻外密探'}</span><span>${growthText}</span></div>
        <div class="net-controls">
          <div class="net-agent-ctl">
            <button class="btn small" data-act="intel-agents" data-nation="${t.id}" data-delta="-1" ${agents <= 0 ? 'disabled' : ''} title="撤回一名驻外密探">−</button>
            <span class="net-agent-n">驻外密探 <b>${agents}</b></span>
            <button class="btn small" data-act="intel-agents" data-nation="${t.id}" data-delta="1" ${!canPlus ? 'disabled' : ''} title="${!canPlus ? (free <= 0 ? '没有空闲密探' : '每个谍网最多 3 名驻外密探') : '派遣一名密探潜入该国'}">＋</button>
          </div>
          <button class="btn small net-op-btn ${expanded ? 'on' : ''}" data-act="intel-expand" data-nation="${t.id}">${expanded ? '收起行动 ▴' : '秘密行动 ▾'}</button>
        </div>`;
      if (expanded) {
        let opHtml = '';
        const activeHere = ops.some(o => o.target === t.id);
        for (const op of E.INTEL_OPS) {
          const provs = op.needsProv ? E.provincesOf(state, t.id)
            .filter(p => op.id === 'fabricate_claim' ? !me.claims.includes(p.id) : (!p.rebel && p.controller === p.owner))
            .sort((a, b) => b.dev - a.dev) : [];
          const reqOk = power >= op.min;
          const goldOk = me.treasury >= op.gold;
          const slotOk = ops.length < slots && !activeHere;
          const hasProv = !op.needsProv || provs.length > 0;
          const can = reqOk && goldOk && slotOk && hasProv;
          const chance = E.intelOpChance(state, me.id, op.id, t.id);
          const why = !reqOk ? `需谍网 ${op.min}` : !goldOk ? `需 ${op.gold} 金币` : !slotOk ? (activeHere ? '该国已有行动' : '行动槽已满') : !hasProv ? '无可用目标省份' : '';
          opHtml += `<div class="iop-card ${can ? '' : 'disabled'}">
            <div class="iop-head"><span class="iop-icon">${op.icon}</span><b>${op.name}</b><span class="iop-tag">${op.tag}</span><span class="iop-chance">成功率 ${Math.round(chance * 100)}%</span></div>
            <div class="iop-desc">${op.desc}</div>
            <div class="iop-meta"><span>谍网 ≥ ${op.min}</span><span>消耗谍网 ${op.cost}</span><span>${op.gold ? '金币 ' + op.gold : '无需金币'}</span><span>${op.months} 个月</span><span>暴露 +${op.heat}</span></div>
            ${op.needsProv ? `<select class="iop-select" data-role="intel-prov" data-nation="${t.id}" data-type="${op.id}">${provs.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select>` : ''}
            <div class="iop-foot">
              <span class="iop-why">${why || '条件满足，可派遣密探执行'}</span>
              <button class="btn small ${can ? 'primary' : ''}" data-act="intel-start" data-type="${op.id}" data-nation="${t.id}" ${can ? '' : 'disabled'}>${why || '派出密探'}</button>
            </div>
          </div>`;
        }
        html += `<div class="iop-list">${opHtml}</div>`;
      }
      html += `</div>`;
    }

    /* 情报档案 */
    html += `<div class="section-title">情报档案 <span class="sec-count">最近 ${Math.min(10, reports.length)} 条</span></div>`;
    if (reports.length) {
      for (const r of reports.slice(0, 10)) {
        const t = state.nations[r.targetId];
        html += `<div class="intel-log ${r.ok ? 'ok' : 'fail'}">
          <div class="il-head"><span>${r.ok ? '✔' : '✖'} ${r.title}</span><em>${t ? t.short + ' · ' : ''}${E.dateStr(r.turn)}</em></div>
          <div class="il-body">${r.text}</div>
        </div>`;
      }
    } else {
      html += `<div class="intel-empty">尚无行动记录。派遣密探潜入列国并执行秘密行动后，密报会收录于此。</div>`;
    }
    return html;
  }

  const MOD_NAMES = { tax: '税收', production: '生产', trade: '贸易', manpower: '人力', discipline: '纪律', armyCost: '军费', buildCost: '建筑费用', techCost: '科技成本', tolerance: '宽容', missionary: '传教', unrest: '动乱', ae: '恶名', prestige: '威望', legitimacy: '合法性', corruption: '腐败', interest: '利息', attrition: '损耗', roughTerrain: '崎岖地形', cavPower: '骑兵', fortDef: '要塞防御', religiousUnity: '宗教统一', devCost: '开发', navyPower: '海权战力', navyCost: '造船费用', techGain: '科技点积累' };
  const MOD_FLAT = { tolerance: 1, religiousUnity: 1 };
  function modsText(mods, sep = ' · ') {
    return Object.keys(mods || {}).map(k => {
      const v = mods[k];
      const val = MOD_FLAT[k] ? (v > 0 ? '+' + v : '' + v) : (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
      return (MOD_NAMES[k] || k) + ' ' + val;
    }).join(sep);
  }
  const TRACK_NAMES = { adm: '行政', dip: '外交', mil: '军事' };
  const ERA_NAMES = ['起源', '文艺复兴', '大航海', '宗教改革', '绝对主义'];
  function techEraOf(lv) { return clamp(Math.floor((lv - 1) / 4), 0, 4); }

  function techTab() {
    const n = state.nations[state.playerId];
    const year = D.START_YEAR + Math.floor(state.turn / 12);
    const instDoneCnt = (D.INSTITUTIONS || []).filter(i => n.institutionDone && n.institutionDone[i.id]).length;
    const totalLv = n.tech.adm + n.tech.dip + n.tech.mil;
    let html = `<div class="tech-hero">
      <div class="tech-hero-main"><b>知识与思潮</b><span>三系科技各 ${E.TECH_MAX} 级 · 当前总等级 ${totalLv} / ${E.TECH_MAX * 3} · 已接纳思潮 ${instDoneCnt} / ${(D.INSTITUTIONS || []).length}</span></div>
      <button class="btn small" data-act="open-tech-tree">📜 三系科技年表</button>
    </div>
    <div class="tech-rule">三系科技点每月<b>同时</b>积累（受发展度、大学、统治者对应能力与已接纳思潮影响），<b>焦点</b>一系额外 +30%。点亮理念同样消耗对应系点数，如何分配是治国抉择。</div>`;
    html += `<div class="section-title">三系科技</div>`;
    for (const key of ['adm', 'dip', 'mil']) {
      const td = D.TECH_TRACKS[key], lv = n.tech[key], cost = E.techCost(lv, n), pts = n.points[key] || 0;
      const maxed = lv >= E.TECH_MAX;
      const pct = maxed ? 100 : clamp(pts / cost * 100, 0, 100);
      const cur = E.techLevelEntry(n, key, lv);
      const next = maxed ? null : E.techLevelEntry(n, key, lv + 1);
      const era = ERA_NAMES[techEraOf(lv)];
      let ladder = '';
      for (let i = 1; i <= E.TECH_MAX; i++) {
        const ent = td.levels[i - 1];
        const cls = i < lv ? 'done' : i === lv ? 'cur' : i === lv + 1 ? 'next' : '';
        ladder += `<span class="tech-pip ${cls}" title="Lv${i} ${ent.name}：${ent.text}">${i}</span>`;
      }
      const earnedMods = {};
      for (let i = 0; i < lv && i < td.levels.length; i++) for (const k in (td.levels[i].mods || {})) earnedMods[k] = (earnedMods[k] || 0) + td.levels[i].mods[k];
      html += `<div class="tech-card" style="--tc:${td.color}">
        <div class="tech-head">
          <span class="tech-name">${td.icon} ${td.name}科技 <small>${era} · Lv ${lv}/${E.TECH_MAX}</small>${n.focus === key ? '<span class="tech-focus-tag">焦点</span>' : ''}</span>
          <span class="tech-lv">${lv}</span>
        </div>
        <div class="tech-ladder">${ladder}</div>
        <div class="tech-current"><b>Lv${lv}「${cur ? cur.name : '—'}」</b>${cur ? '：' + cur.text : ''}</div>
        ${next ? `<div class="tech-next"><b>下一级 Lv${lv + 1}「${next.name}」</b>${next.text}</div>` : `<div class="tech-next maxed"><b>已达 ${E.TECH_MAX} 级顶峰</b>本系全部科技与舰船均已解锁。</div>`}
        <div class="tech-earned"><span>已生效累计：</span>${Object.keys(earnedMods).length ? modsText(earnedMods) : '—'}</div>
        <div class="tech-bar-row"><div class="bar" style="--bar:${td.color}"><i style="width:${pct}%"></i></div><span>${Math.floor(pts)} / ${maxed ? '—' : cost}</span></div>
        <div class="tech-actions">
          <button class="btn small" data-act="focus-tech" data-track="${key}" ${n.focus === key ? 'disabled' : ''} title="${n.focus === key ? '当前科技焦点：该系每月科技点 +30%' : '切换科技焦点：该系每月科技点改为 +30%'}">${n.focus === key ? '当前焦点' : '设为焦点'}</button>
          <button class="btn small primary" data-act="buy-tech" data-track="${key}" ${maxed || pts < cost ? 'disabled' : ''} title="${maxed ? '此系科技已满级' : pts < cost ? `科技点不足：需要 ${cost} 点，当前 ${Math.floor(pts)} 点` : `消耗 ${cost} ${TRACK_NAMES[key]}点数，提升至 ${lv + 1} 级「${next ? next.name : ''}」`}">${maxed ? '已满级' : '升级 · ' + cost}</button>
        </div>
      </div>`;
    }
    html += `<div class="section-title">时代思潮 <span class="sec-count">${instDoneCnt} / ${(D.INSTITUTIONS || []).length} 已接纳</span></div>`;
    for (const inst of (D.INSTITUTIONS || [])) {
      const done = !!(n.institutionDone && n.institutionDone[inst.id]);
      const future = year < inst.year;
      const prog = done ? 100 : Math.min(100, Math.round((n.institutions && n.institutions[inst.id]) || 0));
      const canEmb = !done && !future && prog >= 100 && n.treasury >= inst.cost;
      const status = done ? '已接纳' : future ? inst.year + ' 年出现' : prog >= 100 ? '可接纳' : '传播中 ' + prog + '%';
      html += `<div class="institution-card ${done ? 'done' : ''} ${future ? 'future' : ''}">
        <div class="inst-head"><span>${inst.icon} ${inst.name} <small>${inst.year} 年</small></span><span>${status}</span></div>
        <div class="bar inst"><i style="width:${prog}%"></i></div>
        <div class="inst-desc">${inst.desc}</div>
        <div class="inst-mods">接纳修正：${modsText(inst.mods || {})}</div>
        ${done || future ? '' : `<button class="btn small" data-act="embrace" data-key="${inst.id}" ${canEmb ? '' : 'disabled'}>${prog < 100 ? '传播中（需 100%）' : n.treasury < inst.cost ? `金币不足（需 ${inst.cost}）` : `接纳思潮 · ${inst.cost} 金`}</button>`}
      </div>`;
    }
    if (n.techPenalty) html += `<div class="inst-penalty">⚠ 未接纳的思潮正在拖慢研究：当前每项使所有科技升级成本 +${Math.round(E.TECH_PENALTY_RATE * 100)}%，合计 +${Math.round(n.techPenalty * E.TECH_PENALTY_RATE * 100)}%</div>`;
    const unlocked = E.ideasUnlocked(n);
    const maxTech = Math.max(n.tech.adm, n.tech.dip, n.tech.mil);
    html += `<div class="section-title">国家理念 <span class="sec-count">${unlocked} / 4 已觉醒</span></div>
      <div class="tech-sub-note">最高一系科技达到 4 / 8 / 12 级时，依次唤醒第 2 / 3 / 4 条国家理念（当前最高 ${maxTech} 级）。</div>`;
    (n.ideas || []).forEach((idea, i) => {
      const on = i < unlocked;
      const reqLv = i === 0 ? 1 : i === 1 ? 4 : i === 2 ? 8 : 12;
      html += `<div class="idea-item ${on ? '' : 'locked'}">
        <div class="idea-name"><span>${idea.name}</span><span>${on ? '已生效' : `最高科技 ${reqLv} 级解锁`}</span></div>
        <div class="idea-desc">${idea.desc}</div>
        <div class="idea-mods ${on ? '' : 'preview'}">${modsText(idea.mods)}</div>
      </div>`;
    });
    const slots = E.ideaSlots(n), adopted = n.ideaGroups || [];
    html += `<div class="section-title">理念组 <span class="sec-count">${adopted.length} / ${slots} 个位置</span></div>
      <div class="tech-sub-note">采纳理念组后，可按顺序用对应系科技点逐条点亮 5 条理念（分别需要该系科技 2/4/6/8/10 级）。点亮全部 5 条即触发组奖励。最高科技每跨 4 级，开放新的理念组位置。</div>`;
    for (const gd of (D.IDEA_GROUPS || [])) {
      const gs = adopted.find(g => g.id === gd.id);
      if (!gs) continue;
      const trColor = D.TECH_TRACKS[gd.track].color;
      let rows = '';
      gd.ideas.forEach((idea, idx) => {
        const on = idx < gs.unlocked;
        const isNext = idx === gs.unlocked;
        const req = E.ideaReq(gd, idx), cost = E.ideaCost(gd, idx);
        const techOk = n.tech[gd.track] >= req, ptsOk = (n.points[gd.track] || 0) >= cost;
        const can = isNext && techOk && ptsOk;
        const why = !techOk ? `需要${TRACK_NAMES[gd.track]}科技 ${req} 级` : !ptsOk ? `${TRACK_NAMES[gd.track]}点数不足（需 ${cost}）` : `消耗 ${cost} ${TRACK_NAMES[gd.track]}点数点亮`;
        rows += `<div class="ig-idea ${on ? 'on' : isNext ? 'next' : 'locked'}">
          <div class="igi-main"><b>${on ? '✓' : idx + 1}. ${idea.name}</b><small>${idea.desc} · ${modsText(idea.mods)}</small></div>
          ${on ? '<span class="igi-state">已点亮</span>' : isNext ? `<button class="btn tiny primary" data-act="unlock-idea" data-group="${gd.id}" ${can ? '' : 'disabled'} title="${why}">${cost} 点${can ? ' · 点亮' : techOk ? ' · 点数不足' : ' · 需 Lv' + req}</button>` : `<span class="igi-state lock">需 Lv${req} · ${cost} 点</span>`}
        </div>`;
      });
      html += `<div class="ig-card adopted" style="--tc:${trColor}">
        <div class="ig-head"><span class="ig-title">${gd.icon} ${gd.name} <small>${TRACK_NAMES[gd.track]}系 · ${gs.unlocked}/5</small></span><span class="ig-badge">${gs.unlocked >= 5 ? '已完成' : '已采纳'}</span></div>
        <div class="ig-desc">${gd.desc}</div>
        <div class="ig-ideas">${rows}</div>
        <div class="ig-bonus ${gs.unlocked >= 5 ? 'on' : ''}">组奖励（点亮全部 5 条）：${gd.bonusText}</div>
      </div>`;
    }
    const avail = (D.IDEA_GROUPS || []).filter(g => !adopted.some(x => x.id === g.id));
    if (avail.length) {
      html += `<div class="tech-sub-note" style="margin-top:8px">可采纳的理念组${adopted.length >= slots ? '（位置已满，需提高科技）' : ''}：</div><div class="ig-grid">`;
      for (const gd of avail) {
        const trColor = D.TECH_TRACKS[gd.track].color;
        const can = adopted.length < slots;
        html += `<div class="ig-card compact" style="--tc:${trColor}">
          <div class="ig-head"><span class="ig-title">${gd.icon} ${gd.name} <small>${TRACK_NAMES[gd.track]}系</small></span></div>
          <div class="ig-desc">${gd.desc}</div>
          <div class="ig-bonus">组奖励：${gd.bonusText}</div>
          <button class="btn small ${can ? 'primary' : ''}" data-act="adopt-idea" data-group="${gd.id}" ${can ? '' : 'disabled'} title="${can ? '采纳该理念组（不花费点数，占用 1 个位置）' : '理念组位置已满'}">${can ? '采纳理念组' : '位置已满'}</button>
        </div>`;
      }
      html += `</div>`;
    }
    return html;
  }

  function techTreeModalHtml() {
    const n = state.nations[state.playerId];
    let html = `<div class="modal-title">📜 三系科技年表</div>
      <div class="modal-text">每一级科技都带来永久修正或解锁新舰船 / 单位。金色为已达成，青色光环为下一级目标。</div>
      <div class="tt-grid">`;
    for (const key of ['adm', 'dip', 'mil']) {
      const td = D.TECH_TRACKS[key], lv = n.tech[key];
      html += `<div class="tt-col" style="--tc:${td.color}">
        <div class="tt-head">${td.icon} ${td.name}科技 <b>Lv ${lv}/${E.TECH_MAX}</b></div>`;
      for (let i = 1; i <= E.TECH_MAX; i++) {
        const ent = td.levels[i - 1];
        const cls = i < lv ? 'done' : i === lv ? 'cur' : i === lv + 1 ? 'next' : '';
        html += `<div class="tt-row ${cls}"><span class="tt-lv">${i}</span><span class="tt-body"><b>${ent.name}${i === lv ? ' · 当前' : ''}</b><small>${ent.text}</small></span></div>`;
      }
      html += `</div>`;
    }
    html += `</div>`;
    return html;
  }
  function openTechTreeModal() {
    if (!state) return;
    openModal(techTreeModalHtml(), { wide: true, cls: 'tech-tree-modal' });
  }

  const FOCUS_ROMAN = ['I', 'II', 'III', 'IV', 'V', '终'];
  function focusNodeState(tree, nd) {
    if (nd.done) return 'done';
    if (tree.current === nd.id) return 'current';
    if (E.focusNodeExcluded(tree, nd)) return 'excl';
    if (E.focusNodeAvailable(tree, nd)) return 'avail';
    return 'locked';
  }
  function focusBranchOf(tree, id) {
    return tree.branches.find(b => b.id === id) || (tree.capstones || []).find(c => 'cap_' + c.id === id) || { name: '国运终章', color: '#d8a84e', icon: '👑', id, desc: '' };
  }
  function focusStatusChip(tree, nd, st) {
    if (st === 'done') return '<span class="fov-chip done">✓ 已完成</span>';
    if (st === 'current') return `<span class="fov-chip cur">推进 ${tree.progress || 0}/${nd.months} 月</span>`;
    if (st === 'excl') return '<span class="fov-chip excl">道路互斥</span>';
    if (st === 'avail') return `<span class="fov-chip avail">可开启 · ${nd.months} 月</span>`;
    if (nd.branch === 'cap') return '<span class="fov-chip locked">终章未启</span>';
    return `<span class="fov-chip locked">${nd.months} 月 · 未解锁</span>`;
  }
  function focusPrereqHtml(tree, nd) {
    let html = '';
    if (nd.branch === 'cap') {
      const need = nd.reqAnyCount || 1;
      const finals = (nd.reqAny || []).map(id => E.focusNodeById(tree, id)).filter(Boolean);
      html += `<div class="fov-req-title">解锁条件 · 完成任意 ${need} 条分支的终章国策</div><div class="fov-req-list">`;
      for (const f of finals) {
        const br = focusBranchOf(tree, f.branch);
        html += `<span class="fov-req ${f.done ? 'ok' : ''}" style="--rc:${br.color}"><i>${f.done ? '✓' : br.icon}</i>${br.name}终章</span>`;
      }
      html += '</div>';
    } else if (nd.req && nd.req.length) {
      html += `<div class="fov-req-title">前置国策</div><div class="fov-req-list">`;
      for (const rid of nd.req) {
        const rq = E.focusNodeById(tree, rid);
        if (rq) html += `<span class="fov-req ${rq.done ? 'ok' : ''}"><i>${rq.done ? '✓' : '○'}</i>${rq.name}</span>`;
      }
      html += '</div>';
    } else {
      html += `<div class="fov-req-title">起始国策 · 无前置要求</div>`;
    }
    if (nd.excludes && nd.excludes.length) {
      for (const eid of nd.excludes) {
        const ex = E.focusNodeById(tree, eid);
        if (ex) html += `<div class="fov-excl-note">⚠ 与「${ex.name}」互斥：一旦踏上其一，另一条道路将永久封闭。</div>`;
      }
    }
    return html;
  }
  function focusInspectorHtml(tree, n, sel) {
    const st = focusNodeState(tree, sel);
    const br = focusBranchOf(tree, sel.branch);
    const col = br.color || '#d4b062';
    let btn = '';
    if (st === 'done') btn = `<div class="fov-insp-done">✓ 该节点国策已完成</div>`;
    else if (st === 'current') {
      const pct = clamp((tree.progress || 0) / Math.max(1, sel.months) * 100, 0, 100);
      btn = `<div class="fov-insp-prog"><div class="fov-insp-prog-top"><span>正在推进</span><b>${tree.progress || 0} / ${sel.months} 个月</b></div><div class="bar"><i style="width:${pct}%;background:${col}"></i></div><small>约 ${Math.max(0, sel.months - (tree.progress || 0))} 个月后完成</small></div>`;
    } else if (st === 'excl') btn = `<div class="fov-insp-locked">⛔ 互斥道路已启程，此国策永久封闭</div>`;
    else if (st === 'avail') btn = `<button class="fov-start" data-act="start-focus" data-focus="${sel.id}" style="--fc:${col}">▶ 开始推进该国策 <small>${sel.months} 个月</small></button>`;
    else btn = `<div class="fov-insp-locked">🔒 需先完成前置国策</div>`;
    return `<div class="fov-insp-inner" style="--fc:${col}">
      <div class="fov-insp-top" style="border-color:${col}55;background:linear-gradient(135deg,${col}26,transparent 70%)">
        <div class="fov-insp-icon" style="border-color:${col};color:${col}">${sel.icon}</div>
        <div><div class="fov-insp-branch">${sel.branch === 'cap' ? '国运终章 · 终局国策' : br.name + ' · 第 ' + FOCUS_ROMAN[sel.tier] + ' 层'}</div>
        <div class="fov-insp-name">${sel.name}</div>
        <div class="fov-insp-meta">${sel.branch === 'cap' ? '终局国策' : '耗时 ' + sel.months + ' 个月'} · ${st === 'done' ? '已完成' : st === 'current' ? '推进中' : st === 'avail' ? '可开启' : st === 'excl' ? '互斥封闭' : '未解锁'}</div></div>
      </div>
      <div class="fov-insp-lore">${sel.desc || ''}</div>
      <div class="fov-insp-sec">完成奖励</div>
      <ul class="fov-rewards">${(sel.fxText || []).map(t => `<li><i>◆</i><span>${t}</span></li>`).join('')}</ul>
      <div class="fov-insp-sec">条件与互斥</div>
      ${focusPrereqHtml(tree, sel)}
      <div class="fov-insp-act">${btn}</div>
      <div class="fov-insp-tip">提示：国策每月自动推进 1 个月；更换未完成的国策会清空当前进度，启动终章后不可改走他线。</div>
    </div>`;
  }
  function focusDefaultNode(tree, branchId, cur) {
    const list = tree.nodes.filter(x => x.branch === branchId).sort((a, b) => a.tier - b.tier);
    if (!list.length) return null;
    if (cur && list.some(x => x.id === cur.id)) return cur;
    return list.find(x => x.id === tree.current) || list.find(x => !x.done && E.focusNodeAvailable(tree, x)) || list.find(x => !x.done) || list[0];
  }
  // V27：国策全景 3.0 —— 一次只聚焦一条分支，用分支页签切换；不再把 27 项一次罗列
  function focusBoardHtml(n, tree, sel, tabId) {
    const cur = tree.current ? E.focusNodeById(tree, tree.current) : null;
    const total = tree.nodes.length;
    const doneCnt = tree.nodes.filter(x => x.done).length;
    const pctAll = Math.round(doneCnt / Math.max(1, total) * 100);
    const curBr = cur ? focusBranchOf(tree, cur.branch) : null;
    const curPct = cur ? clamp((tree.progress || 0) / Math.max(1, cur.months) * 100, 0, 100) : 0;
    const capNodes = tree.nodes.filter(x => x.branch === 'cap');
    const capDone = capNodes.filter(x => x.done).length;
    const capAvail = capNodes.filter(x => !x.done && E.focusNodeAvailable(tree, x)).length;
    const capColOf = (nd) => (tree.capstones.find(c => 'cap_' + c.id === nd.id) || {}).color || '#d4b062';
    let html = `<div class="fov-shell fx-shell">
      <header class="fov-head">
        <div class="fov-head-left">
          <span class="fov-crest" style="background:linear-gradient(145deg, ${n.color}, ${n.color}cc 60%, #0d151e)">${n.emblem}</span>
          <div><div class="fov-kicker">${tree.packLabel || '王国传统'} · ${tree.trait || ''} · 国策全景</div>
          <div class="fov-title">${n.name} <span>国策树</span></div></div>
        </div>
        <div class="fov-head-mid">
          <div class="fov-head-count"><b>${doneCnt}</b><span>/ ${total} 已完成</span><div class="fov-head-bar"><i style="width:${pctAll}%"></i></div></div>
          <div class="fov-head-cur ${cur ? 'active' : ''}" style="${curBr ? '--cc:' + curBr.color : ''}">
            ${cur ? `<div class="fhc-row"><span class="fhc-ico">${cur.icon}</span><div class="fhc-main"><div class="fhc-name">${cur.name}</div><div class="fhc-sub">${curBr.name} · ${tree.progress || 0}/${cur.months} 月 · 约 ${Math.max(0, cur.months - (tree.progress || 0))} 月后完成</div></div><b>${Math.round(curPct)}%</b></div><div class="bar"><i style="width:${curPct}%;background:${curBr.color}"></i></div>`
              : `<div class="fhc-idle"><b>尚未选定国策</b><span>在下方选择一条分支，翻开该线的五级国策</span></div>`}
          </div>
        </div>
        <div class="fov-head-right">
          <div class="fov-legend"><span class="lg-done">已完成</span><span class="lg-cur">推进中</span><span class="lg-avail">可开启</span><span class="lg-locked">未解锁</span><span class="lg-excl">互斥</span></div>
          <button class="fov-close" data-act="close-focus" title="返回地图（Esc）">✕ 返回</button>
        </div>
      </header>
      <div class="fov-main">
        <div class="fov-scroll fx-scroll" id="fovScroll">
          <nav class="fx-tabs" aria-label="国策分支">
            ${tree.branches.map(br => {
              const bnodes = tree.nodes.filter(x => x.branch === br.id).sort((a, b) => a.tier - b.tier);
              const bdone = bnodes.filter(x => x.done).length;
              const bcur = bnodes.some(x => tree.current === x.id);
              const bon = tabId === br.id;
              return `<button class="fx-tab ${bon ? 'on' : ''} ${bcur ? 'cur' : ''}" data-act="focus-tab" data-branch="${br.id}" style="--fc:${br.color}" title="${br.desc || br.name}">
                <span class="fx-tab-ico">${br.icon}</span>
                <span class="fx-tab-main"><b>${br.name}</b><small>${bdone}/5${bcur ? ' · 推进中' : ''}</small></span>
                <span class="fx-tab-bar"><i style="width:${bdone / 5 * 100}%"></i></span>
              </button>`;
            }).join('')}
            <button class="fx-tab fx-tab-cap ${tabId === 'cap' ? 'on' : ''} ${capAvail ? 'ready' : ''}" data-act="focus-tab" data-branch="cap" style="--fc:#d4b062" title="国运终章：完成任意两条分支的终章后二选一">
              <span class="fx-tab-ico">♛</span>
              <span class="fx-tab-main"><b>国运终章</b><small>${capDone}/2${capAvail ? ' · 可开启' : ''}</small></span>
              <span class="fx-tab-bar"><i style="width:${capDone / 2 * 100}%"></i></span>
            </button>
          </nav>
          <div class="fx-stage">`;
    if (tabId === 'cap') {
      html += `<div class="fx-branch-head cap" style="--fc:#d4b062">
          <div class="fx-bh-emblem">♛</div>
          <div class="fx-bh-copy"><div class="fx-bh-kicker">FINAL CHAPTER · 国运终章</div><div class="fx-bh-name">两条道路，只能选择其一</div><div class="fx-bh-desc">先完成任意两条分支的终章国策（每线第 5 层），方能在此开启霸业或盛世终章。一经开启，另一条道路永久封闭。</div></div>
          <div class="fx-bh-prog"><b>${capDone}<small>/2</small></b><span>终章落定</span></div>
        </div>
        <div class="fx-caps">`;
      for (const nd of capNodes) {
        const st = focusNodeState(tree, nd);
        const isSel = sel && sel.id === nd.id;
        const col = capColOf(nd);
        const finals = (nd.reqAny || []).map(id => E.focusNodeById(tree, id)).filter(Boolean);
        const doneFinals = finals.filter(f => f.done).length;
        html += `<div class="fov-cap-card ${st} ${isSel ? 'sel' : ''}" data-act="focus-select" data-focus="${nd.id}" style="--fc:${col}">
          <div class="fov-cap-glow"></div>
          <div class="fov-cap-icon">${nd.icon}</div>
          <div class="fov-cap-main">
            <div class="fov-cap-kicker">${nd.id.endsWith('hegemon') ? '霸 业 终 章' : '盛 世 终 章'} · 互斥</div>
            <div class="fov-cap-name">${nd.name}</div>
            <div class="fov-cap-desc">${nd.desc}</div>
            <div class="fov-cap-rewards">${(nd.fxText || []).map(t => `<span>${t}</span>`).join('')}</div>
            <div class="fov-cap-reqs"><span class="fov-cap-req-label">分支终章 ${doneFinals}/${finals.length}</span>${finals.map(f => { const b = focusBranchOf(tree, f.branch); return `<span class="fov-cap-req ${f.done ? 'ok' : ''}" style="--rc:${b.color}">${f.done ? '✓' : '○'} ${b.icon} ${b.name}</span>`; }).join('')}</div>
          </div>
          <div class="fov-cap-side">${focusStatusChip(tree, nd, st)}${st === 'avail' ? `<button class="fov-go big" data-act="start-focus" data-focus="${nd.id}">开启终章 ▶</button>` : ''}</div>
        </div>`;
      }
      html += `</div>`;
    } else {
      const br = focusBranchOf(tree, tabId);
      const bnodes = tree.nodes.filter(x => x.branch === tabId).sort((a, b) => a.tier - b.tier);
      const bdone = bnodes.filter(x => x.done).length;
      const bcur = bnodes.some(x => tree.current === x.id);
      html += `<div class="fx-branch-head" style="--fc:${br.color}">
          <div class="fx-bh-emblem">${br.icon}</div>
          <div class="fx-bh-copy"><div class="fx-bh-kicker">BRANCH ${tree.branches.findIndex(x => x.id === br.id) + 1} / ${tree.branches.length} · ${br.name}国策线</div><div class="fx-bh-name">${br.name}</div><div class="fx-bh-desc">${br.desc || ''}</div></div>
          <div class="fx-bh-prog"><b>${bdone}<small>/5</small></b><span>${bcur ? '推进中' : '已完成度'}</span></div>
        </div>
        <div class="fx-chain" style="--fc:${br.color}">
          <div class="fx-chain-rail"></div>`;
      bnodes.forEach((nd, idx) => {
        const st = focusNodeState(tree, nd);
        const isSel = sel && sel.id === nd.id;
        const pctCur = tree.current === nd.id ? clamp((tree.progress || 0) / Math.max(1, nd.months) * 100, 0, 100) : 0;
        html += `<div class="fov-node fx-row ${st} ${isSel ? 'sel' : ''}" data-act="focus-select" data-focus="${nd.id}" style="--fc:${br.color}">
          <div class="fx-rail-dot">${st === 'done' ? '✓' : st === 'current' ? '▶' : nd.icon}</div>
          <div class="fx-row-tier"><span class="fov-tier">${FOCUS_ROMAN[nd.tier]}</span><small>第 ${nd.tier + 1} 层</small></div>
          <div class="fx-row-body">
            <div class="fx-row-top"><b class="fx-row-name">${nd.name}</b>${focusStatusChip(tree, nd, st)}</div>
            <div class="fx-row-fx">${(nd.fxText || []).map(t => `<span>${t}</span>`).join('')}</div>
            ${st === 'current' ? `<div class="fx-row-prog"><div class="bar"><i style="width:${pctCur}%;background:${br.color}"></i></div><small>${tree.progress || 0} / ${nd.months} 个月 · 约 ${Math.max(0, nd.months - (tree.progress || 0))} 月后完成</small></div>` : ''}
          </div>
          <div class="fx-row-side">
            ${st === 'avail' ? `<button class="fov-go" data-act="start-focus" data-focus="${nd.id}" title="立即开始推进">开始 ▶</button>` : st === 'done' ? `<span class="fx-row-stamp done">已载入史册</span>` : st === 'current' ? `<span class="fx-row-stamp cur">${Math.round(pctCur)}%</span>` : st === 'excl' ? `<span class="fx-row-stamp excl">已封闭</span>` : `<span class="fx-row-stamp locked">${nd.months} 月</span>`}
          </div>
        </div>`;
      });
      html += `</div>`;
    }
    html += `</div>
        </div>
        <aside class="fov-insp" id="fovInsp">${focusInspectorHtml(tree, n, sel)}</aside>
      </div>
    </div>`;
    return html;
  }
  function renderFocusBoard(preserveScroll) {
    const ov = $('#focusOverlay'); if (!ov) return;
    if (!focusBoardOpen || !state || mode !== 'game') { ov.classList.add('hidden'); ov.innerHTML = ''; document.body.classList.remove('focus-open'); return; }
    const n = state.nations[state.playerId];
    if (!n || !n.alive) { closeFocusBoard(); return; }
    const tree = E.ensureFocusTree(state, n);
    const cur = tree.current ? E.focusNodeById(tree, tree.current) : null;
    const sel0 = focusSel ? E.focusNodeById(tree, focusSel) : null;
    let tabId = focusTabSel || (sel0 ? sel0.branch : (cur ? cur.branch : (tree.branches[0] || {}).id));
    if (tabId !== 'cap' && !tree.branches.some(b => b.id === tabId)) tabId = tree.branches[0].id;
    let sel = sel0 && sel0.branch === tabId ? sel0 : focusDefaultNode(tree, tabId, cur);
    if (!sel) sel = tree.nodes[0];
    focusSel = sel.id; focusTabSel = tabId;
    const old = ov.querySelector('#fovScroll');
    const sl = old ? old.scrollLeft : 0, stp = old ? old.scrollTop : 0;
    ov.classList.remove('hidden');
    document.body.classList.add('focus-open');
    ov.innerHTML = focusBoardHtml(n, tree, sel, tabId);
    if (preserveScroll) { const ns = ov.querySelector('#fovScroll'); if (ns) { ns.scrollLeft = sl; ns.scrollTop = stp; } }
  }
  function openFocusBoard(presetFocus) {
    if (!state || mode !== 'game') return;
    releaseMapModes();
    focusBoardOpen = true; focusTabSel = null; focusSel = (typeof presetFocus === 'string' && presetFocus) ? presetFocus : null;
    hideGlobalTip();
    if (isMobile()) closeSheets();
    renderFocusBoard(false);
  }
  function closeFocusBoard() {
    focusBoardOpen = false;
    const ov = $('#focusOverlay');
    if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
    document.body.classList.remove('focus-open');
    dirty = true;
  }
  function focusTab() {
    const n = state.nations[state.playerId];
    const tree = E.ensureFocusTree(state, n);
    const cur = tree.current ? E.focusNodeById(tree, tree.current) : null;
    const curBr = cur ? focusBranchOf(tree, cur.branch) : null;
    const pct = cur ? clamp((tree.progress || 0) / Math.max(1, cur.months) * 100, 0, 100) : 0;
    const doneCnt = tree.nodes.filter(x => x.done).length;
    const availCnt = tree.nodes.filter(x => !x.done && E.focusNodeAvailable(tree, x)).length;
    let html = `<div class="focus-hero">
      <div class="fh-top">
        <div><div class="fh-kicker">${tree.packLabel || '王国传统'} · ${tree.trait || ''} · 国策树 2.0</div>
        <div class="fh-title">${n.name}的国策</div></div>
        <div class="fh-count"><b>${doneCnt}</b><span>/ ${tree.nodes.length} 已完成</span></div>
      </div>
      <div class="focus-current ${cur ? 'active' : ''}" ${curBr ? `style="--cc:${curBr.color}"` : ''}>
        ${cur ? `<div class="fc-head"><span class="fc-kicker">正在推进 · ${curBr.name}</span><b>${cur.icon} ${cur.name}</b></div>
          <div class="bar focus-bar"><i style="width:${pct}%;background:${curBr.color};border-color:${curBr.color}"></i></div>
          <div class="fc-meta"><span>${tree.progress || 0} / ${cur.months} 个月</span><span>约 ${Math.max(0, cur.months - (tree.progress || 0))} 个月后完成</span></div>
          <div class="fc-reward">完成后：${(cur.fxText || []).join(' · ')}</div>`
        : `<div class="fc-idle"><b>尚未选定国策</b><span>五大分支、二十七项国策与两项互斥终章。打开全景选择下一项国策。</span></div>`}
      </div>
      <button class="focus-open-btn" data-act="open-focus"><span>♛</span><b>展开国策全景</b><small>${availCnt} 项可开启 · 5 条分支 · 2 项终章</small></button>
      <div class="fh-note">国策每月自动推进 1 个月。每国依自身文化传统拥有独立的 27 项国策：政务、产业、军事、邦交，以及海权（沿海）或文教（内陆）。AI 列国同样按各自传统推进国策。</div>
    </div>
    <div class="focus-sum-branches">`;
    for (const br of tree.branches) {
      const bnodes = tree.nodes.filter(x => x.branch === br.id).sort((a, b) => a.tier - b.tier);
      const bdone = bnodes.filter(x => x.done).length;
      const curN = bnodes.find(x => tree.current === x.id);
      const nextN = curN || bnodes.find(x => !x.done && E.focusNodeAvailable(tree, x)) || bnodes.find(x => !x.done);
      const sub = curN ? `推进中：${curN.name}（${tree.progress || 0}/${curN.months} 月）` : bdone === bnodes.length ? '分支终章已完成' : nextN ? `下一项：${nextN.name}` : '等待前置解锁';
      html += `<div class="focus-sum-row" data-act="open-focus" data-focus="${nextN ? nextN.id : ''}" style="--fc:${br.color}">
        <span class="fsr-ico">${br.icon}</span>
        <div class="fsr-main"><div class="fsr-top"><b>${br.name}</b><em>${bdone}/5</em></div><small>${sub}</small><div class="fsr-bar"><i style="width:${bdone / bnodes.length * 100}%"></i></div></div>
        <span class="fsr-arrow">›</span>
      </div>`;
    }
    // 终章状态
    const caps = tree.nodes.filter(x => x.branch === 'cap');
    const capDone = caps.some(x => x.done);
    html += `<div class="focus-sum-row" data-act="open-focus" data-focus="${caps[0] ? caps[0].id : ''}" style="--fc:#d8a84e">
        <span class="fsr-ico">👑</span>
        <div class="fsr-main"><div class="fsr-top"><b>国运终章 · 二选一</b><em>${capDone ? '已定' : '待启'}</em></div><small>完成任意两条分支的终章国策后解锁「霸业」或「盛世」</small></div>
        <span class="fsr-arrow">›</span>
      </div></div>`;
    return html;
  }

  /* ---------------- 右面板 ---------------- */
  function navyIntelPanel(f, c) {
    const n = state.nations[f.owner] || { color: '#888', emblem: '?', short: '?' };
    const z = E.SEA_ZONE_DEFS.find(x => x.id === f.loc) || { name: '海域', id: f.loc };
    const zLvl = E.zoneNavalIntel(state, state.playerId, f.loc);
    const lv = c.level;
    const meta = E.NAVAL_INTEL_LEVELS[lv] || { name: '未知', desc: '' };
    const zoneName = id => (E.SEA_ZONE_DEFS.find(x => x.id === id) || {}).name || '未知海域';
    let html = `<div class="detail-head">
      <button class="detail-x" data-act="clear-select" title="关闭面板">✕</button>
      <span class="flag sm" style="background:${n.color}"><span>${n.emblem}</span></span>
      <div><div class="detail-kicker">NAVAL INTELLIGENCE</div><div class="detail-title">⚓ ${c.name || '不明舰队'}</div>
      <div class="detail-sub">${n.name} · ${z.name} · 情报等级 ${lv}/3「${meta.name}」</div></div>
    </div>
    <div class="naval-intel-banner lv-${lv}">
      <div class="nib-head"><span>海军情报 · ${meta.name}</span><b>${['?', '踪', '识', '透'][lv] || '?'}</b></div>
      <div class="nib-desc">${meta.desc}</div>
      <div class="nib-zone">本海域瞭望等级：${zLvl}/3「${(E.NAVAL_INTEL_LEVELS[zLvl] || {}).name || '盲区'}」${zLvl < 3 ? ' · 派舰队巡航、提高对' + n.short + '谍网、或执行海军行动可提升' : ''}</div>
    </div>`;
    if (lv === 1) {
      html += `<div class="detail-stats">
        <div class="stat"><span class="lbl">舰船规模</span><span class="val">${c.shipsBand || '约'}</span></div>
        <div class="stat"><span class="lbl">编成</span><span class="val">不明</span></div>
        <div class="stat"><span class="lbl">提督</span><span class="val">不明</span></div>
      </div>
      <div class="naval-intel-mask">
        <div class="nim-title">仅掌握踪迹</div>
        <div class="nim-row"><span>舰种与精确舰数</span><b>未识别</b></div>
        <div class="nim-row"><span>提督与战力</span><b>未知</b></div>
        <div class="nim-row"><span>士气 / 任务 / 航线</span><b>未知</b></div>
        <div class="nim-hint">${c.note || '瞭望报告：规模为估算值'}。升级情报：密探院→海军行动「收买港务官 / 窃取海图」、驻外密探谍网 ≥ 25、或让己方舰队进入其所在海域与相邻海域。</div>
      </div>`;
    } else if (lv === 2) {
      const comp = c.comp || {};
      const sc = E.SHIP_ORDER.reduce((sum, t) => sum + (comp[t] || 0), 0);
      const compHtml = E.SHIP_ORDER.filter(t => (comp[t] || 0) > 0).map(t => `<div class="navy-ship-row"><span class="ns-ico">${E.SHIP_TYPES[t].glyph}</span><span class="ns-copy"><b>${E.SHIP_TYPES[t].name}</b><small>${E.SHIP_TYPES[t].role || ''}</small></span><span class="ns-count">× ${comp[t]}</span></div>`).join('') || '<div class="realm-empty">未发现舰船</div>';
      html += `<div class="detail-stats">
        <div class="stat"><span class="lbl">舰船</span><span class="val">${sc}</span></div>
        <div class="stat"><span class="lbl">战力（估算）</span><span class="val">${c.strengthBand || '约'}</span></div>
        <div class="stat"><span class="lbl">航行状态</span><span class="val">${c.sailing ? '航行中' : '驻泊'}</span></div>
      </div>
      <div class="section-title">已识别编成 <span class="sec-count">${sc} 艘 · 识别等级</span></div>
      <div class="navy-ships">${compHtml}</div>
      <div class="section-title">提督与动向</div>
      <div class="navy-admiral"><span class="na-star">${c.admiral ? '★ ' + c.admiral.bonus : '—'}</span><span class="na-name">${c.admiral ? c.admiral.name : '未查明提督'}</span><span class="na-bonus">${c.admiral ? '海战战力约 +' + Math.round(c.admiral.bonus * 8) + '%' : '情报不足'}</span></div>
      <div class="naval-intel-mask">
        <div class="nim-row"><span>航行目标</span><b>${c.sailing ? zoneName(c.sailingTo) + '（余程未知）' : '驻泊于 ' + z.name}</b></div>
        <div class="nim-row"><span>运载陆军</span><b>${c.carryingArmy ? '疑似运载登陆部队' : '未发现'}</b></div>
        <div class="nim-row"><span>士气 / 任务 / 精确战力</span><b>未掌握（需透视级）</b></div>
        <div class="nim-hint">继续提升情报：谍网 ≥ 55 可透视目标国海军；在密探院执行「收买港务官」（海域瞭望 +24 月）或「窃取海图」（全国海军透视 +18 月）。</div>
      </div>`;
    } else {
      const comp = c.comp || {};
      const sc = c.ships != null ? c.ships : E.SHIP_ORDER.reduce((sum, t) => sum + (comp[t] || 0), 0);
      const compHtml = E.SHIP_ORDER.filter(t => (comp[t] || 0) > 0).map(t => `<div class="navy-ship-row"><span class="ns-ico">${E.SHIP_TYPES[t].glyph}</span><span class="ns-copy"><b>${E.SHIP_TYPES[t].name}</b><small>炮击 ${E.SHIP_TYPES[t].fire.toFixed(2)} · 船体 ${E.SHIP_TYPES[t].hull}</small></span><span class="ns-count">× ${comp[t]}</span></div>`).join('') || '<div class="realm-empty">未发现舰船</div>';
      const morale = c.morale != null ? c.morale : 70;
      const missionNames = { blockade: '全力封锁', patrol: '近海巡航', repair: '回港休整' };
      const lArmy = c.landingArmy ? state.armies.find(x => x.id === c.landingArmy) : null;
      html += `<div class="detail-stats">
        <div class="stat"><span class="lbl">舰船</span><span class="val">${sc}</span></div>
        <div class="stat"><span class="lbl">战力</span><span class="val">${c.strength != null ? c.strength : Math.round(E.fleetStrength(state, f))}</span></div>
        <div class="stat"><span class="lbl">士气</span><span class="val">${Math.round(morale)}</span></div>
      </div>
      <div class="bar morale" style="margin-bottom:4px"><i style="width:${clamp(morale, 0, 100)}%"></i></div>
      <div class="section-title">舰队编成 <span class="sec-count">${sc} 艘 · 透视等级</span></div>
      <div class="navy-ships">${compHtml}</div>
      <div class="section-title">提督与动向</div>
      <div class="navy-admiral"><span class="na-star">${c.admiral ? '★ ' + c.admiral.bonus : '—'}</span><span class="na-name">${c.admiral ? c.admiral.name : '无提督'}</span><span class="na-bonus">${c.admiral ? '海战战力 +' + Math.round(c.admiral.bonus * 8) + '%' : '未任命提督'}</span></div>
      <div class="naval-intel-mask">
        <div class="nim-row"><span>任务</span><b>${c.mission ? (missionNames[c.mission] || c.mission) : '无特定任务'}</b></div>
        <div class="nim-row"><span>航行</span><b>${c.order ? '驶向 ' + zoneName(c.order.to) + ' · 余 ' + c.order.hopsLeft + ' 月' : '驻泊于 ' + z.name}</b></div>
        <div class="nim-row"><span>运载陆军</span><b>${c.landingArmy ? (lArmy ? '搭载 ' + lArmy.name + '（' + fmt1(lArmy.men / 1000) + 'k）登陆中' : '搭载登陆部队') : '无'}</b></div>
        <div class="nim-hint">${n.short} 的海军动向已完全暴露。情报可持续至：谍网 ≥ 55 / 海域瞭望 / 窃取海图剩余期限结束。</div>
      </div>`;
    }
    return html;
  }
  function navyPanel(f) {
    if (f.owner !== state.playerId) {
      const c = E.fleetIntelContact(state, state.playerId, f);
      if (!c) return '';
      return navyIntelPanel(f, c);
    }
    const n = state.nations[f.owner] || { color: '#888', emblem: '?', short: '?' };
    const z = E.SEA_ZONE_DEFS.find(x => x.id === f.loc) || { name: '海域', id: f.loc };
    const mine = f.owner === state.playerId;
    const ships = E.SHIP_ORDER.reduce((s, t) => s + (f.ships[t] || 0), 0);
    const str = Math.round(E.fleetStrength(state, f));
    const morale = clamp(f.morale == null ? 70 : f.morale, 0, 100);
    const route = f.order ? E.navalRoute(state, f) : null;
    const dest = route ? E.SEA_ZONE_DEFS.find(x => x.id === route.destId) : null;
    const zoneInfo = E.zoneBlockadeInfo(state, f.loc);
    const adj = E.seaZones(state).find(q => q.id === f.loc)?.adjacent || [];
    const hp = E.homePort(state, f.owner);
    const homeZones = hp ? E.provinceSeaZones(state, hp.id) : [];
    const inland = !!(E.INLAND_ZONES && E.INLAND_ZONES[f.loc]);
    const fullZone = E.seaZones(state).find(q => q.id === f.loc) || { ports: [], adjacent: adj };
    const friendlyPort = (fullZone.ports || []).some(pid => { const p = state.provinces[pid]; return p && (p.controller === f.owner || (E.areAllied && E.areAllied(state, f.owner, p.controller))); });
    const adm = f.admiral;
    const traits = (adm && adm.traits) || [];
    const width = Math.max(6, (inland ? 12 : 24) + (adm ? Math.round(adm.bonus * 1.5) : 0) + (traits.includes('seamanship') ? 2 : 0));
    const pool = (n.admiralPool) || [];
    const missionNames = { blockade: '全力封锁', patrol: '近海巡航', repair: '回港休整' };
    let html = `<div class="detail-head">
      <button class="detail-x" data-act="clear-select" title="完成指挥 / 关闭面板">✕</button>
      <span class="flag sm" style="background:${n.color}"><span>${n.emblem}</span></span>
      <div><div class="detail-title">⚓ ${f.name}</div>
      <div class="detail-sub">${z.name} · ${inland ? '内海（桨帆船 +50%）' : '外海'} · 接战宽度 ${width} 艘 · ${route && dest ? '驶向 ' + dest.name : '驻泊'}${f.mission ? ' · ' + missionNames[f.mission] : ''}</div></div>
    </div>
    <div class="detail-stats">
      <div class="stat"><span class="lbl">舰船</span><span class="val">${ships}</span></div>
      <div class="stat"><span class="lbl">战力</span><span class="val">${str}</span></div>
      <div class="stat"><span class="lbl">士气</span><span class="val">${Math.round(morale)}</span></div>
    </div>
    <div class="bar morale" style="margin-bottom:4px"><i style="width:${morale}%"></i></div>
    <div class="section-title">舰队编成 <span class="sec-count">${ships} 艘 · 每月维护 ${E.SHIP_ORDER.reduce((s2, t) => s2 + (f.ships[t] || 0) * E.SHIP_TYPES[t].upkeep, 0).toFixed(1)}</span></div>
    <div class="navy-ships">`;
    for (const t of E.SHIP_ORDER) {
      const sd = E.SHIP_TYPES[t], cnt = f.ships[t] || 0;
      html += `<div class="navy-ship-row ${cnt ? '' : 'empty'}" title="${sd.desc}">
        <span class="ns-ico">${sd.glyph}</span>
        <span class="ns-copy"><b>${sd.name} <small class="ns-role">${sd.role || ''}</small></b><small>炮击 ${sd.fire.toFixed(2)} · 接舷 ${sd.board.toFixed(2)} · 船体 ${sd.hull} · 月耗 ${sd.upkeep.toFixed(1)}</small></span>
        <span class="ns-count">× ${cnt}</span>
      </div>`;
    }
    html += `</div><div class="section-title">提督 <span class="sec-count">${E.admiralCount ? E.admiralCount(state, f.owner) : 0} / ${E.admiralCap(state, f.owner)} 在册</span></div>`;
    const traitChips = (list) => (list || []).map(tid => {
      const t = (D.NAVAL_TRAITS || []).find(x => x.id === tid) || { name: tid, desc: '' };
      return `<span class="adm-trait" title="${t.desc}">${t.name}</span>`;
    }).join('');
    if (adm) {
      html += `<div class="navy-admiral">
        <span class="na-star">★ ${adm.bonus}</span><span class="na-name">${adm.name}</span>
        <span class="na-bonus">海战战力 +${Math.round(adm.bonus * 8)}% · 占位 ${adm.bonus}${traits.includes('seamanship') ? '+2' : ''}</span>
        ${mine ? `<button class="btn tiny" data-act="navy-dismiss-admiral" data-navy="${f.id}" title="解职后提督进入待命名册，可随时重新任命回任何舰队">解职（入名册）</button>` : ''}
      </div>
      ${traits.length ? `<div class="adm-traits">${traitChips(traits)}</div>` : `<div class="adm-no-trait">这位提督没有海军特质（高星级提督更易拥有 1–2 项特质）。</div>`}`;
    } else {
      html += `<div class="navy-admiral none"><span class="na-name">尚未任命提督</span>${mine ? `<button class="btn tiny" data-act="navy-admiral" data-navy="${f.id}" title="花费金币招募一名新提督并立即任命">招募新提督 · ${E.gold(40)} 金</button>` : ''}</div>`;
    }
    if (mine) {
      if (pool.length) {
        html += `<div class="adm-pool"><div class="adm-pool-title">待命名册 · 可随时改任（${pool.length} 人）</div>`;
        for (const pa of pool) {
          const pt = (pa.traits || []).map(tid => (D.NAVAL_TRAITS.find(x => x.id === tid) || { name: tid }).name).join(' / ');
          html += `<div class="adm-pool-row">
            <span class="apr-star">★${pa.bonus}</span><span class="apr-name">${pa.name}${pt ? `<small>${pt}</small>` : ''}</span>
            <button class="btn tiny" data-act="navy-assign-admiral" data-navy="${f.id}" data-admiral="${pa.id}" title="${adm ? '改任：现任提督 ' + adm.name + ' 将回到待命名册' : '任命这位待命提督'}">${adm ? '改任' : '任命'}</button>
          </div>`;
        }
        html += `</div>`;
      } else if (!adm) {
        html += `<div class="adm-empty-note">待命名册中没有提督。可招募新提督，或解职其他舰队提督后在此重新任命。</div>`;
      }
      html += `<div class="navy-actions" style="margin-top:5px"><button class="btn small" data-act="open-admirals">提督府 · 提督名册管理</button><button class="btn small" data-act="navy-recruit-pool" ${E.admiralCount(state, n.id) >= E.admiralCap(state, n.id) || n.treasury < E.gold(40) ? 'disabled' : ''} title="花费 ${E.gold(40)} 金币招募一名待命提督，再任命到任意舰队">招募待命提督 · ${E.gold(40)} 金</button></div>`;
      html += `<div class="section-title">航行与指挥</div>`;
      if (!route) {
        html += `<div class="navy-sub-title">舰队任务</div><div class="mission-row">
          <button class="btn tiny ${f.mission === 'blockade' ? 'primary' : ''}" data-act="navy-mission" data-navy="${f.id}" data-mission="${f.mission === 'blockade' ? '' : 'blockade'}" title="全力封锁：本海域封锁效率 +25%">${f.mission === 'blockade' ? '✓ ' : ''}全力封锁</button>
          <button class="btn tiny ${f.mission === 'patrol' ? 'primary' : ''}" data-act="navy-mission" data-navy="${f.id}" data-mission="${f.mission === 'patrol' ? '' : 'patrol'}" title="近海巡航：封锁 +5%，士气恢复更快，风暴损船概率减半">${f.mission === 'patrol' ? '✓ ' : ''}近海巡航</button>
          <button class="btn tiny ${f.mission === 'repair' ? 'primary' : ''}" data-act="navy-mission" data-navy="${f.id}" data-mission="${f.mission === 'repair' ? '' : 'repair'}" ${friendlyPort ? '' : 'disabled'} title="${friendlyPort ? '回港休整：停泊友方港口海域，每月士气 +11' : '需要停泊在友方港口海域才能休整'}">${f.mission === 'repair' ? '✓ ' : ''}回港休整</button>
        </div>`;
      }
      if (route && dest) {
        html += `<div class="navy-route"><div class="nr-head"><span>驶向 ${dest.name}</span><b>余 ${route.turnsLeft} 个月</b></div>
          <div class="nr-sub">预计 ${E.dateStr(route.etaTurn)} 抵达 · 进度 ${Math.round(route.progressPct * 100)}%</div>
          <div class="bar navy"><i style="width:${Math.round(route.progressPct * 100)}%"></i></div>
          <button class="btn small" data-act="navy-halt" data-navy="${f.id}">停船待命</button></div>`;
      } else {
        html += `<div class="navy-route idle"><div class="nr-sub">点击地图任意海域即可起航；也可选择相邻海域：</div></div>`;
      }
      html += `<div class="navy-zone-btns">` + adj.map(a => {
        const az = E.seaZones(state).find(q => q.id === a) || { name: a };
        return `<button class="btn small" data-act="navy-move" data-navy="${f.id}" data-zone="${a}">→ ${az.name}</button>`;
      }).join('') + `</div>`;
      if (homeZones.length && homeZones[0] !== f.loc && !(route && route.destId === homeZones[0])) {
        html += `<button class="btn small" data-act="navy-home" data-navy="${f.id}">⌂ 返回母港海域（${(E.seaZones(state).find(q => q.id === homeZones[0]) || {}).name || ''}）</button>`;
      }
      html += `<div class="navy-actions"><button class="btn small danger" data-act="navy-disband" data-navy="${f.id}">解散舰队</button></div>`;
    }
    html += `<div class="section-title">本海域封锁态势</div>`;
    const atkEntries = Object.entries(zoneInfo.attacks || {});
    if (!atkEntries.length) html += `<div class="realm-empty">本海域暂无封锁行动。舰队进入敌国沿海海域后将自动封锁其海岸。</div>`;
    else {
      html += `<div class="navy-blockade-list">` + atkEntries.slice(0, 6).map(([cid, a]) => {
        const cn = state.nations[cid] || { short: cid };
        const atkNames = (a.attackers || []).map(id => state.nations[id]?.short || '?').join('、');
        return `<div class="navy-blockade-row"><span>${cn.short} 海岸</span><b>封锁 ${Math.round(a.level * 100)}%</b><small>${atkNames}</small></div>`;
      }).join('') + `</div>`;
    }
    const allReports = state.navalReports || [];
    const relReports = allReports.map((r, i) => ({ r, i })).filter(x => x.r.a.owner === f.owner || x.r.b.owner === f.owner).slice(0, 4);
    if (relReports.length) {
      html += `<div class="section-title">${mine ? '我方' : n.short + '的'}海战战报</div><div class="br-list">`;
      for (const x of relReports) {
        const rep = x.r, won = rep.winner === f.owner;
        html += `<button class="br-item ${won ? 'win' : 'lose'}" data-act="open-naval-report" data-idx="${x.i}">
          <span class="bri-tag">${won ? '胜' : '败'}</span>
          <span class="bri-main"><b>${rep.zname} · 第 ${rep.turn} 回合</b><small>${rep.summary}</small></span>
          <span class="bri-go">战报 ›</span>
        </button>`;
      }
      html += `</div>`;
    }
    html += `<div class="section-title">海战规则</div>
      <div class="navy-help">海战按月自动爆发并逐轮结算，最多 14 轮：<br>
      · <b>接战宽度</b>：外海 ${24} 艘 / 内海 ${12} 艘，另加提督星级与特质；只有前列舰船能开火。<br>
      · <b>双阶段</b>：每轮先炮击、后接舷；桨帆船在内海两阶段 ×1.5，卡拉维尔 8% 规避，重舰船体厚、吸收伤害。<br>
      · <b>占位检定</b>：双方掷骰并加提督星级与「老于风涛」，优势方本轮伤害最高 +15%。<br>
      · <b>士气崩溃</b>：损船与受创会持续打击士气，士气归零即溃退至相邻安全海域，败方士气跌至 8–40。<br>
      · <b>提督特质</b>：接舷 / 炮术 / 占位 / 封锁 / 首轮 / 减伤各有实算；舰队全灭或解散时提督自动获救并回到待命名册。</div>`;
    return html;
  }
  function seaZonePanel(zoneId) {
    const zones = E.seaZones(state);
    const z = zones.find(q => q.id === zoneId);
    if (!z) return '';
    const info = E.zoneBlockadeInfo(state, zoneId);
    const fl = (state.navies || []).filter(f => !f.dead && f.loc === z.id && E.navyVisibleTo(state, state.playerId, f));
    const zIntelLvl = E.zoneNavalIntel(state, state.playerId, z.id);
    const zIntelMeta = E.NAVAL_INTEL_LEVELS[zIntelLvl] || E.NAVAL_INTEL_LEVELS[0];
    const coastal = Object.entries(info.coastal || {}).sort((a, b) => b[1] - a[1]);
    const atks = Object.entries(info.attacks || {});
    let html = `<div class="detail-head">
      <button class="detail-x" data-act="clear-select" title="关闭面板">✕</button>
      <span class="flag sm" style="background:#1d4b5c"><span>${z.icon || '⚓'}</span></span>
      <div><div class="detail-kicker">SEA ZONE</div><div class="detail-title">${z.name}</div>
      <div class="detail-sub">${(E.INLAND_ZONES && E.INLAND_ZONES[z.id]) ? '内海 · 桨帆船战力 +50% · 接战宽度 12' : '外海 · 接战宽度 24'} · ${z.ports.length} 处沿海省份</div></div>
    </div>
    <div class="zone-intel-bar lv-${zIntelLvl}">
      <span class="zib-badge">${zIntelMeta.short}</span>
      <div class="zib-main"><b>本海域瞭望：${zIntelLvl}/3「${zIntelMeta.name}」</b><small>${zIntelLvl === 3 ? '往来舰队完全透明' : zIntelLvl === 2 ? '可识别舰种、提督与所在海域' : zIntelLvl === 1 ? '仅见模糊踪迹与规模区间；派舰队进入或提高谍网可升级' : '盲区；本国/盟国沿海、己方舰队所在与相邻海域提供基础瞭望，谍网与海军行动可提升等级'}</small></div>
    </div>`;
    if (fl.length) {
      html += `<div class="section-title">此海域舰队（${fl.length}）</div><div class="navy-list">` + fl.map(f => {
        const n = state.nations[f.owner] || { short: '?', color: '#888', emblem: '?' };
        const c = E.fleetIntelContact(state, state.playerId, f);
        if (!c) return '';
        const lvlC = c.level;
        const nameTxt = lvlC >= 2 ? c.name : '不明舰队';
        const subBits = [n.short + (f.owner === state.playerId ? ' · 我方' : '')];
        if (lvlC >= 2 && c.admiral) subBits.push('★' + c.admiral.bonus + ' ' + c.admiral.name);
        if (lvlC >= 3 && c.mission) subBits.push({ blockade: '封锁', patrol: '巡航', repair: '休整' }[c.mission] || '');
        if (lvlC >= 2 && c.sailing) subBits.push('航行中');
        if (lvlC === 1) subBits.push('仅掌握踪迹');
        const metaTxt = lvlC >= 2 ? ('⚓ ' + (c.ships != null ? c.ships : '?')) : '⚓ ' + (c.shipsBand || '?');
        return `<button class="navy-row lv-${lvlC}" data-act="select-navy" data-navy="${f.id}">
          <span class="flag xs" style="background:${n.color}"><span>${n.emblem}</span></span>
          <span class="navy-row-main"><b>${nameTxt}</b><small>${subBits.join(' · ')}</small></span>
          <span class="navy-row-meta"><em class="intel-lv-badge lv-${lvlC}">${lvlC}级</em>${metaTxt}</span></button>`;
      }).join('') + `</div>`;
    } else html += `<div class="realm-empty" style="margin-top:10px">此海域没有可见舰队。若你已选中本国舰队，点击本国沿海可建造并部署。</div>`;
    html += `<div class="section-title">相邻海域</div><div class="navy-zone-btns">` + z.adjacent.map(a => {
      const az = zones.find(q => q.id === a) || { name: a };
      return `<button class="btn small" data-act="select-zone" data-zone="${a}">${az.name}</button>`;
    }).join('') + `</div>`;
    html += `<div class="section-title">沿海势力</div>`;
    if (!coastal.length) html += `<div class="realm-empty">无沿海省份。</div>`;
    else html += `<div class="navy-coast-list">` + coastal.slice(0, 7).map(([cid, cnt]) => {
      const n = state.nations[cid] || { short: cid, color: '#888', emblem: '?' };
      return `<div class="navy-coast-row"><span class="flag xs" style="background:${n.color}"><span>${n.emblem}</span></span><span>${n.short}</span><b>${cnt} 港</b></div>`;
    }).join('') + `</div>`;
    html += `<div class="section-title">封锁态势</div>`;
    if (!atks.length) html += `<div class="realm-empty">本海域暂无封锁。</div>`;
    else html += `<div class="navy-blockade-list">` + atks.map(([cid, a]) => {
      const cn = state.nations[cid] || { short: cid };
      return `<div class="navy-blockade-row"><span>${cn.short} 海岸</span><b>封锁 ${Math.round(a.level * 100)}%</b><small>${(a.attackers || []).map(id => state.nations[id]?.short || '?').join('、')}</small></div>`;
    }).join('') + `</div>`;
    const zReps = (state.navalReports || []).map((r, i) => ({ r, i })).filter(x => x.r.zone === z.id).slice(0, 4);
    if (zReps.length) {
      html += `<div class="section-title">本海域海战纪事</div><div class="br-list">`;
      for (const x of zReps) {
        html += `<button class="br-item" data-act="open-naval-report" data-idx="${x.i}">
          <span class="bri-tag">战</span><span class="bri-main"><b>第 ${x.r.turn} 回合 · ${x.r.winnerName} 胜</b><small>${x.r.summary}</small></span><span class="bri-go">战报 ›</span>
        </button>`;
      }
      html += `</div>`;
    }
    return html;
  }

  function renderRight() {
    const panel = $('#rightPanel');
    const el = $('#rightContent');
    if (!state) { panel.classList.add('hidden'); return; }
    let html = '', sheetName = '详情';
    if (selectedNavy) {
      const f = (state.navies || []).find(x => x.id === selectedNavy && !x.dead);
      if (!f) selectedNavy = null;
      else {
        html = navyPanel(f); sheetName = '舰队 · ' + f.name;
        if (f.owner !== state.playerId) { const c = E.fleetIntelContact(state, state.playerId, f); sheetName = '舰队 · ' + (c ? c.name : '?'); }
      }
    }
    if (!html && selectedZone) {
      html = seaZonePanel(selectedZone); sheetName = '海域';
    }
    if (!html && selectedArmy) {
      const a = state.armies.find(x => x.id === selectedArmy && !x.dead);
      if (!a) { selectedArmy = null; }
      else { html = armyPanel(a); sheetName = '军团 · ' + a.name; }
    } else if (!html && selectedProv != null && state.provinces[selectedProv]) {
      const p = state.provinces[selectedProv];
      html = provincePanel(p); sheetName = '省份 · ' + p.name;
    } else if (!html && !isMobile() && window.innerWidth >= 1200) {
      html = realmPanel(); sheetName = '王国总览';
    }
    if (isMobile()) { const t = $('#sheetTitleRight'); if (t) t.textContent = sheetName; }
    if (!html) {
      panel.classList.add('hidden');
      panel.classList.remove('open');
      document.body.classList.remove('right-overlay');
      el.innerHTML = '';
      syncMobileSheet();
      return;
    }
    panel.classList.remove('hidden');
    document.body.classList.toggle('right-overlay', !isMobile());
    if (html && selectedArmy && (moveMode || landingMode)) {
      const ca = state.armies.find(x => x.id === selectedArmy && !x.dead);
      if (ca && ca.owner === state.playerId) {
        const banner = landingMode
          ? `<div class="cmd-banner landing"><span>⚓ <b>登陆指挥中</b> · 点击敌国沿海省份选择目标</span><button class="btn tiny" data-act="exit-command">✕ 退出（Esc / 右键）</button></div>`
          : `<div class="cmd-banner"><span>✥ <b>行军指挥中</b> · 点击任意六角格下达命令；Shift+点击追加途经</span><button class="btn tiny" data-act="exit-command">✕ 退出（Esc / 右键）</button></div>`;
        html = banner + html;
      }
    }
    const sc = el.scrollTop;
    el.innerHTML = html;
    el.scrollTop = sc;
  }

  function realmPanel() {
    const n = state.nations[state.playerId];
    if (!n) return '';
    const inc = E.computeIncome(state, n.id);
    const rank = E.ranking(state);
    const pos = rank.findIndex(x => x.id === n.id) + 1;
    const provs = E.provincesOf(state, n.id);
    const armies = state.armies.filter(a => a.owner === n.id && !a.dead);
    const neighbors = E.neighborsNations(state, n.id).filter(id => state.nations[id] && state.nations[id].alive).slice(0, 5);
    const advCount = (n.advisors || []).filter(Boolean).length;
    const year = E.dateOf(state.turn).y;
    const row = (icon, title, sub, tab) => `<button class="realm-row" data-act="open-tab" data-tab="${tab}">
      <span class="rr-icon">${icon}</span>
      <span class="rr-copy"><b>${title}</b><small>${sub}</small></span>
      <span class="rr-arrow">›</span>
    </button>`;
    let html = `<div class="detail-head">
      <span class="flag sm" style="background:${n.color}"><span>${n.emblem}</span></span>
      <div style="min-width:0"><div class="detail-kicker">THE REALM · ${year}</div>
        <div class="detail-title">${n.name}</div>
        <div class="detail-sub">${n.dynasty || '无名王朝'} · ${pos} / ${rank.length} 列强</div></div>
    </div>
    <div class="detail-stats realm-stats">
      <div class="stat"><span class="lbl">国库</span><span class="val">${Math.round(n.treasury)}</span></div>
      <div class="stat"><span class="lbl">月净</span><span class="val ${inc.net >= 0 ? 'pos' : 'neg'}">${inc.net >= 0 ? '+' : ''}${fmt1(inc.net)}</span></div>
      <div class="stat"><span class="lbl">人力</span><span class="val">${fmt1(n.maxManpower / 1000)}k</span></div>
      <div class="stat"><span class="lbl">稳定</span><span class="val">${n.stability > 0 ? '+' : ''}${n.stability}</span></div>
    </div>
    <div class="realm-quick">
      <button class="btn small" data-act="open-ledger">账本</button>
      <button class="btn small" data-act="open-tab" data-tab="court">宫廷</button>
      <button class="btn small" data-act="open-tab" data-tab="military">军团</button>
      <button class="btn small" data-act="open-tab" data-tab="intel">情报</button>
      <button class="btn small" data-act="open-generals">将领</button>
    </div>
    <div class="section-title">国务总览</div>
    <div class="realm-rows">
      ${row('♜', '宫廷与阶层', `枢密顾问 ${advCount}/3 · 合法性 ${Math.round(n.legitimacy)}`, 'court')}
      ${row('◈', '国库与商路', `省份 ${provs.length} · 月净 ${inc.net >= 0 ? '+' : ''}${fmt1(inc.net)} · 腐败 ${Math.round(n.corruption)}`, 'economy')}
      ${row('⚔', '军团与战争', `军团 ${armies.length} 支 · 上限 ${E.forceLimit(state, n.id)} · 传统 ${Math.round(n.armyTradition)}`, 'military')}
      ${row('⚓', '海军与封锁', `舰队 ${E.naviesOf(state, n.id).length} 支 · 舰船 ${E.totalShips(state, n.id)}/${E.navalCap(state, n.id)} · 传统 ${Math.round(n.navalTradition || 0)}${E.blockadeLevel(state, n.id) > 0.05 ? ' · 被封锁 ' + Math.round(E.blockadeLevel(state, n.id) * 100) + '%' : ''}`, 'military')}
      ${row('✉', '外交与列强', `盟友 ${n.alliances.filter(id => state.nations[id] && state.nations[id].alive).length} · 恶名 ${Math.round(n.ae)}`, 'diplo')}
      ${row('◉', '密探院与谍网', `可用密探 ${E.intelFreeAgents(state, n.id)}/${E.agentCap(state, n.id)} · 行动 ${(n.intel && n.intel.ops ? n.intel.ops.length : 0)}/${E.intelOpSlots(state, n.id)}`, 'intel')}
      ${(() => { const ft = E.ensureFocusTree(state, n); const curn = ft.current ? E.focusNodeById(ft, ft.current) : null; return row('⚑', '国策树', `已完成 ${ft.completed || 0}/${ft.nodes.length} · ${curn ? '推进中：' + curn.name : '尚未选定国策'} · ${ft.packLabel || '王国传统'}`, 'focus'); })()}
    </div>
    <div class="section-title">你的军团</div>
    <div class="realm-armies">`;

    if (!armies.length) html += `<div class="realm-empty">尚无军团。前往军事页征募第一支部队。</div>`;
    for (const a of armies.slice(0, 4)) {
      const p = state.provinces[a.loc];
      html += `<button class="realm-army" data-act="select-army" data-army="${a.id}">
        <span class="ra-icon">⚔</span><span class="ra-name">${a.name}</span>
        <span class="ra-loc">${p ? p.name : '行军中'}${a.order ? ' · 行军' : ''}</span><b>${fmt1(a.men / 1000)}k</b>
      </button>`;
    }
    html += `</div><div class="section-title">接壤列强</div><div class="realm-neighbors">`;
    if (!neighbors.length) html += `<div class="realm-empty">没有接壤的独立国家。</div>`;
    for (const id of neighbors) {
      const x = state.nations[id];
      const rel = Math.round(E.getRel(state, n.id, id));
      const war = E.atWar(state, n.id, id);
      html += `<div class="realm-neighbor">
        <span class="flag xs" style="background:${x.color}"><span>${x.emblem}</span></span>
        <span class="rn-name">${x.short}</span>
        <span class="rn-rel ${rel >= 0 ? 'pos' : 'neg'}">${rel > 0 ? '+' : ''}${rel}</span>
        ${war ? '<span class="tag war">交战</span>' : ''}
      </div>`;
    }
    html += `</div>
    <div class="realm-foot">点击地图上的省份或海域查看详情 · 拖动平移 · 滚轮缩放</div>`;
    return html;
  }

  function armyPanel(a) {
    const n = state.nations[a.owner];
    const p = state.provinces[a.loc];
    const aci = armyCellIdx(a);
    const acl = aci >= 0 && state.cells ? state.cells[aci] : null;
    const morale = clamp(a.morale, 0, 100);
    const others = state.armies.filter(x => x.owner === a.owner && x.loc === a.loc && x.id !== a.id && !x.dead);
    let html = `<div class="detail-head">
      <button class="detail-x" data-act="clear-select" title="完成指挥 / 关闭面板">✕</button>
      <span class="flag sm" style="background:${n.color}"><span>${n.emblem}</span></span>
      <div><div class="detail-title">${a.name}</div>
      <div class="detail-sub">${a.embarked ? '海运航渡中' : (p ? p.name : '未知')}${acl && !a.embarked ? ' · ' + cellCoordText(aci) + '（' + (D.TERRAIN[acl.terrain || p.terrain] || {}).name + '）' : ''} · ${a.landing ? '登陆作战 · ' + (E.LANDING_STAGE_NAMES[a.landing.stage] || '准备') : a.order ? '行军中' : '驻扎'}</div></div>
    </div>
    <div class="detail-stats">
      <div class="stat"><span class="lbl">兵力</span><span class="val">${fmt1(a.men / 1000)}k</span></div>
      <div class="stat"><span class="lbl">团数 / 上限</span><span class="val" style="color:${E.armyRegs(a) > E.ARMY_MAX_REG ? '#df9a91' : '#efe2c4'}">${E.armyRegs(a)}<small> / ${E.ARMY_MAX_REG}</small></span></div>
      <div class="stat"><span class="lbl">士气</span><span class="val">${Math.round(morale)}</span></div>
    </div>
    <div class="bar morale" style="margin-bottom:4px"><i style="width:${morale}%"></i></div>
    <div style="font-size:10px;color:var(--dim);display:flex;justify-content:space-between;margin-bottom:4px">
      <span>步 ${a.reg.inf} · 骑 ${a.reg.cav} · 炮 ${a.reg.art} · <b style="color:#9ec9c0">猎 ${a.reg.spec || 0}</b></span><span>${a.men < 1000 ? Math.round(a.men) : fmt(a.men)} 人</span>
    </div>
    <div class="reg-bar"><i class="rb-inf" style="width:${a.reg.inf / Math.max(1, E.armyRegs(a)) * 100}%"></i><i class="rb-cav" style="width:${a.reg.cav / Math.max(1, E.armyRegs(a)) * 100}%"></i><i class="rb-art" style="width:${a.reg.art / Math.max(1, E.armyRegs(a)) * 100}%"></i><i class="rb-spec" style="width:${(a.reg.spec || 0) / Math.max(1, E.armyRegs(a)) * 100}%"></i></div>
    <div style="font-size:9.5px;color:${a.men > E.supplyLimit(state, p, a.owner) ? '#df9a91' : 'var(--dim2)'};margin-bottom:8px">
      补给上限 ${fmt(E.supplyLimit(state, p, a.owner) / 1000)}k · ${a.men > E.supplyLimit(state, p, a.owner) ? '超出补给，正在减员' : '补给充足'}
    </div>
    <div class="prov-facts army-facts">
      <div><span>军团传统</span><b>${Math.round(n.armyTradition || 0)}</b></div>
      <div><span>纪律</span><b>+${((E.modsOf(state, n).discipline || 0) * 100).toFixed(1)}%</b></div>
      <div><span>战斗宽度</span><b>${a.embarked ? '—' : (p ? E.combatWidth(p) : '—') + ' 团'}</b></div>
      <div><span>主将</span><b>${a.general ? '★' + a.general.bonus + ' · Lv.' + (a.general.level || 1) : '空缺'}</b></div>
      <div><span>猎兵编制（独立）</span><b style="color:#9ec9c0">${a.reg.spec || 0} 团 · 全国 ${E.specialCount(state, n.id)}/${E.specialCap(state, n.id)}</b></div>
    </div>
    ${E.armySpecOnly(a) ? `<div class="spec-note on">⛰ <b>独立山地猎兵团（全猎兵）</b>：无视地形与道路限制（地形防御加成与复杂地形惩罚归零、山地/森林/沼泽行军不减速），可穿越任何未通路省份；普通军团只能沿已通道路的省份行军与进攻，且不能与猎兵团合编。</div>` : (a.reg.spec || 0) > 0 ? `<div class="spec-note">⛰ 混编 ${a.reg.spec} 团猎兵：猎兵应独立编成；整编或读档时会拆为独立猎兵团。</div>` : ''}`;
    const isMine = a.owner === state.playerId;
    const stance = E.ARMY_STANCE_DEFS[a.stance || 'balanced'] || E.ARMY_STANCE_DEFS.balanced;
    const regsNow = E.armyRegs(a);
    const overReg = regsNow > E.ARMY_MAX_REG;
    if (isMine) {
      if (overReg) html += `<div class="army-warn">⚠ 当前 ${regsNow} 团，超过每军 ${E.ARMY_MAX_REG} 团上限。请使用「分兵」或前往军事页点击「整编军团」自动拆分。</div>`;
      if (!a.landing && !a.embarked) {
        html += `<div class="army-cmd-row"><button class="btn small ${moveMode ? 'primary' : ''}" data-act="army-move-mode" data-army="${a.id}">${moveMode ? '✓ 完成指挥 · 退出行军模式' : (a.order ? '✥ 改道 / 重新规划' : '✥ 规划行军')}</button><span>${moveMode ? '地图点击任意六角格下令；Shift+点击追加途经；Esc / 右键退出' : '进入指挥后点击地图任意六角格逐格行军；不动鼠标时地图仍可正常查看与选省'}</span></div>`;
      }
      html += `<div class="section-title">军团姿态 <span class="sec-count">${stance.icon} ${stance.name}</span></div>
        <div class="stance-row">${Object.keys(E.ARMY_STANCE_DEFS).map(k => {
          const sd = E.ARMY_STANCE_DEFS[k];
          return `<button class="stance-btn ${k === (a.stance || 'balanced') ? 'on' : ''}" data-act="army-stance" data-army="${a.id}" data-stance="${k}" title="${sd.desc}"><b>${sd.icon} ${sd.name}</b><small>${sd.desc.split('；')[0].split('，')[0]}</small></button>`;
        }).join('')}</div>
        <div class="stance-note">姿态即时生效且有真实代价：⚔ 进攻 攻 +22% / 防 −18% / 战损 +18%；🛡 防御 防 +20% / 攻 −15% / 战损 −8%；⛨ 驻防 防 +12% / 攻 −28% / 战损 −18%；⚖ 均衡无修正。</div>`;
      if (a.landing) {
        const ld = a.landing, tprov = state.provinces[ld.targetProv];
        const lf = ld.fleetId ? (state.navies || []).find(x => x.id === ld.fleetId && !x.dead) : null;
        const lrt = lf && lf.order ? E.navalRoute(state, lf) : null;
        const ldest = lrt ? E.SEA_ZONE_DEFS.find(z => z.id === lrt.destId) : null;
        const stageTxt = ld.stage === 'march' ? '正在前往出发港集结' : ld.stage === 'embark' ? '已抵达港口，等待运力足够的舰队' : ld.stage === 'sail' ? '舰队正横渡海域，接近目标海岸' : '部队正在抢滩突击';
        html += `<div class="landing-card">
          <div class="lc-head"><span class="lc-kicker">⚓ 登陆作战 · ${E.LANDING_STAGE_NAMES[ld.stage] || ld.stage}</span><b>→ ${tprov ? tprov.name : '?'} · ${cellCoordText(ld.targetCell)}</b></div>
          <div class="lc-stage">${stageTxt}</div>
          ${lf ? `<div class="lc-meta"><span>运兵舰队：${lf.name}（${E.fleetTransportCap(lf)} 团运力）</span><span>目标海域：${(E.SEA_ZONE_DEFS.find(z => z.id === ld.targetZone) || {}).name || '—'}${ldest ? ' · 余 ' + lrt.turnsLeft + ' 月' : ''}</span></div>` : `<div class="lc-meta"><span>${ld.stage === 'embark' ? '尚未找到可用舰队，将在港口等待或自动改赴其他港口' : '待命舰队尚未分配'}</span><span>目标海域：${(E.SEA_ZONE_DEFS.find(z => z.id === ld.targetZone) || {}).name || '—'} · 需舰队运力 ≥ ${regsNow} 团</span></div>`}
          <button class="btn small" data-act="cancel-landing" data-army="${a.id}" style="margin-top:6px">取消登陆 · 返回原地</button>
        </div>`;
      } else if (a.embarked) {
        html += `<div class="landing-card"><div class="lc-head"><span class="lc-kicker">⚓ 海运航渡</span><b>${p ? p.name : ''}</b></div><div class="lc-stage">该军已登船，正随运兵舰队航向登陆海域。航渡期间不参与陆战、围城与减员。</div></div>`;
      } else {
        html += `<div class="landing-order-row">
          <button class="btn small ${landingMode ? 'primary' : ''}" data-act="army-landing-mode" data-army="${a.id}">⚓ ${landingMode ? '再次点击取消登陆选择' : '登陆作战 · 选择目标'}</button>
          ${landingMode ? `<button class="btn small" data-act="exit-command">✕ 取消（Esc / 右键）</button>` : ''}
        </div>
        <div class="stance-note">登陆流程：奔赴最近友方港口 → 等待己方舰队（运力 ≥ 团数，每艘船可载数团）→ 航渡目标海域 → 两栖抢滩。仅可登陆<b>交战国沿海省份</b>，首月两栖突击进攻战力 -30%，守军未破则转入会战，战败自动撤回出发港。</div>`;
      }
      if (a.amphibTurn && a.amphibTurn > state.turn) html += `<div class="army-warn amphib">⚓ 两栖突击余波：本月在滩头作战的进攻战力 -30%（登陆首月减益）。</div>`;
    }
    html += `<div class="section-title">将领</div>`;
    if (a.general) {
      const g = E.normalizeGeneral(a.general, state);
      const eff = E.generalEffects(g);
      const stars = '★'.repeat(g.bonus) + '☆'.repeat(Math.max(0, 5 - g.bonus));
      html += `<div class="gen-card-sm">
        <div class="gen-card-top"><b>${g.name}</b><span class="gen-stars" title="资质星级：每星提升 5% 战力">${stars} <small>${g.bonus} 星资质</small></span></div>
        <div class="gen-line2">${generalStatsHtml(g)}</div>
        ${generalXpHtml(g)}
        <div class="gen-meta">${generalTraitHtml(g)}</div>
        <div class="gen-effect">资质 +${eff.starPct}% 战力 · 进攻 +${eff.atkPct}% · 防守 +${eff.defPct}% · 行军 +${eff.speedPct}% · 围城 +${eff.siegePct}%</div>
        <div class="gen-record">会战 ${g.battles || 0} 场 · 胜 ${g.wins || 0} · 围城 ${g.sieges || 0} 次${g.pts > 0 ? ' · <b style="color:#e8ca87">有 ' + g.pts + ' 点晋升点待分配</b>' : ''}</div>
        ${isMine ? `<button class="btn small block" data-act="open-generals" style="margin-top:6px">统帅府 · 培养 / 更换主帅</button>` : ''}
      </div>`;
    } else if (isMine) {
      const cap = E.generalCap(state, state.playerId);
      const cnt = E.leaderCount(state, state.playerId);
      const reserve = (n.generalPool || []).length;
      const cands = E.ensureGeneralCandidates(state, n);
      const cheap = cands.length ? Math.min.apply(null, cands.map(c => c.cost != null ? c.cost : E.candidateCost(c))) : E.gold(42);
      html += `<button class="btn block" data-act="army-general" data-army="${a.id}" ${n.treasury < cheap || cnt >= cap ? 'disabled' : ''}>招募候选并任命 · ${cheap} 金币起</button>
        <div class="gen-note">在册 ${cnt} / ${cap} 人 · 待命 ${reserve} 人 · 候选 ${cands.length} 人${cnt >= cap ? ' · 已达编制上限' : ''}</div>
        <button class="btn small block" data-act="open-generals" style="margin-top:5px">统帅府 · 候选 / 培养 / 任命</button>`;
    } else {
      html += `<div class="march-tip">该部未指派将领。</div>`;
    }
    if (isMine && !a.landing && !a.embarked) {
      const route = a.order ? E.armyRoute(state, a) : null;
      if (route) {
        const dest = state.provinces[route.destId];
        const provSeq = [];
        for (const ci of route.chain) {
          const pid = state.cells[ci] ? state.cells[ci].pid : -1;
          if (pid >= 0 && provSeq[provSeq.length - 1] !== pid) provSeq.push(pid);
        }
        const names = provSeq.map(id => state.provinces[id] ? state.provinces[id].name : '?');
        const shortNames = names.length > 4 ? [names[0], names[1], '…', names[names.length - 1]] : names;
        const pct = Math.round(route.progressPct * 100);
        html += `<div class="march-card">
          <div class="march-head"><span class="march-kicker">行军中</span><b>→ ${dest ? dest.name : '?'} · ${cellCoordText(route.destCell)}</b></div>
          <div class="march-path">${shortNames.length ? shortNames.join(' <i>›</i> ') + ' · ' : ''}共 ${route.chain.length} 格</div>
          <div class="march-bar"><i style="width:${pct}%"></i></div>
          <div class="march-meta"><span>${pct}% · 尚余 ${route.hopsLeft} 格</span><span>约 ${fmtMonths(route.monthsLeft)} · ${E.dateStr(route.etaTurn)} 抵达</span></div>
          <button class="btn small" data-act="army-halt" data-army="${a.id}">停止行军</button>
        </div>
        <div class="march-tip">${moveMode ? `指挥模式中：点击地图任意六角格可立即改道；桌面端 <b>Shift+点击</b> 追加途经点；<b>Esc / 右键</b>结束指挥。` : `点击上方「改道 / 重新规划」或军团标牌进入指挥模式，再点击地图六角格；当前地图点击只用于查看，不会误发军令。`}</div>`;
      } else {
        html += `<div class="march-card idle">
          <div class="march-head"><span class="march-kicker">待命</span><b>${p ? p.name : ''} · ${cellCoordText(aci)}</b></div>
          <div class="march-tip">点击地图上<b>任意六角格</b>即可逐格开拔：不仅可跨省，也可在本省内走到指定地块，自动规划六角格路线。${isMobile() ? '' : '按住 <b>Shift</b> 点击可追加途经点。'}</div>
        </div>`;
      }
    }
    html += `<div class="section-title">命令</div>`;
    if (isMine) {
      html += `<div class="btn-row">
        <button class="btn" data-act="army-split" data-army="${a.id}" ${a.landing || regsNow < 2 ? 'disabled' : ''} title="${a.landing ? '登陆期间无法分兵' : regsNow < 2 ? '至少需要 2 团才能分兵' : '拆分军团'}">分兵</button>
        ${others.length ? `<button class="btn" data-act="army-merge" data-army="${a.id}" ${a.landing ? 'disabled' : ''}>合并</button>` : ''}
        <button class="btn danger" data-act="army-disband" data-army="${a.id}" ${a.landing ? 'disabled' : ''}>解散</button>
      </div>
      ${a.landing || a.embarked ? '<div class="stance-note">登陆/海运期间无法分兵、合并或解散，须先取消登陆或等待登陆结束。</div>' : ''}`;
    } else {
      const fo = a.order ? E.armyRoute(state, a) : null;
      if (fo) {
        const fd = state.provinces[fo.destId];
        html += `<div class="march-card idle">
          <div class="march-head"><span class="march-kicker">他国动向</span><b>→ ${fd ? fd.name : '?'} · ${cellCoordText(fo.destCell)}</b></div>
          <div class="march-meta"><span>尚余 ${fo.hopsLeft} 格</span><span>约 ${fmtMonths(fo.monthsLeft)}抵达</span></div>
        </div>`;
      }
      html += `<div class="march-tip">这是他国军队，仅可查看其兵力、驻地与行军动向，不能下达任何指令。</div>`;
    }
    html += `<div class="section-title">所在省份</div>
      <button class="btn block" data-act="view-prov" data-prov="${a.loc}">查看 ${p ? p.name : '省份'}</button>`;
    return html;
  }

  function provincePanel(p) {
    const st = state;
    const owner = st.nations[p.owner];
    const me = st.nations[st.playerId];
    const isMine = p.owner === me.id;
    const controller = st.nations[p.controller];
    const isCapital = owner && owner.capital === p.id;
    const war = owner && owner.id !== me.id ? E.warBetween(st, me.id, owner.id) : null;
    const lvl = st.playerId ? intelLv(st, p) : 3;
    const intel = lvl >= 2;
    const fullIntel = lvl >= 3;
    const armies = st.armies.filter(a => a.loc === p.id && !a.dead && a.men > 0 && E.armyVisibleTo(st, st.playerId, a));
    const claimed = me.claims.includes(p.id);
    const netPower = owner && owner.id !== me.id ? E.networkPower(st, me.id, owner.id) : 0;
    let html = `<div class="detail-head">
      <button class="detail-x" data-act="clear-select" title="关闭面板">✕</button>
      <span class="flag sm" style="background:${owner ? owner.color : '#888'}"><span>${owner ? owner.emblem : '?'}</span></span>
      <div><div class="detail-title">${p.name}</div>
      <div class="detail-sub">${owner ? owner.name : '无主之地'} ${isCapital ? '<span class="badge">首都</span>' : ''}${!isMine && owner ? ' ' + intelTierHtml(lvl) : ''}</div></div>
    </div>`;

    if (!intel) {
      html += `<div class="intel-card">
        <div class="intel-kicker">INTELLIGENCE DENIED · 情报未及</div>
        <div class="intel-title">对该省一无所知</div>
        <div class="intel-desc">目前只掌握公开的地形与归属。该省的内政、经济、军备与战况均不明。</div>
        ${owner ? `<div class="intel-progress">
          <div class="ip-row"><span>对${owner.short}的谍网</span><b>${Math.round(netPower)} / 100</b></div>
          <div class="bar intel-net-bar"><i style="width:${clamp(netPower, 0, 100)}%"></i><span class="nb-mark m25"></span><span class="nb-mark m60"></span></div>
          <div class="ip-hint">谍网 25 解锁概略情报 · 60 解锁完整情报 · 暴露度满 100 将暴露</div>
        </div>` : ''}
        <div class="intel-how"><span>获取情报</span><b>与我方省份接壤 · 结盟 · 交战 · 派军进入或靠近</b><b>或前往密探院，派遣密探潜入该国建立谍网</b></div>
      </div>
      <div class="prov-facts">
        <div><span>地形</span><b>${D.TERRAIN[p.terrain].name}</b></div>
        <div><span>归属</span><b>${owner ? owner.name : '无主之地'}</b></div>
      </div>
      <div class="section-title">此省军队</div>
      <div class="march-tip">情报未及：驻军、围城、会战与叛乱情况均不明。</div>`;
    } else if (!fullIntel) {
      const rel = D.RELIGIONS[p.religion] || D.RELIGIONS.light;
      const cul = D.CULTURES[p.culture] || D.CULTURES.ald;
      const DEV_STEP = E.DEV_STEP || 5, DEV_CAP = E.DEV_CAP || 220;
      const devLo = Math.max(1, p.dev - DEV_STEP), devHi = Math.min(DEV_CAP, p.dev + DEV_STEP);
      const unrestLabel = p.unrest > 55 ? '动荡' : p.unrest > 30 ? '不安' : p.unrest > 12 ? '平稳' : '安宁';
      html += `<div class="intel-card partial">
        <div class="intel-kicker">SHADOW REPORT · 渗透情报</div>
        <div class="intel-title">概略情报</div>
        <div class="intel-desc">密探已渗入${owner ? owner.short : '该国'}，但尚不足以掌握全部细节。谍网达到 60 后将获得精确数字、内政明细与军团动向。</div>
        ${owner ? `<div class="intel-progress">
          <div class="ip-row"><span>对${owner.short}的谍网</span><b>${Math.round(netPower)} / 100</b></div>
          <div class="bar intel-net-bar"><i style="width:${clamp(netPower, 0, 100)}%"></i><span class="nb-mark m25"></span><span class="nb-mark m60"></span></div>
          <div class="ip-hint">${netPower < 60 ? '概略可见 · 提升至 60 解锁完整情报' : '情报覆盖生效中'}</div>
        </div>` : ''}
      </div>
      <div class="detail-stats">
        <div class="stat"><span class="lbl">发展度</span><span class="val">约 ${devLo}–${devHi}</span></div>
        <div class="stat"><span class="lbl">城防</span><span class="val">${p.fort ? '有设防' : '无'}</span></div>
        <div class="stat"><span class="lbl">动乱</span><span class="val">${unrestLabel}</span></div>
      </div>
      <div class="prov-facts">
        <div><span>地形</span><b>${D.TERRAIN[p.terrain].name}</b></div>
        <div><span>归属</span><b>${owner ? owner.name : '无主之地'}</b></div>
        <div><span>控制者</span><b>${controller ? controller.name : '?'}</b></div>
        <div><span>宗教</span><b style="color:${rel.color}">${rel.icon} ${rel.short || rel.name}</b></div>
        <div><span>文化</span><b>${cul.name}</b></div>
      </div>
      ${p.controller !== p.owner ? `<div class="occupied-note">该省正被 ${controller ? controller.short : '?'} 占领</div>` : ''}
      <div class="prov-warn">谍网尚未深入：税收、产出、贸易品、自治度、建筑、叛乱与驻军详情不明。提升谍网或派军靠近可获取完整情报。</div>`;
      if (armies.length) {
        html += `<div class="section-title">此省军队</div>`;
        for (const a of armies) {
          const an = st.nations[a.owner];
          html += `<div class="army-card" data-act="select-army" data-army="${a.id}">
            <div class="ac-top"><span class="ac-name">${an ? an.short : '?'} · ${a.name}</span><span class="ac-men">${fmt1(a.men / 1000)}k</span></div>
          </div>`;
        }
      } else {
        html += `<div class="section-title">此省军队</div><div class="march-tip">驻军规模不明 · 谍网达到 60 后可掌握其军团动向。</div>`;
      }
    } else {
      const rel = D.RELIGIONS[p.religion] || D.RELIGIONS.light;
      const cul = D.CULTURES[p.culture] || D.CULTURES.ald;
      const good = D.TRADE_GOODS[p.tradeGood] || D.TRADE_GOODS.grain;
      const sameGroup = owner ? owner.group === cul.group : true;
      const supply = E.supplyLimit(st, p, me.id);
      html += `<div class="detail-stats">
        <div class="stat"><span class="lbl">发展度</span><span class="val">${p.dev}</span></div>
        <div class="stat"><span class="lbl">堡垒</span><span class="val">${p.fort}</span></div>
        <div class="stat"><span class="lbl">动乱</span><span class="val" style="color:${p.unrest > 40 ? '#df9a91' : p.unrest > 22 ? '#e0c08a' : '#a9c9b1'}">${Math.round(p.unrest)}</span></div>
      </div>
      ${owner ? `<div class="prov-yield">
        <span><i>税</i>税收 <b>+${fmt1(E.taxOf(st, p, owner.id))}</b></span>
        <span><i>产</i>生产 <b>+${fmt1(E.productionOf(st, p, owner.id))}</b></span>
        <span><i>补</i>补给 <b>${fmt(supply / 1000)}k</b></span>
      </div>` : ''}
      <div class="prov-facts">
        <div><span>所辖地块</span><b>${p.cells ? p.cells.length : 1} 格</b></div>
        <div><span>地形</span><b>${D.TERRAIN[p.terrain].name}</b></div>
        <div><span>宗教</span><b style="color:${rel.color}">${rel.icon} ${rel.short || rel.name}</b></div>
        <div><span>文化</span><b>${cul.name}${sameGroup ? '' : ' · 异文化'}</b></div>
        <div><span>贸易品</span><b>${good.icon} ${good.name} <em>×${(state.prices[p.tradeGood] || 1).toFixed(2)}</em></b></div>
      </div>
      ${owner && p.religion !== owner.religion ? '<div class="prov-warn">宗教分歧：税收 -12%，动乱持续累积</div>' : ''}
      ${!sameGroup ? '<div class="prov-warn">文化分歧：税收 -8%，转化成本更高</div>' : ''}
      <div class="prov-autonomy"><span>自治度</span><div class="bar"><i style="width:${clamp(p.autonomy, 0, 100)}%"></i></div><b>${Math.round(p.autonomy)}%</b></div>
      <div class="bar-row"><span>动乱</span><div class="bar unrest"><i style="width:${clamp(p.unrest, 0, 100)}%"></i></div><b>${Math.round(p.unrest)}</b></div>`;
      if (p.unrestBoost > 0.5) html += `<div class="prov-warn">密探煽动：动乱余波 +${Math.round(p.unrestBoost)}，约持续 ${Math.ceil(p.unrestBoost / 2.2)} 个月</div>`;
      if (p.controller !== p.owner) html += `<div class="occupied-note">该省正被 ${controller ? controller.short : '?'} 占领</div>`;
      if (p.rebel) {
        html += `<div class="section-title">叛乱军</div>
          <div class="rebel-card">
            <div class="rebel-top"><span>叛军聚集</span><b>${fmt1(p.rebel.men / 1000)}k</b></div>
            <div class="bar rebel"><i style="width:${clamp(p.rebel.men / Math.max(1, p.dev * 900), 0, 100)}%"></i></div>
            <div class="rebel-note">已持续 ${p.rebel.months} 个月。派遣军队进入此省即可镇压；放任不管会破坏发展度。</div>
          </div>`;
      }
      if (p.siege) {
        html += `<div class="section-title">围城</div>
          <div style="font-size:10.5px;color:var(--dim);margin-bottom:3px">围攻者：${st.nations[p.siege.by]?.short || '?'} · ${Math.round(p.siege.progress)}%</div>
          <div class="bar"><i style="width:${clamp(p.siege.progress, 0, 100)}%"></i></div>`;
      }
      if (p.battle) {
        html += `<div class="section-title">会战</div>
          <div style="font-size:11px;color:#df9a91">双方军队在此省交战。战斗逐月结算，直至一方溃退。</div>`;
      }
      if (p.queue) {
        const qn = { fort: '要塞', market: '集市', barracks: '兵营', church: '教堂', court: '法院', university: '大学', port: '港口' }[p.queue.type] || '建筑';
        html += `<div class="queue-note">正在建造${qn} · 还需 ${p.queue.left} 个月</div>`;
      }
      if (armies.length) {
        html += `<div class="section-title">此省军队</div>`;
        for (const a of armies) {
          const an = st.nations[a.owner];
          html += `<div class="army-card" data-act="select-army" data-army="${a.id}">
            <div class="ac-top"><span class="ac-name">${an ? an.short : '?'} · ${a.name}</span><span class="ac-men">${fmt1(a.men / 1000)}k</span></div>
          </div>`;
        }
      }
    }
    if (isMine) {
      html += `<div class="section-title">宗教与秩序</div>`;
      if (p.religion !== me.religion) {
        const ccost = E.convertCost(p);
        html += `<button class="btn block" data-act="convert" data-prov="${p.id}" ${me.treasury < ccost ? 'disabled' : ''}>推行国教 · ${ccost} 金币</button>
          <div style="font-size:9px;color:var(--dim2);margin-top:3px">转化后宗教动乱消失，但自治度 +4、短期动乱 +8。</div>`;
      } else {
        html += `<div style="font-size:10.5px;color:var(--green)">该省信奉国教，无宗教动乱。</div>`;
      }
      html += `<div class="section-title">建设</div>`;
      const coastal = E.provinceSeaZones(state, p.id).length > 0;
      const bd = (type) => {
        const built = p.buildings[type] || 0;
        const maxed = type === 'fort' ? p.fort >= 4 : built >= 1;
        const q = p.queue && p.queue.type === type;
        const cost = E.buildPrice(state, type);
        const poor = me.treasury < cost;
        const names = { market: '集市', barracks: '兵营', church: '教堂', court: '法院', university: '大学', fort: '要塞', port: '港口（船坞）' };
        const descs = { market: '税收 +22% · 生产 +4%', barracks: '人力 +40%', church: '动乱 -3 · 传教费用 -20%', court: '税收 +8% · 自治度每月下降', university: '科技点 +0.35/月', fort: '防御与围城抵抗', port: '解锁造船与舰船维修 · 海军容量 +3 · 贸易竞争力 +12% · 月维护 0.22' };
        const extra = type === 'port' ? ' port' : '';
        return `<div class="building-row${extra}" title="${descs[type]} · 造价 ${cost} 金币${type === 'port' ? ' · 仅沿海省份可建，工期 10 个月' : ''}">
          <span class="b-name">${names[type]}${type === 'fort' && p.fort ? ` Lv.${p.fort}` : ''}</span>
          ${q ? `<span class="b-lv">建造中 ${p.queue.left}月</span>` : maxed ? `<span class="b-lv">${type === 'fort' ? '满级' : '已建成'}</span>` : `<button class="btn small" data-act="build" data-prov="${p.id}" data-type="${type}" ${poor ? 'disabled' : ''}>${poor ? '金币不足' : cost + ' 金币'}</button>`}
        </div>`;
      };
      html += bd('market') + bd('barracks') + bd('church') + bd('court') + bd('university') + bd('fort') + (coastal ? bd('port') : '');
      const rcost = E.roadCost(p), rmax = (p.road || 0) >= 3, rpoor = me.treasury < rcost, rl = p.road || 0;
      html += `<div class="building-row road-row ${rl ? '' : 'no-road'}" title="道路：普通军队只能沿已通道路的省份行军与进攻；未通路省份仅全猎兵可穿越。每级：税收 +5% · 生产 +4% · 行军 +5%。"><span class="b-name">道路 Lv.${rl} <em class="road-state ${rl ? 'on' : 'off'}">${rl ? '已通路' : '未通路'}</em></span>${rmax ? '<span class="b-lv">已至 Lv.3</span>' : `<button class="btn small" data-act="road" data-prov="${p.id}" ${rpoor ? 'disabled' : ''} title="修路：普通军队只能沿道路行军与进攻。造价 ${rcost} 金币">${rpoor ? '金币不足' : rcost + ' 金币'}</button>`}</div>
        <div class="road-note ${rl ? '' : 'off'}">${rl ? '普通军队可沿道路进出本省 · 当前行军速度 +' + (rl * 5) + '%' : '未通道路：普通军队无法进入本省，只有全猎兵可穿越；修路后开放'}</div>`;
      const DEV_STEP = E.DEV_STEP || 5, DEV_CAP = E.DEV_CAP || 220;
      const dcost = E.devCost(p, E.modsOf(state, me).devCost || 0), maxed = p.dev >= DEV_CAP, dpoor = me.treasury < dcost;
      const focus = p.focus || { tax: 0, prod: 0, mp: 0 };
      html += `<div style="font-size:9px;color:var(--dim2);margin:6px 0 2px">发展倾向：税收 ${focus.tax || 0} · 生产 ${focus.prod || 0} · 人力 ${focus.mp || 0}。<b>Shift+点击</b>可连续开发至多 5 次。</div>
        <div class="btn-row dev-focus-row">
          <button class="btn small" data-act="develop" data-focus="tax" data-prov="${p.id}" ${maxed || dpoor ? 'disabled' : ''} title="开发此省：消耗 ${dcost} 金币，发展度 +${DEV_STEP}，并提升对应产出。">税收 +${DEV_STEP} · ${dcost}</button>
          <button class="btn small" data-act="develop" data-focus="prod" data-prov="${p.id}" ${maxed || dpoor ? 'disabled' : ''} title="开发此省：消耗 ${dcost} 金币，发展度 +${DEV_STEP}，并提升对应产出。">生产 +${DEV_STEP} · ${dcost}</button>
          <button class="btn small" data-act="develop" data-focus="mp" data-prov="${p.id}" ${maxed || dpoor ? 'disabled' : ''} title="开发此省：消耗 ${dcost} 金币，发展度 +${DEV_STEP}，并提升对应产出。">人力 +${DEV_STEP} · ${dcost}</button>
        </div>
        <div style="font-size:9px;color:var(--dim2);margin-top:3px">每次开发 +${DEV_STEP} 发展度 · 单省上限 ${DEV_CAP}</div>`;
      html += `<div class="section-title">征募</div><div class="btn-row">`;
      const types = [['inf', '步兵', 12], ['cav', '骑兵', 16], ['art', '炮兵', 22]];
      const atLimit = E.regimentsOf(state, me.id) >= E.forceLimit(state, me.id);
      const spCnt = E.specialCount(state, me.id), spCap = E.specialCap(state, me.id);
      for (const [t, name, cost] of types) {
        const locked = t === 'art' && me.tech.mil < 4;
        const rcost = E.armyCost(t);
        const poor = me.treasury < rcost || me.manpower < 1000;
        const why = locked ? '需要军事科技 4 级' : atLimit ? '已到达部队上限' : poor ? '国库或人力不足' : '征募 1 团普通军团，消耗 1000 人力';
        html += `<span class="recruit-pair"><button class="btn small" data-act="recruit" data-prov="${p.id}" data-type="${t}" ${locked || poor || atLimit ? 'disabled' : ''} title="${why}">${name} ${rcost}</button><button class="btn small recruit-many" data-act="recruit-many" data-prov="${p.id}" data-type="${t}" data-count="5" ${locked || poor || atLimit ? 'disabled' : ''} title="一次征募至多 5 团，资源不足时自动停止">×5</button></span>`;
      }
      html += `</div>`;
      if (me.tech.mil < 4) html += `<div style="font-size:9px;color:var(--dim2);margin-top:4px">炮兵需要军事科技 4 级</div>`;
      // V30：山地猎兵独立征募（不混入普通军团）
      const scost = E.armyCost('spec');
      const sLocked = me.tech.mil < 3, sFull = spCnt >= spCap, sPoor = me.treasury < scost || me.manpower < 1000;
      const sWhy = sLocked ? '需要军事科技 3 级' : sFull ? `猎兵已达人口上限（${spCap} 团）` : atLimit ? '已到达部队上限' : sPoor ? '国库或人力不足' : `独立组建 1 团山地猎兵（不与普通军团混编）；当前 ${spCnt}/${spCap} 团`;
      html += `<div class="jaeger-recruit">
        <div class="jr-head"><span>⛰ 独立山地猎兵团</span><em>独立成军 · 不与普通军团混编</em></div>
        <div class="jr-info">当前 <b>${spCnt} / ${spCap}</b> 团 · 每 5,000 人口 1 团 · 全猎兵无视地形与未通路省份，普通军团只能沿道路行军与进攻。</div>
        <div class="btn-row">
          <button class="btn small spec-btn" data-act="recruit" data-prov="${p.id}" data-type="spec" ${sLocked || sPoor || atLimit || sFull ? 'disabled' : ''} title="${sWhy}">⛰ 组建猎兵 ${scost}</button>
          <button class="btn small" data-act="recruit-many" data-prov="${p.id}" data-type="spec" data-count="5" ${sLocked || sPoor || atLimit || sFull ? 'disabled' : ''} title="一次独立组建至多 5 团猎兵，资源不足时自动停止">×5</button>
        </div>
      </div>`;
      // V19：沿海省份船坞
      const pz = E.provinceSeaZones(state, p.id);
      if (pz.length) {
        const zones = E.seaZones(state);
        const zNames = pz.map(zid => (zones.find(z => z.id === zid) || {}).name || zid).join('、');
        const ships = E.totalShips(state, me.id), ncap = E.navalCap(state, me.id);
        const hasPort = !!(p.buildings && p.buildings.port);
        html += `<div class="section-title">海港 · ${p.name} ${hasPort ? '<span class="sec-count">⚓ 港口已建成</span>' : '<span class="sec-count">尚无港口</span>'}</div>
          <div class="prov-facts"><div><span>濒临海域</span><b>${zNames}</b></div><div><span>舰船规模</span><b>${ships} / ${ncap}</b></div></div>`;
        if (!hasPort) html += `<div class="queue-note port-need">此省临海但尚无<b>港口（船坞）</b>：在下方「建设」中建造港口后，方可在此造船；每座港口还提供海军容量 +3、贸易竞争力 +12%。</div>`;
        html += `<div class="ship-build-row">`;
        for (const t of E.SHIP_ORDER) {
          const sd = E.SHIP_TYPES[t], cost = E.shipCost(t, E.modsOf(state, me).navyCost || 0);
          const dis = !hasPort || me.tech.mil < sd.tech || me.treasury < cost || ships >= ncap;
          const why = !hasPort ? '尚无港口：需先在本省建造港口（船坞）' : me.tech.mil < sd.tech ? `需要军事科技 ${sd.tech} 级` : ships >= ncap ? '舰船已达上限' : me.treasury < cost ? '国库不足' : `在此港口建造 ${sd.name}（${cost} 金币）`;
          html += `<button class="btn small ship-btn" data-act="build-ship" data-type="${t}" data-prov="${p.id}" ${dis ? 'disabled' : ''} title="${why}"><span class="sb-ico">${sd.glyph}</span><span class="sb-name">${sd.name}</span><em>${cost} 金</em></button>`;
        }
        html += `</div><div style="font-size:9px;color:var(--dim2);line-height:1.5;margin-top:4px">${hasPort ? `在此港口建造的舰船将进入 ${zNames.split('、')[0]} 海域并并入当地舰队。` : '建港后此省即成为可用船坞，舰船进入 ' + zNames.split('、')[0] + ' 海域。'}</div>`;
        const localFleets = (state.navies || []).filter(f => !f.dead && pz.includes(f.loc) && E.navyVisibleTo(state, state.playerId, f));
        if (localFleets.length) {
          html += `<div class="navy-zone-btns" style="margin-top:5px">` + localFleets.slice(0, 4).map(f => {
            const fn = state.nations[f.owner] || { short: '?' };
            const c = E.fleetIntelContact(state, state.playerId, f);
            if (!c) return '';
            const nm = c.level >= 2 ? c.name : '不明舰队（' + (c.shipsBand || '?') + '）';
            return `<button class="btn small" data-act="select-navy" data-navy="${f.id}">⚓ ${fn.short} · ${nm}</button>`;
          }).join('') + `</div>`;
        }
      }
    } else if (owner) {
      html += `<div class="section-title">外交与宣称</div>`;
      const relv = E.getRel(st, me.id, owner.id);
      html += `<div style="font-size:11px;color:var(--dim);margin-bottom:6px">关系：<b style="color:${relv >= 0 ? 'var(--green)' : 'var(--red)'}">${relv > 0 ? '+' : ''}${Math.round(relv)}</b> · 对方宗教 ${(D.RELIGIONS[owner.religion] || {}).name || ''}</div>`;
      if (claimed) html += `<div class="chip gold">已拥有该省宣称</div>`;
      if (!intel) {
        html += `<div class="intel-note">需先掌握该省情报，才能采取宣称等外交行动。前往密探院建立对${owner.short}的谍网，或派军靠近边境。</div>
          <button class="btn block" data-act="open-intel" data-nation="${owner.id}">密探院 · 对${owner.short}布网</button>`;
      } else if (!fullIntel) {
        if (!claimed) {
          if (netPower >= 35) {
            html += `<button class="btn block" data-act="intel-quick-claim" data-prov="${p.id}" data-nation="${owner.id}">密谋宣称 · 谍网行动（消耗 30 谍网 · 60 金币）</button>
              <div style="font-size:9px;color:var(--dim2);margin-top:4px">成功率 ${Math.round(E.intelOpChance(st, me.id, 'fabricate_claim', owner.id) * 100)}% · 4 个月后获得宣称，期间不可对${owner.short}执行其他行动。</div>`;
          } else {
            html += `<div class="intel-note">谍网达到 35 后，方可在此伪造宣称。当前 ${Math.round(netPower)} / 100。</div>`;
          }
        }
      } else {
        const ccost = E.gold(50 + p.dev * 4);
        html += `<button class="btn block" data-act="claim-prov" data-prov="${p.id}" ${claimed || me.treasury < ccost ? 'disabled' : ''}>${claimed ? '已宣称' : '制造宣称 · ' + ccost + ' 金币'}</button>`;
      }
      if (war) {
        const opt = E.peaceOptions(st, war.id, me.id);
        const score = opt ? opt.score : 0;
        html += `<div style="font-size:11px;color:var(--dim);margin:7px 0 6px">战争分：<b style="color:var(--gold2)">${score > 0 ? '+' : ''}${Math.round(score)}</b></div>
          <button class="btn block primary" data-act="diplo-peace" data-war="${war.id}">谈判和平</button>`;
      } else {
        const truce = E.truceActive(st, me.id, owner.id);
        html += `<button class="btn block danger" style="margin-top:6px" data-act="diplo-war" data-nation="${owner.id}" data-claim="${claimed ? p.id : ''}" ${truce ? 'disabled' : ''}>${truce ? '停战期内' : claimed ? '以宣称向 ' + owner.short + ' 宣战' : '向 ' + owner.short + ' 宣战'}</button>`;
        if (!claimed) html += `<div style="font-size:9px;color:#df9a91;margin-top:4px">无宣称宣战会带来更高恶名与威望损失。</div>`;
      }
    }
    return html;
  }

  /* ---------------- 交互 ---------------- */
  function bindEvents() {
    new ResizeObserver(() => { resize(); }).observe($('#mapArea'));
    window.addEventListener('resize', () => { resize(); dirty = true; if (state) { renderRight(); if (autoFit) fitView(); } scheduleNationPreview(); });

    canvas.addEventListener('pointerdown', e => {
      if (e.button === 2) { e.preventDefault(); handleRightClick(); return; }
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinch = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), scale: view.scale };
        drag = null;
      } else {
        const r = canvas.getBoundingClientRect();
        drag = { x: e.clientX, y: e.clientY, sx: e.clientX - r.left, sy: e.clientY - r.top, panX: view.panX, panY: view.panY, moved: false };
      }
      canvas.classList.add('dragging');
    });
    canvas.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const ns = clamp(pinch.scale * (d / pinch.d), 0.45, 2.8);
        const cxp = (pts[0].x + pts[1].x) / 2 - r.left;
        const cyp = (pts[0].y + pts[1].y) / 2 - r.top;
        zoomAt(cxp, cyp, ns / view.scale);
        return;
      }
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
        if (drag.moved) {
          autoFit = false;
          view.panX = drag.panX + dx;
          view.panY = drag.panY + dy;
          clampView();
          markViewMove();
          dirty = true;
          hideTip();
        }
        return;
      }
      if (mode === 'game') updateHover(sx, sy);
    });
    function endPointer(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      canvas.classList.remove('dragging');
      if (drag) {
        const wasDrag = drag.moved;
        const { sx, sy } = drag;
        drag = null;
        if (!wasDrag) handleClick(sx, sy, e);
      }
    }
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); pinch = null; drag = null; canvas.classList.remove('dragging'); });
    canvas.addEventListener('pointerleave', () => { if (!drag) { hideTip(); if (hoverProv !== null || hoverCell !== null) { hoverProv = null; hoverCell = null; dirty = true; } } });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      markViewMove();
      zoomAt(sx, sy, Math.pow(1.0016, -e.deltaY));
      updateHover(sx, sy);
    }, { passive: false });

    $('#zoomIn').addEventListener('click', () => { markViewMove(); zoomAt(W / 2, H / 2, 1.22); });
    $('#zoomOut').addEventListener('click', () => { markViewMove(); zoomAt(W / 2, H / 2, 1 / 1.22); });
    $('#zoomHome').addEventListener('click', () => fitView());
    $('#miniToggle')?.addEventListener('click', e => {
      e.stopPropagation();
      miniVisible = !miniVisible;
      dirty = true;
    });
    $('#miniMap')?.addEventListener('click', e => {
      e.stopPropagation();
      const cv = $('#miniMap'), r = cv.getBoundingClientRect();
      const mw = cv.width / 2, mh = cv.height / 2;
      const pad = 4, iw = mw - pad * 2, ih = mh - pad * 2;
      const mx = (e.clientX - r.left) / r.width * mw;
      const my = (e.clientY - r.top) / r.height * mh;
      const wx = clamp((mx - pad) / iw, 0, 1) * WORLD_W;
      const wy = clamp((my - pad) / ih, 0, 1) * WORLD_H;
      autoFit = false;
      view.panX = W / 2 - wx * view.scale;
      view.panY = H / 2 - wy * view.scale;
      clampView();
      markViewMove();
      dirty = true;
    });

    $('#mapModes').addEventListener('click', e => {
      const b = e.target.closest('.mode-btn');
      if (!b) return;
      mapMode = b.dataset.mode;
      $$('#mapModes .mode-btn').forEach(x => x.classList.toggle('active', x === b));
      dirty = true;
    });

    $('#speedBox').addEventListener('click', e => {
      const b = e.target.closest('.spd');
      if (!b || !state) return;
      setSpeed(Number(b.dataset.speed));
    });

    $$('.tab').forEach(t => t.addEventListener('click', () => {
      clickSound();
      setActiveTab(t.dataset.tab);
      renderLeft();
      if (t.dataset.tab === 'focus') { openFocusBoard(); return; }
      if (isMobile()) openSheet('left');
    }));

    $$('#mobileNav button').forEach(b => b.addEventListener('click', () => {
      clickSound();
      setActiveTab(b.dataset.nav);
      renderLeft();
      if (b.dataset.nav === 'focus') { openFocusBoard(); return; }
      openSheet('left');
    }));
    $('#btnCloseSheet')?.addEventListener('click', closeSheets);
    $('#btnCloseRight')?.addEventListener('click', closeSheets);
    $('#mobileScrim')?.addEventListener('click', closeSheets);
    $('#outliner')?.addEventListener('click', e => {
      const tab = e.target.closest('[data-out]');
      if (tab) { outMode = tab.dataset.out; renderOutliner(); return; }
      const row = e.target.closest('.out-row');
      if (!row) return;
      if (row.dataset.kind === 'army') selectArmyById(row.dataset.id);
      else if (row.dataset.kind === 'navy') selectNavyById(row.dataset.id);
      else if (row.dataset.kind === 'rebel') selectProvinceById(Number(row.dataset.id));
      else if (row.dataset.kind === 'war') { setActiveTab('diplo'); renderLeft(); }
    });
    $('#outToggle')?.addEventListener('click', () => {
      outCollapsed = !outCollapsed;
      const p = $('#outliner');
      if (p) p.classList.toggle('collapsed', outCollapsed);
      const t = $('#outToggle');
      if (t) t.textContent = outCollapsed ? '▸' : '▾';
    });

    $('#speedCycle')?.addEventListener('click', e => {
      e.stopPropagation();
      if (!state) return;
      setSpeed(state.speed > 0 ? (state.speed % 3) + 1 : 1);
    });
    $('#legendToggle')?.addEventListener('click', () => {
      const el = $('#mapLegend'), btn = $('#legendToggle');
      if (el) { el.classList.toggle('show'); btn?.classList.toggle('active', el.classList.contains('show')); }
    });
    $('#btnSound').addEventListener('click', toggleSound);
    $('#btnMenu').addEventListener('click', openMenu);
    $('#btnMobileNation')?.addEventListener('click', () => {
      if ($('#leftPanel').classList.contains('open')) closeSheets(); else openSheet('left');
    });
    $('#btnMobileProv')?.addEventListener('click', () => {
      if ($('#rightPanel').classList.contains('open')) closeSheets();
      else if (selectedProv != null || selectedArmy) openSheet('right');
      else toast('先点击一个省份或军队', 'info');
    });

    $('#btnNew').addEventListener('click', () => { showNationSelect(); });
    $('#btnContinue').addEventListener('click', () => { loadLatest(); });
    $('#btnHelpStart').addEventListener('click', openHelp);
    $('#btnBackStart').addEventListener('click', () => {
      $('#nationScreen').classList.add('hidden');
      $('#startScreen').classList.remove('hidden');
      nationHighlight = null; dirty = true;
    });

    const markerBox = $('#nationMarkers');
    markerBox.addEventListener('click', e => {
      const m = e.target.closest('.nation-marker');
      if (m) pickNation(m.dataset.nation);
    });
    markerBox.addEventListener('mouseover', e => {
      const m = e.target.closest('.nation-marker');
      if (m) {
        setNationHighlight(m.dataset.nation);
        showNationTooltip(null);
      }
    });
    markerBox.addEventListener('mouseout', e => {
      const m = e.target.closest('.nation-marker');
      if (m && !m.contains(e.relatedTarget)) { setNationHighlight(pickedNation); showNationTooltip(null); }
    });
    const ncv = $('#nationMap');
    ncv.style.cursor = 'grab';
    ncv.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      _nationPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (_nationPointers.size === 2) {
        const pts = Array.from(_nationPointers.values());
        _nationPinch = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), scale: _nationView.scale, cx: (pts[0].x + pts[1].x) / 2, cy: (pts[0].y + pts[1].y) / 2, ox: _nationView.ox, oy: _nationView.oy };
        _nationDrag = null;
        return;
      }
      _nationDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: _nationView.ox, oy: _nationView.oy, moved: false };
      try { ncv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    ncv.addEventListener('pointermove', e => {
      const r = ncv.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (_nationPointers.has(e.pointerId)) _nationPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (_nationPinch && _nationPointers.size === 2) {
        const pts = Array.from(_nationPointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const v = _nationView;
        const maxScale = Math.max(v.fitScale * 5, 2.6);
        const ns = clamp(_nationPinch.scale * d / Math.max(10, _nationPinch.d), v.fitScale, maxScale);
        const lx = _nationPinch.cx - r.left, ly = _nationPinch.cy - r.top;
        const wx = (lx - _nationPinch.ox) / _nationPinch.scale, wy = (ly - _nationPinch.oy) / _nationPinch.scale;
        v.scale = ns; v.ox = lx - wx * ns; v.oy = ly - wy * ns;
        v.interacted = ns > v.fitScale * 1.02;
        if (!v.interacted) { v.ox = v.fitOx; v.oy = v.fitOy; }
        nationClampView();
        showNationTooltip(null);
        scheduleNationPreview();
        return;
      }
      if (_nationDrag && _nationDrag.id === e.pointerId) {
        const dx = e.clientX - _nationDrag.x, dy = e.clientY - _nationDrag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) _nationDrag.moved = true;
        if (_nationDrag.moved) {
          ncv.style.cursor = 'grabbing';
          _nationView.ox = _nationDrag.ox + dx;
          _nationView.oy = _nationDrag.oy + dy;
          _nationView.interacted = true;
          nationClampView();
          showNationTooltip(null);
          scheduleNationPreview();
          return;
        }
      }
      const owner = nationAtPoint(sx, sy);
      ncv.style.cursor = owner ? 'pointer' : 'grab';
      setNationHighlight(owner || pickedNation);
      if (owner) showNationTooltip(owner, e.clientX, e.clientY); else showNationTooltip(null);
    });
    const endNationDrag = e => {
      if (e) _nationPointers.delete(e.pointerId);
      if (_nationPinch) { if (_nationPointers.size < 2) _nationPinch = null; return; }
      const d = _nationDrag;
      if (!d || (e && d.id !== e.pointerId)) return;
      _nationDrag = null;
      ncv.style.cursor = 'grab';
      if (!e || d.moved) return;
      const r = ncv.getBoundingClientRect();
      const owner = nationAtPoint(e.clientX - r.left, e.clientY - r.top);
      if (owner) { ncv.style.cursor = 'pointer'; pickNation(owner); }
    };
    ncv.addEventListener('pointerup', endNationDrag);
    ncv.addEventListener('pointercancel', e => { _nationPointers.delete(e.pointerId); _nationPinch = null; _nationDrag = null; ncv.style.cursor = 'grab'; });
    ncv.addEventListener('pointerleave', () => { if (!_nationDrag) { setNationHighlight(pickedNation); showNationTooltip(null); } });
    ncv.addEventListener('wheel', e => {
      e.preventDefault();
      const r = ncv.getBoundingClientRect();
      const f = Math.pow(1.0018, -e.deltaY);
      nationZoomAt(e.clientX - r.left, e.clientY - r.top, f);
    }, { passive: false });
    const nzCenter = () => { const c = nationCenterWorld(); return c; };
    $('#nationZoomIn')?.addEventListener('click', () => { const c = nzCenter(); nationZoomAt(c.x, c.y, 1.4); });
    $('#nationZoomOut')?.addEventListener('click', () => { const c = nzCenter(); nationZoomAt(c.x, c.y, 1 / 1.4); });
    $('#nationZoomReset')?.addEventListener('click', resetNationView);
    const toggleLeft = () => {
      document.body.classList.toggle('left-collapsed');
      autoFit = true;
      setTimeout(() => { resize(); dirty = true; }, 280);
    };
    $('#leftCollapse').addEventListener('click', toggleLeft);
    $('#leftPeek').addEventListener('click', toggleLeft);
    $('#nationRandom').addEventListener('click', () => {
      const ids = D.NATIONS.map(n => n.id).filter(id => preview.nations[id]);
      pickNation(ids[Math.floor(Math.random() * ids.length)]);
    });
    $('#nationDetail').addEventListener('input', e => {
      if (e.target.id !== 'ndNationFilter') return;
      const q = e.target.value.trim().toLowerCase();
      let shown = 0;
      $('#nationDetail').querySelectorAll('.nd-nation-row').forEach(row => {
        const hit = !q || (row.dataset.search || '').includes(q);
        row.style.display = hit ? '' : 'none';
        if (hit) shown++;
      });
      const empty = $('#ndNationList .nd-nation-empty');
      if (empty) empty.style.display = shown ? 'none' : '';
    });
    $('#nationDetail').addEventListener('click', e => {
      const pick = e.target.closest('[data-pick-nation]');
      if (pick) { pickNation(pick.dataset.pickNation); return; }
      const b = e.target.closest('[data-act="start-nation"]');
      if (b) startGame(pickedNation);
    });

    document.addEventListener('click', globalAction);
    document.addEventListener('change', e => {
      const sel = e.target.closest && e.target.closest('select.gen-select');
      if (!sel || !state) return;
      const gid = sel.dataset.gen;
      const armyId = sel.value || null;
      const r = E.assignGeneral(state, gid, armyId, state.playerId);
      if (r.ok) {
        const found = E.leadersOf(state, state.playerId).find(x => x.general.id === gid);
        const gname = found ? found.general.name : '将领';
        if (r.swapped) toast('两军主将已对调', 'good');
        else if (r.unassigned) toast(gname + ' 已解除职务，转为待命', 'info');
        else if (!r.unchanged) toast(gname + (armyId ? ' 已任命' : ' 已转为待命'), 'good');
      } else toast(r.msg || '任命失败', 'bad');
      updateGeneralsModal();
    });
    document.addEventListener('change', e => {
      const sel = e.target.closest && e.target.closest('select.adm-select');
      if (!sel || !state) return;
      const admId = sel.dataset.adm, navyId = sel.value || null;
      const r = E.assignAdmiral(state, admId, navyId, state.playerId);
      if (r.ok) {
        const found = E.admiralsOf(state, state.playerId).find(x => x.admiral.id === admId);
        const an = found ? found.admiral.name : '提督';
        if (r.swapped) toast('两舰提督已对调', 'good');
        else if (r.unassigned) toast(an + ' 已解职，转入待命名册，可随时重新任命', 'info');
        else if (!r.unchanged) toast(an + (navyId ? ' 已任命' : ' 已转入待命名册'), 'good');
      } else toast(r.msg || '任命失败', 'bad');
      refreshAdmiralsModal();
    });

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (isModal) { const last = $('#modalRoot').lastElementChild; if (last && last.dataset.closable !== 'false') closeModal(); }
        else if (focusBoardOpen) closeFocusBoard();
        else if (landingMode || moveMode) { exitCommandMode(); }
        else if (selectedProv != null || selectedArmy || selectedNavy || selectedZone) { clearSelection(); }
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (isModal || !state) return;
        if (state.speed === 0) setSpeed(lastSpeed || 1); else { lastSpeed = state.speed; setSpeed(0); }
      }
      if (!isModal && state && ['1', '2', '3'].includes(e.key)) setSpeed(Number(e.key));
      if (!isModal && state && (e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey) {
        const btns = $$('#mapModes .mode-btn');
        if (!btns.length) return;
        const idx = Math.max(0, btns.findIndex(b => b.dataset.mode === mapMode));
        btns[(idx + 1) % btns.length].click();
      }
    });
  }

  function setSpeed(s) {
    if (!state) return;
    if (s > 0) lastSpeed = s;
    state.speed = s;
    renderTop();
  }

  function handleClick(sx, sy, ev) {
    if (mode !== 'game' || !state) return;
    if (landingMode) {
      const failLanding = (msg, cls) => {
        landingMode = false; moveMode = false; hoverCell = null;
        toast(msg, cls || 'info'); updateHint(); renderRight(); dirty = true;
      };
      const { c: lc, r: lr } = screenToHex(sx, sy);
      const lcell = cellAt(lc, lr);
      if (!lcell || !lcell.land || lcell.pid < 0) { failLanding('未选中沿海省份 · 已退出登陆模式', 'info'); return; }
      const a = selectedArmy ? state.armies.find(x => x.id === selectedArmy && !x.dead) : null;
      if (!a || a.owner !== state.playerId) { failLanding('已退出登陆模式', 'info'); return; }
      const res = E.startLanding(state, a.id, lcell.idx, state.playerId);
      if (res.ok) {
        toast(res.msg || `${a.name} 已受领登陆任务 → ${state.provinces[lcell.pid].name}`, 'good');
        landingMode = false; moveMode = false; hoverCell = null;
        refresh();
      } else {
        failLanding((res.msg || '无法在该省登陆') + ' · 已退出登陆模式', 'bad');
      }
      return;
    }
    // 军队标牌：同一格内的己方部队可连续点击轮换
    for (let i = armyRects.length - 1; i >= 0; i--) {
      const r = armyRects[i];
      if (sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h) {
        const own = (r.ids || []).filter(id => state.armies.some(x => x.id === id && !x.dead));
        if (own.length === 1 && selectedArmy === own[0]) {
          const ca = state.armies.find(x => x.id === own[0] && !x.dead);
          if (ca) { const wasCmd = moveMode || landingMode; selectProvinceById(ca.loc); if (wasCmd) toast('已退出指挥 · 查看所在省份', 'info'); return; }
        }
        if (own.length > 1 && own.includes(selectedArmy)) {
          const curIdx = own.indexOf(selectedArmy);
          if (curIdx === own.length - 1) {
            const ca = state.armies.find(x => x.id === selectedArmy && !x.dead);
            if (ca) { selectProvinceById(ca.loc); return; }
          }
          const next = own[(curIdx + 1) % own.length];
          selectArmyById(next);
          const na = state.armies.find(x => x.id === next);
          if (na) toast('切换指挥：' + na.name, 'info');
        } else {
          selectArmyById(own.length ? own[0] : r.id);
        }
        return;
      }
    }
    // 舰队标牌
    for (let i = navyRects.length - 1; i >= 0; i--) {
      const r = navyRects[i];
      if (sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h) {
        selectNavyById(r.id);
        return;
      }
    }
    const { c, r } = screenToHex(sx, sy);
    const cell = cellAt(c, r);
    if (!cell || !cell.land || cell.pid < 0) {
      if (c >= 0 && c < COLS && r >= 0 && r < ROWS) {
        const zi = E.seaZoneIndex(c, r), zdef = E.SEA_ZONE_DEFS[zi];
        const zname = zdef ? zdef.name : '海域';
        if (selectedNavy) {
          const f = (state.navies || []).find(x => x.id === selectedNavy && !x.dead);
          if (f && f.owner === state.playerId) {
            const res = E.moveNavy(state, f.id, zdef.id, state.playerId);
            if (res.ok) {
              toast(`${f.name} 起航 → ${zname} · 约 ${res.hops} 个月`, 'good');
              updateHint(); renderRight(); renderOutliner(); dirty = true;
            } else {
              toast(res.msg || '无法起航', 'info');
              if (f.loc !== zdef.id || f.order) selectZoneById(zdef.id);
            }
            return;
          }
        }
        selectZoneById(zdef.id);
        return;
      }
      clearSelection(); return;
    }
    const p = state.provinces[cell.pid];
    selectedNavy = null; selectedZone = null;
    if (selectedArmy && moveMode) {
      const a = state.armies.find(x => x.id === selectedArmy && !x.dead);
      if (a && a.owner === state.playerId) {
        if (a.landing) { exitCommandMode(true); toast(`${a.name} 正在执行登陆作战；如需改令，请先在右侧取消登陆`, 'info'); return; }
        if (a.embarked) { toast(`${a.name} 正在海上航渡，无法下达陆上行军令`, 'info'); return; }
        const aci = armyCellIdx(a);
        // 点击自己所在的精确格：切换到省份面板；点击同省其他格：照样逐格行军
        if (cell.idx === aci) {
          selectProvinceById(p.id);
          if (!a.order) toast(`${a.name} 正驻扎于 ${p.name} · ${cellCoordText(cell.idx)}，已切换至省份面板`, 'info');
          return;
        }
        const append = !!(ev && ev.shiftKey) && !!a.order;
        const res = E.orderArmy(state, a.id, null, { cell: cell.idx, append, actor: state.playerId });
        if (res.ok) {
          if (res.unchanged) {
            toast(`${a.name} 的路线已包含 ${p.name} · ${cellCoordText(cell.idx)}`, 'info');
          } else {
            const route = E.armyRoute(state, a);
            const hops = res.hops || (res.path ? res.path.length : 1);
            const months = route ? route.monthsLeft : (res.months || 1);
            const turns = route ? route.turnsLeft : (res.turns || 1);
            toast(`${a.name} ${res.appended ? '追加途经点' : '开拔'} → ${p.name}·${cellCoordText(cell.idx)} · 逐格途经 ${hops} 格 · 约 ${fmtMonths(months)}（${turns} 回合）`, res.appended ? 'info' : 'good');
          }
          // V27：普通行军令下达后即退出指挥模式，不再一直霸占鼠标；Shift+点击追加时保持指挥；右侧可随时重新「规划行军/改道」
          selectedProv = null;
          selectedArmy = a.id;
          moveMode = !!res.appended;
          landingMode = false;
          E.tutorialMark(state, 'select');
          updateHint(); renderLeft(); renderRight(); renderOutliner(); dirty = true;
          if (isMobile()) openSheet('right');
        } else {
          // V28：点到不可达 / 未通道路地块时立刻退出指挥模式，不再让鼠标一直被困在指挥状态
          let msg = res.msg || '无法进军';
          if (a.order) {
            E.cancelArmyOrder(state, a.id, state.playerId);
            msg = `${msg} · 已取消 ${a.name} 的原行军令，部队原地驻扎`;
          }
          moveMode = false; landingMode = false;
          hoverCell = null; hoverProv = null;
          toast(msg + ' · 已退出指挥模式', 'bad');
          updateHint(); renderLeft(); renderRight(); renderOutliner(); dirty = true;
        }
        return;
      }
    }
    selectedProv = p.id;
    selectedArmy = null;
    moveMode = false;
    E.tutorialMark(state, 'select');
    updateHint();
    renderLeft();
    renderRight();
    dirty = true;
    if (isMobile()) openSheet('right');
  }

  function selectProvinceById(id) {
    if (!state || !state.provinces[id]) return;
    hideTip();
    selectedProv = id;
    selectedArmy = null; selectedNavy = null; selectedZone = null;
    moveMode = false;
    updateHint();
    renderRight();
    dirty = true;
    if (isMobile()) openSheet('right');
  }

  function selectArmyById(id) {
    const a = state.armies.find(x => x.id === id && !x.dead);
    if (!a) return;
    if (a.owner !== state.playerId && !E.armyVisibleTo(state, state.playerId, a)) {
      toast('该军不在我方情报视野之内', 'bad');
      return;
    }
    hideTip();
    if (selectedArmy === id && (moveMode || landingMode) && a.owner === state.playerId) { exitCommandMode(); return; }
    selectedArmy = id;
    selectedProv = null; selectedNavy = null; selectedZone = null;
    landingMode = false;
    // 选中己方军团即进入指挥状态：地图任意省份都可直接下达行军令；再次点击军团/按 Esc/右键可退出
    moveMode = a.owner === state.playerId;
    updateHint();
    renderRight();
    renderOutliner();
    dirty = true;
    if (isMobile()) openSheet('right');
  }
  function selectNavyById(id) {
    if (!state) return;
    const f = (state.navies || []).find(x => x.id === id && !x.dead);
    if (!f) return;
    if (f.owner !== state.playerId && !E.navyVisibleTo(state, state.playerId, f)) {
      toast('该舰队不在我方情报视野之内', 'bad');
      return;
    }
    hideTip();
    selectedNavy = id; selectedZone = null;
    selectedArmy = null; selectedProv = null; moveMode = false;
    updateHint();
    renderRight();
    renderOutliner();
    dirty = true;
    if (isMobile()) openSheet('right');
  }
  function selectZoneById(zoneId) {
    if (!state || !E.SEA_ZONE_DEFS.some(z => z.id === zoneId)) return;
    hideTip();
    selectedZone = zoneId;
    selectedNavy = null; selectedArmy = null; selectedProv = null; moveMode = false;
    updateHint();
    renderRight();
    dirty = true;
    if (isMobile()) openSheet('right');
  }
  function clearSelection() {
    hideTip();
    selectedArmy = null; selectedProv = null; selectedNavy = null; selectedZone = null; moveMode = false; landingMode = false;
    updateHint();
    renderRight();
    renderOutliner();
    dirty = true;
  }
  // V27：统一退出“地图指挥模式”（行军/登陆），保留当前选中对象，不再霸占鼠标
  function exitCommandMode(silent) {
    const had = moveMode || landingMode;
    moveMode = false; landingMode = false; hoverCell = null;
    if (!silent && state) {
      updateHint(); renderRight(); renderOutliner(); dirty = true;
      if (had) toast('已退出指挥模式 · 地图恢复查看与选省', 'info');
    }
    return had;
  }
  function releaseMapModes() {
    if (moveMode || landingMode) { moveMode = false; landingMode = false; hoverCell = null; hoverProv = null; }
  }
  function handleRightClick() {
    if (mode !== 'game' || !state) return;
    if (landingMode || moveMode) { exitCommandMode(); return; }
    if (selectedProv != null || selectedArmy || selectedNavy || selectedZone) { clearSelection(); toast('已取消选择', 'info'); }
  }

  let _tipGeom = { t: 0, area: null, maxRight: 0, maxBottom: 0 };
  function showHoverTip(html, sx, sy, tall) {
    const tip = $('#hoverTip');
    let htmlChanged = false;
    if (tip._html !== html) { tip.innerHTML = html; tip._html = html; tip._mh = 0; htmlChanged = true; }
    if (tip.classList.contains('hidden')) tip.classList.remove('hidden');
    const now = performance.now();
    if (htmlChanged || now - _tipGeom.t > 600) {
      const area = $('#mapArea').getBoundingClientRect();
      let maxRight = area.width - 10;
      const rp = $('#rightPanel');
      if (rp && !rp.classList.contains('hidden')) {
        const rr = rp.getBoundingClientRect();
        if (rr.width > 0 && rr.left > area.left + 200) maxRight = Math.min(maxRight, rr.left - area.left - 10);
      }
      _tipGeom = { t: now, area, maxRight, maxBottom: area.height - 70 };
    }
    if (!tip._mh || tip._mhTall !== tall) { tip._mw = tip.offsetWidth || 250; tip._mh = tip.offsetHeight || (tall ? 190 : 150); tip._mhTall = tall; }
    const tw = tip._mw || 250, th = tip._mh || (tall ? 190 : 150);
    const area = _tipGeom.area, maxRight = _tipGeom.maxRight, maxBottom = _tipGeom.maxBottom;
    let x = sx + 16, y = sy + 14;
    if (x + tw > maxRight) x = sx - tw - 16;
    if (y + th > maxBottom) y = sy - th - 14;
    x = Math.min(Math.max(6, x), Math.max(6, maxRight - tw));
    y = Math.min(Math.max(6, y), Math.max(6, area.height - th - 8));
    // 变换代替 left/top：只触发合成层位移，避免每帧布局与重绘大面积投影
    if (tip._lx !== x || tip._ly !== y) {
      tip._lx = x; tip._ly = y;
      tip.style.transform = `translate3d(${x}px,${y}px,0)`;
    }
  }

  function zoneHops(st, from, to) {
    if (from === to) return 0;
    const zs = E.seaZones(st), by = {};
    for (const z of zs) by[z.id] = z;
    const seen = { [from]: 0 }, q = [from];
    for (let h = 0; h < q.length; h++) {
      const cur = q[h], z = by[cur];
      if (!z) continue;
      for (const nb of z.adjacent) {
        if (nb in seen) continue;
        seen[nb] = seen[cur] + 1;
        if (nb === to) return seen[nb];
        q.push(nb);
      }
    }
    return -1;
  }
  let _marchPlanCache = { key: '', plan: null };
  function cachedMarchPlan(st, owner, from, to, general, specOnly) {
    const gk = general ? ((general.name || '') + ',' + (general.level || 1) + ',' + (general.bonus || 0) + ',' + JSON.stringify(general.stats || {})) : '';
    const key = [st.turn, st._ownRev || 0, st._ctrlRev || 0, owner, from, to, gk, specOnly ? 'S' : 'N'].join('|');
    if (_marchPlanCache.key === key) return _marchPlanCache.plan;
    const plan = E.marchPlanCell(st, owner, from, to, general, undefined, !!specOnly);
    _marchPlanCache = { key, plan };
    return plan;
  }
  function clearHoverCell() {
    if (hoverProv !== null || hoverCell !== null) { hoverProv = null; hoverCell = null; dirty = true; }
  }
  function updateHover(sx, sy) {
    if (mode !== 'game' || !state) return;
    // 舰队标牌优先：按海军情报接触等级分级显示
    const nh = navyRects.slice().reverse().find(a => sx >= a.x && sx <= a.x + a.w && sy >= a.y && sy <= a.y + a.h);
    if (nh) {
      clearHoverCell();
      const f = (state.navies || []).find(x => x.id === nh.id && !x.dead);
      if (f) {
        const c = E.fleetIntelContact(state, state.playerId, f);
        if (!c) return;
        const n = state.nations[f.owner] || {};
        const z = E.SEA_ZONE_DEFS.find(x => x.id === f.loc) || {};
        const lv = c.level, meta = E.NAVAL_INTEL_LEVELS[lv] || { name: '未知' };
        const zn = id => (E.SEA_ZONE_DEFS.find(x => x.id === id) || {}).name || '?';
        let html = `<div class="ht-name">⚓ ${lv >= 2 ? c.name : '不明舰队'} <em class="intel-lv-badge lv-${lv}">${lv}级·${meta.name}</em></div>
          <div class="ht-owner">${n.name || '?'} · ${z.name || '海域'}</div>`;
        if (lv === 1) {
          html += `<div class="ht-row"><span>规模（估算）</span><b>${c.shipsBand || '约'}</b></div>
            <div class="ht-row"><span>编成 / 提督 / 航线</span><b style="color:#a9a08e">未查明</b></div>
            <div class="ht-intel">${c.note || '瞭望报告'} · 密探院海军行动可提升情报</div>`;
        } else if (lv === 2) {
          const comp = c.comp || {};
          html += `<div class="ht-row"><span>舰船 / 战力（估算）</span><b>${c.ships} 艘 · ${c.strengthBand || '约'}</b></div>
            <div class="ht-row"><span>编成</span><b>${E.SHIP_ORDER.filter(t => (comp[t] || 0) > 0).map(t => E.SHIP_TYPES[t].short + (comp[t] || 0)).join(' ') || '—'}</b></div>
            <div class="ht-row"><span>提督</span><b>${c.admiral ? '★ ' + c.admiral.name : '无'}</b></div>
            <div class="ht-row"><span>动向</span><b>${c.sailing ? '驶向 ' + zn(c.sailingTo) : '驻泊'}${c.carryingArmy ? ' · 疑似运兵' : ''}</b></div>
            <div class="ht-intel">士气、任务与精确航线需 3 级「透视」情报</div>`;
        } else {
          const comp = c.comp || {};
          html += `<div class="ht-row"><span>舰船 / 战力</span><b>${c.ships != null ? c.ships : '?'} 艘 · ${c.strength != null ? c.strength : Math.round(E.fleetStrength(state, f))}</b></div>
            <div class="ht-row"><span>桨帆 / 柯克 / 卡拉克</span><b>${comp.galley || 0} / ${comp.cog || 0} / ${comp.carrack || 0}</b></div>
            <div class="ht-row"><span>士气</span><b>${c.morale != null ? c.morale : 70}</b></div>
            <div class="ht-row"><span>提督</span><b>${c.admiral ? '★ ' + c.admiral.name : '无'}</b></div>`;
          if (c.order) html += `<div class="ht-row"><span>航行目标</span><b style="color:#b6dbe4">${zn(c.order.to)} · 余 ${c.order.hopsLeft} 月</b></div>`;
          if (c.landingArmy) { const la = state.armies.find(x => x.id === c.landingArmy); html += `<div class="ht-row"><span>运载陆军</span><b>${la ? la.name + ' · ' + fmt1(la.men / 1000) + 'k' : '登陆部队'}</b></div>`; }
        }
        showHoverTip(html, sx, sy, true);
        return;
      }
    }
    // 军团标牌：悬停时显示部队构成与士气
    const ah = armyRects.slice().reverse().find(a => sx >= a.x && sx <= a.x + a.w && sy >= a.y && sy <= a.y + a.h);
    if (ah) {
      clearHoverCell();
      const a = state.armies.find(x => x.id === ah.id && !x.dead);
      if (a) {
        const n = state.nations[a.owner] || {};
        const p = state.provinces[a.loc];
        const aci = armyCellIdx(a);
        const g = a.general ? E.normalizeGeneral(a.general, state) : null;
        let html = `<div class="ht-name">${a.name}</div>
          <div class="ht-owner">${n.name || '?'} · ${p ? p.name : '行军中'}${aci >= 0 ? ' · ' + cellCoordText(aci) : ''}</div>
          <div class="ht-row"><span>兵力 / 团数</span><b>${fmt(a.men)} · ${E.armyRegs(a)} 团</b></div>
          <div class="ht-row"><span>步 / 骑 / 炮 / 猎</span><b>${a.reg.inf} / ${a.reg.cav} / ${a.reg.art} / ${a.reg.spec || 0}${E.armySpecOnly(a) ? ' · ⛰独立猎兵团' : ''}</b></div>
          <div class="ht-row"><span>士气</span><b>${Math.round(a.morale)}</b></div>`;
        if (g) html += `<div class="ht-row"><span>将领</span><b>★${g.bonus} ${g.name} · Lv.${g.level || 1} · 攻${g.stats.atk} 防${g.stats.def} 机${g.stats.man} 城${g.stats.sie}</b></div>`;
        else html += `<div class="ht-row"><span>将领</span><b>无</b></div>`;
        const route = a.order ? E.armyRoute(state, a) : null;
        if (route) {
          const dest = state.provinces[route.destId];
          html += `<div class="ht-row"><span>行军目标</span><b style="color:#d8bd83">${dest ? dest.name : '?'} · ${cellCoordText(route.destCell)} · ${Math.round(route.progressPct * 100)}%</b></div>
            <div class="ht-row"><span>预计抵达</span><b>${E.dateStr(route.etaTurn)} · 余 ${route.hopsLeft} 格 / ${fmtMonths(route.monthsLeft)}</b></div>`;
        }
        if ((ah.ids || []).length > 1 && a.owner === state.playerId) html += `<div class="ht-row"><span>同格友军</span><b>${ah.ids.length} 支 · 点击轮换</b></div>`;
        showHoverTip(html, sx, sy, true);
        return;
      }
    }
    const { c, r } = screenToHex(sx, sy);
    const cell = cellAt(c, r);
    if (!cell || !cell.land || cell.pid < 0) {
      clearHoverCell();
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS || !cell) { hideTip(); return; }
      const zid = E.SEA_ZONE_DEFS[E.seaZoneIndex(c, r)].id;
      const zones = E.seaZones(state), z = zones.find(q => q.id === zid);
      if (!z) { hideTip(); return; }
      const sel = selectedNavy ? (state.navies || []).find(f => f.id === selectedNavy && !f.dead) : null;
      let routeHtml = '';
      if (sel && sel.owner === state.playerId) {
        if (sel.loc === z.id && !sel.order) routeHtml = `<div class="ht-route"><div class="ht-route-head"><span>${sel.name}</span><b>已驻泊于此</b></div><div class="ht-route-sub">点击相邻或其他海域即可起航</div></div>`;
        else {
          const hops = zoneHops(state, sel.loc, z.id);
          if (hops > 0) routeHtml = `<div class="ht-route"><div class="ht-route-head"><span>舰队起航 → ${z.name}</span><b>${hops} 段航程 · 约 ${hops} 个月</b></div><div class="ht-route-sub">点击下达航行令${sel.order ? ' · 改道' : ''}</div></div>`;
        }
      }
      const fl = (state.navies || []).filter(f => !f.dead && f.loc === z.id && E.navyVisibleTo(state, state.playerId, f));
      let html = routeHtml + `<div class="ht-name">${z.icon} ${z.name}</div>
        <div class="ht-owner">海域 · 相邻：${z.adjacent.map(a => (zones.find(q => q.id === a) || {}).name || a).join('、')}</div>
        <div class="ht-row"><span>沿海省份</span><b>${z.ports.length} 处</b></div>`;
      if (fl.length) {
        html += fl.slice(0, 5).map(f => {
          const c = E.fleetIntelContact(state, state.playerId, f);
          if (!c) return '';
          const ownTxt = f.owner === state.playerId ? '（我方）' : '';
          const nm = c.level >= 2 ? c.name : '不明舰队';
          const metaS = c.level >= 2 ? ('⚓ ' + (c.ships != null ? c.ships : '?')) : ('⚓ ' + (c.shipsBand || '?'));
          return `<div class="ht-row"><span>${state.nations[f.owner]?.short || '?'} · ${nm}${ownTxt} <em class="intel-lv-badge lv-${c.level}">${c.level}级</em></span><b>${metaS}</b></div>`;
        }).join('');
      } else html += `<div class="ht-intel">此海域暂无可见舰队</div>`;
      html += `<div class="ht-intel">本海域瞭望 ${E.zoneNavalIntel(state, state.playerId, z.id)}/3 · 点击海域查看封锁与舰队详情</div>`;
      showHoverTip(html, sx, sy, false);
      return;
    }
    if (hoverProv !== cell.pid || hoverCell !== cell.idx) { hoverProv = cell.pid; hoverCell = cell.idx; dirty = true; }
    const p = state.provinces[cell.pid];
    const owner = state.nations[p.owner];
    const lvl = intelLv(state, p);
    const intel = lvl >= 2;
    const fullIntel = lvl >= 3;
    const armies = state.armies.filter(a => a.loc === p.id && !a.dead && a.men > 0 && E.armyVisibleTo(state, state.playerId, a));
    let routeHtml = '';
    const sel = selectedArmy ? state.armies.find(x => x.id === selectedArmy && !x.dead) : null;
    if (landingMode && sel && sel.owner === state.playerId) {
      routeHtml = `<div class="ht-route war"><div class="ht-route-head"><span>⚓ 登陆作战 · ${sel.name}</span><b>选择沿海敌省</b></div><div class="ht-route-sub">点击此省发起跨海运兵；仅限交战国控制的沿海省份</div></div>`;
    } else if (sel && sel.owner === state.playerId && (sel.landing || sel.embarked)) {
      const lt = sel.landing ? (state.provinces[sel.landing.targetProv] || {}) : {};
      routeHtml = `<div class="ht-route war"><div class="ht-route-head"><span>⚓ ${sel.name} · 登陆作战</span><b>${sel.embarked ? '海上航渡中' : (E.LANDING_STAGE_NAMES[sel.landing.stage] || '准备')}</b></div><div class="ht-route-sub">目标 ${lt.name || '敌国海岸'} · 在右侧面板可查看进度或取消登陆</div></div>`;
    } else if (sel && sel.owner === state.playerId) {
      const sci = armyCellIdx(sel);
      if (!moveMode) {
        routeHtml = `<div class="ht-route"><div class="ht-route-head"><span>${sel.name} · 查看模式</span><b>未处于指挥状态</b></div><div class="ht-route-sub">点击此格只会查看省份，不会误发军令；在右侧点「${sel.order ? '改道 / 重新规划' : '规划行军'}」进入指挥</div></div>`;
      } else if (cell.idx === sci) {
        routeHtml = `<div class="ht-route"><div class="ht-route-head"><span>${sel.name}</span><b>驻扎于此格</b></div><div class="ht-route-sub">点击本省或他省的其他六角格可逐格移动 · Shift+点击追加途经点 · Esc / 右键退出指挥</div></div>`;
      } else {
        const plan = cachedMarchPlan(state, sel.owner, sci, cell.idx, sel.general, E.armySpecOnly(sel));
        if (plan.ok) {
          const hostile = E.atWar(state, sel.owner, p.owner) || (intel && E.atWar(state, sel.owner, p.controller));
          routeHtml = `<div class="ht-route ${hostile ? 'war' : ''}">
            <div class="ht-route-head"><span>${hostile ? '进军敌境' : '行军'} → ${p.name} · ${cellCoordText(cell.idx)}</span><b>${plan.hops} 格 · 约 ${fmtMonths(plan.months)}</b></div>
            <div class="ht-route-sub">预计 ${E.dateStr(plan.etaTurn)} 抵达 · ${E.armySpecOnly(sel) ? '⛰ 全猎兵无视地形与道路' : '沿道路行军（普通军）'} · 点击该格下达${sel.order ? ' · Shift+点击 追加途经点' : ''}</div>
          </div>`;
        } else {
          routeHtml = `<div class="ht-route bad"><div class="ht-route-head"><span>无法进军</span><b>${plan.same ? '部队已在此格' : plan.msg}</b></div></div>`;
        }
      }
    }
    let html = routeHtml + `<div class="ht-name">${p.name}</div>
      <div class="ht-owner">${owner ? owner.name : '无主'}${owner && owner.capital === p.id ? ' · 首都' : ''}</div>
      <div class="ht-row"><span>所在地块</span><b>${cellCoordText(cell.idx)} · ${D.TERRAIN[cell.terrain || p.terrain].name}</b></div>
      <div class="ht-row"><span>道路</span><b style="color:${p.road ? '#9ec9c0' : '#e4a58f'}">${p.road ? 'Lv.' + p.road + ' 已通路 · 普通军可入' : '未通路 · 仅全猎兵可入'}</b></div>
      <div class="ht-row"><span>所辖地块</span><b>${p.cells ? p.cells.length : 1} 格</b></div>`;
    if (fullIntel) {
      html += `<div class="ht-row"><span>发展度</span><b>${p.dev}</b></div>
      <div class="ht-row"><span>宗教 / 文化</span><b>${(D.RELIGIONS[p.religion] || {}).short || ''} · ${(D.CULTURES[p.culture] || {}).name || ''}</b></div>
      <div class="ht-row"><span>贸易品</span><b>${(D.TRADE_GOODS[p.tradeGood] || {}).icon || ''} ${(D.TRADE_GOODS[p.tradeGood] || {}).name || ''}</b></div>
      <div class="ht-row"><span>动乱 / 自治</span><b>${Math.round(p.unrest)} · ${Math.round(p.autonomy)}%</b></div>
      <div class="ht-row"><span>堡垒 / 建筑</span><b>${p.fort} · ${Object.values(p.buildings || {}).reduce((s, v) => s + v, 0)}</b></div>
      <div class="ht-row"><span>补给上限</span><b>${fmt(E.supplyLimit(state, p, p.owner) / 1000)}k</b></div>`;
      if (p.controller !== p.owner) html += `<div class="ht-row"><span>占领者</span><b style="color:#df9a91">${state.nations[p.controller]?.short || '?'}</b></div>`;
      if (p.siege) html += `<div class="ht-row"><span>围城</span><b style="color:#d8bd83">${Math.round(p.siege.progress)}%</b></div>`;
      if (p.battle) {
        const A = state.nations[p.battle.A.leader], B = state.nations[p.battle.B.leader];
        html += `<div class="ht-row"><span>会战</span><b style="color:#df9a91">${A ? A.short : '?'} vs ${B ? B.short : '?'} · 第 ${p.battle.round} 轮</b></div>`;
      }
    } else if (intel) {
      const rel = D.RELIGIONS[p.religion] || D.RELIGIONS.light;
      const cul = D.CULTURES[p.culture] || D.CULTURES.ald;
      const DEV_STEP = E.DEV_STEP || 5, DEV_CAP = E.DEV_CAP || 220;
      const devLo = Math.max(1, p.dev - DEV_STEP), devHi = Math.min(DEV_CAP, p.dev + DEV_STEP);
      const unrestLabel = p.unrest > 55 ? '动荡' : p.unrest > 30 ? '不安' : p.unrest > 12 ? '平稳' : '安宁';
      const net = owner ? Math.round(E.networkPower(state, state.playerId, owner.id)) : 0;
      html += `<div class="ht-row"><span>情报等级</span><b style="color:#d9c496">渗透 · 概略</b></div>
      <div class="ht-row"><span>发展度</span><b>约 ${devLo}–${devHi}</b></div>
      <div class="ht-row"><span>宗教 / 文化</span><b>${rel.short || rel.name} · ${cul.name}</b></div>
      <div class="ht-row"><span>动乱</span><b>${unrestLabel}</b></div>`;
      if (p.controller !== p.owner) html += `<div class="ht-row"><span>控制者</span><b style="color:#df9a91">${state.nations[p.controller]?.short || '?'}</b></div>`;
      html += `<div class="ht-intel"><b>谍网 ${net} / 100</b> 达到 60 后可获取精确数据与驻军动向</div>`;
    } else {
      html += `<div class="ht-intel"><b>情报未及</b> 仅知地形与归属 · 接壤 / 同盟 / 交战 / 派军靠近，或派密探布网（25 概略 / 60 完整）</div>`;
    }
    if (armies.length) html += `<div class="ht-row"><span>驻军</span><b>${armies.reduce((s, a) => s + a.men, 0) >= 1000 ? (armies.reduce((s, a) => s + a.men, 0) / 1000).toFixed(1) + 'k' : '少量'}</b></div>`;
    showHoverTip(html, sx, sy, false);
  }
  function hideTip() { $('#hoverTip').classList.add('hidden'); }

  function updateHint() {
    const h = $('#mapHint');
    if (landingMode && state) {
      const la = selectedArmy ? state.armies.find(x => x.id === selectedArmy && !x.dead) : null;
      h.innerHTML = `⚓ <b>登陆模式</b>：点击交战国<b>沿海省份</b>，${la ? la.name : '所选军团'} 将自行前往港口登船并抢滩登陆 · <i>Esc</i> 取消`;
      h.classList.remove('hidden');
      return;
    }
    const f = selectedNavy && state ? (state.navies || []).find(x => x.id === selectedNavy && !x.dead) : null;
    if (f && f.owner === state.playerId) {
      const r = f.order ? E.navalRoute(state, f) : null;
      const dest = r ? E.SEA_ZONE_DEFS.find(z => z.id === r.destId) : null;
      const cur = E.SEA_ZONE_DEFS.find(z => z.id === f.loc);
      const touch = isMobile();
      h.innerHTML = dest
        ? `舰队正驶向 <b>${dest.name}</b> · 余 ${r.turnsLeft} 个月 · 点击海域改道${touch ? '' : ' · <i>Esc</i> 取消'}`
        : (touch
          ? `点击任意<b>海域</b>起航 · 当前：${cur ? cur.name : ''}`
          : `点击任意<b>海域</b>起航 · 点击敌国海岸附近海域可执行封锁 · <i>Esc</i> 取消`);
      h.classList.remove('hidden');
      return;
    }
    const a = selectedArmy && state ? state.armies.find(x => x.id === selectedArmy && !x.dead) : null;
    if (a && a.owner === state.playerId) {
      const r = E.armyRoute(state, a);
      const dest = r ? state.provinces[r.destId] : null;
      const touch = isMobile();
      if (!moveMode) {
        // V27：查看模式 —— 不再拦截地图点击，提示如何重新进入指挥
        h.innerHTML = r
          ? `已向 <b>${dest ? dest.name : '?'}</b> 下达行军令 · 点击右侧<b>「改道 / 重新规划」</b>${touch ? '' : '或点击军团标牌'}再次指挥 · <i>Esc</i> 取消选择`
          : `已选中 <b>${a.name}</b>（查看模式）· 点击右侧<b>「规划行军」</b>${touch ? '' : '或点击军团标牌'}进入指挥 · <i>Esc</i> 取消选择`;
        h.classList.remove('hidden');
        return;
      }
      const roadNote = E.armySpecOnly(a) ? '⛰ 全猎兵：无视地形与道路，可穿越未通路省份' : '普通军：只能沿<b>已通道路</b>的省份行军与进攻（未通路请先修路）';
      h.innerHTML = dest
        ? (touch
          ? `正在向 <b>${dest.name}</b>（${r.hopsLeft} 格）行军 · 余 ${r.turnsLeft} 个月 · ${E.armySpecOnly(a) ? '⛰全猎兵无视地形道路' : '沿道路行军'} · 点击「完成」退出指挥`
          : `正在向 <b>${dest.name}</b> · ${cellCoordText(r.destCell)} 行军 · 余 ${r.hopsLeft} 格 / ${r.turnsLeft} 个月 · ${roadNote} · 点击其他地块改道 · <i>Esc / 右键</i> 退出指挥`)
        : (touch
          ? `点击地图上<b>地块</b>逐格进军 · ${E.armySpecOnly(a) ? '⛰全猎兵无视地形道路' : '沿道路行军'} · 点击「完成」退出指挥`
          : `点击地图上<b>地块</b>逐格进军 · ${roadNote} · <i>Shift+点击</i> 追加途经点 · <i>Esc / 右键</i> 退出指挥`);
      h.classList.remove('hidden');
    } else h.classList.add('hidden');
  }

  /* ---------------- 统一悬浮提示 ---------------- */
  let tipTimer = null, tipEl = null;
  function showTipFor(el) {
    let text = el.dataset.tip || el.getAttribute('title') || '';
    if (!text) return;
    if (!el.dataset.tip) { el.dataset.tip = text; el.removeAttribute('title'); }
    const tip = $('#tipBox');
    tip.textContent = text;
    tip.classList.remove('hidden');
    tipEl = el;
    const r = el.getBoundingClientRect();
    const tw = Math.min(290, tip.offsetWidth || 200);
    const th = tip.offsetHeight || 60;
    let x = r.left + r.width / 2 - tw / 2;
    let y = r.bottom + 8;
    if (y + th > window.innerHeight - 8) y = r.top - th - 8;
    x = Math.max(8, Math.min(x, window.innerWidth - tw - 8));
    y = Math.max(8, y);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideGlobalTip() {
    clearTimeout(tipTimer); tipTimer = null;
    const tip = $('#tipBox'); if (tip) tip.classList.add('hidden');
    tipEl = null;
  }
  document.addEventListener('pointerover', e => {
    const el = e.target.closest && e.target.closest('[data-tip],[title]');
    if (!el || el === tipEl) return;
    if (el.closest('#mapCanvas')) return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => showTipFor(el), 240);
  });
  document.addEventListener('pointerout', e => {
    const el = e.target.closest && e.target.closest('[data-tip],[title]');
    if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) hideGlobalTip();
  });
  document.addEventListener('pointerdown', hideGlobalTip, true);
  window.addEventListener('blur', hideGlobalTip);

  /* ---------------- 全局动作 ---------------- */
  function globalAction(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    clickSound();
    const d = el.dataset;
    if (d.act === 'close') { closeModal(); return; }
    if (d.act === 'confirm-no') { closeModal(); return; }
    if (d.act === 'confirm-yes') { const cb = window.__confirmCb; closeModal(); if (typeof cb === 'function') cb(); return; }
    if (!state) return;
    switch (d.act) {
      case 'hire-advisor': {
        const r = E.hireAdvisor(state, state.playerId, d.idx);
        toast(r.msg, r.ok ? 'good' : 'bad');
        if (r.ok) refresh(); else renderLeft();
        break;
      }
      case 'dismiss-advisor': {
        const r = E.dismissAdvisor(state, state.playerId, d.slot);
        toast(r.msg, r.ok ? 'info' : 'bad');
        if (r.ok) refresh(); else renderLeft();
        break;
      }
      case 'refresh-advisors': {
        const n = state.nations[state.playerId];
        if (n.treasury < E.gold(20)) { toast('国库不足', 'bad'); break; }
        n.treasury -= E.gold(20);
        n.advisorPool = [];
        E.refreshAdvisorPool(state, n.id);
        toast('候选顾问已更换', 'info');
        refresh();
        break;
      }
      case 'boost-stab': {
        const r = E.boostStability(state, state.playerId);
        toast(r.ok ? '稳定度提升至 ' + state.nations[state.playerId].stability : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'open-tab': setActiveTab(d.tab); renderLeft(); if (d.tab === 'focus') openFocusBoard(); break;
      case 'open-focus': openFocusBoard(d.focus || null); break;
      case 'close-focus': closeFocusBoard(); break;
      case 'focus-select': focusSel = d.focus || null; renderFocusBoard(true); break;
      case 'focus-tab': focusTabSel = d.branch || null; focusSel = null; renderFocusBoard(false); break;
      case 'open-intel': {
        intelExpanded = d.nation || null;
        setActiveTab('intel');
        renderLeft();
        if (isMobile()) openSheet('left');
        break;
      }
      case 'intel-expand': {
        intelExpanded = intelExpanded === d.nation ? null : d.nation;
        renderLeft();
        break;
      }
      case 'intel-agents': {
        const net = E.intelOf(state, state.playerId).networks[d.nation];
        const cur = net ? (net.agents || 0) : 0;
        const r = E.intelSetAgents(state, state.playerId, d.nation, cur + Number(d.delta));
        if (!r.ok) toast(r.msg, 'bad');
        refresh();
        break;
      }
      case 'intel-counter': {
        const r = E.intelSetCounter(state, state.playerId, Number(d.count));
        if (!r.ok) toast(r.msg, 'bad');
        refresh();
        break;
      }
      case 'intel-start': {
        const op = E.intelOpDef(d.type);
        let provId = null;
        if (op && op.needsProv) {
          const sel = document.querySelector(`.iop-select[data-role="intel-prov"][data-nation="${d.nation}"][data-type="${d.type}"]`);
          provId = sel ? Number(sel.value) : null;
        }
        const r = E.intelStartOp(state, state.playerId, d.type, d.nation, provId);
        toast(r.ok ? `密探已出发：${op.name} · 预计 ${op.months} 个月` : r.msg, r.ok ? 'info' : 'bad');
        refresh();
        break;
      }
      case 'intel-cancel': {
        const r = E.intelCancelOp(state, state.playerId, d.op);
        toast(r.ok ? '秘密行动已中止' : r.msg, r.ok ? 'info' : 'bad');
        refresh();
        break;
      }
      case 'intel-quick-claim': {
        const r = E.intelStartOp(state, state.playerId, 'fabricate_claim', d.nation, Number(d.prov));
        toast(r.ok ? '密探已开始伪造宣称，预计 4 个月' : r.msg, r.ok ? 'info' : 'bad');
        refresh();
        break;
      }
      case 'start-focus': {
        const r = E.startFocus(state, d.focus, state.playerId);
        if (!r.ok) toast(r.msg || '无法开始国策', 'bad');
        else if (r.unchanged) toast(r.msg || '正在推进该国策', 'info');
        else { focusSel = d.focus || focusSel; }
        refresh();
        if (focusBoardOpen) renderFocusBoard(true);
        break;
      }
      case 'reorg-armies': {
        const r = E.reorganizeArmies(state, state.playerId);
        toast(r.msg || (r.ok ? '军团已整编' : '无法整编'), r.ok ? 'good' : 'bad');
        refresh();
        break;
      }
      case 'army-stance': {
        const r = E.setArmyStance(state, d.army, d.stance, state.playerId);
        toast(r.ok ? r.msg : (r.msg || '无法更改姿态'), r.ok ? 'info' : 'bad');
        if (r.ok) refresh(); else renderRight();
        break;
      }
      case 'army-landing-mode': {
        const a = state.armies.find(x => x.id === d.army && !x.dead);
        if (!a || a.owner !== state.playerId) break;
        if (landingMode && selectedArmy === a.id) { exitCommandMode(); break; }
        if (a.landing) { toast('该军已在执行登陆作战，可先取消当前登陆', 'info'); break; }
        if (a.embarked) { toast('该军正在海上航渡，无法再次下达登陆令', 'info'); break; }
        selectedArmy = a.id; selectedProv = null; selectedNavy = null; selectedZone = null;
        landingMode = true; moveMode = false;
        hideTip(); hoverCell = null;
        toast(`登陆模式：点击敌国沿海省份（Esc / 右键 / 再次点击可取消）`, 'info');
        updateHint(); renderRight(); renderOutliner(); dirty = true;
        if (isMobile()) openSheet('right');
        break;
      }
      case 'cancel-landing-mode': {
        exitCommandMode(true); updateHint(); renderRight(); dirty = true;
        break;
      }
      case 'army-move-mode': {
        const a = state.armies.find(x => x.id === d.army && !x.dead);
        if (!a || a.owner !== state.playerId) break;
        if (moveMode && selectedArmy === a.id) { exitCommandMode(); break; }
        if (a.landing || a.embarked) { toast(a.landing ? '登陆中无法下达陆上行军令' : '海上航渡中无法下达陆上行军令', 'info'); break; }
        selectedArmy = a.id; selectedProv = null; selectedNavy = null; selectedZone = null;
        moveMode = true; landingMode = false; hideTip(); hoverCell = null;
        updateHint(); renderRight(); renderOutliner(); dirty = true;
        toast('行军指挥：点击任意六角格下达命令；Esc / 右键 / 「完成指挥」退出', 'info');
        if (isMobile()) openSheet('right');
        break;
      }
      case 'exit-command': { exitCommandMode(); break; }
      case 'cancel-landing': {
        const r = E.cancelLanding(state, d.army, state.playerId);
        if (!r.ok) toast(r.msg || '无法取消登陆', 'bad');
        else { toast(r.msg || '登陆作战已取消', 'info'); landingMode = false; }
        refresh();
        break;
      }
      case 'select-army': selectArmyById(d.army); break;
      case 'select-navy': selectNavyById(d.navy); break;
      case 'select-zone': selectZoneById(d.zone); break;
      case 'navy-move': {
        const f = (state.navies || []).find(x => x.id === d.navy && !x.dead);
        const r = E.moveNavy(state, d.navy, d.zone, state.playerId);
        if (r.ok) {
          const z = E.SEA_ZONE_DEFS.find(x => x.id === d.zone);
          toast(`${f ? f.name : '舰队'} 起航 → ${z ? z.name : '海域'} · 约 ${r.hops} 个月`, 'good');
          updateHint(); renderLeft(); renderRight(); renderOutliner(); dirty = true;
        } else toast(r.msg || '无法起航', 'info');
        break;
      }
      case 'navy-halt': {
        const r = E.cancelNavyOrder(state, d.navy, state.playerId);
        toast(r.ok ? '舰队停船待命' : r.msg, r.ok ? 'info' : 'bad');
        updateHint(); renderLeft(); renderRight(); renderOutliner(); dirty = true;
        break;
      }
      case 'navy-home': {
        const f = (state.navies || []).find(x => x.id === d.navy && !x.dead);
        const hp = f ? E.homePort(state, f.owner) : null;
        const hz = hp ? E.provinceSeaZones(state, hp.id)[0] : null;
        if (hz) {
          const r = E.moveNavy(state, d.navy, hz, state.playerId);
          if (r.ok) { toast(`${f.name} 返航母港海域 · 约 ${r.hops} 个月`, 'good'); updateHint(); renderLeft(); renderRight(); renderOutliner(); dirty = true; }
          else toast(r.msg || '无法返航', 'info');
        }
        break;
      }
      case 'navy-admiral': {
        const r = E.recruitAdmiral(state, d.navy, state.playerId);
        toast(r.ok ? `提督 ${r.admiral.name} 就任（★${r.admiral.bonus}）` : r.msg, r.ok ? 'good' : 'bad');
        if (r.ok) refresh(); else renderRight();
        break;
      }
      case 'navy-dismiss-admiral': {
        const r = E.dismissAdmiral(state, d.navy, state.playerId);
        toast(r.ok ? (r.msg || '提督已解职，转入待命名册') : r.msg, r.ok ? 'info' : 'bad');
        if (r.ok) refreshAdmiralsModal(); else renderRight();
        break;
      }
      case 'navy-disband': {
        const f = (state.navies || []).find(x => x.id === d.navy && !x.dead && x.owner === state.playerId);
        if (!f) break;
        const wasAdm = f.admiral ? f.admiral.name : null;
        openConfirm('解散舰队', `确定解散 ${f.name} 吗？舰船将全部损失且不返还金币${wasAdm ? '；提督 ' + wasAdm + ' 会回到待命名册，可重新任命' : ''}。`, () => {
          const r = E.disbandNavy(state, d.navy, state.playerId);
          if (selectedNavy === f.id) { selectedNavy = null; selectedZone = f.loc; }
          E.invalidateMods(state); state._blockadeCache = null;
          toast(r.ok ? `${f.name} 已解散${wasAdm ? '，提督 ' + wasAdm + ' 已回到待命名册' : ''}` : (r.msg || '解散失败'), r.ok ? 'info' : 'bad');
          refresh();
        });
        break;
      }
      case 'build-ship': {
        const provId = d.prov != null && d.prov !== '' ? Number(d.prov) : undefined;
        const r = E.buildShip(state, state.playerId, d.type, provId);
        if (r.ok) {
          const sd = E.SHIP_TYPES[d.type];
          const z = E.SEA_ZONE_DEFS.find(x => x.id === r.zone);
          const cnt = E.SHIP_ORDER.reduce((sum, t) => sum + (r.fleet.ships[t] || 0), 0);
          toast(`${sd.name}在 ${r.port.name} 下水 · 加入 ${r.fleet.name}（${z ? z.name : ''} · ${cnt} 艘）`, 'good');
          refresh();
        } else { toast(r.msg || '无法建造', 'bad'); renderLeft(); }
        break;
      }
      case 'clear-select': clearSelection(); break;
      case 'open-generals': openGeneralsModal(); break;
      case 'general-recruit': {
        const r = E.recruitGeneral(state, null, state.playerId);
        toast(r.ok ? '将领 ' + r.general.name + ' 加入待命名册（★' + r.general.bonus + '）' : r.msg, r.ok ? 'good' : 'bad');
        updateGeneralsModal();
        break;
      }
      case 'general-hire-candidate': {
        const r = E.recruitCandidate(state, d.cand, state.playerId);
        toast(r.ok ? `招募成功：${r.general.name}（★${r.general.bonus} · Lv.${r.general.level || 1}）加入待命名册，可在下方任命军团` : (r.msg || '招募失败'), r.ok ? 'good' : 'bad');
        updateGeneralsModal();
        break;
      }
      case 'general-refresh': {
        const r = E.refreshGeneralCandidates(state, state.playerId);
        toast(r.ok ? `候选名册已刷新为 3 名新将领 · 花费 ${r.cost} 金币` : (r.msg || '刷新失败'), r.ok ? 'info' : 'bad');
        updateGeneralsModal();
        break;
      }
      case 'general-train': {
        const r = E.spendGeneralPoint(state, d.gen, d.stat, state.playerId);
        toast(r.ok ? `${r.msg} · 剩余 ${r.pts} 点晋升点` : (r.msg || '分配失败'), r.ok ? 'good' : 'bad');
        updateGeneralsModal();
        break;
      }
      case 'general-dismiss': {
        const gid = d.gen;
        const r = E.dismissGeneral(state, gid, state.playerId);
        toast(r.ok ? (r.msg || '将领已解职，转入待命名册') : r.msg, r.ok ? 'info' : 'bad');
        updateGeneralsModal();
        break;
      }
      case 'open-admirals': openAdmiralsModal(); break;
      case 'navy-recruit-pool': {
        const r = E.recruitAdmiral(state, null, state.playerId);
        toast(r.ok ? `提督 ${r.admiral.name} 加入待命名册（★${r.admiral.bonus}）` : r.msg, r.ok ? 'good' : 'bad');
        refreshAdmiralsModal();
        break;
      }
      case 'navy-assign-admiral': {
        const r = E.assignAdmiral(state, d.admiral, d.navy, state.playerId);
        if (r.ok) {
          const f = state.navies.find(x => x.id === d.navy);
          toast(r.swapped ? '两舰提督已对调' : r.unchanged ? '已在任' : `${r.admiral.name} 已${r.fromPool ? '从待命名册任命' : '改任'}至 ${f ? f.name : '舰队'}`, 'good');
        } else toast(r.msg || '任命失败', 'bad');
        refreshAdmiralsModal();
        break;
      }
      case 'navy-mission': {
        const r = E.setFleetMission(state, d.navy, d.mission || null, state.playerId);
        toast(r.ok ? r.msg : r.msg, r.ok ? 'info' : 'bad');
        refresh();
        break;
      }
      case 'open-naval-report': {
        const idx = Number(d.idx);
        const rep = (state.navalReports || [])[idx] || state.lastNavalBattle;
        if (!rep) { toast('暂无海战战报', 'info'); break; }
        openNavalReportModal(rep);
        break;
      }
      case 'view-prov': {
        selectedArmy = null; selectedNavy = null; selectedZone = null; selectedProv = Number(d.prov); moveMode = false;
        updateHint(); renderRight(); if (isMobile()) openSheet('right'); dirty = true; break;
      }
      case 'focus-tech': E.setFocus(state, state.playerId, d.track); renderLeft(); break;
      case 'buy-tech': {
        const r = E.buyTech(state, state.playerId, d.track);
        if (!r.ok) toast(r.msg, 'bad');
        refresh(); break;
      }
      case 'open-tech-tree': openTechTreeModal(); break;
      case 'adopt-idea': {
        const r = E.adoptIdeaGroup(state, state.playerId, d.group);
        if (!r.ok) toast(r.msg, 'bad');
        refresh(); break;
      }
      case 'unlock-idea': {
        const r = E.unlockIdea(state, state.playerId, d.group);
        if (!r.ok) toast(r.msg, 'bad');
        refresh(); break;
      }
      case 'diplo-improve': {
        const r = E.improveRelations(state, state.playerId, d.nation);
        toast(r.ok ? '关系改善 +' + r.msg.split('+')[1] : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'diplo-gift': {
        const r = E.sendGift(state, state.playerId, d.nation);
        toast(r.ok ? '礼物已送出，关系 +30' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'diplo-ally': {
        const r = E.proposeAlliance(state, state.playerId, d.nation);
        toast(r.ok ? '同盟缔结' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'diplo-break': {
        E.breakAlliance(state, state.playerId, d.nation);
        toast('同盟已解除', 'info');
        refresh(); break;
      }
      case 'diplo-war':
      case 'war-claim': openWarConfirm(d.nation, d.claim ? Number(d.claim) : null); break;
      case 'do-war': {
        const r = E.declareWar(state, state.playerId, d.nation, d.claim ? Number(d.claim) : null);
        closeModal();
        toast(r.ok ? '战争开始' : r.msg, r.ok ? 'war' : 'bad');
        refresh(); break;
      }
      case 'diplo-peace': openPeace(d.war); break;
      case 'do-peace': submitPeace(d.war); break;
      case 'do-white': {
        const r = E.whitePeace(state, d.war, state.playerId);
        if (r.ok) { closeModal(); toast('白和平达成', 'peace'); }
        else { const er = document.querySelector('.err-text'); if (er) er.textContent = r.msg; }
        refresh(); break;
      }
      case 'diplo-view': {
        const n = state.nations[d.nation];
        if (!n) break;
        const p = state.provinces[n.capital];
        if (p) { selectedProv = p.id; selectedArmy = null; renderRight(); if (isMobile()) openSheet('right'); dirty = true; }
        break;
      }
      case 'build': {
        const r = E.startBuild(state, Number(d.prov), d.type);
        toast(r.ok ? '开始建造，预计 ' + (d.type === 'fort' ? 12 : d.type === 'university' ? 9 : d.type === 'court' ? 8 : d.type === 'port' ? 10 : 6) + ' 个月完成' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'road': {
        const r = E.buildRoad(state, Number(d.prov));
        toast(r.ok ? '道路提升至 Lv.' + r.level : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'embrace': {
        const r = E.embraceInstitution(state, state.playerId, d.key);
        toast(r.ok ? '时代思潮已接纳，国家修正生效' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'alert': {
        const target = d.target;
        if (target === 'rebel') {
          const p = E.provincesOf(state, state.playerId).find(x => x.rebel);
          if (p) selectProvinceById(p.id);
        } else {
          const tab = target === 'war' || target === 'coalition' ? 'diplo' : target === 'stability' ? 'nation' : target === 'heir' ? 'court' : target === 'debt' ? 'economy' : target === 'intel' ? 'intel' : 'nation';
          setActiveTab(tab);
          renderLeft();
          if (isMobile()) openSheet('left');
        }
        break;
      }
      case 'merchant': {
        const r = E.sendMerchant(state, state.playerId, d.node);
        toast(r.ok ? '商人已派出' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'great-work': {
        const r = E.buildGreatWork(state, state.playerId, d.key);
        toast(r.ok ? '宫廷工程落成' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'develop': {
        const times = e && e.shiftKey ? 5 : 1;
        const label = d.focus === 'prod' ? '生产' : d.focus === 'mp' ? '人力' : '税收';
        if (times > 1) {
          const r = E.developMany(state, Number(d.prov), d.focus || 'tax', times);
          toast(r.ok ? `连续开发 ${r.count} 次（${label}），共投入 ${r.cost} 金币` + (r.stopped ? ' · ' + r.stopped : '') : r.msg, r.ok ? 'good' : 'bad');
        } else {
          const r = E.developProvince(state, Number(d.prov), d.focus || 'tax');
          toast(r.ok ? '省份发展度 +1，已投入' + label + '建设' : r.msg, r.ok ? 'good' : 'bad');
        }
        refresh(); break;
      }
      case 'recruit': {
        const times = e && e.shiftKey ? 5 : 1;
        const names = d.type === 'inf' ? '步兵' : d.type === 'cav' ? '骑兵' : '炮兵';
        if (times > 1) {
          const r = E.recruitMany(state, Number(d.prov), d.type, state.playerId, times);
          toast(r.ok ? `征募完成：${r.count} 团${names}` + (r.stopped ? ' · ' + r.stopped : '') : r.msg, r.ok ? 'good' : 'bad');
        } else {
          const r = E.recruit(state, Number(d.prov), d.type, state.playerId);
          toast(r.ok ? '征募完成：1 团' + names : r.msg, r.ok ? 'good' : 'bad');
        }
        refresh(); break;
      }
      case 'recruit-many': {
        const count = Number(d.count) || 5;
        const names = d.type === 'inf' ? '步兵' : d.type === 'cav' ? '骑兵' : '炮兵';
        const r = E.recruitMany(state, Number(d.prov), d.type, state.playerId, count);
        toast(r.ok ? `征募完成：${r.count} 团${names}` + (r.stopped ? ' · ' + r.stopped : '') : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'army-move': {
        selectArmyById(d.army);
        toast('点击地图上任意六角格即可逐格进军（悬停可预览路线）', 'info');
        break;
      }
      case 'army-halt': {
        const a0 = state.armies.find(x => x.id === d.army);
        if (!a0 || a0.owner !== state.playerId) { toast('只能指挥本国军队', 'bad'); break; }
        const r = E.cancelArmyOrder(state, d.army, state.playerId);
        if (r.ok) { moveMode = false; landingMode = false; hoverCell = null; toast('部队停止行军，原地待命', 'info'); refresh(); }
        else toast(r.msg, 'bad');
        break;
      }
      case 'army-split': {
        const a0 = state.armies.find(x => x.id === d.army);
        if (!a0 || a0.owner !== state.playerId) { toast('只能指挥本国军队', 'bad'); break; }
        const r = E.splitArmy(state, d.army, state.playerId);
        toast(r.ok ? '部队已分兵' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'army-merge': {
        const a = state.armies.find(x => x.id === d.army);
        if (!a) break;
        if (a.owner !== state.playerId) { toast('只能指挥本国军队', 'bad'); break; }
        const target = state.armies.filter(x => x.owner === a.owner && x.loc === a.loc && x.id !== a.id && !x.dead)
          .sort((x, y) => y.men - x.men)[0];
        if (!target) { toast('附近没有可合并的部队', 'bad'); break; }
        const r = E.mergeArmies(state, a.id, target.id, state.playerId);
        if (r.ok) { selectedArmy = target.id; toast('部队已合并', 'good'); }
        else toast(r.msg, 'bad');
        refresh(); break;
      }
      case 'army-disband': {
        const a0 = state.armies.find(x => x.id === d.army);
        if (!a0 || a0.owner !== state.playerId) { toast('只能指挥本国军队', 'bad'); break; }
        openConfirm('解散部队', '解散后这支部队的士兵将返回家园，无法恢复。确定要解散吗？', () => {
          E.disbandArmy(state, d.army, state.playerId);
          if (selectedArmy === d.army) clearSelection();
          toast('部队已解散', 'info');
          refresh();
        });
        break;
      }
      case 'army-general': {
        const a0 = state.armies.find(x => x.id === d.army);
        if (!a0 || a0.owner !== state.playerId) { toast('只能为本国军队招募将领', 'bad'); break; }
        const r = E.recruitGeneral(state, d.army, state.playerId);
        toast(r.ok ? `候选将领 ${r.general.name}（★${r.general.bonus} · Lv.${r.general.level || 1}）就任 ${a0.name} · 花费 ${r.cost != null ? r.cost : '—'} 金币` : (r.msg || '招募失败'), r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'event-opt': {
        const item = state.eventQueue[0];
        if (item) E.resolveEvent(state, item.eventId, Number(d.idx));
        closeModal();
        refresh();
        setTimeout(checkQueued, 200);
        break;
      }
      case 'offer-accept': {
        const r = E.acceptOffer(state, d.offer);
        closeModal();
        toast(r.ok ? '和约已签署' : r.msg, r.ok ? 'peace' : 'bad');
        refresh(); break;
      }
      case 'offer-decline': {
        E.declineOffer(state, d.offer);
        closeModal();
        refresh(); break;
      }
      case 'open-ledger': openLedger(); break;
      case 'loan': {
        const r = E.takeLoan(state, state.playerId);
        toast(r.ok ? '借款 1200 金币到账' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'repay': {
        const r = E.repayLoan(state, state.playerId);
        toast(r.ok ? r.msg : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'anti-corruption': {
        const r = E.rootOutCorruption(state, state.playerId);
        toast(r.ok ? '腐败 -10，威望 +2' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'pacify': {
        const r = E.pacifyEstate(state, state.playerId, d.estate);
        toast(r.ok ? '阶层忠诚 +18' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'diet': {
        const r = E.callDiet(state, state.playerId);
        toast(r.ok ? '三级会议召开：全阶层忠诚 +15' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'law': {
        const r = E.changeLaw(state, state.playerId, d.law, d.opt);
        toast(r.ok ? '法令已颁布' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'disinherit': {
        openConfirm('废黜王储', '废黜王储会降低 10 点合法性并动摇 1 点稳定度。确定吗？', () => {
          const r = E.disinherit(state, state.playerId);
          toast(r.ok ? '王储已被废黜' : r.msg, r.ok ? 'war' : 'bad');
          refresh();
        });
        break;
      }
      case 'marriage': {
        const r = E.royalMarriage(state, state.playerId, d.nation);
        toast(r.ok ? '王室联姻达成，关系 +40' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'claim-prov': {
        const r = E.fabricateClaim(state, state.playerId, Number(d.prov));
        toast(r.ok ? '宣称已制造，可在宣战时使用' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'convert': {
        const r = E.convertProvince(state, Number(d.prov));
        toast(r.ok ? '该省已改奉国教' : r.msg, r.ok ? 'good' : 'bad');
        refresh(); break;
      }
      case 'menu-save': saveGame(false); closeModal(); break;
      case 'menu-load': { closeModal(); loadLatest(); break; }
      case 'menu-help': closeModal(); openHelp(); break;
      case 'menu-restart': {
        closeModal();
        openConfirm('重新开始', '当前进度若未保存将会丢失。确定重新开始一局新游戏吗？', () => { showNationSelect(); });
        break;
      }
      case 'menu-main': {
        closeModal();
        openConfirm('返回主菜单', '当前进度若未保存将会丢失。确定返回主菜单吗？', () => { backToMenu(); });
        break;
      }
      case 'intro-start': {
        closeModal();
        break;
      }
      case 'end-continue': {
        state.endShown = true;
        state.finished = false;
        state.sandbox = true;
        closeModal();
        refresh();
        break;
      }
      case 'end-restart': { closeModal(); showNationSelect(); break; }
      case 'end-main': { closeModal(); backToMenu(); break; }
    }
  }

  /* ---------------- 刷新 ---------------- */
  function updateAlerts() {
    const el = $('#alertBar');
    if (!el) return;
    if (!state) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    const me = state.nations[state.playerId];
    if (!me) { el.classList.add('hidden'); return; }
    const alerts = [];
    const rebels = E.provincesOf(state, me.id).filter(p => p.rebel).length;
    if (rebels) alerts.push({ target: 'rebel', cls: 'bad', text: '⚑ 叛乱 ' + rebels });
    const wars = E.warsOf(state, me.id).length;
    if (wars) alerts.push({ target: 'war', cls: 'war', text: '⚔ 战争 ' + wars });
    const coal = E.coalitionStatus(state, me.id);
    if (coal.members.length) alerts.push({ target: 'coalition', cls: 'bad', text: '◈ 包围网 ' + coal.members.length });
    if (me.stability < 1) alerts.push({ target: 'stability', cls: 'warn', text: '▽ 稳定 ' + me.stability });
    if (!me.heir && state.turn > 12) alerts.push({ target: 'heir', cls: 'warn', text: '♛ 无继承人' });
    if ((me.loans || []).length || me.treasury < 0) alerts.push({ target: 'debt', cls: 'warn', text: '¤ 债务' });
    const foreignSpies = E.counterIntelReport(state, me.id);
    if (foreignSpies.some(t => t.ops > 0 || t.agents >= 1 || t.power >= 60)) alerts.push({ target: 'intel', cls: 'warn', text: '◉ 敌谍活跃' });
    const hotNet = Object.values((me.intel && me.intel.networks) || {}).some(n => (n.agents || 0) > 0 && (n.heat || 0) >= 70);
    if (hotNet) alerts.push({ target: 'intel', cls: 'warn', text: '◉ 谍网将曝' });
    if (!alerts.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.innerHTML = alerts.slice(0, 6).map(a => `<button class="alert-chip ${a.cls}" data-act="alert" data-target="${a.target}">${a.text}</button>`).join('');
    el.classList.remove('hidden');
  }

  function pruneHiddenSelection() {
    if (!state) return;
    if (selectedArmy) {
      const a = state.armies.find(x => x.id === selectedArmy && !x.dead);
      if (!a || !E.armyVisibleTo(state, state.playerId, a)) { selectedArmy = null; moveMode = false; hideTip(); }
    }
    if (selectedProv != null && !state.provinces[selectedProv]) selectedProv = null;
  }
  function refresh() {
    if (!state) return;
    invalidateVisCache();
    pruneHiddenSelection();
    drainToasts();
    renderTop();
    renderLeft();
    renderRight();
    updateAlerts();
    renderOutliner();
    updateHint();
    dirty = true;
    if (selectedArmy && !state.armies.some(a => a.id === selectedArmy && !a.dead)) selectedArmy = null;
    if (selectedProv != null && !state.provinces[selectedProv]) selectedProv = null;
    if (focusBoardOpen) renderFocusBoard(true);
    maybeModal();
  }

  function maybeModal() {
    if (!state) return;
    if (state.eventQueue.length) { showNextEvent(); return; }
    if (state.pendingOffers.length && !isModal) { showOffer(state.pendingOffers[0]); return; }
    if (state.finished && !state.endShown) { showEnd(); return; }
    const pn = state.nations[state.playerId];
    if (pn && !pn.alive && !state.deadShown) { showDeath(); }
  }
  function checkQueued() {
    if (!state) return;
    if (state.eventQueue.length) showNextEvent();
    else if (state.pendingOffers.length && !isModal) showOffer(state.pendingOffers[0]);
    else if (state.finished && !state.endShown) showEnd();
  }

  /* ---------------- 弹窗 ---------------- */
  function openModal(html, opts = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.dataset.closable = opts.closable === false ? 'false' : 'true';
    const closeBtn = opts.closable === false ? '' : '<button class="modal-close" data-act="close" title="关闭">×</button>';
    wrap.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''} ${opts.cls || ''}">${closeBtn}${html}</div>`;
    hideGlobalTip();
    $('#modalRoot').appendChild(wrap);
    isModal = true;
    if (state && state.speed > 0) { lastSpeed = state.speed; state.speed = 0; renderTop(); }
    if (opts.closable !== false) {
      wrap.addEventListener('click', ev => { if (ev.target === wrap) closeModal(); });
    }
    return wrap;
  }
  function closeModal() {
    const root = $('#modalRoot');
    if (root.lastElementChild) root.removeChild(root.lastElementChild);
    isModal = root.children.length > 0;
  }
  function openConfirm(title, text, cb) {
    window.__confirmCb = cb;
    openModal(`<div class="modal-title">${title}</div>
      <div class="modal-text">${text}</div>
      <div class="modal-footer">
        <button class="btn" data-act="confirm-no">取消</button>
        <button class="btn primary" data-act="confirm-yes">确定</button>
      </div>`, { closable: true });
  }

  /* ---------------- 统帅府 · 将领管理 ---------------- */
  function generalsModalHtml() {
    const n = state.nations[state.playerId];
    const armies = state.armies.filter(a => a.owner === n.id && !a.dead).sort((a, b) => b.men - a.men);
    const leaders = E.leadersOf(state, n.id);
    const cap = E.generalCap(state, n.id);
    const cands = E.ensureGeneralCandidates(state, n);
    const refreshCost = E.gold(20);
    const autoIn = Math.max(1, 12 - (state.turn - (n.candidateTurn != null ? n.candidateTurn : state.turn)));
    const inService = leaders.filter(x => x.armyId);
    const reserve = leaders.filter(x => !x.armyId);
    const effectsLine = (g) => {
      const eff = E.generalEffects(g);
      return `资质 +${eff.starPct}% 战力 · 进攻 +${eff.atkPct}% · 防守 +${eff.defPct}% · 行军 +${eff.speedPct}% · 围城 +${eff.siegePct}%`;
    };
    const starsOf = g => '★'.repeat(g.bonus) + '☆'.repeat(Math.max(0, 5 - g.bonus));
    const armyLoc = a => {
      const p = state.provinces[a.loc];
      return p ? p.name : '行军中';
    };
    const optionsFor = (g, curArmyId) => {
      let o = `<option value="" ${!curArmyId ? 'selected' : ''}>待命（预备将领）</option>`;
      for (const a of armies) {
        o += `<option value="${a.id}" ${a.id === curArmyId ? 'selected' : ''}>${a.name} · ${fmt1(a.men / 1000)}k · ${armyLoc(a)}${a.general && a.general.id !== g.id ? '（换将）' : ''}</option>`;
      }
      return o;
    };
    const allocButtons = (g) => {
      if (!g.pts || g.pts <= 0) return '';
      return GEN_STATS_META.map(([k, ch, name]) => {
        const full = (g.stats[k] || 1) >= (E.GEN_MAX_STAT || 6);
        return `<button class="gen-alloc-btn" data-act="general-train" data-gen="${g.id}" data-stat="${k}" ${full ? 'disabled' : ''} title="${full ? name + '已达上限' : '花费 1 晋升点：' + name + ' +1（' + genStatEffect(k, (g.stats[k] || 1) + 1) + '）'}">${name} +1</button>`;
      }).join('');
    };
    const row = (x) => {
      const g = E.normalizeGeneral(x.general, state);
      const a = x.armyId ? state.armies.find(y => y.id === x.armyId) : null;
      const role = a ? `<span class="gen-role on">统率 ${a.name}</span>` : '<span class="gen-role">待命名册</span>';
      const alloc = g.pts > 0 ? `<div class="gen-alloc-row"><span class="gen-alloc-label">可分配晋升点 ×${g.pts}</span>${allocButtons(g)}</div>` : '';
      return `<div class="gen-row gen-row-v23">
        <div class="gen-main">
          <div class="gen-name"><b>${g.name}</b>${role}<span class="gen-stars" title="资质星级：每星提升 5% 战力">${starsOf(g)} <small>${g.bonus} 星</small></span></div>
          <div class="gen-line2">${generalStatsHtml(g)}</div>
          ${generalXpHtml(g)}
          ${alloc}
          <div class="gen-meta">${generalTraitHtml(g)}</div>
          <div class="gen-effect">${effectsLine(g)}</div>
          <div class="gen-record">会战 ${g.battles || 0} 场（胜 ${g.wins || 0}）· 攻占省份 ${g.sieges || 0} 次 · ${a ? '现任 ' + a.name + ' @ ' + armyLoc(a) : '待命中，可随时任命'}</div>
        </div>
        <div class="gen-actions">
          <select class="gen-select" data-gen="${g.id}" title="改任军团：换将时原主将转为待命；两军之间直接对调主将">
            ${optionsFor(g, x.armyId || '')}
          </select>
          ${x.armyId ? `<button class="btn small danger" data-act="general-dismiss" data-gen="${g.id}" title="解职后回到待命名册，可随时重新任命到任何军团">解职（入名册）</button>` : '<span class="gen-reserve-tag">随时可任命</span>'}
        </div>
      </div>`;
    };
    let html = `<div class="modal-title">统帅府 · 将领管理</div>
      <div class="modal-text">招募候选、分配晋升点、改任或解职将领。<b>资质</b>每星 +5% 战力；<b>进攻 / 防守</b>每点各 +2.5% 对应战力，<b>机动</b>每点 +4% 行军速度并减少撤退士气损失，<b>攻城</b>每点 +6% 围城进度。将领通过<b>会战与攻占省份</b>获取经验，升级获得 1 点晋升点，Lv.4 额外领悟第二种特质。解职、解散或覆灭都不会让将领消失。</div>
      <div class="gen-summary">
        <span><b>在册将领</b> ${leaders.length} / ${cap}</span>
        <span><b>统率军团</b> ${inService.length}</span>
        <span><b>待命</b> ${reserve.length}</span>
        <span><b>陆军传统</b> ${Math.round(n.armyTradition || 0)}</span>
        <span><b>国库</b> ${Math.round(n.treasury)}</span>
      </div>
      <div class="section-title gen-sec-title"><span>候选将领名册</span><small>${cands.length} / 3 人 · 下次自动更新约 ${autoIn} 个月后</small></div>
      <div class="gen-cand-grid">`;

    if (!cands.length) html += `<div class="gen-cand-empty">候选名册暂空，请刷新候选。</div>`;
    for (const c0 of cands) {
      const c = E.normalizeGeneral(c0, state);
      const cost = c.cost != null ? c.cost : E.candidateCost(c);
      const canHire = leaders.length < cap && n.treasury >= cost;
      const reason = leaders.length >= cap ? '将领已达编制上限' : n.treasury < cost ? '国库不足' : '花费 ' + cost + ' 金币招募入待命名册，再任命到军团';
      html += `<div class="gen-cand-card">
        <div class="gen-card-top"><b>${c.name}</b><span class="gen-stars" title="资质星级">${starsOf(c)} <small>${c.bonus} 星</small></span></div>
        <div class="gen-line2">${generalStatsHtml(c)}<span class="gen-lvtag">Lv.${c.level || 1}</span></div>
        <div class="gen-meta">${generalTraitHtml(c)}</div>
        <div class="gen-effect">资质 +${E.generalEffects(c).starPct}% · 攻 +${E.generalEffects(c).atkPct}% 防 +${E.generalEffects(c).defPct}% 行 +${E.generalEffects(c).speedPct}% 围 +${E.generalEffects(c).siegePct}%</div>
        <div class="gen-cand-foot"><span class="gen-cost">${cost} <small>金币</small></span>
          <button class="btn small primary" data-act="general-hire-candidate" data-cand="${c.id}" ${canHire ? '' : 'disabled'} title="${reason}">招募</button></div>
      </div>`;
    }
    html += `<div class="gen-cand-card refresh-card">
        <div class="gen-refresh-title">刷新候选名册</div>
        <div class="gen-refresh-desc">花费 ${refreshCost} 金币重新物色 3 名候选将领；名册每 12 个月自动更换。</div>
        <button class="btn small" data-act="general-refresh" ${n.treasury < refreshCost ? 'disabled' : ''} title="${n.treasury < refreshCost ? '国库不足' : '立即刷新 3 名候选'}">刷新候选 · ${refreshCost} 金币</button>
      </div></div>`;

    if (!leaders.length) html += `<div class="march-tip" style="margin-top:10px">尚无在册将领。请从上方候选名册中招募，再把其任命到军团。</div>`;
    else {
      if (inService.length) {
        html += `<div class="section-title gen-sec-title"><span>现役将领</span><small>${inService.length} 人 · 可分配晋升点 ${inService.reduce((s, x) => s + (x.general.pts || 0), 0)} 点</small></div>`;
        html += inService.map(row).join('');
      }
      if (reserve.length) {
        html += `<div class="section-title gen-sec-title"><span>待命名册</span><small>${reserve.length} 人 · 解职将领保留于此，可随时重新任命</small></div>`;
        html += reserve.map(row).join('');
      }
    }
    html += `<div class="section-title gen-sec-title"><span>军团主将一览</span><small>共 ${armies.length} 支军团</small></div>`;
    if (!armies.length) html += `<div class="march-tip">你现在没有军团。</div>`;
    for (const a of armies) {
      const g = a.general ? E.normalizeGeneral(a.general, state) : null;
      html += `<div class="gen-army-line ${g ? '' : 'vacant'}">
        <span>${a.name} · ${fmt1(a.men / 1000)}k · ${armyLoc(a)}</span>
        <b>${g ? '★' + g.bonus + ' ' + g.name + ' · Lv.' + (g.level || 1) + (g.pts > 0 ? ' · 待分配 ' + g.pts : '') : '主将空缺'}</b>
      </div>`;
    }
    return html;
  }
  function openGeneralsModal() {
    if (!state) return;
    openModal(generalsModalHtml(), { wide: true, cls: 'generals-modal' });
  }
  function updateGeneralsModal() {
    refresh();
    const wrap = $('#modalRoot').querySelector('.generals-modal');
    const back = wrap ? wrap.closest('.modal-backdrop') : null;
    if (back) back.querySelector('.modal').innerHTML = '<button class="modal-close" data-act="close" title="关闭">×</button>' + generalsModalHtml();
    else openGeneralsModal();
  }

  /* ---------------- V21 提督府 · 海军提督管理 ---------------- */
  function admiralsModalHtml() {
    const n = state.nations[state.playerId];
    const fleets = (state.navies || []).filter(f => !f.dead && f.owner === n.id && E.SHIP_ORDER.some(t => (f.ships[t] || 0) > 0)).sort((a, b) => E.fleetStrength(state, b) - E.fleetStrength(state, a));
    const list = E.admiralsOf(state, n.id);
    const cap = E.admiralCap(state, n.id), cost = E.gold(40);
    const canRecruit = list.length < cap && n.treasury >= cost;
    const inService = list.filter(x => x.navyId), reserve = list.filter(x => !x.navyId);
    const starsStr = b => '★'.repeat(b) + '☆'.repeat(Math.max(0, 5 - b));
    const traitHtml = (a) => (a.traits || []).map(tid => {
      const t = (D.NAVAL_TRAITS || []).find(x => x.id === tid) || { name: tid, desc: '' };
      return `<span class="adm-trait" title="${t.desc}">${t.name}</span>`;
    }).join('');
    const optionsFor = (a, curNavyId) => {
      let o = `<option value="" ${!curNavyId ? 'selected' : ''}>待命名册（预备提督）</option>`;
      for (const f of fleets) {
        const z = E.SEA_ZONE_DEFS.find(x => x.id === f.loc) || { name: '海域' };
        const hasOther = f.admiral && f.admiral.id !== a.id;
        o += `<option value="${f.id}" ${f.id === curNavyId ? 'selected' : ''}>${f.name} · ${E.fleetShips ? E.fleetShips(f) : E.SHIP_ORDER.reduce((s, t) => s + (f.ships[t] || 0), 0)} 艘 · ${z.name}${hasOther ? '（换将 ' + f.admiral.name + '）' : ''}</option>`;
      }
      return o;
    };
    const row = (x) => {
      const a = x.admiral, f = x.navyId ? fleets.find(y => y.id === x.navyId) : null;
      const role = f ? `<span class="gen-role on">统率 ${f.name}</span>` : '<span class="gen-role">待命名册</span>';
      return `<div class="gen-row">
        <div class="gen-main">
          <div class="gen-name"><b>${a.name}</b>${role}</div>
          <div class="gen-meta"><span class="gen-stars" title="提督星级：每星海战战力 +8%，并提高占位检定">${starsStr(a.bonus)} <small>${a.bonus} 星</small></span>${traitHtml(a)}</div>
        </div>
        <div class="gen-actions">
          <select class="adm-select" data-adm="${a.id}" title="改任舰队：选“待命名册”即解职但保留可重新任命；目标舰队已有提督时会自动对调或使其回名册">
            ${optionsFor(a, x.navyId || '')}
          </select>
          ${x.navyId ? `<button class="btn small danger" data-act="navy-dismiss-admiral" data-navy="${x.navyId}" title="解职后回到待命名册，不会消失，可随时重新任命">解职（入名册）</button>` : ''}
        </div>
      </div>`;
    };
    let html = `<div class="modal-title">提督府 · 海军提督管理</div>
      <div class="modal-text">招募、改任与解职海军提督。每星提高 8% 海战战力并增加接战宽度与占位；提督可拥有 0–2 项海军特质，直接参与炮击、接舷、封锁与风暴结算。<b>解职不会让提督消失</b>——他留在待命名册，可随时重新任命到任意舰队；舰队解散或全灭时提督也会自动获救入册。</div>
      <div class="gen-summary">
        <span><b>在册提督</b> ${list.length} / ${cap}</span>
        <span><b>统率舰队</b> ${inService.length}</span>
        <span><b>待命名册</b> ${reserve.length}</span>
        <span><b>海军传统</b> ${Math.round(n.navalTradition || 0)}</span>
        <span><b>国库</b> ${Math.round(n.treasury)}</span>
        <button class="btn small primary" data-act="navy-recruit-pool" ${canRecruit ? '' : 'disabled'} title="${list.length >= cap ? '提督编制已满（含待命名册）' : n.treasury < cost ? '国库不足' : '花费 ' + cost + ' 金币招募一名待命提督'}">招募待命提督 · ${cost}</button>
      </div>`;
    if (!list.length) html += `<div class="march-tip" style="margin-top:10px">尚无提督。花费 ${cost} 金币招募一名待命提督，再从下拉框任命到舰队。</div>`;
    else {
      if (inService.length) { html += `<div class="section-title">现役提督</div>` + inService.map(row).join(''); }
      if (reserve.length) { html += `<div class="section-title">待命名册（可随时重新任命）</div>` + reserve.map(row).join(''); }
    }
    html += `<div class="section-title">舰队提督一览</div>`;
    if (!fleets.length) html += `<div class="march-tip">你现在没有舰队。</div>`;
    for (const f of fleets) {
      const z = E.SEA_ZONE_DEFS.find(x => x.id === f.loc) || { name: '海域' };
      const sc = E.SHIP_ORDER.reduce((s, t) => s + (f.ships[t] || 0), 0);
      html += `<div class="gen-army-line ${f.admiral ? '' : 'vacant'}">
        <span>${f.name} · ${sc} 艘 · ${z.name}${f.mission ? ' · ' + ({ blockade: '封锁', patrol: '巡航', repair: '休整' }[f.mission] || '') : ''}</span>
        <b>${f.admiral ? '★ ' + f.admiral.name + '（' + f.admiral.bonus + ' 星）' : '提督空缺'}</b>
      </div>`;
    }
    return html;
  }
  function openAdmiralsModal() {
    if (!state) return;
    openModal(admiralsModalHtml(), { wide: true, cls: 'admirals-modal' });
  }
  function refreshAdmiralsModal() {
    refresh();
    const wrap = $('#modalRoot').querySelector('.admirals-modal');
    const back = wrap ? wrap.closest('.modal-backdrop') : null;
    if (back) back.querySelector('.modal').innerHTML = '<button class="modal-close" data-act="close" title="关闭">×</button>' + admiralsModalHtml();
    else if (isModal) openAdmiralsModal();
  }
  /* ---------------- V21 海战战报 ---------------- */
  function navalReportModalHtml(rep) {
    const sideCard = (s, label) => {
      const tr = (s.admiral && s.admiral.traits || []).map(tid => {
        const t = (D.NAVAL_TRAITS || []).find(x => x.id === tid) || { name: tid, desc: '' };
        return `<span class="adm-trait" title="${t.desc}">${t.name}</span>`;
      }).join('');
      const comp = (c) => E.SHIP_ORDER.filter(t => (c[t] || 0) > 0).map(t => `${E.SHIP_TYPES[t].short}×${c[t]}`).join(' ') || '—';
      return `<div class="rpt-side ${s.winner ? 'winner' : 'loser'}">
        <div class="rpt-side-head"><span class="rpt-side-flag">${label}</span><b>${s.name}</b>${s.winner ? '<span class="rpt-win-badge">胜利</span>' : '<span class="rpt-lose-badge">战败</span>'}</div>
        <div class="rpt-kv"><span>舰队</span><b>${s.fleets.join('、')}</b></div>
        <div class="rpt-kv"><span>提督</span><b>${s.admiral ? '★' + s.admiral.bonus + ' ' + s.admiral.name : '无提督'}</b></div>
        ${tr ? `<div class="adm-traits" style="margin:4px 0">${tr}</div>` : ''}
        <div class="rpt-kv"><span>舰船</span><b>${s.shipsStart} 艘 → <em>${s.shipsEnd} 艘</em>（损失 ${s.sunk}）</b></div>
        <div class="rpt-kv"><span>编成</span><b class="rpt-comp">${comp(s.compStart)}</b></div>
        <div class="rpt-kv"><span>幸存编成</span><b class="rpt-comp">${comp(s.compEnd)}</b></div>
        <div class="rpt-kv"><span>士气</span><b>${s.morale0} → ${s.moraleEnd}</b></div>
        <div class="rpt-kv"><span>接战宽度 / 占位</span><b>${s.width} 艘 / ${s.maneuver}</b></div>
        <div class="rpt-kv"><span>军事科技</span><b>Lv ${s.tech}</b></div>
      </div>`;
    };
    let rows = '';
    for (const r of rep.rounds || []) {
      rows += `<tr>
        <td>${r.r}</td>
        <td>${r.rollA}/${r.rollB}</td>
        <td class="${r.posA > 0 ? 'pos' : r.posA < 0 ? 'neg' : ''}">${r.posA > 0 ? '+' : ''}${r.posA} / ${r.posB > 0 ? '+' : ''}${r.posB}</td>
        <td>${r.fireA} / ${r.fireB}</td>
        <td>${r.boardA} / ${r.boardB}</td>
        <td>${r.sunkA} / ${r.sunkB}</td>
        <td>${r.aliveA} / ${r.aliveB}</td>
        <td>${r.moraleA} / ${r.moraleB}</td>
      </tr>`;
    }
    return `<div class="modal-title">⚔ 海战战报 · ${rep.zname}</div>
      <div class="rpt-head">
        <span>${E.dateStr(rep.turn)}（第 ${rep.turn} 回合）</span>
        <b>${rep.summary}</b>
      </div>
      <div class="rpt-sides">${sideCard(rep.a, 'A')}${sideCard(rep.b, 'B')}</div>
      <div class="section-title">逐轮交战记录 <span class="sec-count">${(rep.rounds || []).length} 轮</span></div>
      <div class="rpt-legend">每格依次为 A 方（${rep.a.short}） / B 方（${rep.b.short}）的数据。占位优势每 +1 本轮伤害 +5%；每轮先炮击、后接舷；各舰依次承受伤害直至船体归零沉没。</div>
      <div class="rpt-table-wrap"><table class="rpt-table">
        <thead><tr><th>轮</th><th>骰点<br>A/B</th><th>占位<br>A/B</th><th>炮击<br>A/B</th><th>接舷<br>A/B</th><th>损失<br>A/B</th><th>余舰<br>A/B</th><th>士气<br>A/B</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <div class="rpt-foot">${rep.roundsCount >= 14 ? '未能在 14 轮内击溃对手，按余舰比例与士气判定胜者。' : '一方士气归零或舰船全灭，海战结束。'} 败方残余舰队已撤往相邻安全海域，胜方也需回港休整恢复士气。</div>`;
  }
  function openNavalReportModal(rep) {
    if (!state || !rep) return;
    openModal(navalReportModalHtml(rep), { wide: true, cls: 'naval-report-modal' });
  }

  function showNextEvent() {
    if (!state || isModal || !state.eventQueue.length) return;
    const item = state.eventQueue[0];
    const ev = D.EVENTS.find(x => x.id === item.eventId);
    if (!ev) { state.eventQueue.shift(); return; }
    let opts = '';
    ev.options.forEach((o, i) => {
      opts += `<button class="option-btn event-opt" data-act="event-opt" data-idx="${i}">
        <span class="opt-roman">${['I','II','III','IV'][i] || i + 1}</span>
        <span class="opt-main"><b>${o.label}</b><small>${o.hint}</small></span>
        <span class="opt-go">›</span></button>`;
    });
    const eventKind = ev.kind || (ev.id === 'harvest' ? '丰收与税赋' : '王国内务');
    openModal(`<div class="event-head">
        <div class="event-medallion"><span>${ev.icon}</span><i></i><b></b></div>
        <div class="event-kicker">${eventKind} · 王国事件</div>
        <div class="event-title">${ev.title}</div>
        <div class="event-ornament"><span></span><i>❧</i><span></span></div>
      </div>
      <div class="event-body">${ev.text}</div>
      <div class="event-options">${opts}</div>
      <div class="event-foot">选择将立即生效 · 不可撤回</div>`, { closable: false, cls: 'event-modal' });
  }

  function showOffer(offer) {
    if (!state) return;
    const n = state.nations[offer.from];
    let body = '';
    if (offer.terms) {
      const provs = (offer.terms.provinces || []).map(id => state.provinces[id]?.name).filter(Boolean);
      body += `<div class="modal-text" style="text-align:left">`;
      if (provs.length) body += `<div>割让省份：<b class="gold">${provs.join('、')}</b></div>`;
      if (offer.terms.gold) body += `<div>支付赔款：<b class="gold">${offer.terms.gold} 金币</b></div>`;
      if (!provs.length && !offer.terms.gold) body += `<div>双方恢复战前状态。</div>`;
      body += `</div>`;
    } else {
      body = `<div class="modal-text">${n ? n.short : '对方'}提出白和平：双方停战，恢复战前边界，并签订五年停战协定。</div>`;
    }
    openModal(`<div class="modal-title">和平提议</div>
      <div class="modal-sub">${n ? n.name : ''}</div>
      ${body}
      <div class="modal-footer">
        <button class="btn" data-act="offer-decline" data-offer="${offer.id}">拒绝</button>
        <button class="btn primary" data-act="offer-accept" data-offer="${offer.id}">接受</button>
      </div>`, { closable: false });
  }

  function openWarConfirm(targetId, claimId) {
    const target = state.nations[targetId];
    if (!target) return;
    const me = state.nations[state.playerId];
    const myAllies = me.alliances.map(id => state.nations[id]).filter(n => n && n.alive);
    const theirAllies = target.alliances.map(id => state.nations[id]).filter(n => n && n.alive);
    const truce = E.truceActive(state, me.id, target.id);
    const claims = me.claims.filter(pid => state.provinces[pid] && state.provinces[pid].owner === target.id);
    const chosen = claimId != null && claims.includes(claimId) ? claimId : (claims[0] || null);
    const claimProv = chosen != null ? state.provinces[chosen] : null;
    const myPower = E.powerRating(state, me.id);
    const theirPower = E.alliedPower(state, target.id);
    const ratio = myPower / Math.max(20, theirPower);
    const odds = ratio > 1.35 ? ['明显优势', '#a9c9b1'] : ratio > 1.08 ? ['略占上风', '#e0c08a'] : ratio > 0.92 ? ['势均力敌', '#d8cdb2'] : ['处于劣势', '#df9a91'];
    openModal(`<div class="modal-title">宣战</div>
      <div class="modal-sub">${target.name}</div>
      <div class="modal-text">向 <b class="gold">${target.name}</b> 宣战将降低 1 点稳定度，并可能把双方的盟友卷入战争。停战协定期间无法宣战。</div>
      <div class="section-title" style="margin-top:8px">战争理由</div>
      ${claims.length > 1 ? `<div class="claim-choice">${claims.map(pid => { const cp = state.provinces[pid]; return `<button class="chip ${cp.id === chosen ? 'gold' : ''}" data-act="war-claim" data-nation="${target.id}" data-claim="${cp.id}">${cp.name}</button>`; }).join('')}</div>` : ''}
      <div class="war-goal-card ${claimProv ? 'claimed' : 'unjust'}">
        <div class="wg-top"><span class="wg-kicker">${claimProv ? 'CASUS BELLI · 正当理由' : 'SINEWS OF WAR · 无理由'}</span><span class="wg-tag">${claimProv ? '宣称战争' : '侵略战争'}</span></div>
        <div class="wg-main"><b>${claimProv ? '索取 ' + claimProv.name : '无理由征服'}</b><small>${claimProv ? '你对该省拥有正式宣称。和谈索取此省只需 2/3 战争分，恶名更低。' : '没有宣称的战争会被邻国视为侵略。索取省份需要额外 50% 战争分。'}</small></div>
        <div class="wg-effects">
          <span class="wg-e bad">恶名 +${claimProv ? 7 : 18}</span>
          <span class="wg-e ${claimProv ? 'good' : 'bad'}">威望 ${claimProv ? '+2' : '-8'}</span>
          <span class="wg-e warn">稳定 -1</span>
        </div>
      </div>
      <div class="section-title">力量对比 <span class="sec-count">${fmt(myPower)} : ${fmt(theirPower)}</span></div>
      <div class="bar-row"><span>你方</span><div class="bar gold"><i style="width:${clamp(ratio / (ratio + 1) * 100, 5, 95)}%"></i></div><b style="color:${odds[1]}">${odds[0]}</b></div>
      <div class="section-title">你的盟友</div>
      <div class="war-side">${myAllies.length ? myAllies.map(n => `<span class="mini-nation"><span class="flag sm" style="background:${n.color}"><span>${n.emblem}</span></span>${n.short}</span>`).join('') : '<span style="font-size:11px;color:var(--dim2)">无</span>'}</div>
      <div class="section-title">对方的盟友</div>
      <div class="war-side">${theirAllies.length ? theirAllies.map(n => `<span class="mini-nation"><span class="flag sm" style="background:${n.color}"><span>${n.emblem}</span></span>${n.short}</span>`).join('') : '<span style="font-size:11px;color:var(--dim2)">无</span>'}</div>
      <div class="modal-footer">
        <button class="btn" data-act="close">取消</button>
        <button class="btn danger" data-act="do-war" data-nation="${target.id}" data-claim="${chosen != null ? chosen : ''}" ${truce ? 'disabled' : ''}>${truce ? '停战期内' : claimProv ? '以宣称宣战' : '无理由宣战'}</button>
      </div>`, { closable: true });
  }

  function openPeace(warId) {
    const opt = E.peaceOptions(state, warId, state.playerId);
    if (!opt) return;
    const war = opt.war;
    const enemyNames = opt.enemies.map(n => n.short).join('、');
    let rows = '';
    for (const p of opt.provinces.sort((a, b) => b.dev - a.dev)) {
      rows += `<label class="prov-pick">
        <input type="checkbox" class="peace-prov" data-pid="${p.id}" data-cost="${p.cost}">
        <span class="pp-name">${p.name}${p.claimed ? ' <span class="chip gold" style="margin:0">宣称</span>' : ''}<span class="pp-dev"> · ${p.owner} · 发展 ${p.dev}</span></span>
        <span class="pp-cost">${p.cost} 分</span>
      </label>`;
    }
    if (!rows) rows = `<div style="font-size:11px;color:var(--dim);padding:10px 2px">你方没有占领敌方省份，无法索取领土。</div>`;
    const goldDisabled = opt.goldMax <= 0;
    openModal(`<div class="peace-head">
        <div><div class="modal-title" style="text-align:left;font-size:19px">与${enemyNames}和谈</div>
        <div class="modal-sub" style="text-align:left;letter-spacing:1px">战争分表示你方在战场上的优势</div></div>
        <div class="peace-score"><b>${opt.score > 0 ? '+' : ''}${Math.round(opt.score)}</b>战争分</div>
      </div>
      <div style="font-size:10.5px;color:var(--dim);margin-bottom:4px">选择你方占领的敌方省份作为战利品。索取赔款需要额外 20 分。</div>
      <div style="max-height:280px;overflow-y:auto">${rows}</div>
      <label class="prov-pick" style="border-top:1px solid rgba(201,164,92,.15);margin-top:4px">
        <input type="checkbox" id="peaceGold" ${goldDisabled ? 'disabled' : ''}>
        <span class="pp-name">索取战争赔款${goldDisabled ? '（对方国库空虚）' : ' · 最多 ' + opt.goldMax + ' 金币'}</span>
        <span class="pp-cost">20 分</span>
      </label>
      <div class="peace-total"><span>索取总价值</span><b><span id="peaceCost">0</span> 分</b></div>
      <div class="err-text" id="peaceErr"></div>
      <div class="modal-footer">
        <button class="btn" data-act="do-white" data-war="${war.id}">白和平</button>
        <button class="btn" data-act="close">取消</button>
        <button class="btn primary" data-act="do-peace" data-war="${war.id}">提出和约</button>
      </div>
      <div class="peace-note">若对方拒绝，战争将继续。战争分不足时，只能通过白和平结束战争。</div>`, { closable: true });
    const recalc = () => {
      let total = 0;
      $$('.peace-prov:checked').forEach(x => total += Number(x.dataset.cost));
      const g = $('#peaceGold');
      if (g && g.checked) total += 20;
      $('#peaceCost').textContent = total;
    };
    $$('.peace-prov, #peaceGold').forEach(x => x.addEventListener('change', recalc));
  }

  function submitPeace(warId) {
    const ids = $$('.peace-prov:checked').map(x => Number(x.dataset.pid));
    const gold = $('#peaceGold')?.checked ? 9999 : 0;
    const r = E.offerPeace(state, warId, state.playerId, { provinces: ids, gold });
    if (r.ok) { closeModal(); toast('和约已签署', 'peace'); refresh(); }
    else { const el = $('#peaceErr'); if (el) el.textContent = r.msg; }
  }

  function openLedger() {
    const n = state.nations[state.playerId];
    const inc = E.computeIncome(state, n.id);
    const debt = (n.loans || []).reduce((s, l) => s + l.amount, 0);
    const goods = Object.keys(D.TRADE_GOODS).sort((a, b) => (state.prices[b] || 1) - (state.prices[a] || 1));
    let trade = '';
    for (const gid of goods) {
      const g = D.TRADE_GOODS[gid];
      trade += `<div class="trade-item"><span class="ti-name">${g.icon} ${g.name}</span><span class="ti-price">${Math.round((state.prices[gid] || 1) * 100)}% · ${g.value.toFixed(1)}</span></div>`;
    }
    openModal(`<div class="modal-title">王室账本</div>
      <div class="modal-sub">${E.dateStr(state.turn)} · ${n.name}</div>
      <div class="ledger-summary">
        <div><span>国库</span><b>${fmt(n.treasury)}</b></div>
        <div><span>月净收入</span><b class="${inc.net >= 0 ? 'pos' : 'neg'}">${inc.net >= 0 ? '+' : ''}${fmt1(inc.net)}</b></div>
        <div><span>未偿债务</span><b>${fmt(debt)}</b></div>
        <div><span>发展度</span><b>${E.totalDev(state, n.id)}</b></div>
      </div>
      <div class="ledger-cols" style="margin-top:12px">
        <div class="ledger-sec"><h4>收入</h4>
          <div class="ledger-row"><span>税收</span><span class="pos">+${fmt1(inc.tax)}</span></div>
          <div class="ledger-row"><span>生产</span><span class="pos">+${fmt1(inc.prod)}</span></div>
          <div class="ledger-row"><span>贸易</span><span class="pos">+${fmt1(inc.trade)}</span></div>
          <div class="ledger-row"><span>黄金</span><span class="pos">+${fmt1(inc.gold)}</span></div>
          <div class="ledger-row"><span>占领区</span><span class="pos">+${fmt1(inc.occ)}</span></div>
          <div class="ledger-row total"><span>总收入</span><span class="pos">+${fmt1(inc.gross)}</span></div>
        </div>
        <div class="ledger-sec"><h4>支出</h4>
          <div class="ledger-row"><span>陆军维护</span><span class="neg">-${fmt1(inc.upkeep)}</span></div>
          <div class="ledger-row"><span>宫廷开销</span><span class="neg">-${fmt1(inc.court)}</span></div>
          <div class="ledger-row"><span>债务利息</span><span class="neg">-${fmt1(inc.interest)}</span></div>
          <div class="ledger-row"><span>腐败侵蚀</span><span class="neg">-${fmt1(inc.corrLoss)}</span></div>
          <div class="ledger-row"><span>通胀 / 债务</span><span>${fmt1(n.inflation)}% / ${fmt(debt)}</span></div>
          <div class="ledger-row total"><span>净收入</span><span class="${inc.net >= 0 ? 'pos' : 'neg'}">${inc.net >= 0 ? '+' : ''}${fmt1(inc.net)}</span></div>
        </div>
      </div>
      <div class="chart-box">
        <div class="chart-title"><span>三十年趋势</span><small>发展度 · 军团 · 国库（归一化）</small></div>
        <canvas id="ledgerChart"></canvas>
        <div class="chart-legend"><span><i style="background:#e8ca87"></i>发展度</span><span><i style="background:#7fb9c9"></i>军团</span><span><i style="background:#a9c9b1"></i>国库</span><span style="margin-left:auto;color:var(--dim2)">最近 30 年 · 各自归一化</span></div>
      </div>
      <div class="section-title">贸易品行情</div>
      <div class="trade-grid">${trade}</div>
      <div class="modal-footer"><button class="btn primary" data-act="close">关闭</button></div>`, { wide: true, closable: true });
    setTimeout(drawTimeline, 20);
  }

  function drawTimeline() {
    const cvs = document.getElementById('ledgerChart');
    if (!cvs || !state) return;
    const dpr2 = Math.min(window.devicePixelRatio || 1, 2);
    const w = cvs.clientWidth || 620, h = 120;
    cvs.width = w * dpr2; cvs.height = h * dpr2;
    const g = cvs.getContext('2d');
    g.setTransform(dpr2, 0, 0, dpr2, 0, 0);
    g.clearRect(0, 0, w, h);
    const all = (state.timeline || []).filter(x => x.id === state.playerId).slice(-30);
    g.strokeStyle = 'rgba(255,255,255,.055)';
    for (let i = 0; i < 4; i++) { const y = 8 + i * (h - 20) / 3; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    if (all.length < 2) {
      const me = state.nations[state.playerId];
      g.textAlign = 'center';
      g.fillStyle = '#c9b98e'; g.font = '600 12px "Noto Serif SC", serif';
      g.fillText('尚无足够的历史记录', w / 2, h / 2 - 12);
      g.fillStyle = '#7e8b96'; g.font = '10px "Noto Serif SC", serif';
      g.fillText('推进月份后，发展度、军团与国库的曲线会在此展开', w / 2, h / 2 + 6);
      g.fillStyle = '#e8ca87'; g.font = '10px "Noto Serif SC", serif';
      g.fillText(`当前：发展 ${E.totalDev(state, me.id)} · 军团 ${E.regimentsOf(state, me.id)} · 国库 ${Math.round(me.treasury)}`, w / 2, h / 2 + 25);
      return;
    }
    const series = [
      { key: 'dev', color: '#e8ca87' },
      { key: 'regiments', color: '#7fb9c9' },
      { key: 'treasury', color: '#a9c9b1' }
    ];
    const flatY = [h * 0.34, h * 0.52, h * 0.70];
    series.forEach((sr, si) => {
      const vals = all.map(x => Math.max(0, x[sr.key] || 0));
      const min = Math.min(...vals), max = Math.max(...vals);
      const span = Math.max(0.001, max - min);
      g.beginPath();
      vals.forEach((v, i) => {
        const x = all.length === 1 ? 0 : i / (all.length - 1) * (w - 4) + 2;
        const y = max === min ? flatY[si] : h - 11 - ((v - min) / span) * (h - 24);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      });
      g.strokeStyle = sr.color; g.lineWidth = 1.6; g.stroke();
    });
  }

  function openMenu() {
    if (!state) return;
    const has = !!latestSave();
    const me = state.nations[state.playerId];
    openModal(`<div class="menu-head">
        <div class="menu-crown">♛</div>
        <div class="modal-kicker">THRONE & SCEPTER</div>
        <div class="modal-title" style="margin-top:4px">王座与权杖</div>
        <div class="modal-sub">${E.dateStr(state.turn)} · ${me.name}</div>
      </div>
      <div class="menu-grid">
        <button class="menu-item primary" data-act="close"><b>继续游戏</b><small>回到王座</small></button>
        <button class="menu-item" data-act="menu-save"><b>保存游戏</b><small>写入本地存档</small></button>
        <button class="menu-item" data-act="menu-load" ${has ? '' : 'disabled'}><b>读取存档</b><small>${has ? '回到最近的记录' : '暂无存档'}</small></button>
        <button class="menu-item" data-act="menu-help"><b>玩法说明</b><small>王国手册与快捷键</small></button>
        <button class="menu-item" data-act="menu-restart"><b>重新开始</b><small>选择另一个国家</small></button>
        <button class="menu-item" data-act="menu-main"><b>返回主菜单</b><small>结束当前统治</small></button>
      </div>
      <div class="menu-foot">V26 · 伊利里亚大陆与大洋 · 1444–1600</div>`, { closable: true, cls: 'menu-modal' });
  }

  function openHelp() {
    const topics = [
      ['⏳', '时间与速度', '游戏按月推进。空格暂停／继续，数字键 1–3 调整速度；重大事件会自动暂停。'],
      ['▤', '国家与页签', '左侧八页：国情、宫廷、经济、军事、外交、情报、科技、国策。地图右上切换地图模式，左下“视野”追踪军团、舰队与战争。'],
      ['⌖', '地图与军势', '拖拽平移、滚轮缩放；M 键循环十种地图模式。政治图看疆域，地形图看山河，战争图看敌我与盟友，商路图看节点份额。'],
      ['♛', '宫廷与王朝', '统治者能力影响税收、贸易与军纪；合法性、威望和王储决定王朝稳定。三大臣与四大阶层提供长期修正。'],
      ['¤', '经济与贸易', '国库来自税收、生产与贸易。商路节点按份额分配收入；派驻商人可提高份额。借款救急，但会推高通胀。'],
      ['✝', '宗教与文化', '异教、异文化省份税收下降、动乱上升。可花钱推行国教，或用宽容法令、高合法性慢慢消化矛盾。'],
      ['⚔', '宣称与战争', '在敌省制造宣称再宣战：恶名更低，和谈索取该省只需 2/3 战争分。无宣称宣战会损失威望。'],
      ['⌂', '开发与建设', '开发可投入税收、生产或人力，每次提高 5 点发展度并永久提升对应产出，上限 220。道路、集市、教堂、法院、大学与要塞各有用途。'],
      ['⚑', '军团与战斗', '点击军团即进入逐格指挥状态：悬停任意六角格预览 A* 路线、格数与抵达月份，点击精确地块开拔（可跨省，也可在本省内走到指定格）；下军令后仍保持指挥，可直接点击他格改道、Shift+点击追加途经点、点「停止行军」或按 Esc 取消。右侧行军卡显示逐格路径、进度与 ETA，地图逐格绘制路线、光点与目标六角框；海峡按格对格涉渡。再次点击同一军团标牌切换到省份面板。地形决定战场宽度：山地 8k，平原 20k；补给不足会减员。'],
      ['✦', '将领与提督', '在军事页或总览打开“统帅府”与“提督府”：花费金币招募、自由改任、解职；<b>解职的陆军将领与海军提督都会进入待命名册，可随时重新任命</b>，不会消失。两军/两舰改任时自动对调主将，目标空缺时原主将回待命名册；解散、合并、覆灭军团舰队时主将提督同样自动入册。陆军将领拥有资质星级（每星 +5%）、四维属性（进攻 / 防守 / 机动 / 攻城）、等级经验与 14 种特质；在统帅府从 3 人候选名册招募（每 12 月自动更新，可花钱刷新），会战与攻占省份积累经验，升级获得晋升点自行加点，Lv.4 领悟第二特质；解职 / 解散 / 覆灭均保留于待命名册。海军提督另按每星 +8% 海战战力与 0–2 项海战特质生效。'],
      ['⚓', '海军与海战', '舰种随军事科技解锁：桨帆（内海 +50%）、柯克、卡拉克（4 级）、卡拉维尔（6 级，可规避）、盖伦（10 级）。海战逐轮结算最多 14 轮：接战宽度限制同时开火舰数，先炮击后接舷，占位掷骰受提督星级与特质影响，损船与受创打击士气，士气归零则溃退。可查看逐轮战报；舰队任务有全力封锁（封锁 +25%）、近海巡航（低风暴、快恢复）、回港休整（士气 +11/月）。'],
      ['◉', '密探与情报', '未掌握情报的外国省份只显示地形与归属。密探院可派密探潜入列国：谍网 25 解锁全境概略情报，60 解锁精确数据与军团动向（窃取兵要图可临时获得完整情报）。驻外密探每月提升谍网并累积暴露度，满 100 谍网暴露。另有 9 种秘密行动：窃图、盗库、伪造宣称、煽动叛乱、破坏军备、窃取技艺、离间盟友、散布谣言、渗透宫廷。反谍戒备能压制敌国谍网；敌国密探行动也会被通报。'],
      ['◈', '叛乱与包围网', '动乱省份会拉起叛军，派军镇压；长期放任会破坏发展。扩张恶名过高会招致包围网联合宣战。'],
      ['⚖', '科技、思潮与理念', '行政 / 外交 / 军事三系科技各 16 级，每月同时积累科技点，焦点一系 +30%；每级有名称、永久修正或解锁（如 4/6/10 级新舰船）。5 项时代思潮按时出现，传播满 100% 后可花钱接纳，获得独特修正并减轻未接纳思潮带来的科技成本惩罚。最高科技决定国家理念觉醒（4/8/12 级）与理念组位置；可采纳 7 大理念组，用对应系点数逐条点亮 5 条理念，全部点亮触发组奖励。'],
      ['⚑', '国策全景树', '每个国家按文化传统拥有 5 条分支 × 5 级共 25 项国策，加底部 2 项互斥的「国运终章」，共 27 项（全图 44 国 1188 项，名称与描述均不重复）。点「国策」页签展开全屏国策全景：五列分支自上而下逐级解锁，节点卡与右侧检视器展示完整典故、奖励、前置与互斥；可开启节点可一键开始推进。每月自动推进 1 个月，中途改道会清零当前进度；完成任意两条分支的终章国策后，可在「霸业终章」与「盛世终章」中二选一，一旦启动终章不可再改走其他国策。奖励涵盖税收/生产/贸易、稳定、合法、纪律、要塞、造舰、科技、首都发展、宣称与各型舰船等。'],
      ['⚓', '军团编制与登陆', '每军上限 30 团；开局各国已按首都、边境、海岸分配好多支军团并各配主将。在军团面板可切换均衡/进攻/防御/驻防姿态，分兵、合并（≤30 团）、整编；选中沿海军团点击「登陆作战 · 选择目标」，再点交战国沿海省份：军团将自行前往最近友方港口，等待运力足够（每团需 1 点运力，桨帆 3 / 柯克 6 / 卡拉维尔 5 / 卡拉克 8 / 盖伦 12）的己方舰队，航渡目标海域并两栖抢滩。登陆首月进攻战力 -30%；若滩头有守军则转入会战，战败自动撤回出发港。'],
      ['◉', '海军情报', '海军情报分四级：盲区 / 踪迹（仅知规模区间）/ 识别（舰种、提督、所在海域）/ 透视（士气、任务、航线与运兵）。己方与盟国沿海、己方舰队所在及相邻海域提供基础瞭望；谍网 ≥25 识别目标国、≥55 透视；密探院新增海军行动「收买港务官」（目标沿海海域瞭望强化 24 个月）与「窃取海图」（18 个月透视目标全部舰队）。'],
      ['❧', '胜利与终局', '1600 年按发展、科技、领土与财富结算国力排名。']
    ];
    openModal(`<div class="help-head">
        <div class="help-sigil">♜</div>
        <div><div class="modal-kicker">FIELD MANUAL · 王国手册</div><div class="modal-title" style="text-align:left;font-size:24px;margin-top:4px">玩法说明</div>
        <div class="help-sub">王座与权杖 · 1444–1600 · 伊利里亚大陆与大洋</div></div>
      </div>
      <div class="help-grid">${topics.map(([i, t, d]) => `<div class="help-card"><span class="help-icon">${i}</span><div><b>${t}</b><p>${d}</p></div></div>`).join('')}</div>
      <div class="help-keys"><span><kbd>空格</kbd> 暂停</span><span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 速度</span><span><kbd>Shift</kbd>+点击 途经点</span><span><kbd>Esc</kbd> 取消选择</span><span><kbd>M</kbd> 地图模式</span></div>
      <div class="modal-footer"><button class="btn primary" data-act="close">返回游戏</button></div>`, { wide: true, closable: true });
  }

  function showEnd() {
    state.endShown = true;
    const rank = E.ranking(state);
    const myRank = rank.findIndex(r => r.id === state.playerId) + 1;
    let rows = '';
    rank.forEach((r, i) => {
      const n = state.nations[r.id];
      rows += `<tr class="${r.id === state.playerId ? 'me' : ''}">
        <td class="rk">${i + 1}</td>
        <td><span style="display:inline-block;width:9px;height:9px;background:${r.color};margin-right:6px"></span>${r.name}</td>
        <td class="num">${r.prov}</td><td class="num">${r.dev}</td><td class="num">${r.tech}</td><td class="num gold">${r.score}</td></tr>`;
    });
    openModal(`<div class="modal-title">纪元落幕</div>
      <div class="modal-sub">1600 年 · 伊利里亚大陆</div>
      <div class="modal-text">一个半世纪的兴亡已经写定。你的国家排名第 <b class="gold">${myRank}</b>。历史会记住王座上的名字，也会记住王座下的白骨。</div>
      <div style="margin:8px 0"><span class="chip">会战 ${state.stats.battles || 0}</span><span class="chip">叛乱 ${state.stats.revolts || 0}</span><span class="chip">借款 ${state.stats.loans || 0}</span><span class="chip">传教 ${state.stats.conversions || 0}</span></div>
      <table class="rank-table"><thead><tr><th>#</th><th>国家</th><th class="num">省份</th><th class="num">发展</th><th class="num">科技</th><th class="num">国力</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="modal-footer">
        <button class="btn" data-act="end-main">返回主菜单</button>
        <button class="btn" data-act="end-restart">再开一局</button>
        <button class="btn primary" data-act="end-continue">继续游玩</button>
      </div>`, { wide: true, closable: false });
  }

  function showDeath() {
    state.deadShown = true;
    const rank = E.ranking(state);
    const myRank = rank.length + 1;
    openModal(`<div class="modal-title">王冠落地</div>
      <div class="modal-sub">你的国家已经灭亡</div>
      <div class="modal-text">首都陷落，宫廷星散。你曾统治的土地已被战胜者瓜分。历史不会为失败者停留，但会记录这一页。</div>
      <div class="modal-footer">
        <button class="btn" data-act="end-main">返回主菜单</button>
        <button class="btn primary" data-act="end-restart">再开一局</button>
      </div>`, { closable: false });
  }

  function showIntro() {
    const n = state.nations[state.playerId];
    openModal(`<div class="event-icon">♛</div>
      <div class="event-title">${n.name}</div>
      <div class="event-sub">1444 年 · 加冕</div>
      <div class="modal-text" style="text-align:left">${n.desc}<br><br>
      <b class="gold">国家理念：</b>${n.bonus}<br><br>
      <b class="gold">政体：</b>${(D.GOVERNMENTS[n.government] || {}).name || ''} · <b class="gold">国教：</b>${(D.RELIGIONS[n.religion] || {}).name || ''}<br><br>
      点击「国策」页签展开 27 项国策全景树，五大分支与两项互斥终章等待你定夺；军事页可整编军团、切换姿态并发动跨海登陆。你已坐上王座。时间处于暂停状态——按 <b>空格</b> 开始推进。点击地图上的地块、军团与左侧面板，决定这个国家的命运。</div>
      <div class="modal-footer"><button class="btn primary" data-act="intro-start">开始统治</button></div>`, { closable: false });
  }

  /* ---------------- 开始/存档 ---------------- */
  function renderStart() {
    $('#startScreen').classList.remove('hidden');
    $('#nationScreen').classList.add('hidden');
    const continues = latestSave();
    $('#btnContinue').disabled = !continues;
    if (!continues) $('#btnContinue').textContent = '继续游戏 · 暂无存档';
    if (continues) {
      const d = new Date(continues.t);
      $('#btnContinue').textContent = '继续游戏 · ' + d.getMonth() + 1 + '月' + d.getDate() + '日';
    }
    mode = 'menu';
    dirty = true;
  }

  function nationOverview() {
    const rank = E.ranking(preview).slice(0, 5);
    const totalDev = preview.provinces.reduce((a, p) => a + p.dev, 0);
    const religions = new Set(preview.provinces.map(p => p.religion)).size;
    return `<div class="nd-overview">
      <div class="nd-ov-main">
        <div class="nd-kicker">THE ILLYRIAN CONTINENT · 1444</div>
        <div class="nd-ov-title">四十四顶王冠、两座孤岛与两座自由城</div>
        <div class="nd-ov-text">一个虚悬的皇位，四十四国各怀野心：四大超级大国睥睨四方，六个区域强国伺机而动，二十七个普通国家在夹缝中周旋，七个极小国家里藏着两座大陆腹地的单省城邦——神权圣座与银桥自由市，而两座纯岛国孤悬大洋。从西北群岛海到东北鲸湾，从中央内海到东南季风海，十片海域任由舰队驰骋、封锁与争夺；滚轮放大版图，看清每一处海岸、每一片岛屿与每一寸边界。</div>
        <div class="nd-ov-hint">悬停版图或盾徽以高亮 · 点击地图上的国家查看国情、君主与国策树</div>
      </div>
      <div class="nd-ov-stats">
        <div><b>${D.NATIONS.length}</b><span>政权</span></div>
        <div><b>${preview.provinces.length}</b><span>省份</span></div>
        <div><b>${totalDev}</b><span>总发展度</span></div>
        <div><b>${religions}</b><span>宗教</span></div>
      </div>
      <div class="nd-ov-rank">
        <div class="nd-ov-rank-title">开局列强</div>
        ${rank.map((r, i) => `<button class="nd-rank-row" data-pick-nation="${r.id}"><span class="nd-rank-i">${i + 1}</span><span class="nd-rank-dot" style="background:${r.color}"></span><span class="nd-rank-name">${r.short}</span><small>${r.prov} 省 · ${r.dev} 发展</small></button>`).join('')}
      </div>
      <details class="nd-all-nations">
        <summary>全部 ${D.NATIONS.length} 国名录 · 搜索</summary>
        <input id="ndNationFilter" class="nd-nation-filter" placeholder="输入国名、文化、政体或宗教…" autocomplete="off">
        <div class="nd-nation-list" id="ndNationList">
          ${D.NATIONS.map(d => {
            const rk = rank.findIndex(r => r.id === d.id) + 1;
            return `<button class="nd-nation-row" data-pick-nation="${d.id}" data-search="${(d.name + ' ' + d.short + ' ' + d.culture + ' ' + (D.GOVERNMENTS[d.government] || {}).name + ' ' + (D.RELIGIONS[d.religion] || {}).name).toLowerCase()}">
              <span class="nd-rank-dot" style="background:${d.color}"></span>
              <span class="nd-rank-name">${d.name}</span>
              <small>${d.culture} · ${(D.GOVERNMENTS[d.government] || {}).name || ''}</small></button>`;
          }).join('')}
        </div>
      </details>
      <div class="nd-ov-legend">
        <div class="nd-ov-rank-title">地图图例</div>
        <div class="nd-legend-row"><span class="lg-swatch gold"></span>首都</div>
        <div class="nd-legend-row"><span class="lg-swatch river"></span>河流</div>
        <div class="nd-legend-row"><span class="lg-swatch town"></span>城镇</div>
        <div class="nd-legend-row"><span class="lg-swatch border"></span>国界</div>
      </div>
      <div class="nd-ov-tip"><b>如何开始</b><span>点击版图直接选择国家；右侧面板会展示它的君主、国家理念与国策树分支。难度从 ★ 到 ★★★，决定开局压力。</span></div>
    </div>`;
  }

  let _nationPreviewRaf = 0;
  let _nationView = { scale: 1, ox: 0, oy: 0, fitScale: 1, fitOx: 0, fitOy: 0, minX: 0, minY: 0, maxX: 0, maxY: 0, bw: 0, bh: 0, availW: 0, topH: 0, stageBottom: 0, mobile: false, interacted: false, seedKey: '' };
  let _nationCenters = {};
  let _nationBake = { key: '', canvas: null };
  let _nationGeo = { key: '', coast: null, inner: null, towns: null, bounds: null };
  let _nationDrag = null;
  let _nationPointers = new Map();
  let _nationPinch = null;

  function scheduleNationPreview() {
    if (_nationPreviewRaf) return;
    _nationPreviewRaf = requestAnimationFrame(() => { _nationPreviewRaf = 0; drawNationPreview(); });
  }

  function nationPanelWidth() {
    if (window.innerWidth <= 860) return 0;
    const el = document.querySelector('.nation-panel');
    return el ? el.offsetWidth + 46 : 450;
  }

  function nationScreenToHex(sx, sy) {
    const scale = _nationView.scale || 1;
    const wx = (sx - _nationView.ox) / scale;
    const wy = (sy - _nationView.oy) / scale;
    const ox = MARGIN + Math.sqrt(3) * HEX / 2;
    const oy = MARGIN + HEX;
    const q0 = (Math.sqrt(3) / 3 * (wx - ox) - 1 / 3 * (wy - oy)) / HEX;
    const r0 = (2 / 3 * (wy - oy)) / HEX;
    let x = q0, z = r0, y = -x - z;
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    return { c: rx + (rz - (rz & 1)) / 2, r: rz };
  }

  function nationAtPoint(sx, sy) {
    if (!preview) return null;
    const { c, r } = nationScreenToHex(sx, sy);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
    const cell = preview.cells[r * COLS + c];
    if (!cell || !cell.land || cell.pid < 0) return null;
    const p = preview.provinces[cell.pid];
    return p ? p.owner : null;
  }

  function nationTooltipHTML(id) {
    const def = D.NATIONS.find(n => n.id === id);
    const n = preview.nations[id];
    if (!def || !n) return '';
    const prov = E.provincesOf(preview, id).length;
    const dev = E.totalDev(preview, id);
    const rank = E.ranking(preview).findIndex(r => r.id === id) + 1;
    const diff = Math.max(1, Math.min(3, def.difficulty || 1));
    const stars = '★'.repeat(diff) + '☆'.repeat(3 - diff);
    return `<b>${def.name}</b><i>${def.dynasty || ''} · ${(D.GOVERNMENTS[def.government] || {}).name || ''}</i>
      <div class="nh-row"><span>君主</span><b>${n.ruler ? n.ruler.name + ' · ' + n.ruler.age + ' 岁' : '空缺'}</b></div>
      <div class="nh-row"><span>国力</span><b>#${rank} · ${prov} 省 · ${dev} 发展</b></div>
      <div class="nh-row"><span>难度</span><b>${stars}</b></div>`;
  }

  function showNationTooltip(id, x, y) {
    const tip = $('#nationHover');
    if (!tip) return;
    if (!id || !preview.nations[id]) { tip.classList.add('hidden'); return; }
    tip.innerHTML = nationTooltipHTML(id);
    tip.classList.remove('hidden');
    const tw = 248, th = 150;
    tip.style.left = clamp(x + 18, 10, window.innerWidth - tw - 10) + 'px';
    tip.style.top = clamp(y + 14, 10, window.innerHeight - th - 10) + 'px';
  }

  /* 选国地图的几何缓存：海岸（Chaikin 圆角）、国界、城镇与陆地外接框，只算一次 */
  function nationGeoCache() {
    if (!preview) return null;
    const key = preview.seed + '|' + preview.provinces.length;
    if (_nationGeo.key === key && _nationGeo.coast) return _nationGeo;
    const edgeMap = [[5, 0], [4, 5], [3, 4], [2, 3], [1, 2], [0, 1]];
    const coastSegs = [], innerSegs = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const townCand = [];
    for (const cell of preview.cells) {
      if (!cell.land || cell.pid < 0) continue;
      const ctr = worldCenter(cell.c, cell.r);
      minX = Math.min(minX, ctr.x - HEX * 1.04);
      maxX = Math.max(maxX, ctr.x + HEX * 1.04);
      minY = Math.min(minY, ctr.y - HEX * 1.02);
      maxY = Math.max(maxY, ctr.y + HEX * 1.02);
      const p = preview.provinces[cell.pid];
      if (!p) continue;
      const cs = hexCorners(ctr.x, ctr.y, HEX);
      const ci = cell.r * COLS + cell.c;
      for (let i = 0; i < 6; i++) {
        const nb = cellNeighbor(preview, cell, i);
        const isCoast = !nb || !nb.land || nb.pid < 0;
        const nbOwner = !isCoast && preview.provinces[nb.pid] ? preview.provinces[nb.pid].owner : null;
        if (!isCoast && nbOwner === p.owner) continue;
        if (!isCoast) {
          const ni = nb.r * COLS + nb.c;
          if (ci > ni) continue;
        }
        const [a, b] = edgeMap[i];
        const seg = [cs[a][0], cs[a][1], cs[b][0], cs[b][1]];
        if (isCoast) coastSegs.push(seg);
        else innerSegs.push(seg);
      }
    }
    for (const p of preview.provinces) {
      if (p.dev < 55) continue;
      const ctr = worldCenter(p.c, p.r);
      townCand.push({ x: ctr.x, y: ctr.y, dev: p.dev });
    }
    townCand.sort((a, b) => b.dev - a.dev);
    const towns = townCand.slice(0, 210);
    const coast = boundaryPaths(coastSegs).map(path => {
      let pts = path.pts;
      const closed = path.closed;
      for (let it = 0; it < 3; it++) {
        const out = [];
        const n = pts.length;
        if (closed) {
          for (let i = 0; i < n; i++) {
            const a = pts[i], b = pts[(i + 1) % n];
            out.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25]);
            out.push([a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
          }
        } else {
          out.push(pts[0]);
          for (let i = 0; i < n - 1; i++) {
            const a = pts[i], b = pts[i + 1];
            out.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25]);
            out.push([a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
          }
          out.push(pts[n - 1]);
        }
        pts = out;
      }
      return { pts, closed };
    });
    _nationGeo = { key, coast, inner: innerSegs, towns, bounds: { minX, minY, maxX, maxY } };
    return _nationGeo;
  }

  /* 把整张选国底图烘焙成 1:1 世界分辨率的一张画布：之后缩放、平移只是贴图，可以做到 60 帧跟手 */
  function nationBakeCanvas() {
    const geo = nationGeoCache();
    const key = geo.key;
    if (_nationBake.key === key && _nationBake.canvas) return _nationBake.canvas;
    const BS = 0.74;
    const cv = document.createElement('canvas');
    cv.width = Math.round(WORLD_W * BS); cv.height = Math.round(WORLD_H * BS);
    const g = cv.getContext('2d');
    g.scale(BS, BS);
    g.lineCap = 'round'; g.lineJoin = 'round';

    const oldMode = mapMode;
    mapMode = 'political';
    const land = landLayer(preview);
    mapMode = oldMode;
    // 先在半分辨率下合成再放大：抹掉逐省六边形接缝，让海岸与色块像水彩渗开
    const soft = document.createElement('canvas');
    soft.width = 720; soft.height = Math.round(720 * WORLD_H / WORLD_W);
    const sg = soft.getContext('2d');
    sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high';
    sg.drawImage(land, 0, 0, soft.width, soft.height);
    g.save();
    if (preview.provinces.length <= 2000) {
      g.shadowColor = 'rgba(2,8,11,.55)';
      g.shadowBlur = 16;
    }
    g.drawImage(soft, 0, 0, WORLD_W, WORLD_H);
    g.restore();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (preview.provinces.length <= 2000) {
      g.save();
      g.filter = 'blur(1px)';
      g.drawImage(soft, 0, 0, WORLD_W, WORLD_H);
      g.restore();
    }
    const terrain = terrainLayer(preview);
    g.save();
    g.globalAlpha = .62;
    g.drawImage(terrain, 0, 0, WORLD_W, WORLD_H);
    g.restore();

    // 河流
    const keepCtx = ctx, keepScale = view.scale;
    ctx = g; view.scale = 1.15;
    drawRivers(preview);
    ctx = keepCtx; view.scale = keepScale;

    // 城镇
    for (const q of geo.towns) {
      g.beginPath(); g.arc(q.x, q.y, 1.45, 0, Math.PI * 2);
      g.fillStyle = 'rgba(236,222,190,.66)'; g.fill();
      g.strokeStyle = 'rgba(6,11,13,.6)'; g.lineWidth = .7; g.stroke();
    }

    // 海岸：浅滩辉光 → 深墨削角 → 湿沙 → 墨线（Path2D 只构建一次，5 层描边复用）
    const coastPath = new Path2D();
    for (const path of geo.coast) traceBoundary(path, true, coastPath);
    g.save();
    g.strokeStyle = 'rgba(55,120,132,.09)'; g.lineWidth = 24; g.stroke(coastPath);
    g.strokeStyle = 'rgba(10,31,39,.80)'; g.lineWidth = 5.6; g.stroke(coastPath);
    g.strokeStyle = 'rgba(202,188,152,.36)'; g.lineWidth = 2.4; g.stroke(coastPath);
    g.strokeStyle = 'rgba(130,152,146,.17)'; g.lineWidth = 1.3; g.stroke(coastPath);
    g.strokeStyle = 'rgba(4,11,15,.46)'; g.lineWidth = .8; g.stroke(coastPath);
    g.restore();
    strokeSmooth(geo.inner, 'rgba(4,9,12,.46)', 1.05, null, g, 1);

    // 海洋题字直接烘进底图，随地图一起缩放平移
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 34px "Cinzel", Georgia, serif';
    g.fillStyle = 'rgba(196,224,228,.11)';
    g.fillText('OCEANUS BOREALIS', WORLD_W * .42, WORLD_H * .07);
    g.font = '600 27px "Cinzel", Georgia, serif';
    g.fillStyle = 'rgba(196,224,228,.10)';
    g.fillText('MARE MERIDIANUM', WORLD_W * .50, WORLD_H * .955);
    g.save();
    g.translate(WORLD_W * .028, WORLD_H * .56);
    g.rotate(-Math.PI / 2);
    g.fillText('MARE OCCIDENTALE', 0, 0);
    g.restore();

    _nationBake = { key, canvas: cv };
    return cv;
  }

  function nationClampView() {
    const v = _nationView;
    const padX = v.mobile ? 10 : 16, padY = v.mobile ? 8 : 12;
    const stW = v.availW, stH = v.stageBottom - v.topH;
    const lw = v.bw * v.scale, lh = v.bh * v.scale;
    if (lw <= stW - padX * 2) v.ox = (stW - lw) / 2 - v.minX * v.scale;
    else v.ox = clamp(v.ox, stW - padX - v.maxX * v.scale, padX - v.minX * v.scale);
    if (lh <= stH - padY * 2) v.oy = v.topH + padY + (stH - padY * 2 - lh) / 2 - v.minY * v.scale;
    else v.oy = clamp(v.oy, v.stageBottom - padY - v.maxY * v.scale, v.topH + padY - v.minY * v.scale);
  }

  function nationZoomAt(sx, sy, factor) {
    const v = _nationView;
    if (!v.bw) return;
    const vs = _nationView.stageBottom - _nationView.topH;
    const maxScale = Math.max(v.fitScale * 5, 2.6);
    const ns = clamp(v.scale * factor, v.fitScale, maxScale);
    if (Math.abs(ns - v.scale) < 1e-5) return;
    const wx = (sx - v.ox) / v.scale, wy = (sy - v.oy) / v.scale;
    v.ox = sx - wx * ns; v.oy = sy - wy * ns; v.scale = ns;
    v.interacted = ns > v.fitScale * 1.02;
    if (!v.interacted) { v.ox = v.fitOx; v.oy = v.fitOy; }
    nationClampView();
    showNationTooltip(null);
    scheduleNationPreview();
  }

  function resetNationView() {
    const v = _nationView;
    v.scale = v.fitScale; v.ox = v.fitOx; v.oy = v.fitOy; v.interacted = false;
    showNationTooltip(null);
    scheduleNationPreview();
  }

  function nationCenterWorld() {
    const v = _nationView;
    return { x: v.availW / 2, y: (v.topH + v.stageBottom) / 2 };
  }

  function drawNationPreview() {
    const cv = $('#nationMap');
    if (!cv || !preview) return;
    if ($('#nationScreen').classList.contains('hidden')) return;
    const dpr2 = Math.min(1.5, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    if (cv.width !== Math.round(w * dpr2) || cv.height !== Math.round(h * dpr2)) {
      cv.width = Math.round(w * dpr2); cv.height = Math.round(h * dpr2);
    }
    const g = cv.getContext('2d');
    g.setTransform(dpr2, 0, 0, dpr2, 0, 0);

    const mobile = window.innerWidth <= 860;
    const panelW = nationPanelWidth();
    const availW = Math.max(300, w - panelW);
    const topH = mobile ? 76 : 100;
    const stageBottom = mobile ? h * 0.54 - 4 : h;
    const geo = nationGeoCache();
    const { minX, minY, maxX, maxY } = geo.bounds;
    const bw = Math.max(300, maxX - minX), bh = Math.max(240, maxY - minY);
    const padX = mobile ? 14 : 56, padTop = mobile ? 10 : 28, padBot = mobile ? 10 : 40;
    const fitScale = Math.min((availW - padX * 2) / bw, (stageBottom - topH - padTop - padBot) / bh);
    const fitOx = (availW - bw * fitScale) / 2 - minX * fitScale;
    const fitOy = topH + padTop + (stageBottom - topH - padTop - padBot - bh * fitScale) / 2 - minY * fitScale;
    const seedKey = preview.seed + '|' + preview.provinces.length;
    const fresh = !_nationView.bw || _nationView.seedKey !== seedKey || !_nationView.interacted;
    Object.assign(_nationView, { fitScale, fitOx, fitOy, minX, minY, maxX, maxY, bw, bh, availW, topH, stageBottom, mobile, seedKey });
    if (fresh) { _nationView.scale = fitScale; _nationView.ox = fitOx; _nationView.oy = fitOy; _nationView.interacted = false; }
    nationClampView();
    const scale = _nationView.scale, ox = _nationView.ox, oy = _nationView.oy;

    const glow = $('#nationGlow');
    if (glow && (glow.width !== Math.round(w * dpr2) || glow.height !== Math.round(h * dpr2))) {
      glow.width = Math.round(w * dpr2); glow.height = Math.round(h * dpr2);
    }
    const paintHighlight = () => {
      if (!glow) return;
      const gg = glow.getContext('2d');
      gg.setTransform(dpr2, 0, 0, dpr2, 0, 0);
      gg.clearRect(0, 0, w, h);
      gg.save();
      gg.translate(ox, oy);
      gg.scale(scale, scale);
      drawNationHighlight(gg, nationHighlight, scale);
      gg.restore();
    };

    g.clearRect(0, 0, w, h);
    const bg = g.createRadialGradient(w * .42, h * .44, 20, w * .48, h * .5, Math.max(w, h) * .78);
    bg.addColorStop(0, '#224c57');
    bg.addColorStop(.50, '#112c36');
    bg.addColorStop(1, '#050f16');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    // 海面经纬网
    g.strokeStyle = 'rgba(190,214,214,.035)';
    g.lineWidth = .7;
    for (let x = 0; x < w; x += 52) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y < h; y += 52) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }

    // 底图：一次贴图完成缩放与平移
    const bake = nationBakeCanvas();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium';
    g.save();
    g.translate(ox, oy);
    g.scale(scale, scale);
    g.drawImage(bake, 0, 0, WORLD_W, WORLD_H);
    // 首都星
    for (const n of Object.values(preview.nations)) {
      if (!n || n.capital == null) continue;
      const p = preview.provinces[n.capital];
      if (!p) continue;
      const ctr = worldCenter(p.c, p.r);
      const s = 1 / scale;
      const selected = n.id === nationHighlight;
      g.beginPath(); g.arc(ctr.x, ctr.y, (selected ? 7.4 : 5.0) * s, 0, Math.PI * 2);
      g.fillStyle = 'rgba(6,11,13,.72)'; g.fill();
      g.strokeStyle = selected ? 'rgba(248,226,170,.8)' : 'rgba(232,206,150,.42)';
      g.lineWidth = .9 * s; g.stroke();
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = (i % 2 ? (selected ? 2.6 : 1.7) : (selected ? 5.8 : 3.8)) * s;
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const px = ctr.x + Math.cos(a) * rr, py = ctr.y + Math.sin(a) * rr;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = selected ? 'rgba(250,230,180,.98)' : 'rgba(236,214,164,.78)';
      g.fill();
    }
    g.restore();

    // 罗盘（屏幕右下）
    const cx = Math.min(availW - 62, w - 56), cy = h - 68;
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = 'rgba(214,182,120,.34)';
    g.fillStyle = 'rgba(214,182,120,.30)';
    g.lineWidth = .8;
    g.beginPath(); g.arc(0, 0, 25, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(0, 0, 17, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const r1 = i % 2 ? 17 : 25, r2 = i % 2 ? 21 : 32;
      g.beginPath();
      g.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      g.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0, -28); g.lineTo(5, 0); g.lineTo(0, 7); g.lineTo(-5, 0); g.closePath(); g.fill();
    g.font = '600 9px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('N', 0, -36);
    g.restore();

    // 缩放控件状态
    const zin = $('#nationZoomIn'), zout = $('#nationZoomOut'), zreset = $('#nationZoomReset');
    if (zout) zout.disabled = scale <= fitScale * 1.01;
    if (zin) zin.disabled = scale >= Math.max(fitScale * 5, 2.6) * 0.99;
    if (zreset) zreset.disabled = !_nationView.interacted;

    paintHighlight();
    layoutNationMarkers();
  }

  function drawNationHighlight(g, hl, scale) {
    if (!hl) return;
    g.save();
    g.beginPath();
    for (const cell of preview.cells) {
      if (!cell.land || cell.pid < 0) continue;
      const p = preview.provinces[cell.pid];
      if (!p || p.owner !== hl) continue;
      const ctr = worldCenter(cell.c, cell.r);
      addHexPath(g, ctr.x, ctr.y, HEX + .5);
    }
    g.clip();
    g.fillStyle = 'rgba(247,220,158,.13)';
    g.fillRect(0, 0, WORLD_W, WORLD_H);
    g.restore();

    const gold = ownerBorderSegs(preview, hl);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.save();
    g.shadowColor = 'rgba(246,218,154,.55)';
    g.shadowBlur = 10 / scale;
    strokeSmooth(gold, 'rgba(246,218,154,.24)', 7, null, g, scale);
    g.restore();
    strokeSmooth(gold, 'rgba(248,224,170,.98)', 2.6, null, g, scale);

    const n = preview.nations[hl];
    const p = n && n.capital != null ? preview.provinces[n.capital] : null;
    if (p) {
      const ctr = worldCenter(p.c, p.r);
      const s = 1 / scale;
      g.beginPath(); g.arc(ctr.x, ctr.y, 8 * s, 0, Math.PI * 2);
      g.fillStyle = 'rgba(6,11,13,.72)'; g.fill();
      g.strokeStyle = 'rgba(248,226,170,.8)'; g.lineWidth = .9 * s; g.stroke();
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = (i % 2 ? 2.8 : 6.2) * s;
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const px = ctr.x + Math.cos(a) * rr, py = ctr.y + Math.sin(a) * rr;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = 'rgba(250,230,180,.98)'; g.fill();
    }
  }

  const MAJOR_IDS = new Set(D.NATIONS.slice(0, 24).map(n => n.id));
  function layoutNationMarkers() {
    const box = $('#nationMarkers');
    if (!box) return;
    const v = _nationView;
    const mobile = v.mobile;
    const placed = [];
    const maxX = v.availW - (mobile ? 8 : 22);
    const minY = v.topH + (mobile ? 12 : 20);
    const maxY = v.stageBottom - (mobile ? 10 : 18);
    // 四十四国（含两座岛国与两座单省城邦）：按国力与选中状态优先排布，放不下的盾徽暂时隐藏，放大后自然浮现
    const els = Array.from(box.querySelectorAll('.nation-marker'));
    els.sort((a, b) => {
      if (a.dataset.nation === pickedNation) return -1;
      if (b.dataset.nation === pickedNation) return 1;
      return Number(b.dataset.weight) - Number(a.dataset.weight);
    });
    let shown = 0;
    const padX = mobile ? 13 : 26;
    for (const el of els) {
      const c = _nationCenters[el.dataset.nation];
      if (!c) { el.style.display = 'none'; continue; }
      const minor = el.classList.contains('minor');
      let x = v.ox + c.x * v.scale;
      let y = v.oy + c.y * v.scale;
      const visible = x > (mobile ? 26 : 48) && x < maxX - (mobile ? 8 : 24) && y > minY && y < maxY;
      if (!visible) { el.style.display = 'none'; continue; }
      x = clamp(x, mobile ? 32 : 60, maxX - (mobile ? 12 : 30));
      const baseY = clamp(y, minY, maxY);
      const offs = [0, -23, 23, -46, 46, -69, 69, -92, 92, -115, 115, -138, 138, -161, 161];
      const hitX = mobile ? (minor ? 24 : 32) : (minor ? 40 : 80);
      const hitY = mobile ? (minor ? 18 : 24) : (minor ? 22 : 23);
      let bestY = null;
      for (let attempt = 0; attempt < offs.length; attempt++) {
        const ty = clamp(baseY + offs[attempt], minY, maxY);
        const hit = placed.some(q => Math.abs(q.x - x) < (q.minor && minor ? Math.min(hitX, 38) : hitX) && Math.abs(q.y - ty) < hitY);
        if (!hit) { bestY = ty; break; }
      }
      if (bestY === null) { el.style.display = 'none'; continue; }
      placed.push({ x, y: bestY, minor });
      el.style.display = '';
      el.style.left = Math.round(x) + 'px';
      el.style.top = Math.round(bestY) + 'px';
      shown++;
    }
    box.dataset.shown = shown;
  }

  function renderNationMarkers() {
    const box = $('#nationMarkers');
    if (!box || !preview) return;
    _nationCenters = {};
    // V24：一次扫过 6 万格汇总各国中心/省数/发展度（原先 44 国各扫一遍 ≈ 260 万次循环）
    const geo = ensureGeo(preview);
    const agg = {};
    const provsAll = preview.provinces, cellsAll = preview.cells, cxA = geo.cx, cyA = geo.cy;
    for (let i = 0; i < cellsAll.length; i++) {
      const cell = cellsAll[i];
      if (!cell.land || cell.pid < 0) continue;
      const p = provsAll[cell.pid];
      if (!p) continue;
      let a = agg[p.owner];
      if (!a) a = agg[p.owner] = { x: 0, y: 0, n: 0, provs: 0, dev: 0 };
      a.x += cxA[i]; a.y += cyA[i]; a.n++;
    }
    for (let i = 0; i < provsAll.length; i++) {
      const p = provsAll[i];
      let a = agg[p.owner];
      if (!a) a = agg[p.owner] = { x: 0, y: 0, n: 0, provs: 0, dev: 0 };
      a.provs++; a.dev += p.dev || 0;
    }
    box.innerHTML = D.NATIONS.map((def, idx) => {
      const n = preview.nations[def.id];
      if (!n) return '';
      const a = agg[def.id] || { x: 0, y: 0, n: 0, provs: 0, dev: 0 };
      const x = a.n ? a.x / a.n : 0, y = a.n ? a.y / a.n : 0;
      _nationCenters[def.id] = { x, y };
      const prov = a.provs, dev = a.dev;
      const minor = def.tier === 'tiny';
      const w = def.enclave ? 0.045 : def.weight;
      return `<button class="nation-marker${minor ? ' minor' : ''}${def.enclave ? ' enclave' : ''}${pickedNation === def.id ? ' selected' : ''}" data-nation="${def.id}" data-weight="${w}" title="${def.name} · ${prov} 省">
        <span class="flag" style="background:${def.color}"><span>${def.emblem}</span></span>
        <span class="nm-copy"><span class="nm-name">${def.short}</span><span class="nm-meta">${prov} 省 · ${dev} 发展</span></span>
      </button>`;
    }).join('');
    layoutNationMarkers();
  }

  function setNationHighlight(id) {
    if (nationHighlight === id) return;
    nationHighlight = id;
    $$('.nation-marker').forEach(b => b.classList.toggle('hot', b.dataset.nation === id));
    scheduleNationPreview();
  }

  function showNationSelect() {
    if (!preview) preview = E.newGame(null, SEED);
    $('#startScreen').classList.add('hidden');
    $('#nationScreen').classList.remove('hidden');
    mode = 'menu';
    pickedNation = null;
    nationHighlight = null;
    _nationView.interacted = false;
    $('#nationDetail').innerHTML = nationOverview();
    renderNationMarkers();
    dirty = true;
    scheduleNationPreview();
  }

  function pickNation(id) {
    if (!id || !preview.nations[id]) return;
    showNationTooltip(null);
    pickedNation = id;
    nationHighlight = id;
    $$('.nation-marker').forEach(c => {
      const on = c.dataset.nation === id;
      c.classList.toggle('selected', on);
      c.classList.toggle('hot', on);
    });
    const def = D.NATIONS.find(n => n.id === id);
    const n = preview.nations[id];
    const prov = E.provincesOf(preview, id).length;
    const dev = E.totalDev(preview, id);
    const diff = Math.max(1, Math.min(3, def.difficulty || 1));
    const stars = '★'.repeat(diff) + '☆'.repeat(3 - diff);
    const tierLabel = def.enclave ? '单省城邦' : ({ super: '超级大国', large: '区域强国', normal: '普通国家', tiny: '极小国家' })[def.tier] || '国家';
    const ftree = E.ensureFocusTree(preview, n);
    const ruler = n.ruler;
    $('#nationDetail').innerHTML = `<div class="nd-left">
        <span class="flag lg" style="background:${def.color}"><span>${def.emblem}</span></span>
        <div>
          <div class="nd-name">${def.name}</div>
          <div class="nd-house">${def.dynasty || ''}</div>
          <div class="nd-bonus"><span class="tier-badge t-${def.tier}${def.enclave ? ' enclave' : ''}">${tierLabel}</span> 难度 ${stars} · 国力 #${E.ranking(preview).findIndex(r => r.id === id) + 1}</div>
        </div>
      </div>
      <div class="nd-info">
        <div class="nd-desc">${def.desc}</div>
        <div class="nd-bonus">国家理念：${def.bonus}</div>
        <div class="nd-tags"><span class="chip">${(D.GOVERNMENTS[def.government] || {}).name || ''}</span><span class="chip">${(D.RELIGIONS[def.religion] || {}).name || ''}</span><span class="chip">${def.ideas[0].name}</span></div>
        <div class="nd-focus"><span class="nd-focus-icon">⚑</span><span><b>国策树 · ${ftree.packLabel} · 共 27 项</b>${ftree.branches.map(b => `${b.icon} ${b.name}`).join(' · ')} · 👑 两项互斥终章<em>5 分支 × 5 级 + 国运终章 · ${ftree.trait}</em></span></div>
        <div class="nd-ruler">君主 ${ruler ? ruler.name + ' · ' + ruler.age + ' 岁' : '空缺'} · 王储 ${n.heir ? n.heir.name : '空缺'}</div>
        <div class="nd-stats">
          <span><b>${prov}</b> 省份</span><span><b>${dev}</b> 发展度</span><span><b>${E.regimentsOf(preview, def.id)}</b> 团兵力</span><span><b>${n.treasury}</b> 金币</span>
        </div>
      </div>
      <div class="nd-start"><button class="btn primary" data-act="start-nation">开始统治</button></div>`;
    $('#nationDetail').scrollTop = 0;
    dirty = true;
    scheduleNationPreview();
  }

  function startGame(id) {
    if (!id) return;
    pickedNation = null;
    nationHighlight = null;
    // V24：直接接管选国界面的预览国家（同一份地图与随机君主/关系），不再二次耗时生成整张新地图
    const base = preview || E.newGame(null, SEED);
    preview = null;
    base.playerId = id;
    E.refreshAdvisorPool(base, id);
    state = base;
    state.speed = 0;
    state.version = 12;
    state.timeline = state.timeline || [];
    state.sandbox = false;
    state.deadShown = false;
    state.endShown = false;
    mode = 'game';
    selectedProv = null; selectedArmy = null; selectedNavy = null; selectedZone = null; moveMode = false;
    activeTab = 'nation';
    $$('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === 'nation'));
    $('#startScreen').classList.add('hidden');
    $('#nationScreen').classList.add('hidden');
    document.body.classList.remove('pre-game');
    closeSheets();
    setActiveTab('nation');
    setTimeout(() => { resize(); fitView(); }, 30);
    setTimeout(() => { resize(); fitView(); }, 180);
    // 释放选国界面的大幅烘焙画布，避免手机端同时驻留两份全图纹理
    _nationBake = { key: '', canvas: null };
    refresh();
    showIntro();
    if (soundOn) startAmbient();
  }

  function backToMenu() {
    state = null;
    mode = 'menu';
    document.body.classList.add('pre-game');
    closeSheets();
    document.body.classList.remove('right-overlay');
    $('#rightPanel').classList.add('hidden');
    $('#startScreen').classList.remove('hidden');
    $('#nationScreen').classList.add('hidden');
    $('#modalRoot').innerHTML = '';
    updateAlerts();
    isModal = false;
    selectedProv = null; selectedArmy = null;
    nationHighlight = null;
    renderStart();
    dirty = true;
  }

  function saveGame(silent) {
    if (!state) return;
    try {
      state.savedAt = Date.now();
      localStorage.setItem(SAVE_MANUAL, JSON.stringify({ t: Date.now(), data: E.packState(state) }));
      if (!silent) toast('游戏已保存', 'good');
    } catch (e) {
      if (!silent) toast('保存失败：存储空间不足', 'bad');
    }
  }
  function autoSave() {
    if (!state) return;
    try {
      state.savedAt = Date.now();
      localStorage.setItem(SAVE_AUTO, JSON.stringify({ t: Date.now(), data: E.packState(state) }));
    } catch (e) { /* ignore */ }
  }
  function latestSave() {
    let best = null;
    for (const k of [SAVE_AUTO, SAVE_MANUAL, ...LEGACY_SAVES]) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      try {
        const o = JSON.parse(raw);
        if (!o.data || (o.data.version !== 12 && o.data.version !== 11)) continue;
        if (!best || (o.t || 0) > (best.t || 0)) best = o;
      } catch (e) { /* ignore */ }
    }
    return best;
  }
  function loadLatest() {
    const o = latestSave();
    if (!o || !o.data) { toast('没有可用的存档', 'bad'); return; }
    if (!o.data || (o.data.version !== 12 && o.data.version !== 11)) { toast('旧大陆地图的存档不兼容，请开始新游戏', 'bad'); return; }
    state = E.upgradeState(E.unpackState(o.data));
    _nationBake = { key: '', canvas: null };
    state.speed = 0;
    E.invalidateMods(state);
    state.timeline = state.timeline || [];
    state.prices = state.prices || {};
    for (const gid in D.TRADE_GOODS) if (!state.prices[gid]) state.prices[gid] = 1;
    state.pendingOffers = state.pendingOffers || [];
    state.eventQueue = state.eventQueue || [];
    state.sandbox = state.sandbox || false;
    state.deadShown = state.deadShown || false;
    state.endShown = state.endShown || false;
    mode = 'game';
    selectedProv = null; selectedArmy = null; selectedNavy = null; selectedZone = null; moveMode = false;
    $('#startScreen').classList.add('hidden');
    $('#nationScreen').classList.add('hidden');
    $('#modalRoot').innerHTML = '';
    isModal = false;
    document.body.classList.remove('pre-game');
    setTimeout(() => { resize(); fitView(); }, 30);
    refresh();
    toast('存档已读取', 'good');
  }

  /* ---------------- 提示 ---------------- */
  function drainToasts() {
    if (!state || !state.toasts) return;
    for (const t of state.toasts) toast(t.text, t.type);
    state.toasts = [];
  }
  function toast(text, type) {
    if (!text) return;
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .35s, transform .35s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(() => el.remove(), 380);
    }, 4200);
    while (box.children.length > 4) box.firstChild.remove();
  }

  /* ---------------- 氛围音乐与音效 ---------------- */
  let audioCtx = null, ambientNodes = null, soundOn = false;
  function ensureAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function startAmbient() {
    if (!soundOn) return;
    const ac = ensureAudio();
    if (!ac || ambientNodes) return;
    const master = ac.createGain();
    master.gain.value = 0.0;
    master.connect(ac.destination);
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 0.6;
    filter.connect(master);
    const freqs = [55, 82.5, 110, 164.8];
    const oscs = [];
    for (const f of freqs) {
      const o = ac.createOscillator();
      o.type = f === 164.8 ? 'triangle' : 'sine';
      o.frequency.value = f;
      const g = ac.createGain();
      g.gain.value = f === 164.8 ? 0.012 : 0.035;
      const lfo = ac.createOscillator(); lfo.frequency.value = 0.035 + Math.random() * 0.05;
      const lg = ac.createGain(); lg.gain.value = 0.012;
      lfo.connect(lg); lg.connect(g.gain); lfo.start();
      o.connect(g); g.connect(filter); o.start();
      oscs.push(o, lfo);
    }
    master.gain.linearRampToValueAtTime(0.55, ac.currentTime + 4);
    ambientNodes = { master, oscs };
  }
  function stopAmbient() {
    if (!ambientNodes || !audioCtx) return;
    try {
      ambientNodes.master.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.8);
      const nodes = ambientNodes;
      setTimeout(() => { nodes.oscs.forEach(o => { try { o.stop(); } catch (e) {} }); }, 900);
    } catch (e) {}
    ambientNodes = null;
  }
  function toggleSound() {
    soundOn = !soundOn;
    const b = $('#btnSound');
    if (b) b.classList.toggle('on', soundOn);
    if (soundOn) { startAmbient(); toast('氛围音乐已开启', 'info'); }
    else { stopAmbient(); toast('氛围音乐已关闭', 'info'); }
  }
  function clickSound() {
    if (!soundOn) return;
    const ac = ensureAudio();
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(340, ac.currentTime);
    o.frequency.exponentialRampToValueAtTime(190, ac.currentTime + 0.06);
    g.gain.setValueAtTime(0.028, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.09);
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.1);
  }

  /* ---------------- 主循环 ---------------- */
  function frame(ts) {
    const dt = Math.min(0.25, lastTs ? (ts - lastTs) / 1000 : 0);
    lastTs = ts;
    if (state && state.speed > 0 && !isModal) {
      tickTimer += dt;
      const interval = [0, 0.78, 0.36, 0.14][state.speed] || 0.5;
      let steps = 0;
      // 每帧最多追赶 2 个回合：即使某回合恰逢会战/结算，也不会把 4 回合垒成一次长卡顿
      while (tickTimer >= interval && steps < 2) {
        tickTimer -= interval;
        try { E.tick(state); } catch (err) { console.error(err); }
        afterTick();
        steps++;
        if (isModal) break;
      }
    }
    if (dirty) { draw(); dirty = false; }
    requestAnimationFrame(frame);
  }

  let _lastPanelAt = 0;
  function afterTick() {
    if (!state) return;
    pruneHiddenSelection();
    drainToasts();
    renderTop();
    // 3 倍速下每 0.14s 一回合：左右面板（整块 innerHTML）合并到约 4 次/秒，避免每回合重建 DOM 造成长帧
    const now = performance.now();
    if (state.speed < 3 || now - _lastPanelAt >= 320) {
      _lastPanelAt = now;
      renderLeft();
      renderRight();
      updateAlerts();
      updateHint();
      if (focusBoardOpen) renderFocusBoard(true);
    }
    dirty = true;
    if (state.turn % 12 === 0) autoSave();
    if (state.eventQueue.length) showNextEvent();
    else if (state.pendingOffers.length && !isModal) showOffer(state.pendingOffers[0]);
    else if (state.finished && !state.endShown) showEnd();
    else {
      const pn = state.nations[state.playerId];
      if (pn && !pn.alive && !state.deadShown) showDeath();
    }
  }

  window.__throne = {
    get state() { return state; },
    get preview() { return preview; },
    get hoverCell() { return hoverCell; },
    get moveMode() { return moveMode; },
    get focusBoardOpen() { return focusBoardOpen; },
    start(id) { startGame(id); },
    selectProvince(id) { selectProvinceById(id); },
    selectArmy(id) { if (state) selectArmyById(id); },
    selectNavy(id) { if (state) selectNavyById(id); },
    selectZone(id) { if (state) selectZoneById(id); },
    tick(n) { if (!state) return; for (let i = 0; i < (n || 1); i++) { E.tick(state); afterTick(); } refresh(); },
    save() { saveGame(true); },
    load() { loadLatest(); },
    pick(id) { pickNation(id); },
    view() { return { ...view, W, H }; },
    redraw() { dirty = true; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();