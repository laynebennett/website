/* ============================================
   PORTFOLIO — script.js
   Handles: collage layout + float animation,
   page transitions, scroll fade-in.
   ============================================ */

/* ─── Global State ──────────────────────────── */
/* All motion runs on real elapsed time, not frame count, so it moves at the
   same speed on 30, 60 or 144 fps screens. Speeds are tuned to what they
   were at 60 fps. FRAME_MS converts elapsed milliseconds to "60 fps frames". */
const FRAME_MS = 1000 / 60;

/* Parallax strength: thumbnails lag the scroll by this fraction (keep in sync with styles.css) */
const PARALLAX = 0.5;
const T0 = performance.now();

/* Phone height lock: measure the screen height once and size the landing area
   from it (--app-h in styles.css), so the address bar sliding away while
   scrolling never resizes the layout. Re-measured only when the width
   changes (rotating the phone), which the address bar never does. */
const APP_H = (function () {
  let width = window.innerWidth;
  const set = () => document.documentElement.style.setProperty('--app-h', window.innerHeight + 'px');
  set();
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    set();
  });
  return { refresh: set };
})();

/* Float animation clock: same value the old per-frame tick gave at 60 fps */
function floatTime() {
  return ((performance.now() - T0) / FRAME_MS) * 0.00042;
}

/* Layout editor: open index.html?edit to drag thumbnails into place.
   Float, throw physics and parallax are switched off while editing.
   Only works on a local dev server; on the live site ?edit is ignored. */
const IS_LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const EDIT_MODE = IS_LOCAL && new URLSearchParams(location.search).has('edit');

/* ────────────────────────────────────────────── */
/*  COLLAGE LAYOUT & FLOAT ANIMATION              */
/* ────────────────────────────────────────────── */

/*
 * Layout modes (keep these media queries in sync with styles.css):
 *   desktop  wider than 768px: positions from data-bx / data-by (px from center)
 *   phone    768px wide or less: positions from data-mbx / data-mby, designed
 *            on a 390×844 phone and scaled to the actual screen
 *   grid     shorter than 500px (landscape phones): plain CSS grid, no motion
 */
const GRID_MQ  = window.matchMedia('(max-height: 499px)');
const PHONE_MQ = window.matchMedia('(max-width: 768px)');
const PHONE_REF = { w: 390, h: 844 };   // screen the phone layout is designed on
const HEADER_H  = 58;

function layoutMode() {
  return GRID_MQ.matches ? 'grid' : PHONE_MQ.matches ? 'phone' : 'desktop';
}

/* Size of the floating area (the full-screen landing section) */
function stageSize() {
  const w = document.querySelector('.thumbs-wrapper');
  return { w: w.clientWidth, h: w.clientHeight };
}

/* Phone layout coordinates are stored for PHONE_REF and scaled to fit the
   real screen. Vertical scaling happens around the middle of the area below
   the header, so the layout keeps clear of the header on any phone height. */
function phoneScale() {
  const s = stageSize();
  return { sx: s.w / PHONE_REF.w, sy: (s.h - HEADER_H) / (PHONE_REF.h - HEADER_H) };
}
function toScreen(mode, x, y) {
  if (mode !== 'phone') return { x, y };
  const { sx, sy } = phoneScale();
  return { x: x * sx, y: HEADER_H / 2 + (y - HEADER_H / 2) * sy };
}
function toRef(mode, x, y) {
  if (mode !== 'phone') return { x, y };
  const { sx, sy } = phoneScale();
  return { x: x / sx, y: HEADER_H / 2 + (y - HEADER_H / 2) / sy };
}

/* Home positions, read once from the HTML before anything moves */
function captureHomes(thumbs) {
  thumbs.forEach(t => {
    const dx = parseFloat(t.dataset.bx) || 0, dy = parseFloat(t.dataset.by) || 0;
    const mx = parseFloat(t.dataset.mbx), my = parseFloat(t.dataset.mby);
    t._home = {
      desktop: { x: dx, y: dy },
      // No phone position yet: fall back to a shrunken desktop position
      phone: isNaN(mx) || isNaN(my) ? { x: dx * 0.3, y: dy * 0.6 } : { x: mx, y: my },
    };
  });
}

/* Shared with layout-editor.js */
window.ThumbLayout = { layoutMode, toScreen, toRef, PHONE_REF };

const S = { mode: layoutMode(), stage: null };
let floatRunning = false;


async function initCollage() {
  const thumbs = document.querySelectorAll('.project-thumb');
  if (!thumbs.length) return;

  captureHomes(thumbs);
  thumbs.forEach(thumb => {
    if (!thumb.dataset.phase) {
      thumb.dataset.phase = (Math.random() * Math.PI * 2).toFixed(4);
      thumb.dataset.spd = (0.55 + Math.random() * 0.7).toFixed(3);
    }

    // Hide immediately, before image loading finishes.
    thumb.style.opacity = '0';
  });

  S.mode = layoutMode();
  S.stage = stageSize();

  if (S.mode !== 'grid') {
    positionThumbs(thumbs);
    revealThumbs(thumbs);
  }

  if (!floatRunning && !EDIT_MODE) {
    floatRunning = true;
    animateFloat(thumbs);
  }
}


/* Resolves when an image has loaded (or failed) and is decoded */
async function imageReady(img) {
  if (!img) return;
  if (!img.complete) {
    await new Promise(resolve => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    });
  }
  if (img.naturalWidth > 0 && img.decode) await img.decode().catch(() => {});
}

/* Fade thumbnails in along the sweep. Each one appears at its turn in the
   sweep or as soon as its own image is ready, whichever is later, so one slow
   image never holds back the rest. */
function revealThumbs(thumbs) {
  const order = revealOrder(thumbs);
  const start = performance.now();
  thumbs.forEach(thumb => {
    const due = start + 160 + order.get(thumb) * 100;
    imageReady(thumb.querySelector('img')).then(() => {
      setTimeout(() => {
        thumb.style.transition = 'opacity 0.9s cubic-bezier(0.23,1,0.32,1)';
        thumb.style.opacity = '1';
      }, Math.max(0, due - performance.now()));
    });
  });
}

/*
 * Fade-in order: thumbnails appear in a sweep around the screen center,
 * based on where each one sits (not its order in the HTML), so the sweep
 * stays correct after thumbnails are added or moved.
 * REVEAL_CLOCKWISE: true = clockwise, false = counterclockwise.
 * REVEAL_START_DEG: where the sweep starts (90 = straight down,
 * 180 = left, 270 = up, 0 = right).
 */
const REVEAL_CLOCKWISE = true;
const REVEAL_START_DEG = 90;

function revealOrder(thumbs) {
  const start = (REVEAL_START_DEG * Math.PI) / 180;
  const sweep = t => {
    // Screen y points down, so increasing atan2 angle is clockwise on screen.
    const a = Math.atan2(parseFloat(t.dataset.by) || 0, parseFloat(t.dataset.bx) || 0);
    let d = (REVEAL_CLOCKWISE ? a - start : start - a) % (2 * Math.PI);
    return d < 0 ? d + 2 * Math.PI : d;
  };
  const sorted = [...thumbs].sort((p, q) => sweep(p) - sweep(q));
  return new Map(sorted.map((t, rank) => [t, rank]));
}

/* Put every thumbnail at its home position for the current layout */
function positionThumbs(thumbs, reveal = false) {
  const mode = layoutMode();
  if (mode === 'grid') return;

  thumbs.forEach(thumb => {
    const h = thumb._home[mode];
    const { x: bx, y: by } = toScreen(mode, h.x, h.y);
    const rot = parseFloat(thumb.dataset.brot) || 0;

    thumb.dataset.bx = bx;
    thumb.dataset.by = by;
    thumb.dataset.origbx = bx;
    thumb.dataset.origby = by;

    thumb.style.left = '50%';
    thumb.style.top = '50%';
    thumb.style.transform =
      `translate(calc(-50% + ${bx}px), calc(-50% + ${by}px)) rotate(${rot}deg)`;
  });

  if (reveal) {
    const order = revealOrder(thumbs);
    thumbs.forEach(thumb => {
      thumb.style.opacity = '0';
      thumb.style.transition =
        `opacity 0.9s cubic-bezier(0.23,1,0.32,1) ${160 + order.get(thumb) * 100}ms`;
      requestAnimationFrame(() => { thumb.style.opacity = '1'; });
    });
  }
}


const AMP = 10;

function floatOffset(thumb) {
  const t     = floatTime();
  const phase = parseFloat(thumb.dataset.phase) || 0;
  const spd   = parseFloat(thumb.dataset.spd)   || 1;
  return {
    fx: Math.sin(t * spd + phase)        * AMP * 0.6,
    fy: Math.cos(t * spd * 0.75 + phase) * AMP,
  };
}

function animateFloat(thumbs) {
  (function loop() {
    if (S.mode !== 'grid') {
      const t = floatTime();
      thumbs.forEach(thumb => {
        // data-hover is set for mouse hover only, so a tap on a phone
        // doesn't leave a thumbnail frozen in a "hovered" state
        if (thumb.dataset.hover || thumb.dataset.dragging || thumb.dataset.sliding) return;
        const bx    = parseFloat(thumb.dataset.bx)    || 0;
        const by    = parseFloat(thumb.dataset.by)    || 0;
        const brot  = parseFloat(thumb.dataset.brot)  || 0;
        const phase = parseFloat(thumb.dataset.phase) || 0;
        const spd   = parseFloat(thumb.dataset.spd)   || 1;
        const fx    = Math.sin(t * spd + phase)        * AMP * 0.6;
        const fy    = Math.cos(t * spd * 0.75 + phase) * AMP;
        thumb.style.transform =
          `translate(calc(-50% + ${bx + fx}px), calc(-50% + ${by + fy}px)) ` +
          `rotate(${brot + fx * 0.04}deg)`;
      });
    }
    requestAnimationFrame(loop);
  })();
}

/* Re-position on resize (debounced). Only when the floating area really
   changed size: a phone's address bar showing or hiding fires resize events
   without changing it, and shouldn't snap thrown thumbnails home. */
(function () {
  let t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const thumbs = document.querySelectorAll('.project-thumb');
      if (!thumbs.length || !thumbs[0]._home) return;
      const mode = layoutMode();
      const stage = stageSize();
      const changed = mode !== S.mode || stage.w !== S.stage.w || stage.h !== S.stage.h;
      if (!changed) return;

      // The editor works in screen pixels; reload so it starts clean
      if (EDIT_MODE) { location.reload(); return; }

      const fromGrid = S.mode === 'grid';
      S.mode = mode;
      S.stage = stage;
      positionThumbs(thumbs, fromGrid);
    }, 200);
  });
})();

/* ────────────────────────────────────────────── */
/*  DRAGGABLE THUMBNAILS + ICE PHYSICS            */
/*  Pointer events: works with mouse and touch.   */
/* ────────────────────────────────────────────── */
function initDraggable() {
  if (EDIT_MODE) return;

  const FRICTION   = 0.97;
  const BOUNCE     = 0.72;
  const MAX_V      = 45;

  document.querySelectorAll('.project-thumb').forEach(thumb => {
    let dragging = false;
    let pointerId = null;
    let slop = 4;                 // movement below this counts as a tap/click
    let startMX, startMY, startBX, startBY;
    let vx = 0, vy = 0;
    let slideRaf = null;
    const trail = [];

    // Keep the whole thumbnail (image and label) inside the floating area
    function walls() {
      const s = stageSize();
      const hw = thumb.offsetWidth / 2, hh = thumb.offsetHeight / 2;
      return {
        l: -(s.w / 2 - hw),
        r:   s.w / 2 - hw,
        t: -(s.h / 2 - hh - HEADER_H),
        b:   s.h / 2 - hh,
      };
    }

    let returnRaf    = null;
    let returnTimer  = null;

    function stopReturn() {
      if (returnRaf)   { cancelAnimationFrame(returnRaf); returnRaf = null; }
      if (returnTimer) { clearTimeout(returnTimer); returnTimer = null; }
    }

    function startReturn() {
      stopReturn();
      returnTimer = setTimeout(() => {
        // Float may have been running during the 1s delay; capture actual visual position
        // (dataset.bx is the base, float adds fx on top) so the return starts from where
        // the thumb visually is rather than jumping to the base coordinate.
        const { fx: fxNow, fy: fyNow } = floatOffset(thumb);
        const startBX = (parseFloat(thumb.dataset.bx) || 0) + fxNow;
        const startBY = (parseFloat(thumb.dataset.by) || 0) + fyNow;
        thumb.dataset.sliding = '1';
        const RETURN_MS = 1000 * FRAME_MS; // ≈16.7 s, same as before at 60 fps
        const returnStart = performance.now();
        let progress = 0;
        (function step() {
          const ox = parseFloat(thumb.dataset.origbx) || 0;
          const oy = parseFloat(thumb.dataset.origby) || 0;
          progress = Math.min((performance.now() - returnStart) / RETURN_MS, 1);
          // cubic ease-in-out
          const t = progress < 0.5
            ? 4 * progress * progress * progress
            : 1 - Math.pow(-2 * progress + 2, 3) / 2;
          const bx = startBX + (ox - startBX) * t;
          const by = startBY + (oy - startBY) * t;
          thumb.dataset.bx = bx;
          thumb.dataset.by = by;
          thumb.style.transform =
            `translate(calc(-50% + ${bx}px), calc(-50% + ${by}px)) rotate(0deg)`;
          if (progress >= 1) {
            // Subtract float offset so float resumes exactly at home position
            const { fx, fy } = floatOffset(thumb);
            thumb.dataset.bx = ox - fx;
            thumb.dataset.by = oy - fy;
            delete thumb.dataset.sliding;
            returnRaf = null;
            return;
          }
          returnRaf = requestAnimationFrame(step);
        })();
      }, 1000);
    }

    function stopSlide(adjustForFloat = true) {
      if (slideRaf) { cancelAnimationFrame(slideRaf); slideRaf = null; }
      if (adjustForFloat) {
        // Slide renders without fx/fy; subtract them so float resumes at the same visual spot
        const { fx, fy } = floatOffset(thumb);
        thumb.dataset.bx = (parseFloat(thumb.dataset.bx) || 0) - fx;
        thumb.dataset.by = (parseFloat(thumb.dataset.by) || 0) - fy;
      }
      delete thumb.dataset.sliding;
    }

    function startSlide() {
      // Pass false: at flick-start the float was paused (dragging flag blocked it),
      // so dataset.bx IS the visual position — don't subtract fx or the first frame jumps.
      stopSlide(false);
      thumb.dataset.sliding = '1';
      let last = performance.now();

      (function step() {
        // dt = elapsed time in 60 fps frames (capped so a stalled tab doesn't teleport)
        const now = performance.now();
        const dt = Math.min((now - last) / FRAME_MS, 4);
        last = now;
        const fr = Math.pow(FRICTION, dt);
        vx *= fr;
        vy *= fr;

        if (Math.abs(vx) < 0.15 && Math.abs(vy) < 0.15) { stopSlide(); startReturn(); return; }

        let bx = parseFloat(thumb.dataset.bx) || 0;
        let by = parseFloat(thumb.dataset.by) || 0;
        bx += vx * dt;
        by += vy * dt;

        const w = walls();
        if (bx < w.l) { bx = w.l; vx =  Math.abs(vx) * BOUNCE; }
        if (bx > w.r) { bx = w.r; vx = -Math.abs(vx) * BOUNCE; }
        if (by < w.t) { by = w.t; vy =  Math.abs(vy) * BOUNCE; }
        if (by > w.b) { by = w.b; vy = -Math.abs(vy) * BOUNCE; }

        thumb.dataset.bx = bx;
        thumb.dataset.by = by;
        thumb.style.transform =
          `translate(calc(-50% + ${bx}px), calc(-50% + ${by}px)) rotate(${vx * 0.06}deg)`;

        slideRaf = requestAnimationFrame(step);
      })();
    }

    // Mouse hover pauses the drift (touch has no hover)
    thumb.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') thumb.dataset.hover = '1'; });
    thumb.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') delete thumb.dataset.hover; });

    thumb.addEventListener('pointerdown', e => {
      if (e.button !== 0 || dragging || S.mode === 'grid') return;
      e.preventDefault();
      // Capture keeps the drag on this thumbnail even if the finger outruns it
      try { thumb.setPointerCapture(e.pointerId); } catch (_) { /* window listeners cover it */ }
      pointerId = e.pointerId;
      slop = e.pointerType === 'mouse' ? 4 : 8;
      stopSlide();
      stopReturn();
      dragging = true;
      startMX = e.clientX;
      startMY = e.clientY;
      // Absorb current float offset so drag starts from visual position
      const { fx, fy } = floatOffset(thumb);
      startBX = (parseFloat(thumb.dataset.bx) || 0) + fx;
      startBY = (parseFloat(thumb.dataset.by) || 0) + fy;
      thumb.dataset.bx = startBX;
      thumb.dataset.by = startBY;
      trail.length = 0;
      trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      thumb.dataset.dragging = '1';
      thumb.style.transition = 'none';
      thumb.style.zIndex = '20';
      document.body.style.userSelect = 'none';
    });

    window.addEventListener('pointermove', e => {
      if (!dragging || e.pointerId !== pointerId) return;
      const dx = e.clientX - startMX;
      const dy = e.clientY - startMY;
      thumb.dataset.bx = startBX + dx;
      thumb.dataset.by = startBY + dy;
      thumb.style.transform =
        `translate(calc(-50% + ${thumb.dataset.bx}px), calc(-50% + ${thumb.dataset.by}px)) rotate(0deg)`;
      trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (trail.length > 10) trail.shift();
    });

    function endDrag(e) {
      if (!dragging || e.pointerId !== pointerId) return;
      dragging = false;
      pointerId = null;
      thumb.style.zIndex = '';
      document.body.style.userSelect = '';

      const moved = e.type !== 'pointercancel' &&
        (Math.abs(e.clientX - startMX) > slop || Math.abs(e.clientY - startMY) > slop);

      if (moved) {
        // A drag shouldn't also open the project
        thumb.addEventListener('click',
          ev => { ev.stopImmediatePropagation(); ev.preventDefault(); },
          { capture: true, once: true });

        const now = performance.now();
        const recent = trail.filter(p => now - p.t < 80);
        if (recent.length >= 2) {
          const f = recent[0], l = recent[recent.length - 1];
          const frames = Math.max((l.t - f.t) / (1000 / 60), 1);
          vx = (l.x - f.x) / frames;
          vy = (l.y - f.y) / frames;
          const speed = Math.hypot(vx, vy);
          if (speed > MAX_V) { vx = vx / speed * MAX_V; vy = vy / speed * MAX_V; }
          if (speed > 0.5) { delete thumb.dataset.dragging; startSlide(); return; }
        }
      }
      startReturn();
      delete thumb.dataset.dragging;
    }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  });
}

/* ────────────────────────────────────────────── */
/*  PAGE TRANSITIONS                              */
/* ────────────────────────────────────────────── */
function initTransitions() {
  const overlay = document.getElementById('page-transition');
  if (!overlay) return;

  overlay.style.opacity    = '1';
  overlay.style.transition = 'opacity 0.55s cubic-bezier(0.23,1,0.32,1)';
  requestAnimationFrame(() => {
    requestAnimationFrame(() => { overlay.style.opacity = '0'; });
  });

  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-href], a[href]');
    if (!link) return;
    const href = link.dataset.href || link.getAttribute('href');
    if (!href) return;
    const isLocal  = href.endsWith('.html') || (href.startsWith('/') && !href.startsWith('//'));
    const isAnchor = href.startsWith('#');
    if (!isLocal || isAnchor) return;
    e.preventDefault();
    overlay.classList.add('active');
    setTimeout(() => { window.location.href = href; }, 440);
  });
}

/* ────────────────────────────────────────────── */
/*  SCROLL FADE-IN                                */
/* ────────────────────────────────────────────── */
function initScrollFade() {
  const targets = document.querySelectorAll('.fade-in');
  if (!targets.length) return;
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -32px 0px' });
  targets.forEach(el => obs.observe(el));
}

/* ────────────────────────────────────────────── */
/*  VIDEO PLAYER (project pages)                  */
/* ────────────────────────────────────────────── */
function initVideoPlayer() {
  const overlay = document.querySelector('.video-overlay');
  const video   = document.querySelector('.project-video');
  if (!overlay || !video) return;
  overlay.addEventListener('click', () => {
    overlay.classList.add('hidden');
    video.play();
    video.setAttribute('controls', '');
  });
  video.addEventListener('pause', () => { overlay.classList.remove('hidden'); });
  video.addEventListener('ended', () => { overlay.classList.remove('hidden'); });
}

/* ────────────────────────────────────────────── */
/*  LIGHTBOX                                      */
/* ────────────────────────────────────────────── */
function initLightbox() {
  const lb      = document.getElementById('lightbox');
  const lbImg   = document.getElementById('lightbox-img');
  const lbCap   = document.getElementById('lightbox-caption');
  const lbClose = document.getElementById('lightbox-close');
  if (!lb) return;

  function open(src, alt, caption) {
    lbImg.src = src;
    lbImg.alt = alt;
    lbCap.textContent = caption;
    lb.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function close() {
    lb.classList.remove('open');
    document.body.style.overflow = '';
  }

  document.querySelectorAll('.project-figure').forEach(fig => {
    const img = fig.querySelector('img');
    const cap = fig.querySelector('figcaption');
    if (!img) return;
    img.addEventListener('click', () => open(img.src, img.alt, cap ? cap.textContent : ''));
  });

  lbClose.addEventListener('click', close);
  lb.addEventListener('click', e => { if (e.target === lb) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}

/* ────────────────────────────────────────────── */
/*  BOOT                                          */
/* ────────────────────────────────────────────── */
window.addEventListener('pageshow', e => {
  if (e.persisted) {
    const overlay = document.getElementById('page-transition');
    if (overlay) {
      overlay.classList.remove('active');
      overlay.style.opacity = '0';
      overlay.style.pointerEvents = 'none';
    }
  }
});

document.addEventListener('DOMContentLoaded', () => {
  initCollage();
  initDraggable();
  initTransitions();
  initScrollFade();
  initVideoPlayer();
  initLightbox();

  if (EDIT_MODE && document.querySelector('.project-thumb')) {
    const ed = document.createElement('script');
    ed.src = 'layout-editor.js?v=' + Date.now();
    document.body.appendChild(ed);
  }

  const arrow  = document.querySelector('.scroll-arrow');
  const footer = document.querySelector('.footer');
  if (arrow && footer) {
    new IntersectionObserver(([entry]) => {
      arrow.classList.toggle('hidden', entry.isIntersecting);
    }, { threshold: 0.05 }).observe(footer);
  }



  // Parallax: thumbnails move at half the scroll speed.
  // Modern browsers run it in CSS (see "Parallax" in styles.css), which is
  // tied directly to the scroll position: no lag and no jitter. This JS is
  // only a fallback for browsers without CSS scroll-driven animations.
  const thumbsWrapper = document.querySelector('.thumbs-wrapper');
  const cssParallax = window.CSS && CSS.supports('animation-timeline: scroll()');

  if (thumbsWrapper && !EDIT_MODE && !cssParallax) {
    let parallaxFrame = null;

    function updateParallax() {
      parallaxFrame = null;
      thumbsWrapper.style.transform = `translate3d(0, ${window.scrollY * PARALLAX}px, 0)`;
    }

    window.addEventListener('scroll', () => {
      if (parallaxFrame === null) parallaxFrame = requestAnimationFrame(updateParallax);
    }, { passive: true });
    updateParallax();
  }


});
