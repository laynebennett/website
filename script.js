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
const T0 = performance.now();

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
 * [angleDeg, radiusFactor, baseRotDeg, sizeFactor]
 * All positions verified to clear the portrait's
 * horizontal footprint in the lower half of screen.
 */
const LAYOUT = [
  [ -160, 0.40,  0,  1.0 ],   // far left, mid-height
  [ -118, 0.40,   0,  1.0  ],   // upper-left
  [  -75, 0.30,  0,  1.0 ],   // top-left
  [  -32, 0.40,   0,  1.0 ],   // top
  [   40, 0.40,  0,  1.0  ],   // top-right
  [   0, 0.3,   0,  1.0 ],   // far right (clears portrait)
  [  162, 0.40,  0,  1.0  ],   // far left (clears portrait)
  [ -172, 0.2,   0,  1.0 ],   // far left, lower
  [ -172, 0.2,   0,  1.0 ],   // far left, lower
];

let floatRunning = false;


async function initCollage() {
  const thumbs = document.querySelectorAll('.project-thumb');
  if (!thumbs.length) return;

  thumbs.forEach(thumb => {
    if (!thumb.dataset.phase) {
      thumb.dataset.phase = (Math.random() * Math.PI * 2).toFixed(4);
      thumb.dataset.spd = (0.55 + Math.random() * 0.7).toFixed(3);
    }

    // Hide immediately, before image loading finishes.
    thumb.style.opacity = '0';
  });

  if (window.innerWidth <= 768) return;

  // Position thumbnails without starting their reveal.
  positionThumbs(thumbs);

  // Wait until all thumbnail images are ready.
  await waitForThumbnailImages(thumbs);

  // Start the staggered fade-in.
  positionThumbs(thumbs, true);

  if (!floatRunning && !EDIT_MODE) {
    floatRunning = true;
    animateFloat(thumbs);
  }
}


async function waitForThumbnailImages(thumbs) {
  const images = [...thumbs].flatMap(thumb =>
    [...thumb.querySelectorAll('img')]
  );

  await Promise.all(images.map(async img => {
    // Wait for the image to finish loading.
    if (!img.complete) {
      await new Promise(resolve => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    }

    // Wait for decoding where supported.
    if (img.naturalWidth > 0 && img.decode) {
      await img.decode().catch(() => {});
    }
  }));
}


async function waitForThumbnailImages(thumbs) {
  const images = [...thumbs].flatMap(thumb =>
    [...thumb.querySelectorAll('img')]
  );

  await Promise.all(images.map(async img => {
    // Wait for the image to finish loading.
    if (!img.complete) {
      await new Promise(resolve => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', resolve, { once: true });
      });
    }

    // Wait for decoding where supported.
    if (img.naturalWidth > 0 && img.decode) {
      await img.decode().catch(() => {});
    }
  }));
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

function positionThumbs(thumbs, reveal = false) {
  const refSize = Math.min(window.innerWidth, window.innerHeight);
  const order = reveal ? revealOrder(thumbs) : null;

  thumbs.forEach((thumb, i) => {
    let bx = parseFloat(thumb.dataset.bx);
    let by = parseFloat(thumb.dataset.by);
    let rot = parseFloat(thumb.dataset.brot) || 0;

    if (isNaN(bx) || isNaN(by)) {
      const [angle, rFactor, baseRot] = LAYOUT[i] || [i * 45, 0.36, 0];
      const rad = (angle * Math.PI) / 180;
      const radius = refSize * rFactor;
      bx = Math.cos(rad) * radius;
      by = Math.sin(rad) * radius;
      rot = baseRot;

      thumb.dataset.bx = bx;
      thumb.dataset.by = by;
      thumb.dataset.brot = rot;
    }

    thumb.dataset.origbx = bx;
    thumb.dataset.origby = by;

    thumb.style.left = '50%';
    thumb.style.top = '50%';
    thumb.style.transform =
      `translate(calc(-50% + ${bx}px), calc(-50% + ${by}px)) rotate(${rot}deg)`;

    if (reveal) {
      const rank = order.get(thumb);
      thumb.style.opacity = '0';
      thumb.style.transition =
        `opacity 0.9s cubic-bezier(0.23,1,0.32,1) ${160 + rank * 100}ms`;

      requestAnimationFrame(() => {
        thumb.style.opacity = '1';
      });
    }
  });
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
    if (window.innerWidth > 768) {
      const t = floatTime();
      thumbs.forEach(thumb => {
        if (thumb.matches(':hover') || thumb.dataset.dragging || thumb.dataset.sliding) return;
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

/* Re-position on resize (debounced) */
(function () {
  let t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (window.innerWidth > 768)
        positionThumbs(document.querySelectorAll('.project-thumb'));
    }, 200);
  });
})();

/* ────────────────────────────────────────────── */
/*  DRAGGABLE THUMBNAILS + ICE PHYSICS            */
/* ────────────────────────────────────────────── */
function initDraggable() {
  if (window.innerWidth <= 768 || EDIT_MODE) return;

  const FRICTION   = 0.97;
  const BOUNCE     = 0.72;
  const MAX_V      = 45;
  const THUMB_HALF = 78;
  const HEADER_H   = 58;

  document.querySelectorAll('.project-thumb').forEach(thumb => {
    let dragging = false;
    let startMX, startMY, startBX, startBY;
    let vx = 0, vy = 0;
    let slideRaf = null;
    const trail = [];

    function walls() {
      return {
        l: -(window.innerWidth  / 2 - THUMB_HALF),
        r:   window.innerWidth  / 2 - THUMB_HALF,
        t: -(window.innerHeight / 2 - THUMB_HALF - HEADER_H),
        b:   window.innerHeight / 2 - THUMB_HALF,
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

    thumb.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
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

    window.addEventListener('mousemove', e => {
      if (!dragging) return;
      const dx = e.clientX - startMX;
      const dy = e.clientY - startMY;
      thumb.dataset.bx = startBX + dx;
      thumb.dataset.by = startBY + dy;
      thumb.style.transform =
        `translate(calc(-50% + ${thumb.dataset.bx}px), calc(-50% + ${thumb.dataset.by}px)) rotate(0deg)`;
      trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (trail.length > 10) trail.shift();
    });

    window.addEventListener('mouseup', e => {
      if (!dragging) return;
      dragging = false;
      thumb.style.zIndex = '';
      document.body.style.userSelect = '';

      const moved = Math.abs(e.clientX - startMX) > 4 || Math.abs(e.clientY - startMY) > 4;
      if (!moved) {
        startReturn();
      }

      if (moved) {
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
        startReturn();
      }

      delete thumb.dataset.dragging;
    });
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



  // Parallax: eased, smooth thumbnail scrolling
  const thumbsWrapper = document.querySelector('.thumbs-wrapper');

  if (thumbsWrapper && !EDIT_MODE) {
    let targetY = window.scrollY * 0.5;
    let currentY = targetY;
    let parallaxFrame = null;
    let parallaxLast = 0;

    function updateParallax(now) {
      // Smoothly approach the target: closes half the gap per 60 fps frame,
      // scaled by elapsed time so the easing is the same at any frame rate
      const dt = parallaxLast ? Math.min((now - parallaxLast) / FRAME_MS, 4) : 1;
      parallaxLast = now;
      currentY += (targetY - currentY) * (1 - Math.pow(0.5, dt));

      if (Math.abs(targetY - currentY) < 0.1) {
        currentY = targetY;
      }

      thumbsWrapper.style.transform =
        `translate3d(0, ${currentY}px, 0)`;

      if (currentY !== targetY) {
        parallaxFrame = requestAnimationFrame(updateParallax);
      } else {
        parallaxFrame = null;
        parallaxLast = 0;
      }
    }

    window.addEventListener('scroll', () => {
      targetY = window.scrollY * 0.5;

      if (parallaxFrame === null) {
        parallaxFrame = requestAnimationFrame(updateParallax);
      }
    }, { passive: true });
  }


});
