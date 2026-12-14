// Sloth Rent a Car: receives the panel's finances and writes them into this
// spreadsheet with formatting and charts. Paste this in Extensiones > Apps
// Script, change SECRET to the same value as GOOGLE_SHEETS_SECRET in Vercel,
// and deploy it as a web app (Ejecutar como: Yo · Acceso: Cualquier usuario).
const SECRET = 'CAMBIAR-POR-LA-CLAVE';

const FOREST = '#1B4332';
const SAND = '#FDF6E8';
const MONEY = '"₡"#,##0;[Red]-"₡"#,##0';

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
    const ss = book();
    (body.sheets || []).forEach(function (t) { writeTab(ss, t); });
    // Drop the empty default tab once there is real data.
    const blank = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
    if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);
    return reply({ ok: true, url: ss.getUrl() });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function writeTab(ss, t) {
  const sh = ss.getSheetByName(t.name) || ss.insertSheet(t.name);
  sh.getCharts().forEach(function (c) { sh.removeChart(c); });
  sh.clear();
  sh.getBandings().forEach(function (b) { b.remove(); });
  if (!t.rows || !t.rows.length) return;
  const cols = t.rows[0].length;
  const n = t.rows.length;
  sh.getRange(1, 1, n, cols).setValues(t.rows).setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
  sh.setHiddenGridlines(true);

  (t.money || []).forEach(function (c) {
    if (c <= cols) sh.getRange(1, c, n, 1).setNumberFormat(MONEY).setHorizontalAlignment('right');
  });
  (t.headerRows || []).forEach(function (r) {
    sh.getRange(r, 1, 1, cols).setBackground(null);
    const width = lastFilled(t.rows[r - 1]);
    sh.getRange(r, 1, 1, width).setFontWeight('bold').setBackground(FOREST).setFontColor('#FFFFFF');
  });
  (t.titleRows || []).forEach(function (r) {
    sh.getRange(r, 1).setFontSize(16).setFontWeight('bold').setFontColor(FOREST);
    sh.setRowHeight(r, 34);
  });
  (t.totalRows || []).forEach(function (r) {
    const width = lastFilled(t.rows[r - 1]);
    sh.getRange(r, 1, 1, width).setFontWeight('bold').setBackground(SAND)
      .setBorder(true, null, null, null, null, null, FOREST, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  });
  // Light zebra rows inside each table (between a header and the next blank row).
  (t.headerRows || []).forEach(function (r) {
    const width = lastFilled(t.rows[r - 1]);
    let end = r;
    while (end < n && t.rows[end].join('') !== '' && (t.totalRows || []).indexOf(end + 1) < 0 && (t.headerRows || []).indexOf(end + 1) < 0) end++;
    for (let i = r + 2; i <= end; i += 2) sh.getRange(i, 1, 1, width).setBackground('#F6F7F3');
  });
  if ((t.headerRows || [])[0] === 1) sh.setFrozenRows(1);
  sh.autoResizeColumns(1, cols);
  for (let c = 1; c <= cols; c++) sh.setColumnWidth(c, Math.max(sh.getColumnWidth(c) + 16, 90));
  Object.keys(t.colWidths || {}).forEach(function (c) { sh.setColumnWidth(Number(c), t.colWidths[c]); });

  (t.charts || []).forEach(function (c) {
    let b = sh.newChart();
    c.ranges.forEach(function (r) { b = b.addRange(sh.getRange(r.row, r.col, r.numRows, r.numCols)); });
    const type = { pie: Charts.ChartType.PIE, column: Charts.ChartType.COLUMN, bar: Charts.ChartType.BAR, line: Charts.ChartType.LINE, combo: Charts.ChartType.COMBO }[c.type];
    b = b.setChartType(type)
      .setNumHeaders(1)
      .setPosition(c.anchorRow, c.anchorCol, 0, 0)
      .setOption('title', c.title)
      .setOption('titleTextStyle', { color: FOREST, fontSize: 14, bold: true })
      .setOption('width', c.width || 560)
      .setOption('height', c.height || 320)
      .setOption('legend', { position: c.type === 'pie' ? 'right' : 'top' })
      .setOption('backgroundColor', '#FFFFFF')
      .setOption('colors', c.colors || [FOREST]);
    if (c.type === 'pie') b = b.setOption('pieHole', 0.45).setOption('pieSliceText', 'percentage');
    if (c.type === 'line' || c.type === 'combo') b = b.setOption('curveType', 'function').setOption('lineWidth', 3);
    if (c.type === 'combo') {
      const series = {};
      (c.lineSeries || []).forEach(function (i) { series[i] = { type: 'line' }; });
      b = b.setOption('seriesType', 'bars').setOption('series', series);
    }
    if (c.type !== 'pie') b = b.setOption('vAxis', { format: '₡#,##0', gridlines: { color: '#EEEEEE' } });
    sh.insertChart(b.build());
  });
}

function lastFilled(row) {
  let w = row.length;
  while (w > 1 && row[w - 1] === '') w--;
  return w;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
