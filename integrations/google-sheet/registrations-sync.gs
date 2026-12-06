const DEFAULT_SHEET_ID = '1yJeDtIOmcLhfs5PqrHJeVr5kG9R0bv7fmWL8FqadUpI';
const DEFAULT_SHEET_NAME = 'Registrasi';
const SYNC_INFO_SHEET = 'Sync Info';
const PAGE_SIZE = 500;
const MAX_DOCS = 50000;

const HEADERS = [
  'Token',
  'Tanggal Daftar',
  'Nama',
  'WhatsApp',
  'Email',
  'Jenis Kelamin',
  'Tempat Lahir',
  'Tanggal Lahir',
  'NIK',
  'Alamat (Gabungan)',
  'Detail Alamat',
  'Kelurahan / Desa',
  'Kecamatan',
  'Kabupaten / Kota',
  'Provinsi',
  'Pendidikan',
  'Jurusan',
  'Pekerjaan',
  'Alasan Memilih Program',
  'Sumber Informasi',
  'Program',
  'Program ID',
  'Kelas',
  'Kode Referral',
  'Program Referral ID',
  'Harga Sebelum Diskon',
  'Potongan Referral',
  'Nominal Pembayaran',
  'Metode Pembayaran',
  'Status Pendaftaran',
  'Status Pembayaran',
  'Status Verifikasi Data',
  'Catatan',
  'Bukti Pembayaran',
  'Terakhir Diperbarui'
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('IMDKOM Sync')
    .addItem('Sinkron sekarang', 'syncRegistrations')
    .addItem('Pasang trigger', 'createTrigger')
    .addItem('Hapus trigger', 'removeTriggers')
    .addSeparator()
    .addItem('Info sinkron', 'showSyncInfo')
    .addItem('Tes koneksi Firestore', 'testConnection')
    .addToUi();
}

function syncRegistrations() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.warn('Sinkronisasi dilewati karena proses lain masih berjalan.');
    return;
  }

  let ss = null;
  let count = 0;
  let sheetName = DEFAULT_SHEET_NAME;

  try {
    const config = getConfig();
    sheetName = config.sheetName;
    ss = SpreadsheetApp.openById(config.sheetId);
    const sheet = getOrCreateSheet(ss, config.sheetName);
    const accessToken = getAccessToken(config.sa);
    const docs = fetchRegistrations(config.sa.project_id, accessToken);

    docs.sort(function (a, b) {
      return rowSortValue(a).localeCompare(rowSortValue(b));
    });

    const rows = docs.map(docToRow);
    count = upsertRows(sheet, rows, config.removeDeleted);
    writeSyncInfo(ss, count, 'Sukses', '', config.sheetName);
  } catch (error) {
    if (ss) {
      try {
        writeSyncInfo(ss, count, 'Gagal', error && error.message ? error.message : String(error), sheetName);
      } catch (ignored) {}
    }
    console.error(error);
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function createTrigger() {
  const properties = PropertiesService.getScriptProperties();
  const minutes = Number(properties.getProperty('SYNC_INTERVAL_MINUTES') || 10);
  if ([1, 5, 10, 15, 30].indexOf(minutes) === -1) {
    throw new Error('SYNC_INTERVAL_MINUTES harus salah satu dari: 1, 5, 10, 15, 30.');
  }

  removeTriggers();
  ScriptApp.newTrigger('syncRegistrations').timeBased().everyMinutes(minutes).create();

  try {
    SpreadsheetApp.getActiveSpreadsheet().toast('Trigger sinkron setiap ' + minutes + ' menit dipasang.');
  } catch (ignored) {}
}

function removeTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  triggers.forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'syncRegistrations') {
      ScriptApp.deleteTrigger(trigger);
      removed += 1;
    }
  });

  try {
    SpreadsheetApp.getActiveSpreadsheet().toast(removed + ' trigger sinkron dihapus.');
  } catch (ignored) {}
}

function showSyncInfo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) return;
  const info = ss.getSheetByName(SYNC_INFO_SHEET);
  if (!info) {
    SpreadsheetApp.getUi().alert('Belum ada info sinkron. Jalankan sinkronisasi terlebih dahulu.');
    return;
  }

  const values = info.getDataRange().getDisplayValues().map(function (row) {
    return row[0] + ': ' + row[1];
  });
  SpreadsheetApp.getUi().alert(values.join('\n'));
}

function testConnection() {
  const config = getConfig();
  const accessToken = getAccessToken(config.sa);
  const docs = fetchRegistrations(config.sa.project_id, accessToken);
  console.log('Koneksi Firestore OK. Dokumen registrations: ' + docs.length);
  try {
    SpreadsheetApp.getUi().alert('Koneksi OK. ' + docs.length + ' dokumen registrations ditemukan.');
  } catch (ignored) {}
}

function getConfig() {
  const properties = PropertiesService.getScriptProperties();
  const rawServiceAccount = properties.getProperty('FIRESTORE_SA');
  if (!rawServiceAccount) {
    throw new Error('Script Property FIRESTORE_SA belum diisi.');
  }

  let sa;
  try {
    sa = JSON.parse(rawServiceAccount);
  } catch (error) {
    throw new Error('FIRESTORE_SA bukan JSON yang valid.');
  }

  if (!sa.client_email || !sa.private_key || !sa.project_id) {
    throw new Error('FIRESTORE_SA harus berisi client_email, private_key, dan project_id.');
  }

  const sheetName = String(properties.getProperty('SHEET_NAME') || DEFAULT_SHEET_NAME).trim() || DEFAULT_SHEET_NAME;
  return {
    sa: sa,
    sheetId: resolveSheetId(properties.getProperty('SHEET_ID')),
    sheetName: sheetName,
    removeDeleted: String(properties.getProperty('REMOVE_DELETED') || '').toLowerCase() === 'true'
  };
}

function resolveSheetId(value) {
  const raw = String(value || DEFAULT_SHEET_ID).trim();
  const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : raw;
}

function getOrCreateSheet(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    const sheets = ss.getSheets();
    if (sheets.length === 1 && sheets[0].getLastRow() === 0 && sheets[0].getLastColumn() === 0) {
      sheet = sheets[0];
      sheet.setName(name);
    } else {
      sheet = ss.insertSheet(name);
    }
  }
  if (sheet.getMaxColumns() < HEADERS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), HEADERS.length - sheet.getMaxColumns());
  }
  if (sheet.getMaxRows() < 2) {
    sheet.insertRowsAfter(sheet.getMaxRows(), 1);
  }
  return sheet;
}

function writeSyncInfo(ss, count, status, message, sheetName) {
  let sheet = ss.getSheetByName(SYNC_INFO_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SYNC_INFO_SHEET);
  }

  sheet.clearContents();
  sheet.getRange(1, 1, 5, 2).setValues([
    ['Terakhir sinkron', new Date()],
    ['Jumlah baris', count],
    ['Status', status],
    ['Pesan', message || ''],
    ['Tab tujuan', sheetName || DEFAULT_SHEET_NAME]
  ]);
  sheet.getRange(1, 1, 2, 2).setFontWeight('bold');
  sheet.getRange(1, 2).setNumberFormat('dd/MM/yyyy HH:mm:ss');
  sheet.autoResizeColumns(1, 2);
}

function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  };

  const unsigned = base64url(JSON.stringify(header)) + '.' + base64url(JSON.stringify(claim));
  const privateKey = String(sa.private_key).replace(/\\n/g, '\n');
  const signature = Utilities.computeRsaSha256Signature(unsigned, privateKey);
  const assertion = unsigned + '.' + base64url(signature);

  const response = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: assertion
    },
    muteHttpExceptions: true
  });

  const body = JSON.parse(response.getContentText());
  if (!body.access_token) {
    throw new Error('Gagal mendapatkan token Google: ' + response.getContentText());
  }
  return body.access_token;
}

function base64url(input) {
  const bytes = typeof input === 'string' ? Utilities.newBlob(input).getBytes() : input;
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function fetchRegistrations(projectId, accessToken) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(projectId) + '/databases/(default)/documents:runQuery';
  const docs = [];
  let offset = 0;

  while (true) {
    const response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + accessToken },
      payload: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'registrations' }],
          limit: PAGE_SIZE,
          offset: offset
        }
      }),
      muteHttpExceptions: true
    });

    if (response.getResponseCode() !== 200) {
      throw new Error('Firestore menolak permintaan: ' + response.getContentText());
    }

    const items = JSON.parse(response.getContentText());
    if (!Array.isArray(items)) {
      throw new Error('Respons Firestore tidak dikenali.');
    }

    const batch = items
      .filter(function (item) {
        return item && item.document;
      })
      .map(function (item) {
        return item.document;
      });

    batch.forEach(function (doc) {
      docs.push(doc);
    });

    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;

    if (offset > MAX_DOCS) {
      throw new Error('Jumlah dokumen melebihi batas ' + MAX_DOCS + '.');
    }
  }

  return docs;
}

function docToRow(doc) {
  const fields = doc.fields || {};
  const docId = doc.name ? doc.name.split('/').pop() : '';
  return [
    text(fields, 'token') || docId,
    toDate(fields.createdAt),
    text(fields, 'nama'),
    text(fields, 'whatsapp'),
    text(fields, 'email'),
    genderLabel(text(fields, 'jenisKelamin')),
    text(fields, 'tempatLahir'),
    toDateOnly(fields.tanggalLahir),
    text(fields, 'nik'),
    text(fields, 'alamat'),
    text(fields, 'alamatDetail'),
    text(fields, 'kelurahan'),
    text(fields, 'kecamatan'),
    text(fields, 'kabupaten'),
    text(fields, 'provinsi'),
    text(fields, 'pendidikan'),
    text(fields, 'jurusan'),
    text(fields, 'pekerjaan'),
    list(fields, 'alasan'),
    text(fields, 'sumber'),
    text(fields, 'programNama') || text(fields, 'programId'),
    text(fields, 'programId'),
    kelasLabel(text(fields, 'kelas')),
    text(fields, 'kodeReferral'),
    text(fields, 'kodeReferralProgramId'),
    number(fields, 'hargaSebelumDiskon'),
    number(fields, 'potonganReferral'),
    number(fields, 'nominalPembayaran'),
    paymentMethodLabel(text(fields, 'metodePembayaran')),
    text(fields, 'status') || 'Menunggu',
    text(fields, 'statusPembayaran') || 'Menunggu',
    text(fields, 'statusVerifikasiData') || 'Menunggu',
    text(fields, 'catatan'),
    text(fields, 'buktiUrl'),
    toDate(fields.updatedAt)
  ];
}

function rowSortValue(doc) {
  const fields = doc.fields || {};
  return (text(fields, 'createdAt') || text(fields, 'updatedAt') || '') + '|' + (text(fields, 'token') || doc.name || '');
}

function firestoreValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return value;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return '';
  if ('arrayValue' in value) {
    const values = value.arrayValue && value.arrayValue.values ? value.arrayValue.values : [];
    return values.map(firestoreValue);
  }
  if ('mapValue' in value) return value.mapValue && value.mapValue.fields ? value.mapValue.fields : '';
  return '';
}

function text(fields, key) {
  return str(firestoreValue(fields[key]));
}

function list(fields, key) {
  return joinList(firestoreValue(fields[key]));
}

function number(fields, key) {
  return toNumber(firestoreValue(fields[key]));
}

function str(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function joinList(value) {
  if (Array.isArray(value)) {
    return value
      .map(function (item) {
        return str(item);
      })
      .filter(function (item) {
        return item.length > 0;
      })
      .join(', ');
  }
  return str(value);
}

function toNumber(value) {
  const digits = str(value).replace(/[^0-9-]/g, '');
  if (!digits) return '';
  const parsed = Number(digits);
  return isNaN(parsed) ? '' : parsed;
}

function toDate(value) {
  const raw = firestoreValue(value);
  if (!raw) return '';
  if (raw instanceof Date) return raw;
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? String(raw) : parsed;
}

function toDateOnly(value) {
  const raw = str(firestoreValue(value));
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return raw;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return isNaN(parsed.getTime()) ? raw : parsed;
}

function genderLabel(value) {
  const raw = str(value);
  if (raw === 'L') return 'Laki-laki';
  if (raw === 'P') return 'Perempuan';
  return raw;
}

function kelasLabel(value) {
  const raw = str(value);
  if (raw.toLowerCase() === 'privat') return 'Privat';
  if (raw.toLowerCase() === 'reguler') return 'Reguler';
  return raw;
}

function paymentMethodLabel(value) {
  const raw = str(value);
  const lower = raw.toLowerCase();
  if (lower === 'doku' || lower === 'doku checkout') return 'DOKU Checkout';
  if (lower === 'snap') return 'Snap';
  return raw;
}

function upsertRows(sheet, rows, removeDeleted) {
  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), HEADERS.length);
  let data = [];

  if (lastRow > 1) {
    data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  }

  const originalCount = data.length;
  const rowByToken = {};
  data.forEach(function (row, index) {
    const key = String(row[0] || '').trim();
    if (key && !(key in rowByToken)) {
      rowByToken[key] = index;
    }
  });

  const currentTokens = {};
  rows.forEach(function (row) {
    const key = String(row[0] || '').trim();
    if (!key) return;
    currentTokens[key] = true;

    if (key in rowByToken) {
      const index = rowByToken[key];
      for (let column = 0; column < HEADERS.length; column += 1) {
        data[index][column] = row[column];
      }
    } else {
      const newRow = new Array(lastCol).fill('');
      for (let column = 0; column < HEADERS.length; column += 1) {
        newRow[column] = row[column];
      }
      rowByToken[key] = data.length;
      data.push(newRow);
    }
  });

  if (removeDeleted) {
    data = data.filter(function (row) {
      return currentTokens[String(row[0] || '').trim()];
    });
  }

  const neededRows = data.length + 1;
  if (sheet.getMaxRows() < neededRows) {
    sheet.insertRowsAfter(sheet.getMaxRows(), neededRows - sheet.getMaxRows());
  }

  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  formatSheet(sheet);

  if (data.length > 0) {
    sheet.getRange(2, 1, data.length, lastCol).setValues(data);
  }

  if (originalCount > data.length) {
    sheet.getRange(2 + data.length, 1, originalCount - data.length, lastCol).clearContent();
  }

  return data.length;
}

function formatSheet(sheet) {
  const header = sheet.getRange(1, 1, 1, HEADERS.length);
  header.setFontWeight('bold').setBackground('#0059ff').setFontColor('#ffffff').setVerticalAlignment('middle');
  sheet.setFrozenRows(1);
  setColumnFormat(sheet, 2, 'dd/MM/yyyy HH:mm');
  setColumnFormat(sheet, 4, '@');
  setColumnFormat(sheet, 8, 'dd/MM/yyyy');
  setColumnFormat(sheet, 9, '@');
  setColumnFormat(sheet, 26, '#,##0');
  setColumnFormat(sheet, 27, '#,##0');
  setColumnFormat(sheet, 28, '#,##0');
  setColumnFormat(sheet, 35, 'dd/MM/yyyy HH:mm');
}

function setColumnFormat(sheet, column, format) {
  const rows = Math.max(sheet.getMaxRows() - 1, 1);
  sheet.getRange(2, column, rows, 1).setNumberFormat(format);
}
