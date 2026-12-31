// The focus seam every interactive plate inlines: its selection is the url's `?focus=`, one value per page.
// atlasFocusPush raises `atlas-focus`; the routed app takes it, a standalone page replaceStates.
// atlasFocusRead takes the host's value (null = nothing); undefined falls back to location.search.
export const FOCUS_JS = `  function atlasFocusPush(from, focus) {
    var ev = new CustomEvent('atlas-focus', { detail: { focus: focus }, bubbles: true, composed: true, cancelable: true });
    if (!from.dispatchEvent(ev)) return;
    var url = new URL(location.href);
    if (focus === null) url.searchParams.delete('focus');
    else url.searchParams.set('focus', focus);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }
  function atlasFocusRead(initial) {
    return initial !== undefined ? initial : new URLSearchParams(location.search).get('focus');
  }
`;

// The builds' second param on the same seam: a pick raises `atlas-focus` carrying `build` and clears `focus`.
export const BUILD_JS = `  function atlasBuildPush(from, build) {
    var ev = new CustomEvent('atlas-focus', { detail: { focus: null, build: build }, bubbles: true, composed: true, cancelable: true });
    if (!from.dispatchEvent(ev)) return;
    var url = new URL(location.href);
    url.searchParams.delete('focus');
    if (build === null) url.searchParams.delete('build');
    else url.searchParams.set('build', build);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }
  function atlasBuildRead(initial) {
    return initial !== undefined ? initial : new URLSearchParams(location.search).get('build');
  }
`;

// The city's second param on the same seam: a switch raises `atlas-focus` carrying `city` beside the pin it keeps.
export const CITY_JS = `  function atlasCityPush(from, focus, city) {
    var ev = new CustomEvent('atlas-focus', { detail: { focus: focus, city: city }, bubbles: true, composed: true, cancelable: true });
    if (!from.dispatchEvent(ev)) return;
    var url = new URL(location.href);
    if (city === null) url.searchParams.delete('city');
    else url.searchParams.set('city', city);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }
  function atlasCityRead(initial) {
    return initial !== undefined ? initial : new URLSearchParams(location.search).get('city');
  }
`;

// A sheet's plate opens on <atlas-plate>'s data-focus ('' = none), set before its scripts run, and hears
// each later url move as a non-bubbling `atlas-focus-set` on that host; with no host it reads the url.
export const PLATE_FOCUS_JS = `${FOCUS_JS}  function atlasFocusHost(from, apply) {
    var host = from.closest('atlas-plate');
    if (host) host.addEventListener('atlas-focus-set', function (e) { apply(e.detail.focus); });
    return atlasFocusRead(host ? host.getAttribute('data-focus') || null : undefined);
  }
`;

// A lane's hold on the keyboard: while the focus or the last press is in the lane, or a pin is held, ← → are the lane's and
// never the page's sheet walk. `act(key)` answers one key and returns true; a field keeps its keys, and Escape closes an
// enlarged lane before it clears a pin. cytoscape blurs the page on mousedown, so the press seats the focus at its click.
export const LANE_HOLD_JS = `  function atlasLaneHold(stage, seat, held, act) {
    var lane = stage.closest('.fillable'), near = false, field = 'textarea, select, input:not([type=checkbox])';
    function off() {
      document.removeEventListener('pointerdown', mark, true);
      document.removeEventListener('focusin', mark, true);
      document.removeEventListener('keydown', key, true);
    }
    function mark(e) { if (stage.isConnected) near = lane.contains(e.target); else off(); }
    function key(e) {
      if (!stage.isConnected) return off();
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      var at = e.composedPath()[0], arrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (!arrow && (e.key !== 'Escape' || lane.matches('.is-filled'))) return;
      if (at instanceof Element && (at.isContentEditable || at.matches(field))) return;
      if (!near && !(held() && (arrow || at === document.body))) return;
      if (!act(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
    }
    document.addEventListener('pointerdown', mark, true);
    document.addEventListener('focusin', mark, true);
    document.addEventListener('keydown', key, true);
    stage.addEventListener('click', function () { seat.focus({ preventScroll: true }); });
  }
`;

// A cytoscape lane's keyboard: ← → step the pin through `order()`, Escape clears it.
export const LANE_KEYS_JS = `${LANE_HOLD_JS}  function atlasLaneKeys(stage, order, pinned, tap) {
    atlasLaneHold(stage, stage, pinned, function (key) {
      var p = pinned();
      if (key === 'Escape') { if (p) tap(null); return !!p; }
      var d = key === 'ArrowRight' ? 1 : -1, list = order().toArray(), at = -1;
      for (var i = 0; i < list.length; i++) if (p && list[i].same(p)) at = i;
      var next = list[at < 0 ? (d > 0 ? 0 : list.length - 1) : (at + d + list.length) % list.length];
      if (next && !(p && next.same(p))) tap(next);
      return true;
    });
  }
`;

// A cytoscape lane under a finger: at fit a finger scrolls the page, once the drawing overflows its stage a
// finger pans it, two fingers pinch, the drawing can never leave its stage, and a double-tap on the background
// refits. At fit a single finger never reaches cytoscape (its touchmove cancels the scroll over any element);
// the tap still lands through the browser's compatibility mouse events. Every node is pannable, so a drag
// that starts on one moves the drawing instead of dying there. A lane that fills refits; one that leaves takes
// `seat`'s camera at the size it leaves to, over any glide begun at the other size.
export const LANE_TOUCH_JS = `  function atlasLaneTouch(stage, cy, fit, seat) {
    var holding = false, overflow = false;
    cy.nodes().panify();
    cy.on('add', 'node', function (e) { e.target.panify(); });
    cy.on('viewport', function () {
      if (holding) return;
      var b = cy.elements(':visible').renderedBoundingBox(), w = cy.width(), h = cy.height(), m = 72;
      overflow = b.w > w || b.h > h;
      var dx = b.x2 < m ? m - b.x2 : b.x1 > w - m ? w - m - b.x1 : 0;
      var dy = b.y2 < m ? m - b.y2 : b.y1 > h - m ? h - m - b.y1 : 0;
      if (!dx && !dy) return;
      holding = true;
      cy.panBy({ x: dx, y: dy });
      holding = false;
    });
    cy.on('dbltap', function (e) { if (e.target === cy) fit(); });
    var lane = stage.closest('.fillable');
    lane.addEventListener('atlas-fill', function () {
      setTimeout(function () {
        cy.stop(true);
        cy.resize();
        if (seat && !lane.matches('.is-filled, :fullscreen')) seat();
        else fit();
      }, 80);
    });
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    stage.addEventListener('touchstart', function (e) {
      if (!overflow && e.touches.length === 1) e.stopImmediatePropagation();
    }, { capture: true, passive: true });
  }
`;
