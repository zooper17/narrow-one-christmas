// ==UserScript==
// @name         Ranks of the Realm
// @namespace    http://tampermonkey.net/
// @version      4.0.0
// @author       zooper
// @description  Medieval ranks, elo and health above your teammates, and ping, elo and rank columns on the scoreboard. The ` key shows your own tag.
// @match        https://narrow.one/*
// @match        https://www.narrow.one/*
// @match        https://staging.narrow.one/*
// @exclude      https://classic.narrow.one/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  if (window.__tierTagger) return;
  window.__tierTagger = true;

  // ---- Settings (saved as soon as you change them) ----
  const KEY = 'tierTagger'; // the mod's old name, kept so nobody loses their settings
  const defaults = {
    bg: true, outline: false, bgOpacity: 0.6, textOpacity: 1, bgColor: '#000000', size: 0.28,
    rank: true, medieval: true, elo: true, gradient: true, health: true, ping: false, fade: true, scoreboard: true, boardPing: true, own: false,
  };
  const cfg = { ...defaults };
  try {
    const old = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const name in defaults) if (typeof old[name] === typeof defaults[name]) cfg[name] = old[name];
    if (!/^#[0-9a-f]{6}$/i.test(cfg.bgColor)) cfg.bgColor = defaults.bgColor;
  } catch (e) {}
  let look = 0; // goes up when the tags need to be drawn again
  function save() {
    look++;
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  // ---- Tiers ----
  const TIERS = [
    [1000, 'HT1'], [930, 'MT1'], [860, 'LT1'], [790, 'HT2'], [720, 'MT2'], [650, 'LT2'],
    [580, 'HT3'], [510, 'MT3'], [440, 'LT3'], [370, 'HT4'], [300, 'MT4'], [230, 'LT4'],
    [160, 'HT5'], [90, 'MT5'], [0, 'LT5'], [-50, 'HT6'], [-100, 'MT6'], [-150, 'LT6'],
  ];
  // One color per rank, for both kinds of names: King = HT1, MT1 and LT1, and so on. 7 is the peasant (ST6).
  const TIER_COLORS = { 1: '#ffd700', 2: '#d9a6ff', 3: '#ffa047', 4: '#7fe9ff', 5: '#8dff7a', 6: '#ffa3cf', 7: '#c4c4c4' };
  const colorOf = (tier) => TIER_COLORS[tier === 'ST6' ? 7 : tier[2]];
  const pingColor = (ping) => ping < 80 ? '#8fe388' : ping < 160 ? '#ffd166' : '#ff9c8f';
  const TEAM_COLORS = { 1: '#e5302c', 2: '#24a3dd', 3: '#2d702f', 4: '#ffffff' };
  // The game only sends a player's elo together with their score, so everyone is at exactly 0 until something
  // happens to them. Your own last elo is remembered, so your rank is there from the start.
  const MY_ELO = 'ranksMyElo';
  let myElo = null;
  try { myElo = JSON.parse(localStorage.getItem(MY_ELO)); } catch (e) {}
  function eloOf(player) {
    if (player.elo && Number.isFinite(player.elo)) {
      if (player.hasOwnership && (!myElo || myElo.elo !== player.elo || myElo.name !== player.playerName)) {
        myElo = { name: player.playerName, elo: player.elo };
        try { localStorage.setItem(MY_ELO, JSON.stringify(myElo)); } catch (e) {}
      }
      return player.elo;
    }
    return player.hasOwnership && myElo && myElo.name === player.playerName && Number.isFinite(myElo.elo) ? myElo.elo : 0;
  }
  function tierOf(player) {
    const elo = eloOf(player);
    if (!elo) return null;
    const found = TIERS.find(([from]) => elo >= from);
    return found ? found[1] : 'ST6';
  }

  // The same six tiers with medieval names. I is the best step of a rank, III the lowest.
  const KNIGHTS = { 1: 'King', 2: 'Duke', 3: 'Baron', 4: 'Knight', 5: 'Archer', 6: 'Squire' };
  const STEPS = { H: 'I', M: 'II', L: 'III' };
  function rankName(tier) {
    if (!cfg.medieval) return tier;
    return tier === 'ST6' ? 'Peasant' : KNIGHTS[tier[2]] + ' ' + STEPS[tier[0]];
  }

  // ---- Finding the game ----
  let game = null;
  const originalBind = Function.prototype.bind;
  function spyBind(...args) {
    const o = args[0];
    try {
      if (!game && o && typeof o === 'object' && o.gameManager && o.mainMenu && o.renderer && o.cam) {
        game = o;
        // Done: give the browser its own function back (unless another mod wrapped it after us).
        if (Function.prototype.bind === spyBind) Function.prototype.bind = originalBind;
      }
    } catch (e) {}
    return Reflect.apply(originalBind, this, args);
  }
  Function.prototype.bind = spyBind;

  // ---- Drawing a tag ----
  const FONT = 'px BlueNight, Arial, Helvetica, sans-serif';
  const NAME_H = 72, BAR_H = 50, GAP = 6;
  const HEART = new Path2D('M78.92 38.154c-14.928-13.261-28.075 9.169-28.075 9.169s-12.7-21.638-27.622-8.376c-14.212 12.624-.877 25.725 5.322 32.377 6.44 6.911 21.905 13.981 21.905 13.981s15.041-7.183 21.482-14.094c6.197-6.653 21.201-20.432 6.988-33.057z');

  function rounded(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
  }

  // info: { name, tier (or null), elo (or null), color (of the rank), hp (0-20 or null), ping (or null), team }
  function drawTag(canvas, info) {
    const ctx = canvas.getContext('2d');
    const parts = [];
    if (info.tier) parts.push([rankName(info.tier).toLowerCase(), info.color, 'tier']);
    if (info.elo !== null) parts.push([(info.tier ? ' ' : '') + info.elo, info.color]);
    if (parts.length) parts.push([' | ', '#ffffff']);
    parts.push([info.name.toLowerCase(), '#ffffff']);
    if (info.ping !== null) parts.push(['  ' + info.ping + 'ms', pingColor(info.ping)]);

    ctx.font = 48 + FONT;
    const widths = parts.map(([text]) => ctx.measureText(text).width);
    const nameW = Math.ceil(widths.reduce((a, b) => a + b, 0) + 36);
    const barW = 236, hasBar = info.hp !== null;
    canvas.width = Math.max(nameW, hasBar ? barW : 0);
    canvas.height = NAME_H + (hasBar ? GAP + BAR_H : 0);
    const middle = canvas.width / 2;

    ctx.textBaseline = 'middle';
    const plate = cfg.bg && cfg.bgOpacity > 0, outline = cfg.outline;
    if (plate) {
      ctx.fillStyle = cfg.bgColor;
      ctx.globalAlpha = cfg.bgOpacity;
      rounded(ctx, middle - nameW / 2, 0, nameW, NAME_H, 16);
      if (hasBar) rounded(ctx, middle - barW / 2, NAME_H + GAP, barW, BAR_H, 14);
    }

    ctx.globalAlpha = cfg.textOpacity;
    ctx.font = 48 + FONT;
    let x = middle - nameW / 2 + 18;
    if (outline) {
      // A dark edge around the letters, easier to read without a background.
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 9;
      let edge = x;
      parts.forEach(([text], i) => { ctx.strokeText(text, edge, NAME_H / 2 + 2); edge += widths[i]; });
    }
    parts.forEach(([text, color, kind], i) => {
      ctx.fillStyle = color;
      if (kind === 'tier' && cfg.gradient && info.tier[2] === '1') {
        const shine = ctx.createLinearGradient(x, 0, x + widths[i], 0);
        shine.addColorStop(0, '#ffe566');
        shine.addColorStop(0.45, '#ffd700');
        shine.addColorStop(0.7, '#ffec8b');
        shine.addColorStop(1, '#c9a227');
        ctx.fillStyle = shine;
      }
      ctx.fillText(text, x, NAME_H / 2 + 2);
      x += widths[i];
    });

    if (hasBar) {
      const left = middle - barW / 2, y = NAME_H + GAP + BAR_H / 2, size = 32 / 68;
      ctx.save();
      ctx.translate(left + 12 - 16.9 * size, y - 59.7 * size);
      ctx.scale(size, size);
      if (outline) ctx.stroke(HEART);
      ctx.fillStyle = TEAM_COLORS[info.team] || '#ff4d6d';
      ctx.fill(HEART);
      ctx.restore();
      if (outline) {
        ctx.fillStyle = '#1a1a1a';
        rounded(ctx, left + 50, y - 12, 128, 24, 12);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      rounded(ctx, left + 54, y - 8, 120, 16, 8);
      if (info.hp > 0) {
        ctx.fillStyle = info.hp > 10 ? '#7ed957' : info.hp > 5 ? '#ffb347' : '#ff5c4d';
        rounded(ctx, left + 54, y - 8, Math.max(12, 120 * info.hp / 20), 16, 8);
      }
      ctx.font = 34 + FONT;
      ctx.textAlign = 'center';
      if (outline) ctx.strokeText(String(info.hp), left + 203, y + 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(info.hp), left + 203, y + 2);
      ctx.textAlign = 'left';
    }
    ctx.globalAlpha = 1;
  }

  // ---- Tags in the world ----
  const tags = new Map(); // player -> tag
  const shared = document.createElement('canvas');
  let kit = null; // the game's own three.js classes, so nothing extra has to be downloaded

  function baseClass(object, flag) {
    for (let p = Object.getPrototypeOf(object); p; p = Object.getPrototypeOf(p)) {
      if (Object.prototype.hasOwnProperty.call(p, flag)) return p.constructor;
    }
    return null;
  }

  function findKit(scene) {
    scene.traverse((o) => {
      if (kit || !o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const material = [].concat(o.material)[0];
      if (!material || !material.isShaderMaterial) return;
      const found = {
        Mesh: baseClass(o, 'isMesh'), Geometry: baseClass(o.geometry, 'isBufferGeometry'),
        Attribute: baseClass(o.geometry.attributes.position, 'isBufferAttribute'), Material: baseClass(material, 'isShaderMaterial'),
      };
      if (!found.Mesh || !found.Geometry || !found.Attribute || !found.Material) return;
      found.square = new found.Geometry();
      found.square.setAttribute('position', new found.Attribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
      found.square.setIndex([0, 1, 2, 0, 2, 3]);
      kit = found;
    });
  }

  function makeTag(player) {
    const picture = { isTexture: true, version: 0, clone() { return this; } };
    const uniforms = { picture: { value: picture }, size: { value: [1, 1] }, opacity: { value: 1 } };
    const material = new kit.Material({
      uniforms,
      // The tag always faces the camera and keeps a fixed size in the world.
      vertexShader: `
        uniform vec2 size;
        varying vec2 vUv;
        void main() {
          vUv = vec2(position.x + 0.5, 1.0 - position.y);
          vec4 spot = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          spot.xy += position.xy * size;
          gl_Position = projectionMatrix * spot;
        }`,
      fragmentShader: `
        uniform sampler2D picture;
        uniform float opacity;
        varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(picture, vUv) * opacity;
        }`,
      transparent: true, depthTest: true, depthWrite: false,
    });
    material.premultipliedAlpha = true;
    const mesh = new kit.Mesh(kit.square, material);
    mesh.name = 'tierTag';
    mesh.renderOrder = 30;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    // Runs right before the tag is drawn, so it never trails behind the player.
    mesh.onBeforeRender = (renderer, scene, camera) => {
      const p = player.pos, m = mesh.matrixWorld.elements, c = camera.matrixWorld.elements;
      m[12] = p.x; m[13] = p.y + 2.1; m[14] = p.z;
      const far = Math.hypot(c[12] - p.x, c[13] - p.y, c[14] - p.z);
      uniforms.opacity.value = cfg.fade ? 1 - 0.65 * Math.min(1, Math.max(0, (far - 25) / 50)) : 1;
    };
    return { mesh, uniforms, picture, texture: null, gl: null, key: '' };
  }

  function paint(tag, info) {
    drawTag(shared, info);
    const renderer = game.renderer.renderer, gl = renderer.getContext();
    if (!tag.texture || tag.gl !== gl) {
      tag.gl = gl;
      tag.texture = gl.createTexture();
      renderer.properties.get(tag.picture).__webglTexture = tag.texture;
    }
    renderer.state.bindTexture(gl.TEXTURE_2D, tag.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, shared);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    renderer.state.unbindTexture();
    const scale = cfg.size / NAME_H;
    tag.uniforms.size.value = [shared.width * scale, shared.height * scale];
  }

  function removeTag(player) {
    const tag = tags.get(player);
    tags.delete(player);
    if (tag.mesh.parent) tag.mesh.parent.remove(tag.mesh);
    tag.mesh.material.dispose();
    if (tag.texture) tag.gl.deleteTexture(tag.texture);
  }

  function updateTags() {
    const active = game.gameManager.activeGame, players = active && active.players;
    for (const player of [...tags.keys()]) if (!players || players.get(player.id) !== player) removeTag(player);
    if (!players || !game.scene) return;
    const me = active.getMyPlayer();

    for (const player of players.values()) {
      const mine = player === me;
      // Only your own team: an enemy's tag or health would give away things the game keeps hidden.
      const show = !!me && me.teamId > 0 && player.teamId === me.teamId && !player.dead && !!player.pos && (!mine || cfg.own);
      let tag = tags.get(player);
      if (!show) {
        if (tag) tag.mesh.visible = false;
        continue;
      }
      if (!kit) findKit(game.scene);
      if (!kit) return;
      if (!tag) tags.set(player, tag = makeTag(player));
      if (tag.mesh.parent !== game.scene) game.scene.add(tag.mesh);

      const info = {
        name: player.playerName || 'unknown', team: player.teamId,
        tier: cfg.rank ? tierOf(player) : null, elo: cfg.elo && tierOf(player) ? Math.round(eloOf(player)) : null,
        color: tierOf(player) ? colorOf(tierOf(player)) : null,
        hp: cfg.health && Number.isFinite(player.health) ? Math.ceil(Math.max(0, Math.min(1, player.health)) * 20 - 0.001) + 0 : null,
        ping: cfg.ping && player.ping > 0 ? Math.round(player.ping / 5) * 5 : null, // steps of 5, so it is not redrawn all the time
      };
      const key = [look, info.name, info.tier, info.elo, info.team, info.hp, info.ping].join('|');
      if (tag.key !== key) { paint(tag, info); tag.key = key; }
      tag.mesh.visible = true;
    }
  }

  // ---- Elo and rank columns on the scoreboard ----
  const boards = new WeakSet();
  // Puts the new cells in front of the last column, which is the score.
  function addCells(row, tag, cells) {
    for (const old of row.querySelectorAll('.tt-col')) old.remove();
    const last = row.lastElementChild;
    for (const [text, color, width] of cells) {
      const cell = document.createElement(tag);
      cell.className = tag === 'td' ? 'tt-col playersListItemScore' : 'tt-col';
      if (text) cell.textContent = text;
      if (color) cell.style.color = color;
      if (width) cell.style.width = width;
      last.before(cell);
    }
  }
  const rowPlayers = new WeakMap(); // table row -> player
  // The game makes one row per player, sorted by score.
  function matchRows(board) {
    const byTeam = new Map();
    for (const p of [...board.playersList.values()].sort((a, b) => b.scoreTotal - a.scoreTotal)) {
      if (!byTeam.has(p.teamId)) byTeam.set(p.teamId, []);
      byTeam.get(p.teamId).push(p);
    }
    for (const [team, list] of byTeam) {
      const rows = board.teamEls[team].tbody.children;
      if (rows.length !== list.length) continue;
      list.forEach((player, i) => {
        const name = rows[i].querySelector('.player-list-username');
        if (name && name.textContent === player.playerName) rowPlayers.set(rows[i], player);
      });
    }
  }
  const WIDTHS = { Ping: '120px', Elo: '130px', Rank: '190px' };
  function cellFor(column, player) {
    if (column === 'Ping') return player && player.ping > 0 ? [String(Math.round(player.ping)), pingColor(player.ping)] : ['-', '#c4c4c4'];
    const tier = player && tierOf(player);
    if (!tier) return ['-', '#c4c4c4'];
    return [column === 'Elo' ? String(Math.round(eloOf(player))) : rankName(tier), colorOf(tier)];
  }
  function addToScoreboard(board) {
    const columns = [];
    if (cfg.boardPing) columns.push('Ping');
    if (cfg.scoreboard && cfg.elo) columns.push('Elo');
    if (cfg.scoreboard) columns.push('Rank');
    for (const els of board.teamEls) {
      // Players without a team only have a name, so there is no place for more columns.
      if (!els || !els.tbody.children.length || els.headerRowEl.querySelectorAll('th:not(.tt-col)').length < 2) continue;
      addCells(els.headerRowEl, 'th', columns.map((name) => [name]));
      addCells(els.colGroupEl, 'col', columns.map((name) => ['', '', WIDTHS[name]]));
      for (const row of els.tbody.children) addCells(row, 'td', columns.map((name) => cellFor(name, rowPlayers.get(row))));
    }
  }
  let boardTime = 0;
  let boardLook = 0;
  function watchScoreboard() {
    const active = game.gameManager.activeGame, board = active && active.playersListDialog;
    if (!board || typeof board.updatePlayersList !== 'function') return;
    if (boards.has(board)) {
      // A setting was changed, or the ping is a second old.
      const now = performance.now();
      if (boardLook !== look || (board.visible && cfg.boardPing && now - boardTime > 1000)) {
        boardLook = look;
        boardTime = now;
        addToScoreboard(board);
      }
      return;
    }
    boards.add(board);
    const original = board.updatePlayersList;
    board.updatePlayersList = function () {
      const frozen = this.scoresFrozen, result = original.apply(this, arguments);
      try { if (!frozen) matchRows(this); addToScoreboard(this); } catch (e) { warn(e); }
      return result;
    };
    board.updatePlayersList();
  }

  let warned = false;
  function warn(error) {
    if (!warned) console.warn('[Ranks of the Realm]', error);
    warned = true;
  }

  function loop() {
    requestAnimationFrame(loop);
    if (!game) return;
    try { watchScoreboard(); updateTags(); } catch (error) { warn(error); }
  }
  requestAnimationFrame(loop);

  // ---- Your own tag: the key left of 1 (² or ` on most keyboards) or À ----
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code !== 'Backquote' && e.key !== 'à' && e.key !== 'À') return;
    const el = e.target;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return; // you are typing
    cfg.own = !cfg.own;
    save();
    const box = panel && panel.querySelector('[data-name="own"]');
    if (box) box.checked = cfg.own;
  });

  // ---- Menu ----
  let panel = null, overlay = null, button = null, placed = false;
  const ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill-rule="evenodd" d="M8 16h48a5 5 0 0 1 5 5v17a5 5 0 0 1-5 5H39l-7 9-7-9H8a5 5 0 0 1-5-5V21a5 5 0 0 1 5-5zm4 8v5h12v-5zm17 0v5h23v-5zM12 33v4h40v-4z"/></svg>');

  function closePanel() {
    if (!panel) return;
    overlay.remove();
    panel.remove();
    panel = overlay = null;
  }

  // Explains the ranks, with your own one on top when you are in a match.
  function guideText() {
    const active = game && game.gameManager.activeGame, me = active && active.players ? active.getMyPlayer() : null;
    const mine = me && tierOf(me), from = (code) => TIERS.find(([, name]) => name === code)[0];
    const cell = (code) => `<td${code === mine ? ' class="tt-mine"' : ''}>${from(code)}+</td>`;
    const rows = [1, 2, 3, 4, 5, 6].map((n) =>
      `<tr><th style="color:${TIER_COLORS[n]}">${cfg.medieval ? KNIGHTS[n] : 'tier ' + n}</th>${cell('LT' + n)}${cell('MT' + n)}${cell('HT' + n)}</tr>`).join('');
    return `
      <h2>rank guide</h2>
      <p>Elo is the game's skill number. The more elo you have, the higher your rank.</p>
      ${mine ? `<p>You have ${Math.round(eloOf(me))} elo: <b style="color:${colorOf(mine)}">${rankName(mine)}</b></p>` : ''}
      <table>
        <tr><td></td>${(cfg.medieval ? ['III', 'II', 'I'] : ['LT', 'MT', 'HT']).map((s) => `<td>${s}</td>`).join('')}</tr>
        ${rows}
        <tr><th style="color:${TIER_COLORS[7]}">${rankName('ST6')}</th><td colspan="3">below -150</td></tr>
      </table>
      <p>${cfg.medieval ? 'I is the best step of a rank, III is the lowest.' : 'HT is high, MT is middle and LT is low.'}</p>
      <div class="tt-foot"><button type="button" class="wrinkledPaper tt-button" data-go="settings">back</button></div>`;
  }

  function openPanel() {
    if (panel) { closePanel(); return; }
    overlay = document.createElement('div');
    overlay.className = 'tt-overlay';
    overlay.addEventListener('mousedown', closePanel);

    const slider = (name, text, min, max, step) =>
      `<label class="tt-row"><span>${text}</span><input type="range" data-name="${name}" min="${min}" max="${max}" step="${step}"><output></output></label>`;
    const check = (name, text) => `<label class="tt-row"><input type="checkbox" data-name="${name}"><span>${text}</span></label>`;
    panel = document.createElement('div');
    panel.className = 'wrinkledPaper tt-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Rank settings');
    panel.innerHTML = `
      <div class="tt-settings">
      <h2>ranks of the realm</h2>
      <div class="tt-preview"><canvas></canvas></div>
      ${check('bg', 'tag background')}
      ${check('outline', 'outlines')}
      ${slider('bgOpacity', 'bg opacity', 0, 1, 0.05)}
      ${slider('textOpacity', 'text opacity', 0.2, 1, 0.05)}
      ${slider('size', 'size', 0.15, 0.5, 0.01)}
      <label class="tt-row"><span>bg color</span><input type="color" data-name="bgColor"></label>
      ${check('rank', 'show rank')}
      ${check('medieval', 'medieval rank names')}
      ${check('elo', 'show elo')}
      ${check('health', 'show health')}
      ${check('ping', 'show ping')}
      ${check('gradient', 'gold shine on the top rank')}
      ${check('fade', 'fade far away tags')}
      ${check('scoreboard', 'rank and elo on the scoreboard')}
      ${check('boardPing', 'ping on the scoreboard')}
      ${check('own', 'show my own tag')}
      <div class="tt-foot">
        <button type="button" class="wrinkledPaper tt-button" data-go="guide">rank guide</button>
        <button type="button" class="wrinkledPaper tt-button" data-go="close">done</button>
      </div>
      </div>
      <div class="tt-guide" hidden></div>`;
    const settings = panel.querySelector('.tt-settings'), guide = panel.querySelector('.tt-guide');

    const preview = () => drawTag(panel.querySelector('canvas'), {
      name: 'zooper', tier: cfg.rank ? 'HT1' : null, elo: cfg.elo ? 1020 : null, color: TIER_COLORS[1], hp: cfg.health ? 14 : null, ping: cfg.ping ? 45 : null, team: 2,
    });
    for (const input of panel.querySelectorAll('[data-name]')) {
      const name = input.dataset.name, out = input.parentNode.querySelector('output');
      if (input.type === 'checkbox') input.checked = cfg[name]; else input.value = cfg[name];
      const showValue = () => { if (out) out.textContent = Number(cfg[name]).toFixed(2); };
      showValue();
      input.addEventListener('input', () => {
        cfg[name] = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
        showValue();
        save();
        preview();
      });
    }
    panel.addEventListener('click', (e) => {
      const go = e.target.dataset && e.target.dataset.go;
      if (go === 'close') closePanel();
      if (go !== 'guide' && go !== 'settings') return;
      if (go === 'guide') guide.innerHTML = guideText();
      guide.hidden = go !== 'guide';
      settings.hidden = go === 'guide';
      panel.scrollTop = 0;
    });
    document.body.append(overlay, panel);
    preview();
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });

  function addButton() {
    const menu = document.querySelector('.menu-buttons-container');
    if (!menu) return;
    const exit = [...menu.children].find((el) => /exit (?!full)/i.test(el.textContent));
    // The game adds its exit button a little later, so the place is checked again once.
    if (button && menu.contains(button) && (placed || !exit)) return;
    placed = !!exit;
    if (!button) {
      button = document.createElement('div');
      button.className = 'main-menu-button-container';
      button.innerHTML = `
        <button type="button" class="wrinkledPaper main-menu-button" aria-label="Rank settings">
          <div class="buttonImage" aria-hidden="true"></div>
        </button>
        <div class="main-menu-button-text whiteBigText blueNight">ranks</div>`;
      button.firstElementChild.style.setProperty('--wrinkled-paper-seed', String(1 + Math.floor(Math.random() * 99999)));
      button.querySelector('.buttonImage').style.backgroundImage = `url("${ICON}")`;
      button.firstElementChild.addEventListener('click', openPanel);
    }
    menu.insertBefore(button, exit || null);
  }

  function start() {
    const style = document.createElement('style');
    style.textContent = `
      .tt-overlay { position: fixed; inset: 0; z-index: 99990; background: rgba(0,0,0,.35); }
      .tt-panel { position: fixed; left: 50%; top: 50%; transform: translate(-50%,-50%); z-index: 99991; box-sizing: border-box;
        width: min(400px, 94vw); max-height: 92vh; overflow-y: auto; padding: 26px 32px; color: var(--default-text-color);
        font: lighter 20px/1 BlueNight, sans-serif; text-transform: lowercase; filter: var(--default-drop-shadow); }
      .tt-panel h2 { margin: 0 0 12px; font-size: 32px; white-space: nowrap; font-weight: lighter; }
      .tt-preview { display: flex; justify-content: center; align-items: center; height: 84px; margin-bottom: 12px; border-radius: 10px; background: #86a86b; }
      .tt-preview canvas { height: auto; max-width: 90%; max-height: 68px; }
      .tt-row { display: flex; align-items: center; gap: 10px; min-height: 28px; cursor: pointer; }
      .tt-row input { accent-color: var(--default-text-color); cursor: pointer; margin: 0; }
      .tt-row input[type=range] { flex: 1; min-width: 0; }
      .tt-row input[type=range], .tt-row input[type=color] { order: 1; }
      .tt-row input[type=checkbox] { width: 18px; height: 18px; }
      .tt-row input[type=color] { width: 48px; height: 26px; padding: 0; border: 0; background: none; }
      .tt-row:has(input[type=range]) span, .tt-row:has(input[type=color]) span { width: 110px; }
      .tt-row output { order: 2; width: 40px; text-align: right; }
      .tt-foot { display: flex; justify-content: center; gap: 12px; margin-top: 16px; }
      .tt-button { padding: 8px 24px; border: 0; cursor: pointer; color: var(--default-text-color);
        font: lighter 24px/1 BlueNight, sans-serif; text-transform: lowercase; }
      .tt-button:hover { filter: brightness(.9); }
      .tt-settings[hidden], .tt-guide[hidden] { display: none; }
      .tt-guide p { margin: 10px 0; line-height: 1.25; }
      .tt-guide table { width: 100%; border-collapse: collapse; background: rgba(0,0,0,.6); color: #fff; border-radius: 10px; }
      .tt-guide th, .tt-guide td { padding: 7px 10px; font-weight: lighter; text-align: center; }
      .tt-guide th { text-align: left; }
      .tt-guide b { padding: 1px 7px; border-radius: 5px; background: rgba(0,0,0,.6); font-weight: lighter; }
      .tt-guide .tt-mine { background: rgba(255,255,255,.28); border-radius: 6px; }
      td.tt-col { white-space: nowrap; }
      html:not(.theme-dark) td.tt-col { filter: brightness(.5) saturate(1.3); }
      .playersListTeam:has(.tt-col) { max-width: 680px; }
      .playersListHead:has(.tt-col) > th, .playersListItem:has(.tt-col) > td.playersListItemScore { padding-left: 5px; padding-right: 5px; }`;
    document.head.appendChild(style);
    addButton();
    setInterval(addButton, 1000);
    // Draw the tags again once the game's font is really there, so they never stay in Arial.
    if (document.fonts) {
      document.fonts.addEventListener('loadingdone', () => { look++; });
      document.fonts.load('48px BlueNight').then(() => { look++; }, () => {});
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
