// Sloth Rent a Car: receives the panel's finances and writes them into this
// spreadsheet with a clean, branded layout and charts. Paste this in Apps
// Script, change SECRET to the same value as GOOGLE_SHEETS_SECRET in Vercel,
// and deploy it as a web app (Ejecutar como: Yo · Acceso: Cualquier usuario).
const SECRET = 'CAMBIAR-POR-LA-CLAVE';

const FOREST = '#1B4332';
const FOREST_DARK = '#0F2A1F';
const AMBER = '#D4A017';
const SAND = '#F5E6C8';
const CREAM = '#FBF8F1';
const ZEBRA = '#F6F8F4';
const LINE = '#E3E7E0';
const MUTED = '#52796F';
const GREEN = '#047857';
const RED = '#BE123C';
const FONT = 'Roboto';
const MONEY = '"₡"#,##0;-"₡"#,##0;"₡"0';
const PROFIT = '[Color10]"₡"#,##0;[Red]-"₡"#,##0;"₡"0';

// Open this web app's URL in the browser to check the connection.
function doGet() {
  const ss = book();
  return reply({ ok: true, mensaje: 'Conectado. El panel ya puede escribir en esta hoja.', hoja: ss.getUrl() });
}

// Works both when the script was opened from the sheet (Extensiones > Apps
// Script) and when it was created on its own: then it makes the sheet
// "Sloth Rent a Car - Finanzas" in your Drive and keeps using it.
function book() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.create('Sloth Rent a Car - Finanzas');
  props.setProperty('SHEET_ID', ss.getId());
  return ss;
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.secret !== SECRET) return reply({ ok: false, error: 'Clave incorrecta (GOOGLE_SHEETS_SECRET).' });
    if (body.email) {
      sendMail(body.email);
      return reply({ ok: true, sent: true });
    }
    const ss = book();
    ss.setSpreadsheetLocale('es_CR');
    (body.sheets || []).forEach(function (t) { writeTab(ss, t); });
    // Drop the empty default tab once there is real data.
    ['Hoja 1', 'Hoja1', 'Sheet1'].forEach(function (n) {
      const blank = ss.getSheetByName(n);
      if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);
    });
    return reply({ ok: true, url: ss.getUrl() });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

// Sends the panel's emails (bookings and quotes) from this Google account.
function sendMail(m) {
  const msg = { to: m.to, subject: m.subject, htmlBody: m.html, body: 'Sloth Rent a Car · WhatsApp +506 7189 6080', name: 'Sloth Rent a Car' };
  if (m.bcc) msg.bcc = m.bcc;
  if (m.replyTo) msg.replyTo = m.replyTo;
  if (m.attachments && m.attachments.length) {
    msg.attachments = m.attachments.map(function (a) {
      return Utilities.newBlob(Utilities.base64Decode(a.content), 'application/pdf', a.filename);
    });
  }
  MailApp.sendEmail(msg);
}

// Run this once from the editor (Ejecutar): Google asks for permission to send
// email, and a test arrives in your own inbox.
function probarCorreo() {
  sendMail({
    to: Session.getEffectiveUser().getEmail(),
    subject: 'Prueba de correo · Sloth Rent a Car',
    html: '<p>Listo: el panel ya tiene permiso para enviar correos desde esta cuenta.</p>',
  });
}

function writeTab(ss, t) {
  const sh = ss.getSheetByName(t.name) || ss.insertSheet(t.name);
  sh.getCharts().forEach(function (c) { sh.removeChart(c); });
  sh.clear();
  sh.setFrozenRows(0);
  if (!t.rows || !t.rows.length) return;
  const n = t.rows.length;
  const cols = Math.max(t.rows[0].length, (t.colWidths || []).length, 1);
  const rows = t.rows.map(function (r) { const x = r.slice(); while (x.length < cols) x.push(''); return x; });

  // Room: make sure the sheet has enough rows and columns, then write.
  if (sh.getMaxColumns() < cols + 1) sh.insertColumnsAfter(sh.getMaxColumns(), cols + 1 - sh.getMaxColumns());
  if (sh.getMaxRows() < n + 5) sh.insertRowsAfter(sh.getMaxRows(), n + 5 - sh.getMaxRows());
  const all = sh.getRange(1, 1, n, cols);
  all.setValues(rows).setFontFamily(FONT).setFontSize(10).setFontColor('#1F2A24').setVerticalAlignment('middle');
  sh.setHiddenGridlines(true);
  if (t.tabColor) sh.setTabColor(t.tabColor);
  (t.colWidths || []).forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.setColumnWidth(cols + 1, 24);
  sh.setRowHeightsForced(1, n, 24);

  // Brand banner (rows 1-3)
  if (t.banner) {
    sh.getRange(1, 1, 3, cols).setBackground(FOREST_DARK);
    sh.getRange(1, 1, 1, cols).merge().setFontSize(10).setFontWeight('bold').setFontColor(AMBER);
    sh.getRange(2, 1, 1, cols).merge().setFontSize(20).setFontWeight('bold').setFontColor('#FFFFFF');
    sh.getRange(3, 1, 1, cols).merge().setFontSize(10).setFontColor(SAND);
    sh.setRowHeight(1, 30);
    sh.setRowHeight(2, 40);
    sh.setRowHeight(3, 26);
    sh.getRange(1, 1, 3, 1).setHorizontalAlignment('left');
    sh.setRowHeight(4, 14);
  }

  // KPI cards: label row + value row
  if (t.kpis) {
    const r = t.kpis.row;
    t.kpis.items.forEach(function (k, i) {
      const c = i + 1;
      const label = sh.getRange(r, c);
      const value = sh.getRange(r + 1, c);
      label.setBackground(CREAM).setFontSize(8).setFontWeight('bold').setFontColor(MUTED).setVerticalAlignment('bottom');
      value.setBackground(CREAM).setFontSize(16).setFontWeight('bold').setVerticalAlignment('top')
        .setFontColor(k.tone === 'up' ? GREEN : k.tone === 'down' ? RED : FOREST);
      if (k.format === 'percent') value.setNumberFormat('0%');
      else if (k.format === 'text') value.setNumberFormat('@');
      else value.setNumberFormat(MONEY);
      sh.getRange(r, c, 2, 1).setBorder(true, true, true, true, null, null, '#FFFFFF', SpreadsheetApp.BorderStyle.SOLID_THICK)
        .setHorizontalAlignment('left');
      sh.getRange(r, c, 1, 1).setValue(String(k.label).toUpperCase());
    });
    sh.setRowHeight(r, 26);
    sh.setRowHeight(r + 1, 38);
    sh.setRowHeight(r + 2, 14);
  }

  // Empty rows that hold the chart grid
  if (t.chartRows) sh.setRowHeightsForced(t.chartRows.from, t.chartRows.to - t.chartRows.from + 1, 21);

  // Section titles
  (t.sectionRows || []).forEach(function (r) {
    sh.getRange(r, 1, 1, cols).setBorder(null, null, true, null, null, null, AMBER, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    sh.getRange(r, 1).setFontSize(13).setFontWeight('bold').setFontColor(FOREST);
    sh.setRowHeight(r, 34);
  });

  // Tables: header, zebra body with thin lines, money columns, total row
  const headers = t.headerRows || [];
  const totals = t.totalRows || [];
  headers.forEach(function (h) {
    const width = lastFilled(rows[h - 1]);
    sh.getRange(h, 1, 1, width).setBackground(FOREST).setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(10);
    sh.setRowHeight(h, 30);
    let end = h;
    while (end < n && rows[end].join('') !== '' && headers.indexOf(end + 1) < 0 && totals.indexOf(end + 1) < 0) end++;
    const bodyRows = end - h;
    if (bodyRows > 0) {
      const body = sh.getRange(h + 1, 1, bodyRows, width);
      body.setBorder(null, null, true, null, null, true, LINE, SpreadsheetApp.BorderStyle.SOLID);
      for (let i = h + 2; i <= end; i += 2) sh.getRange(i, 1, 1, width).setBackground(ZEBRA);
    }
    const last = totals.indexOf(end + 1) >= 0 ? end + 1 : end;
    if (last > end) {
      sh.getRange(last, 1, 1, width).setFontWeight('bold').setBackground(SAND)
        .setBorder(true, null, true, null, null, null, FOREST, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
      sh.setRowHeight(last, 30);
    }
    (t.money || []).forEach(function (c) {
      if (c <= width && last > h) {
        sh.getRange(h + 1, c, last - h, 1).setNumberFormat((t.profit || []).indexOf(c) >= 0 ? PROFIT : MONEY);
        sh.getRange(h, c, last - h + 1, 1).setHorizontalAlignment('right');
      }
    });
  });
  (t.percentCells || []).forEach(function (rc) {
    sh.getRange(rc[0], rc[1]).setNumberFormat('[Color10]+0%;[Red]-0%;0%').setHorizontalAlignment('right');
  });
  if (t.freezeRows) sh.setFrozenRows(t.freezeRows);

  // Charts
  (t.charts || []).forEach(function (c) {
    let b = tolerant(sh.newChart());
    c.ranges.forEach(function (r) { b = b.addRange(sh.getRange(r.row, r.col, r.numRows, r.numCols)); });
    const type = { pie: Charts.ChartType.PIE, column: Charts.ChartType.COLUMN, bar: Charts.ChartType.BAR, line: Charts.ChartType.LINE, combo: Charts.ChartType.COMBO }[c.type];
    b = b.setChartType(type)
      .setNumHeaders(1)
      .setPosition(c.anchorRow, c.anchorCol, c.offsetX || 0, 0)
      .setOption('title', c.title)
      .setOption('titleTextStyle', { color: FOREST, fontSize: 13, bold: true, fontName: FONT })
      .setOption('fontName', FONT)
      .setOption('width', c.width || 560)
      .setOption('height', c.height || 300)
      .setOption('backgroundColor', { fill: '#FFFFFF', stroke: LINE, strokeWidth: 1 })
      .setOption('legend', { position: c.type === 'pie' ? 'right' : 'bottom', textStyle: { color: '#3A4A42', fontSize: 10 } })
      .setOption('colors', c.colors || [FOREST]);
    if (c.type === 'pie') {
      b = b.setOption('pieHole', 0.5).setOption('pieSliceText', 'percentage')
        .setOption('pieSliceBorderColor', '#FFFFFF').setOption('chartArea', { left: 16, top: 48, width: '92%', height: '78%' });
    } else {
      b = b.setOption('chartArea', { left: 80, top: 48, width: '80%', height: '68%' })
        .setOption('vAxis', { format: '₡#,##0', gridlines: { color: '#EEF0EC' }, minorGridlines: { count: 0 }, textStyle: { color: MUTED, fontSize: 9 } })
        .setOption('hAxis', { textStyle: { color: MUTED, fontSize: 9 } });
    }
    if (c.type === 'line' || c.type === 'combo') b = b.setOption('curveType', 'function').setOption('lineWidth', 3).setOption('pointSize', 4);
    if (c.type === 'combo') {
      const series = {};
      (c.lineSeries || []).forEach(function (i) { series[i] = c.secondaryAxis ? { type: 'line', targetAxisIndex: 1 } : { type: 'line' }; });
      b = b.setOption('seriesType', 'bars').setOption('series', series).setOption('bar', { groupWidth: '70%' });
      if (c.secondaryAxis) {
        const axis = { format: '₡#,##0', gridlines: { color: '#EEF0EC' }, minorGridlines: { count: 0 }, textStyle: { color: MUTED, fontSize: 9 } };
        b = b.setOption('vAxes', { 0: axis, 1: { format: '₡#,##0', gridlines: { count: 0 }, textStyle: { color: FOREST, fontSize: 9 } } })
          .setOption('chartArea', { left: 80, top: 48, width: '72%', height: '68%' });
      }
    }
    if (c.type === 'bar') b = b.setOption('legend', { position: 'none' }).setOption('hAxis', { format: '₡#,##0', textStyle: { color: MUTED, fontSize: 9 } });
    try { sh.insertChart(b.build()); } catch (err) { Logger.log('Chart skipped: ' + err); }
  });
}

// Google sometimes retires chart options. Skip any it rejects instead of
// failing the whole export.
function tolerant(builder) {
  const proxy = new Proxy(builder, {
    get: function (target, key) {
      const fn = target[key];
      if (typeof fn !== 'function') return fn;
      return function () {
        try {
          const out = fn.apply(target, arguments);
          if (out === target) return proxy;
          return out && typeof out.setOption === 'function' ? tolerant(out) : out;
        } catch (err) {
          if (key !== 'setOption') throw err;
          Logger.log('Option skipped: ' + arguments[0] + ' (' + err + ')');
          return proxy;
        }
      };
    },
  });
  return proxy;
}

function lastFilled(row) {
  let w = row.length;
  while (w > 1 && row[w - 1] === '') w--;
  return w;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
