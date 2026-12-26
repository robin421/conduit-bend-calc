/*
 * Mini-calculator for static article pages. gen-seo-pages.py inlines this file after the
 * calculator markup; the first result is already in the HTML, so the page works without JS.
 * Constants and formulas mirror src/constants.ts and src/calculators; src/seo/staticPages.test.ts
 * fails if they drift apart.
 */
(function () {
  // angle: [mark spacing multiplier, shrink per inch]
  var OFFSET = { 10: [6, 1 / 16], 15: [3.9, 1 / 8], 22.5: [2.6, 3 / 16], 30: [2, 1 / 4], 45: [1.4, 3 / 8], 60: [1.2, 1 / 2] };
  // center angle: [side spacing multiplier, center shrink per inch]
  var SADDLE3 = { 45: [2.5, 3 / 16], 60: [2, 1 / 4] };
  var TAKE_UP = { '1/2': 5, '3/4': 6, '1': 8 };

  // Accepts 6, 6.5, 14-3/8, 14 3/8 and 3/8, with or without an inch mark.
  function parseInches(text) {
    var m = /^\s*(?:(\d+(?:\.\d+)?)|(?:(\d+)[\s-]+)?(\d+)\/(\d+))\s*(?:"|\u2033|\u201d|in)?\s*$/i.exec(text);
    if (!m) return null;
    var value = m[1] !== undefined ? Number(m[1]) : Number(m[2] || 0) + Number(m[3]) / Number(m[4]);
    return isFinite(value) && value > 0 ? value : null;
  }

  // Whole inches and sixteenths, the way a tape reads: 37-1/2"
  function formatInches(inches) {
    var units = Math.round(inches * 16);
    var whole = Math.floor(units / 16);
    var num = units % 16;
    var den = 16;
    while (num && num % 2 === 0) { num /= 2; den /= 2; }
    return (num ? (whole ? whole + '-' : '') + num + '/' + den : whole) + '"';
  }

  // Returns null for input that has no answer; mark positions are left out when the
  // distance is missing or too short to fit them. Lengths are inches.
  function compute(kind, input) {
    var h = input.height;
    if (!h) return null;
    if (kind === 'stub') {
      var mark = h - TAKE_UP[input.size];
      return mark > 0 ? { mark: mark, takeup: TAKE_UP[input.size] } : null;
    }
    var row = (kind === 'offset' ? OFFSET : SADDLE3)[input.angle];
    if (!row) return null;
    var out = { spacing: h * row[0], shrink: h * row[1] };
    var far = input.distance + out.shrink;
    if (input.distance && far > out.spacing) {
      if (kind === 'offset') {
        out.mark1 = far;
        out.mark2 = far - out.spacing;
      } else {
        out.mark1 = far - out.spacing;
        out.mark2 = far;
        out.mark3 = far + out.spacing;
      }
    }
    return out;
  }

  if (typeof module !== 'undefined') module.exports = { parseInches: parseInches, formatInches: formatInches, compute: compute };
  if (typeof document === 'undefined') return;

  var root = document.querySelector('.mini-calc');
  if (!root) return;
  var kind = root.getAttribute('data-kind');
  var tool = { offset: ['offset', 'offset'], stub: ['stub', 'stub-up'], saddle3: ['saddle3', '3-point-saddle'] }[kind];
  var card = root.querySelector('.mini-calc-app');
  var error = root.querySelector('.mini-calc-error');
  var hasDistance = Boolean(root.querySelector('[name="distance"]'));
  var timer = null;
  var pending = null;
  var lastSent = null;

  function read(name) {
    var field = root.querySelector('[name="' + name + '"]:checked') || root.querySelector('input[type="text"][name="' + name + '"]');
    return field ? field.value : '';
  }

  // One event per distinct result: 1 s after the last change, or at once if the visitor leaves.
  function flush() {
    clearTimeout(timer);
    if (!pending || pending.signature === lastSent) return;
    lastSent = pending.signature;
    var props = pending.props;
    pending = null;
    if (!window.__ampTrack) return;
    window.__ampTrack('calculation_completed', 'seo_embedded_calc', props);
    try {
      if (localStorage.getItem('@conduit_amplitude_activated') === '1') return;
      localStorage.setItem('@conduit_amplitude_activated', '1');
    } catch (_) { return; }
    window.__ampTrack('activation_completed', 'seo_embedded_calc', props);
  }

  function update() {
    var input = {
      height: parseInches(read('height')),
      distance: hasDistance ? parseInches(read('distance')) : 0,
      angle: read('angle'),
      size: read('size')
    };
    var result = compute(kind, input);
    var complete = Boolean(result);
    var cells = root.querySelectorAll('[data-out]');
    for (var i = 0; i < cells.length; i++) {
      var value = result ? result[cells[i].getAttribute('data-out')] : undefined;
      cells[i].textContent = value === undefined ? '\u2014' : formatInches(value);
      if (value === undefined) complete = false;
    }
    error.style.visibility = complete ? 'hidden' : 'visible';
    clearTimeout(timer);
    pending = null;
    if (!result) return;
    // Shown in the same frame as the visitor's own input, so it never shifts the page by itself.
    card.hidden = false;
    pending = {
      signature: [input.height, input.distance, input.angle, input.size].join('|'),
      props: {
        calculator: tool[0],
        bend_type: tool[0],
        tool_name: tool[1],
        conduit_size: (input.size && input.size + ' EMT') || root.getAttribute('data-conduit') || 'not_selected',
        unit_system: 'imperial',
        unit_mode: 'fractional'
      }
    };
    timer = setTimeout(flush, 1000);
  }

  // Radios fire both input and change; text fields only need input.
  root.addEventListener('input', update);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
})();
