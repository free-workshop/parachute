/**
 * おえかきパラシュートづくり 応募受付スクリプト
 * （テルル入間）
 * ------------------------------------------------------------
 * ・LP（GitHub Pages）から送られた応募を「応募一覧」シートに1行ずつ追記
 * ・URLは1つだけ（流入経路の分け方はなし）。受付番号は P＋ランダム4桁（例：P4827）
 * ・LPのアクセス数もカウントし、同じシートの右側に集計表を表示
 *
 * 【使い方】
 * 1. 集計用スプレッドシートを開き「拡張機能 > Apps Script」にこのコードを貼り付けて保存
 * 2. 関数「setup」を1回実行（権限を許可）→ シートと集計表ができる
 * 3. 「デプロイ > 新しいデプロイ > ウェブアプリ」
 *      実行ユーザー：自分 / アクセスできるユーザー：全員
 *    → 表示された「ウェブアプリURL」を index.html の CONFIG.GAS_URL に貼り付け
 */

/* ========== 設定 ========== */
const SHEET_NAME = '応募一覧';
const RECEIPT_PREFIX = 'P';   // index.html の CONFIG.RECEIPT_PREFIX とそろえる

// 応募締切（日本時間）。締切後の送信はエラーにします（通信の遅延分として10分の猶予あり）
const DEADLINE = new Date('2026-12-18T23:59:59+09:00');
const GRACE_MINUTES = 10;

const DAYS = [['12/19', '土'], ['12/20', '日']];
const TIMES = ['10:00〜11:00', '11:00〜12:00', '12:00〜13:00', '13:00〜14:00', '14:00〜15:00', '15:00〜16:00', '16:00〜17:00', '17:00〜18:00'];
const SLOTS = DAYS.reduce((arr, d) => arr.concat(TIMES.map(t => d[0] + '(' + d[1] + ') ' + t)), []);
const COUNTS = ['1', '2', '3', '4', '5', '6+'];
const MAX_MEMBERS = 10;
const CARRIERS = ['ドコモ', 'au', 'ソフトバンク', '楽天モバイル', 'ahamo', 'povo', 'LINEMO', 'UQモバイル', 'ワイモバイル', 'その他（格安SIMなど）'];

const HEADERS = [
  '受付日時', '受付番号', '第1希望', '第2希望',
  '参加人数（人）', '参加人数（選択）', '当日ご参加される方', 'お名前（ニックネーム）', '携帯電話番号',
  'ご利用中の携帯キャリア', '個人情報同意', '電話番号の重複', '抽選結果', 'メモ'
];
// 列番号（1始まり）
const COL = { time: 1, receipt: 2, first: 3, second: 4, total: 5, count: 6, members: 7, name: 8, phone: 9, carriers: 10, agree: 11, dup: 12, lottery: 13 };

// 集計表の位置（データ列の右側、1列あけて P列から）
const SUM_COL = 16;          // P列
const VISIT_ROW = 3;         // アクセス数を保存する行
const VISIT_COL = SUM_COL;   // P3：LPアクセス数

/* ========== メニュー ========== */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('応募フォーム')
    .addItem('初期設定（シート・集計表を作成）', 'setup')
    .addSeparator()
    .addItem('テストデータを消して本番を開始', 'resetForLaunch')
    .addToUi();
}

/* ========== 受信：応募 ========== */
function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, message: 'データの形式が正しくありません。' });
  }

  // スパム対策（ハニーポットに入力がある場合は保存せずに成功を返す）
  if (data.website) return json_({ ok: true, receiptNo: '----' });

  // 締切
  if (Date.now() > DEADLINE.getTime() + GRACE_MINUTES * 60 * 1000) {
    return json_({ ok: false, message: '応募受付は終了しました。' });
  }

  const msg = validate_(data);
  if (msg) return json_({ ok: false, message: msg });

  // 同じ送信の二重登録防止（通信エラーで再送された場合など）
  const cache = CacheService.getScriptCache();
  const tokenKey = data.token ? 'tok_' + String(data.token).slice(0, 80) : '';
  if (tokenKey) {
    const done = cache.get(tokenKey);
    if (done) return json_({ ok: true, receiptNo: done });
  }

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
  } catch (err) {
    return json_({ ok: false, message: 'ただいま混み合っています。少し時間をおいてお試しください。' });
  }

  try {
    if (tokenKey) {
      const done = cache.get(tokenKey);
      if (done) return json_({ ok: true, receiptNo: done });
    }

    const sh = getSheet_();
    const row = nextRow_(sh);
    const prev = row > 2 ? sh.getRange(2, 1, row - 2, HEADERS.length).getValues() : [];
    const receiptNo = newReceiptNo_(RECEIPT_PREFIX, prev.map(r => String(r[COL.receipt - 1])));

    // 電話番号の重複チェック
    const phoneDigits = String(data.phone).replace(/[^0-9]/g, '');
    let dup = '';
    if (prev.length) {
      const hits = prev.filter(r => String(r[COL.phone - 1]).replace(/[^0-9]/g, '') === phoneDigits)
                       .map(r => r[COL.receipt - 1]);
      if (hits.length) dup = '重複あり（' + hits.join('・') + '）';
    }

    const values = [
      new Date(),
      receiptNo,
      data.first,
      data.second,
      Number(data.total),
      data.count === '6+' ? '6名以上' : data.count + '名',
      safe_(data.members),
      safe_(data.name),
      formatPhone_(phoneDigits),
      data.carriers.join('、'),
      '同意する',
      dup,
      '',
      ''
    ];
    sh.getRange(row, 1, 1, values.length).setValues([values]);
    SpreadsheetApp.flush();

    if (tokenKey) cache.put(tokenKey, receiptNo, 21600);
    return json_({ ok: true, receiptNo: receiptNo });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, message: '送信に失敗しました。' });
  } finally {
    lock.releaseLock();
  }
}

/* ========== 受信：アクセス数カウント ========== */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'view') {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(8000)) {
      try {
        const cell = getSheet_().getRange(VISIT_ROW, VISIT_COL);
        cell.setValue(Number(cell.getValue() || 0) + 1);
      } finally {
        lock.releaseLock();
      }
    }
    return ContentService.createTextOutput('ok');
  }
  return json_({ ok: true, message: 'parachute entry api is running' });
}

/* ========== 入力チェック ========== */
function validate_(d) {
  if (SLOTS.indexOf(d.first) < 0) return '第1希望の日時が正しくありません。';
  if (SLOTS.indexOf(d.second) < 0) return '第2希望の日時が正しくありません。';
  if (d.first === d.second) return '第2希望は第1希望と別の日時を選んでください。';
  if (COUNTS.indexOf(String(d.count)) < 0) return '参加人数が正しくありません。';
  const total = Number(d.total);
  if (d.count === '6+') {
    if (!(total >= 6 && total <= MAX_MEMBERS)) return '参加される方の人数が正しくありません。';
  } else if (total !== Number(d.count)) {
    return '参加人数と参加される方の人数が一致しません。';
  }
  if (!d.members || String(d.members).length > 200) return '参加される方の入力が正しくありません。';
  const name = String(d.name || '').trim();
  if (!name || name.length > 40) return 'お名前を正しく入力してください。';
  if (!/^0[789]0\d{8}$/.test(String(d.phone || '').replace(/[^0-9]/g, ''))) return '携帯電話番号が正しくありません。';
  if (!Array.isArray(d.carriers) || !d.carriers.length || d.carriers.some(c => CARRIERS.indexOf(c) < 0)) return '携帯キャリアの選択が正しくありません。';
  if (d.agree !== true) return '個人情報の取り扱いへの同意が必要です。';
  return '';
}

/* ========== 初期設定 ========== */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Tokyo');
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME, 0);

  // 見出し
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
    .setFontWeight('bold').setFontColor('#ffffff').setBackground('#16306A')
    .setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
  sh.setRowHeight(1, 42);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(2);
  sh.getRange('A:A').setNumberFormat('yyyy/mm/dd hh:mm:ss');
  sh.getRange(1, COL.phone, sh.getMaxRows(), 1).setNumberFormat('@');
  sh.getRange(1, COL.total, sh.getMaxRows(), 1).setHorizontalAlignment('center');
  const widths = [150, 90, 170, 170, 90, 100, 220, 170, 130, 220, 90, 160, 90, 160];
  widths.forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.setColumnWidth(SUM_COL - 1, 24);

  // 抽選結果の入力規則
  sh.getRange(2, COL.lottery, sh.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['当選', '落選', '補欠', 'キャンセル'], true).setAllowInvalid(true).build()
  );
  // 電話番号が重複している行を色付け
  const rule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$L2<>""').setBackground('#FFF4B0')
    .setRanges([sh.getRange(2, 1, sh.getMaxRows() - 1, HEADERS.length)]).build();
  sh.setConditionalFormatRules([rule]);

  buildSummary_(sh);
  safeAlert_('初期設定が完了しました。\n次に「デプロイ > 新しいデプロイ > ウェブアプリ」で公開してください。');
}

function buildSummary_(sh) {
  const c = SUM_COL;
  const A1 = (r, col) => sh.getRange(r, col).getA1Notation();
  const L = col => A1(1, col).replace(/\d+/g, '');            // 列記号
  const colRef = k => '$' + L(COL[k]) + ':$' + L(COL[k]);     // 例：$C:$C
  const rcpt = '"' + RECEIPT_PREFIX + '*"';

  // 既存の集計表エリアを消してから作り直す（アクセス数は保持）
  const visits = sh.getRange(VISIT_ROW, VISIT_COL).getValue();
  sh.getRange(1, c, 60, 8).clear();

  // ① 全体の集計
  sh.getRange(1, c).setValue('■ 応募の集計（自動）').setFontWeight('bold').setFontSize(12);
  const head = ['LPアクセス数', '応募数', '応募数（電話重複除く）', '応募人数の合計', '応募率（応募数÷アクセス）'];
  sh.getRange(2, c, 1, head.length).setValues([head]);
  sh.getRange(VISIT_ROW, VISIT_COL).setValue(Number(visits || 0));
  sh.getRange(VISIT_ROW, c + 1, 1, 4).setFormulas([[
    '=COUNTIF(' + colRef('receipt') + ',' + rcpt + ')',
    '=COUNTIFS(' + colRef('receipt') + ',' + rcpt + ',' + colRef('dup') + ',"")',
    '=SUMIF(' + colRef('receipt') + ',' + rcpt + ',' + colRef('total') + ')',
    '=IFERROR(' + A1(VISIT_ROW, c + 1) + '/' + A1(VISIT_ROW, VISIT_COL) + ',"-")'
  ]]);
  styleTable_(sh.getRange(2, c, 2, head.length));
  sh.getRange(VISIT_ROW, c + 4).setNumberFormat('0.0%');
  sh.getRange(VISIT_ROW + 1, c).setValue('※ LPアクセス数は、ページを開いた回数（同じブラウザのタブでの再読み込みは1回と数えます）').setFontSize(9).setFontColor('#5F6B84');

  // ② 携帯キャリア（複数回答）
  let r0 = 6;
  sh.getRange(r0, c).setValue('■ ご利用中の携帯キャリア（複数回答）').setFontWeight('bold').setFontSize(12);
  sh.getRange(r0 + 1, c, 1, 2).setValues([['キャリア', '応募数']]);
  CARRIERS.forEach((name, i) => {
    const r = r0 + 2 + i;
    sh.getRange(r, c).setValue(name);
    sh.getRange(r, c + 1).setFormula('=COUNTIFS(' + colRef('receipt') + ',' + rcpt + ',' + colRef('carriers') + ',"*"&' + A1(r, c) + '&"*")');
  });
  styleTable_(sh.getRange(r0 + 1, c, CARRIERS.length + 1, 2));

  // ③ 希望日時別
  r0 = r0 + CARRIERS.length + 4;
  sh.getRange(r0, c).setValue('■ 希望日時別の応募数').setFontWeight('bold').setFontSize(12);
  sh.getRange(r0 + 1, c, 1, 4).setValues([['日時', '第1希望', '第2希望', '第1希望の人数']]);
  SLOTS.forEach((slot, i) => {
    const r = r0 + 2 + i;
    sh.getRange(r, c).setValue(slot);
    sh.getRange(r, c + 1, 1, 3).setFormulas([[
      '=COUNTIF(' + colRef('first') + ',' + A1(r, c) + ')',
      '=COUNTIF(' + colRef('second') + ',' + A1(r, c) + ')',
      '=SUMIF(' + colRef('first') + ',' + A1(r, c) + ',' + colRef('total') + ')'
    ]]);
  });
  styleTable_(sh.getRange(r0 + 1, c, SLOTS.length + 1, 4));

  [170, 90, 140, 120, 160].forEach((w, i) => sh.setColumnWidth(c + i, w));
}

function styleTable_(range) {
  range.setBorder(true, true, true, true, true, true, '#CFE0F2', SpreadsheetApp.BorderStyle.SOLID);
  range.offset(0, 0, 1).setFontWeight('bold').setBackground('#1A7FD8').setFontColor('#ffffff').setWrap(true).setVerticalAlignment('middle');
}

/* ========== テストデータ削除（本番前に1回） ========== */
function resetForLaunch() {
  const ui = SpreadsheetApp.getUi();
  const ans = ui.alert('本番開始の準備',
    '応募一覧のデータ行をすべて削除し、アクセス数を0からやり直します。\nこの操作は元に戻せません。実行しますか？',
    ui.ButtonSet.YES_NO);
  if (ans !== ui.Button.YES) return;
  const sh = getSheet_();
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, HEADERS.length).clearContent();
  sh.getRange(VISIT_ROW, VISIT_COL).setValue(0);
  ui.alert('リセットしました。');
}

/* ========== 共通 ========== */
// 頭文字＋ランダム4桁（1000〜9999）。使用済みの番号は避ける
function newReceiptNo_(prefix, used) {
  const taken = new Set(used);
  for (let i = 0; i < 200; i++) {
    const no = prefix + String(1000 + Math.floor(Math.random() * 9000));
    if (!taken.has(no)) return no;
  }
  throw new Error('受付番号を発行できませんでした');
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) throw new Error('シート「' + SHEET_NAME + '」がありません。setup を実行してください。');
  return sh;
}

// A列の最終入力行の次（右側の集計表に影響されないように）
function nextRow_(sh) {
  const last = sh.getLastRow();
  if (last < 2) return 2;
  const vals = sh.getRange(1, 1, last, 1).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    if (vals[i][0] !== '') return i + 2;
  }
  return 2;
}

function formatPhone_(d) {
  return d.length === 11 ? d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7) : d;
}

// 数式として解釈されないようにする
function safe_(v) {
  const s = String(v == null ? '' : v).slice(0, 200);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function safeAlert_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { console.log(msg); }
}
