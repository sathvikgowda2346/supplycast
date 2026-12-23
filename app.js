'use strict';
var Sim = window.SupplyCastSim;
var FIELDS = [
  ['target', 'Enrolment target (subjects)', 60, 800, 10, ''],
  ['enrolWeeks', 'Enrolment duration (weeks)', 8, 60, 1, ' wks'],
  ['sites', 'Sites', 2, 60, 1, ''],
  ['activeRatio', 'Randomisation active : 1 placebo', 0.5, 4, 0.5, ' : 1'],
  ['visitInterval', 'Visit interval (weeks)', 1, 8, 1, ' wks'],
  ['treatmentWeeks', 'Treatment duration (weeks)', 8, 52, 2, ' wks'],
  ['kitsActive', 'Kits per visit — active', 1, 4, 1, ''],
  ['kitsPlacebo', 'Kits per visit — placebo', 1, 4, 1, ''],
  ['discontinuation', 'Discontinuation', 0, 40, 1, '%'],
  ['leadTime', 'Supply lead time (weeks)', 1, 16, 1, ' wks'],
  ['shelfLife', 'Shelf life on arrival (weeks)', 8, 52, 1, ' wks'],
  ['serviceLevel', 'Safety-stock service level', 50, 99, 1, '%']
];
var state = Object.assign({}, Sim.DEFAULTS);
var controlsEl = document.getElementById('controls');
var inputs = {};

FIELDS.forEach(function (f) {
  var key = f[0];
  var div = document.createElement('div'); div.className = 'ctrl';
  div.innerHTML = '<label>' + f[1] + ' <output id="out-' + key + '"></output></label>' +
    '<input type="range" id="in-' + key + '" min="' + f[2] + '" max="' + f[3] + '" step="' + f[4] + '">';
  controlsEl.appendChild(div);
  var input = div.querySelector('input'); inputs[key] = input;
  input.value = state[key];
  input.addEventListener('input', function () {
    state[key] = parseFloat(input.value);
    syncOutputs(); schedule();
  });
});
function syncOutputs() {
  FIELDS.forEach(function (f) {
    document.getElementById('out-' + f[0]).textContent = state[f[0]] + f[5];
  });
}
var timer = null;
function schedule() { clearTimeout(timer); timer = setTimeout(run, 120); }
document.getElementById('rerun').addEventListener('click', run);
document.getElementById('reset').addEventListener('click', function () {
  state = Object.assign({}, Sim.DEFAULTS);
  FIELDS.forEach(function (f) { inputs[f[0]].value = state[f[0]]; });
  syncOutputs(); run();
});
window.addEventListener('resize', schedule);

function fmt(n) { return Math.round(n).toLocaleString('en-IN'); }

function setupCanvas(cv) {
  var dpr = Math.min(2, window.devicePixelRatio || 1);
  var w = cv.clientWidth, h = parseInt(cv.getAttribute('height'), 10);
  cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px';
  var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx: ctx, w: w, h: h };
}
function axes(ctx, w, h, pad, maxY, maxX, yLabel) {
  ctx.strokeStyle = '#dbe4ee'; ctx.fillStyle = '#5b6b82'; ctx.font = '11px system-ui';
  for (var i = 0; i <= 4; i++) {
    var y = pad.t + (h - pad.t - pad.b) * i / 4;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(fmt(maxY * (1 - i / 4)), pad.l - 6, y + 4);
  }
  ctx.textAlign = 'center';
  for (var x = 0; x <= maxX; x += Math.max(4, Math.round(maxX / 8))) {
    var px = pad.l + (w - pad.l - pad.r) * x / maxX;
    ctx.fillText('W' + x, px, h - 8);
  }
  ctx.save(); ctx.translate(14, h / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0); ctx.restore();
}
function line(ctx, data, pad, w, h, maxY, maxX, color, width, dash) {
  ctx.strokeStyle = color; ctx.lineWidth = width || 2; ctx.setLineDash(dash || []);
  ctx.beginPath();
  data.forEach(function (v, i) {
    var x = pad.l + (w - pad.l - pad.r) * i / maxX;
    var y = pad.t + (h - pad.t - pad.b) * (1 - v / maxY);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke(); ctx.setLineDash([]);
}

function drawBand(result, actuals) {
  var cv = document.getElementById('bandChart'), s = setupCanvas(cv);
  var pad = { l: 52, r: 14, t: 12, b: 26 }, maxX = result.horizon - 1;
  var maxY = Math.max.apply(null, result.weekly.p90) * 1.15 || 1;
  axes(s.ctx, s.w, s.h, pad, maxY, maxX, 'kits / week');
  // band polygon
  s.ctx.fillStyle = 'rgba(11,110,153,.20)'; s.ctx.beginPath();
  result.weekly.p90.forEach(function (v, i) {
    var x = pad.l + (s.w - pad.l - pad.r) * i / maxX;
    var y = pad.t + (s.h - pad.t - pad.b) * (1 - v / maxY);
    i ? s.ctx.lineTo(x, y) : s.ctx.moveTo(x, y);
  });
  for (var i = maxX; i >= 0; i--) {
    var x2 = pad.l + (s.w - pad.l - pad.r) * i / maxX;
    var y2 = pad.t + (s.h - pad.t - pad.b) * (1 - result.weekly.p10[i] / maxY);
    s.ctx.lineTo(x2, y2);
  }
  s.ctx.closePath(); s.ctx.fill();
  line(s.ctx, actuals.recalibrated, pad, s.w, s.h, maxY, maxX, '#f2994a', 2, [6, 4]);
  line(s.ctx, result.weekly.p50, pad, s.w, s.h, maxY, maxX, '#0b6e99', 2.5);
  line(s.ctx, actuals.actual, pad, s.w, s.h, maxY, maxX, '#c0392b', 2.5);
  s.ctx.fillStyle = '#c0392b';
  actuals.actual.forEach(function (v, i) {
    var x = pad.l + (s.w - pad.l - pad.r) * i / maxX;
    var y = pad.t + (s.h - pad.t - pad.b) * (1 - v / maxY);
    s.ctx.beginPath(); s.ctx.arc(x, y, 3, 0, 7); s.ctx.fill();
  });
}
function drawCum(result) {
  var cv = document.getElementById('cumChart'), s = setupCanvas(cv);
  var pad = { l: 58, r: 14, t: 12, b: 26 }, maxX = result.horizon - 1;
  var maxY = result.cumulative.p90[maxX] * 1.08 || 1;
  axes(s.ctx, s.w, s.h, pad, maxY, maxX, 'cumulative kits');
  line(s.ctx, result.cumulative.p90, pad, s.w, s.h, maxY, maxX, '#9fc6da', 1.5, [5, 4]);
  line(s.ctx, result.cumulative.p10, pad, s.w, s.h, maxY, maxX, '#9fc6da', 1.5, [5, 4]);
  line(s.ctx, result.cumulative.p50, pad, s.w, s.h, maxY, maxX, '#0b6e99', 2.5);
}
function drawTornado(sens) {
  var cv = document.getElementById('tornado'), s = setupCanvas(cv);
  var ctx = s.ctx, labelW = Math.min(210, s.w * 0.38), midX = labelW + (s.w - labelW - 70) / 2;
  var maxAbs = Math.max.apply(null, sens.map(function (d) {
    return Math.max(Math.abs(d.low), Math.abs(d.high));
  })) || 1;
  var scale = (s.w - labelW - 70) / 2 / maxAbs;
  var rowH = (s.h - 30) / sens.length;
  ctx.font = '12px system-ui';
  sens.forEach(function (d, i) {
    var y = 14 + i * rowH, bh = Math.min(22, rowH - 8);
    ctx.fillStyle = '#14213d'; ctx.textAlign = 'right';
    ctx.fillText(d.label, labelW - 10, y + bh / 2 + 4);
    // low side (assumption decreased) and high side
    ctx.fillStyle = '#5b9bbd';
    ctx.fillRect(midX + Math.min(0, d.low * scale), y, Math.abs(d.low * scale), bh);
    ctx.fillStyle = '#f2994a';
    ctx.fillRect(midX + Math.min(0, d.high * scale), y, Math.abs(d.high * scale), bh);
    ctx.fillStyle = '#5b6b82'; ctx.textAlign = 'left';
    ctx.fillText('±' + fmt(d.swing / 2), midX + Math.max(Math.abs(d.low), Math.abs(d.high)) * scale + 8, y + bh / 2 + 4);
  });
  ctx.strokeStyle = '#14213d'; ctx.beginPath();
  ctx.moveTo(midX, 6); ctx.lineTo(midX, s.h - 22); ctx.stroke();
  ctx.fillStyle = '#5b6b82'; ctx.textAlign = 'center';
  ctx.fillText('change in total P50 kits  (blue = assumption ↓ · orange = assumption ↑)', s.w / 2, s.h - 6);
}

function run() {
  var result = Sim.simulate(state);
  var actuals = Sim.syntheticActuals(result, 12);
  var sens = Sim.sensitivity(state);

  document.getElementById('kpis').innerHTML =
    kpi(fmt(result.totalKits.p50), 'Total kits (P50)', 'P10–P90: ' + fmt(result.totalKits.p10) + '–' + fmt(result.totalKits.p90)) +
    kpi(fmt(result.peak.p50), 'Peak weekly demand', 'Week ' + result.peak.week + ' · P90 ' + fmt(result.peak.p90)) +
    kpi(fmt(result.safety.safetyStock), 'Safety stock (kits)', 'at ' + state.serviceLevel + '% service level') +
    kpi(actuals.coverage + '%', 'Band coverage', 'synthetic actuals inside P10–P90');
  function kpi(v, l, s) {
    return '<div class="kpi"><div class="v">' + v + '</div><div class="l">' + l +
      '</div><div class="s">' + s + '</div></div>';
  }

  var sf = result.safety;
  document.getElementById('safety').innerHTML =
    '<table>' +
    row('Lead-time demand (P50, ' + state.leadTime + ' wks)', fmt(sf.leadDemandP50) + ' kits') +
    row('Reorder point (' + state.serviceLevel + '% service)', fmt(sf.reorderPoint) + ' kits') +
    row('Safety stock', fmt(sf.safetyStock) + ' kits') +
    row('Max stock before expiry risk', fmt(sf.maxStock) + ' kits') +
    row('Expiry cap (' + state.shelfLife + '-wk shelf life)', fmt(sf.expiryCap) + ' kits') +
    '</table>' +
    (sf.expiryRisk
      ? '<div class="warn">⚠️ At this service level, reorder point + safety stock exceeds what can be used before expiry. Cap orders at <b>' + fmt(sf.maxStock) + ' kits</b>, shorten lead time, or accept a lower service level.</div>'
      : '<div class="ok">✅ Recommendation fits within shelf life — stock turns over before expiry at median demand.</div>');
  function row(a, b) { return '<tr><td>' + a + '</td><td>' + b + '</td></tr>'; }

  document.getElementById('actuals').innerHTML =
    '<table>' +
    row('Actual kits, weeks 1–12 (synthetic)', fmt(actuals.cumActual)) +
    row('Forecast P50, same weeks', fmt(actuals.cumForecast)) +
    row('Variance', (actuals.factor >= 1 ? '+' : '') + Math.round((actuals.factor - 1) * 100) + '%') +
    row('Weeks inside P10–P90 band', actuals.coverage + '%') +
    row('Recalibration factor', '×' + actuals.factor.toFixed(2)) +
    '</table>' +
    '<div class="ok">Remaining forecast rescaled ×' + actuals.factor.toFixed(2) +
    ' (orange dashed line). In a live trial this updates as real dispensing data arrives.</div>';

  drawBand(result, actuals);
  drawCum(result);
  drawTornado(sens);
}
syncOutputs();
run();
