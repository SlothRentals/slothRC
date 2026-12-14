// Sloth Rent a Car: receives the panel's finances and writes them into this
// spreadsheet. Paste this in Extensiones > Apps Script, change SECRET to the
// same value as GOOGLE_SHEETS_SECRET in Vercel, and deploy it as a web app.
const SECRET = 'CAMBIAR-POR-LA-CLAVE';

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.secret !== SECRET) return reply({ ok: false, error: 'Clave incorrecta (GOOGLE_SHEETS_SECRET).' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    (body.sheets || []).forEach(function (t) {
      const sh = ss.getSheetByName(t.name) || ss.insertSheet(t.name);
      sh.clear();
      if (!t.rows || !t.rows.length) return;
      const cols = t.rows[0].length;
      sh.getRange(1, 1, t.rows.length, cols).setValues(t.rows);
      sh.getRange(1, 1, 1, cols).setFontWeight('bold').setBackground('#1B4332').setFontColor('#FFFFFF');
      sh.setFrozenRows(1);
      (t.money || []).forEach(function (c) {
        if (c <= cols) sh.getRange(2, c, Math.max(1, t.rows.length - 1), 1).setNumberFormat('"₡"#,##0;[Red]-"₡"#,##0');
      });
      sh.autoResizeColumns(1, cols);
    });
    return reply({ ok: true, url: ss.getUrl() });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
