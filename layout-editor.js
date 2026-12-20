/* ============================================
   LAYOUT EDITOR — layout-editor.js
   Loaded only when index.html is opened with ?edit
   (e.g. http://localhost:3001/?edit). Visitors never load it.

   Drag thumbnails to place them, then press COPY LAYOUT and
   paste the result to Claude to make the positions permanent.
   The draft is also kept in localStorage, so a refresh keeps it.

   The editor edits whichever layout the window is showing:
     desktop (wider than 768px)  -> data-bx / data-by
     phone   (768px or narrower) -> data-mbx / data-mby, in coordinates for a
             390×844 phone (scaled to the real screen, see script.js)
   ============================================ */
(function () {
  const TL = window.ThumbLayout;
  const MODE = TL ? TL.layoutMode() : 'desktop';
  const PHONE = MODE === 'phone';
  const STORE_KEY = PHONE ? 'thumbLayoutDraftPhone' : 'thumbLayoutDraft';
  const XK = PHONE ? 'mbx' : 'bx', YK = PHONE ? 'mby' : 'by';   // JSON / attribute names
  const THUMB_HALF = 78;
  const HEADER_H = 58;
  const FRAMES = [
    { w: 1280, h: 720 },
    { w: 1440, h: 900 },
    { w: 1920, h: 1080 },
  ];

  const container = document.querySelector('.collage-container');
  const thumbs = [...document.querySelectorAll('.project-thumb')];
  if (!container || !thumbs.length) return;

  if (MODE === 'grid') {
    const note = document.createElement('div');
    note.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;padding:12px;' +
      'background:#111;color:#f0ede8;border:1px solid #444;font:11px/1.5 monospace';
    note.textContent = 'Layout editor: this window is too short (under 500px), so the page shows the ' +
      'plain grid. Make the window taller to edit the phone or desktop layout.';
    document.body.appendChild(note);
    return;
  }

  // Positions currently saved in index.html (layout coordinates, not screen pixels)
  function savedPos(t) {
    const h = t._home && t._home[MODE];
    if (h) return { bx: Math.round(h.x), by: Math.round(h.y) };
    return { bx: Math.round(parseFloat(t.dataset[XK]) || 0), by: Math.round(parseFloat(t.dataset[YK]) || 0) };
  }
  const saved = new Map(thumbs.map(t => [t.dataset.href, savedPos(t)]));

  // Layout coordinates <-> screen pixels (identical on desktop, scaled on phone)
  const toScreen = (x, y) => TL ? TL.toScreen(MODE, x, y) : { x, y };
  const toRef    = (x, y) => TL ? TL.toRef(MODE, x, y)    : { x, y };

  let snap = 10;
  let selected = null;

  /* ─── Styles ─────────────────────────────── */
  const css = document.createElement('style');
  css.textContent = `
    .le-overlay { position:absolute; inset:0; z-index:2; pointer-events:none; }
    .le-overlay .le-axis-x, .le-overlay .le-axis-y { position:absolute; background:rgba(255,80,80,.35); }
    .le-axis-x { left:0; right:0; top:50%; height:1px; }
    .le-axis-y { top:0; bottom:0; left:50%; width:1px; }
    .le-grid { position:absolute; inset:0;
      background-image:linear-gradient(rgba(255,255,255,.04) 1px, transparent 1px),
                       linear-gradient(90deg, rgba(255,255,255,.04) 1px, transparent 1px);
      background-size:50px 50px; background-position:center center; }
    .le-frame { position:absolute; left:50%; top:50%; border:1px dashed rgba(120,200,255,.45);
      transform:translate(-50%,-50%); }
    .le-frame span { position:absolute; left:6px; bottom:4px; font:9px/1 'Space Mono',monospace;
      letter-spacing:.1em; color:rgba(120,200,255,.8); }
    .le-safe { position:absolute; left:50%; top:50%; border:1px solid rgba(120,200,255,.15);
      background:rgba(120,200,255,.03); }

    body.le-editing .project-thumb { cursor:move; touch-action:none; }
    body.le-editing .project-thumb:hover .thumb-img-wrap { transform:none; }
    .project-thumb.le-selected .thumb-img-wrap { outline:2px solid #ffcc33; outline-offset:3px; }
    .project-thumb.le-changed .le-badge { color:#ffcc33; }
    .le-badge { position:absolute; top:-22px; left:50%; transform:translateX(-50%);
      font:10px/1 'Space Mono',monospace; color:rgba(240,237,232,.8); background:rgba(0,0,0,.7);
      padding:4px 6px; white-space:nowrap; pointer-events:none; }

    .le-panel { position:fixed; right:16px; bottom:16px; z-index:9999; width:min(330px, calc(100vw - 32px));
      max-height:calc(100vh - 100px); overflow:auto; background:rgba(12,12,12,.94);
      border:1px solid rgba(240,237,232,.18); padding:14px; font:11px/1.5 'Space Mono',monospace;
      color:#f0ede8; backdrop-filter:blur(10px); }
    .le-panel h3 { font-size:11px; letter-spacing:.2em; margin-bottom:4px; display:flex; justify-content:space-between; }
    .le-panel h3 button { padding:0 7px; }
    .le-panel.collapsed > :not(h3) { display:none !important; }
    .le-panel.collapsed h3 { margin:0; }
    .le-panel .le-hint { color:rgba(240,237,232,.5); font-size:10px; margin-bottom:10px; }
    .le-panel table { width:100%; border-collapse:collapse; margin:8px 0 10px; }
    .le-panel td { padding:2px 4px; cursor:pointer; }
    .le-panel td.n { text-align:right; font-variant-numeric:tabular-nums; }
    .le-panel tr:hover td { background:rgba(255,255,255,.06); }
    .le-panel tr.sel td { background:rgba(255,204,51,.15); }
    .le-panel tr.chg td:first-child::before { content:'● '; color:#ffcc33; }
    .le-row { display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-top:6px; }
    .le-panel button, .le-panel select, .le-panel a.le-btn { font:inherit; font-size:10px; letter-spacing:.08em;
      background:transparent; color:#f0ede8; border:1px solid rgba(240,237,232,.3); padding:5px 9px; cursor:pointer; }
    .le-panel button:hover, .le-panel a.le-btn:hover { border-color:#f0ede8; }
    .le-panel button.primary { background:#f0ede8; color:#0b0b0b; border-color:#f0ede8; font-weight:700; }
    .le-panel select option { background:#111; }
    .le-panel textarea { width:100%; height:110px; margin-top:8px; background:#000; color:#9f9;
      border:1px solid rgba(240,237,232,.2); font:10px/1.4 monospace; display:none; }
    .le-msg { color:#9f9; font-size:10px; min-height:15px; margin-top:6px; }
  `;
  document.head.appendChild(css);
  document.body.classList.add('le-editing');

  /* ─── Guide overlay (grid, center axes, screen-size frames) ─── */
  const overlay = document.createElement('div');
  overlay.className = 'le-overlay';
  overlay.innerHTML = '<div class="le-grid"></div><div class="le-axis-x"></div><div class="le-axis-y"></div>';
  (PHONE ? [] : FRAMES).forEach(f => {
    const fr = document.createElement('div');
    fr.className = 'le-frame';
    fr.style.width = f.w + 'px';
    fr.style.height = f.h + 'px';
    fr.innerHTML = `<span>${f.w}×${f.h}</span>`;
    overlay.appendChild(fr);
  });
  // Smallest frame's safe zone: thumb centers inside it stay fully on screen at 1280×720
  const safe = document.createElement('div');
  safe.className = 'le-safe';
  const sw = FRAMES[0].w - THUMB_HALF * 2, sh = FRAMES[0].h - THUMB_HALF * 2 - HEADER_H;
  Object.assign(safe.style, {
    width: sw + 'px', height: sh + 'px',
    marginLeft: -sw / 2 + 'px', marginTop: (-FRAMES[0].h / 2 + HEADER_H + THUMB_HALF) + 'px',
  });
  if (!PHONE) overlay.appendChild(safe);
  container.prepend(overlay);

  /* ─── Thumb helpers ──────────────────────── */
  function pos(t) {
    return t._le || savedPos(t);
  }

  function place(t, bx, by) {
    bx = Math.round(bx); by = Math.round(by);
    t._le = { bx, by };
    const sc = toScreen(bx, by);
    t.dataset.bx = sc.x; t.dataset.by = sc.y;
    t.dataset.origbx = sc.x; t.dataset.origby = sc.y;
    t.style.left = '50%'; t.style.top = '50%';
    t.style.transform = `translate(calc(-50% + ${sc.x}px), calc(-50% + ${sc.y}px))`;
    t.querySelector('.le-badge').textContent = `${bx}, ${by}`;
    const s = saved.get(t.dataset.href);
    t.classList.toggle('le-changed', !s || s.bx !== bx || s.by !== by);
  }

  function labelOf(t) {
    const l = t.querySelector('.thumb-label');
    return l ? l.textContent.trim() : t.dataset.href;
  }

  thumbs.forEach(t => {
    const b = document.createElement('div');
    b.className = 'le-badge';
    t.appendChild(b);
    t.style.opacity = '1';
  });

  // Restore a draft from an earlier editing session, if any
  try {
    const draft = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (draft && Array.isArray(draft.thumbs)) {
      draft.thumbs.forEach(d => {
        const t = thumbs.find(x => x.dataset.href === d.href);
        if (t && d[XK] != null) t._le = { bx: d[XK], by: d[YK] };
      });
    }
  } catch (_) { /* ignore a corrupt draft */ }

  thumbs.forEach(t => { const p = pos(t); place(t, p.bx, p.by); });

  /* ─── Draft output ───────────────────────── */
  function layoutData() {
    return {
      layout: MODE,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      thumbs: thumbs.map(t => {
        const p = pos(t);
        return { href: t.dataset.href, label: labelOf(t), [XK]: Math.round(p.bx), [YK]: Math.round(p.by) };
      }),
    };
  }

  function persist() {
    const data = layoutData();
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
    window.__layoutDraft = data;
    renderTable();
  }

  /* ─── Dragging ───────────────────────────── */
  // Block the click-to-open-project navigation while editing
  document.addEventListener('click', e => {
    if (e.target.closest('.project-thumb')) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  function select(t) {
    if (selected) selected.classList.remove('le-selected');
    selected = t;
    if (t) t.classList.add('le-selected');
    renderTable();
  }

  thumbs.forEach(t => {
    t.addEventListener('dragstart', e => e.preventDefault());
    t.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      select(t);
      t.setPointerCapture(e.pointerId);
      const start = pos(t);
      const mx = e.clientX, my = e.clientY;
      t.style.transition = 'none';
      t.style.zIndex = '20';

      const startSc = toScreen(start.bx, start.by);
      function move(ev) {
        const r = toRef(startSc.x + (ev.clientX - mx), startSc.y + (ev.clientY - my));
        let bx = r.x, by = r.y;
        const s = ev.altKey ? 0 : snap;
        if (s) { bx = Math.round(bx / s) * s; by = Math.round(by / s) * s; }
        place(t, bx, by);
      }
      function up() {
        t.removeEventListener('pointermove', move);
        t.removeEventListener('pointerup', up);
        t.removeEventListener('pointercancel', up);
        t.style.zIndex = '';
        persist();
      }
      t.addEventListener('pointermove', move);
      t.addEventListener('pointerup', up);
      t.addEventListener('pointercancel', up);
    });
  });

  // Arrow keys nudge the selected thumb (Shift = 10px)
  document.addEventListener('keydown', e => {
    if (!selected || e.target.closest('.le-panel textarea, .le-panel select')) return;
    const step = e.shiftKey ? 10 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (e.key === 'Escape') { select(null); return; }
    if (!d) return;
    e.preventDefault();
    const p = pos(selected);
    place(selected, p.bx + d[0], p.by + d[1]);
    persist();
  });

  /* ─── Control panel ──────────────────────── */
  const panel = document.createElement('div');
  panel.className = 'le-panel';
  panel.innerHTML = `
    <h3>${PHONE ? 'PHONE' : 'DESKTOP'} LAYOUT <button class="le-min" title="Collapse">–</button></h3>
    <div class="le-hint">${PHONE
      ? `Editing the phone layout (window 768px wide or less). Numbers are for a 390×844 phone and
         scale to other phones. Drag thumbnails to move them; arrow keys nudge the selected one
         (Shift = 10). Collapse this panel to see the whole screen. Widen the window past 768px to
         edit the desktop layout instead.`
      : `Editing the desktop layout. Drag thumbnails to move them. Arrow keys nudge the selected one
         (Shift = 10px). Hold Alt while dragging to skip snapping. Blue boxes are common screen sizes.
         Thumbnails whose centers sit in the shaded area stay fully visible at 1280×720. Narrow the
         window to 768px or less to edit the phone layout.`}</div>
    <div class="le-row">
      <label>Snap <select class="le-snap">
        <option value="0">off</option><option value="5">5px</option>
        <option value="10" selected>10px</option><option value="25">25px</option>
      </select></label>
      <span class="le-vp" style="color:rgba(240,237,232,.5)"></span>
    </div>
    <table><tbody></tbody></table>
    <div class="le-row">
      <button class="primary le-copy">COPY LAYOUT</button>
      <button class="le-reset">RESET TO SAVED</button>
      <a class="le-btn" href="./">EXIT</a>
    </div>
    <textarea class="le-out" readonly></textarea>
    <div class="le-msg"></div>
  `;
  document.body.appendChild(panel);

  const tbody = panel.querySelector('tbody');
  const msg = panel.querySelector('.le-msg');
  const out = panel.querySelector('.le-out');
  const vp = panel.querySelector('.le-vp');

  function renderTable() {
    tbody.innerHTML = '';
    thumbs.forEach(t => {
      const p = pos(t);
      const tr = document.createElement('tr');
      if (t === selected) tr.className = 'sel';
      if (t.classList.contains('le-changed')) tr.classList.add('chg');
      tr.innerHTML = `<td></td><td class="n">${Math.round(p.bx)}</td><td class="n">${Math.round(p.by)}</td>`;
      tr.firstChild.textContent = labelOf(t);
      tr.addEventListener('click', () => select(t));
      tbody.appendChild(tr);
    });
    vp.textContent = `viewport ${window.innerWidth}×${window.innerHeight}`;
  }

  panel.querySelector('.le-min').addEventListener('click', e => {
    const c = panel.classList.toggle('collapsed');
    e.target.textContent = c ? '+' : '–';
  });

  panel.querySelector('.le-snap').addEventListener('change', e => { snap = +e.target.value; });

  panel.querySelector('.le-reset').addEventListener('click', () => {
    thumbs.forEach(t => { const s = saved.get(t.dataset.href); place(t, s.bx, s.by); });
    localStorage.removeItem(STORE_KEY);
    window.__layoutDraft = layoutData();
    renderTable();
    msg.textContent = 'Reset to the positions saved in index.html.';
  });

  panel.querySelector('.le-copy').addEventListener('click', async () => {
    const text = 'Update thumbnail positions:\n' + JSON.stringify(layoutData(), null, 1);
    out.value = text;
    out.style.display = 'block';
    try {
      await navigator.clipboard.writeText(text);
      msg.textContent = 'Copied. Paste it to Claude to make it permanent.';
    } catch (_) {
      out.select();
      msg.textContent = 'Clipboard blocked: copy the text above manually.';
    }
  });

  window.addEventListener('resize', renderTable);
  persist();

  // On a phone-sized window the panel covers most of the screen: start collapsed
  if (PHONE) panel.querySelector('.le-min').click();
})();
