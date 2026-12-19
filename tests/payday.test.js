// Pay day tab checks. Run from the repo folder: node tests/payday.test.js
// Needs Playwright (preinstalled in the build environment). "Today" is fixed at Fri 11 Dec 2026.
const { chromium } = require('playwright');
const path = require('path');
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
function incomeTax(i){let a=12570;if(i>100000)a=Math.max(0,12570-(i-100000)/2);const t=Math.max(0,i-a);return Math.min(t,37700)*.2+Math.max(0,Math.min(t,125140)-37700)*.4+Math.max(0,t-125140)*.45;}
function natIns(i){return Math.max(0,Math.min(i,50270)-12570)*.08+Math.max(0,i-50270)*.02;}
const money = s => parseFloat(String(s).replace(/[£,+\s]/g, '').replace('−', '-'));
let pass = 0, fail = 0; const fails = [];
const eq = (l, got, exp) => (JSON.stringify(got) === JSON.stringify(exp) ? pass++ : (fail++, fails.push(`${l}: got ${JSON.stringify(got)}, expected ${JSON.stringify(exp)}`)));
const near = (l, shown, exp, tol = 0.011) => { const v = typeof shown === 'number' ? shown : money(shown); Math.abs(v - exp) <= tol ? pass++ : (fail++, fails.push(`${l}: shows ${shown}, expected ${exp.toFixed(2)}`)); };

(async () => {
  const b = await chromium.launch(); const errs = [];
  async function fresh() {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 1400 } }); const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-11T10:00:00'));
    await p.goto(URL); return p;
  }
  async function openWhen(p) { await p.click('[data-tabbtn=payday]'); if (!(await p.isVisible('#pd-cutwhich'))) await p.click('#pd-when summary'); }
  // which: '-2', '-1', '1'... or 'date'; day: weekday number (0-6) or day of month
  async function setCut(p, which, day) { await openWhen(p); await p.selectOption('#pd-cutwhich', which); await p.selectOption('#pd-cutday', String(day)); }
  async function setPay(p, day) { await openWhen(p); await p.selectOption('#pd-paywhich', 'date'); await p.selectOption('#pd-payday', String(day)); }
  async function setPayRule(p, which, dow) { await openWhen(p); await p.selectOption('#pd-paywhich', which); await p.selectOption('#pd-payday', String(dow)); }
  async function setSchedule(p, cutoff, payDay, month, weekend) {
    await setCut(p, 'date', cutoff); await setPay(p, payDay);
    if ((await p.isChecked('#pd-weekend')) !== weekend) await p.click('#pd-weekend');
  }
  async function addShift(p, date, typeIdx, paid, worked, mult) {
    await p.fill('#ps-date', date); await p.selectOption('#ps-type', String(typeIdx)); await p.fill('#ps-paid', String(paid)); await p.fill('#ps-worked', String(worked)); await p.fill('#ps-mult', String(mult)); await p.click('#ps-save');
  }
  const head = p => p.$$eval('#pdOut .pdwhen', x => x.map(y => y.textContent.replace(/\s+/g, ' ')).join(' | '));

  // ---------- 1. periods and pay dates ----------
  let p = await fresh();
  await p.click('[data-tabbtn=payday]');
  eq('default rates', await p.$$eval('#ps-type option', o => o.map(x => x.textContent)), ['Contract (£13.49)', 'Class 2 (£17.13)']);
  eq('pay day choices are every day of the month', await p.$$eval('#pd-payday option', o => [o.length, o[0].textContent, o[27].textContent, o[30].textContent]), [31, '1st', '28th', 'Last day']);
  await setCut(p, '-2', 5); await setPay(p, 28);
  eq('summary line', (await p.textContent('#pd-whensum')).replace('Change', ''), 'Cut-off the 2nd to last Friday of the month, paid on the 28th');
  eq('period from 2nd to last Friday', await p.textContent('#pd-period'), '21 Nov – 18 Dec 2026');
  eq('paid on the 28th after the cut-off', /Paid Mon 28 Dec 2026 \(in 17 days\)/.test(await head(p)), true);
  eq('says which dates it covers', /For work from 21 Nov 2026 to cut-off Fri 18 Dec 2026/.test(await head(p)), true);
  eq('says when the last cut-off was', /last cut-off before this was Fri 20 Nov 2026/.test(await head(p)), true);
  await setPay(p, 10);
  eq('pay day before the cut-off date moves to next month', /Paid Fri 8 Jan 2027/.test(await head(p)), true); // 10 Jan is a Sunday
  eq('weekend move noted', /moved to the Friday before/.test(await head(p)), true);
  await p.click('#pd-weekend');
  eq('without the weekend rule it stays Sunday', /Paid Sun 10 Jan 2027/.test(await head(p)), true);
  await p.click('#pd-weekend');
  await setCut(p, 'date', 20);
  eq('cut-off on a date', await p.textContent('#pd-period'), '21 Nov – 20 Dec 2026');
  await setPay(p, 26);
  eq('Saturday pay day moves to Friday', /Paid Fri 25 Dec 2026 \(in 14 days\)/.test(await head(p)), true);
  await setPay(p, 28);
  await p.click('#pd-prev'); eq('previous period', await p.textContent('#pd-period'), '21 Oct – 20 Nov 2026');
  await p.click('#pd-next'); await p.click('#pd-next'); eq('next period crosses the year', await p.textContent('#pd-period'), '21 Dec 2026 – 20 Jan 2027');
  await p.click('#pd-now');
  await setCut(p, 'date', 31); await setPay(p, 5);
  eq('cut-off on the last day = calendar month', await p.textContent('#pd-period'), '1 Dec – 31 Dec 2026');
  eq('paid the 5th after', /Paid Tue 5 Jan 2027/.test(await head(p)), true);
  await p.click('#pd-next'); await p.click('#pd-next'); eq('short month uses its last day', await p.textContent('#pd-period'), '1 Feb – 28 Feb 2027');
  await p.click('#pd-now');
  await p.context().close();

  // ---------- 1b. between a cut-off and its pay day, the next pay day is still shown ----------
  {
    const ctx = await b.newContext({ viewport: { width: 1000, height: 1400 } }); const q = await ctx.newPage(); q.on('pageerror', e => errs.push(e.message));
    await q.clock.setFixedTime(new Date('2026-12-22T10:00:00')); await q.goto(URL);
    await setCut(q, '-2', 5); await setPay(q, 28);
    eq('22 Dec: still shows the pay due on 28 Dec', await q.textContent('#pd-period'), '21 Nov – 18 Dec 2026');
    eq('22 Dec: paid in 6 days', /Paid Mon 28 Dec 2026 \(in 6 days\)/.test(await head(q)), true);
    await q.clock.setFixedTime(new Date('2026-12-29T10:00:00')); await q.reload(); await q.click('[data-tabbtn=payday]');
    eq('29 Dec: moves on to the next pay day', await q.textContent('#pd-period'), '19 Dec 2026 – 22 Jan 2027');
    await ctx.close();
  }

  p = await fresh();
  // ---------- 2. expected pay across rates (from logged shifts) ----------
  await setSchedule(p, 20, 28, 'same', true);
  await p.click('#pd-basis [data-basis=logged]');
  await addShift(p, '2026-11-20', 0, 12, 12, 1);   // previous period
  await addShift(p, '2026-11-25', 0, 12, 10, 1);   // Contract
  await addShift(p, '2026-12-02', 1, 12, 11, 1);   // Class 2
  await addShift(p, '2026-12-15', 0, 12, 12, 1.5); // booked ahead, overtime
  await addShift(p, '2026-12-21', 1, 12, 12, 1);   // next period
  const worked = 12 * 13.49 + 12 * 17.13, ahead = 12 * 13.49 * 1.5;
  let stats = await p.$$eval('#pdOut .stat', s => Object.fromEntries(s.map(x => [x.querySelector('.k').textContent, x.querySelector('.v').textContent])));
  near('worked so far', stats['Worked so far'], worked); near('booked ahead', stats['Booked ahead'], ahead);
  eq('shift count', stats['Shifts'], '3'); eq('hours paid', stats['Hours paid'], '36');
  let byRate = await p.$$eval('#pdOut table', t => [...t[0].querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent)));
  eq('rows by rate', byRate.map(r => r[0]), ['Contract', 'Class 2', 'Contract ×1.5', 'Total before tax']);
  near('Class 2 pay', byRate[1][4], 12 * 17.13); near('overtime rate', byRate[2][3], 13.49 * 1.5);
  let gross = worked + ahead;
  near('total before tax', byRate[3][4], gross);
  const takeHome = g => g - incomeTax(g * 12) / 12 - natIns(g * 12) / 12;
  near('expected take-home', await p.textContent('#pdOut .big'), takeHome(gross));
  // expected extra shifts before cut-off
  await p.fill('#pd-xshifts', '3'); await p.selectOption('#pd-xrate', '0'); await p.fill('#pd-xhours', '12');
  gross += 3 * 12 * 13.49;
  byRate = await p.$$eval('#pdOut table', t => [...t[0].querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent)));
  eq('not-booked row', byRate[3][0], 'Not booked yet: Contract');
  near('total with expected shifts', byRate[4][4], gross);
  near('take-home with expected shifts', await p.textContent('#pdOut .big'), takeHome(gross));
  const ded = await p.$$eval('#pdOut table', t => [...t[1].querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent)));
  near('income tax for the month', ded[1][1], -incomeTax(gross * 12) / 12); near('NI for the month', ded[2][1], -natIns(gross * 12) / 12);
  eq('real rate note', /You worked 33 h for 36 h paid/.test(await p.textContent('#pdOut .fine')), true);
  await p.click('#pd-prev');
  near('previous period only has 20 Nov', (await p.$$eval('#pdOut table', t => [...t[0].querySelectorAll('tbody tr')].map(r => r.children[4].textContent))).slice(-1)[0], 12 * 13.49);
  eq('expected shifts only count in a live period', /only count towards a period/.test(await p.textContent('#pdOut .fine')), true);
  await p.click('#pd-now');

  // ---------- 3. replace confirmation ----------
  await addShift(p, '2026-12-02', 0, 8, 8, 1);
  eq('asks before replacing', (await p.textContent('#ps-save')).startsWith('Replace'), true);
  await p.click('#ps-save');
  const shiftRows = await p.$$eval('#pdOut table', t => [...t[t.length - 1].querySelectorAll('tbody tr')].map(r => r.children[1].textContent.replace(/⇄.*$/, '') + ' ' + r.children[2].textContent));
  eq('2 Dec replaced with an 8 h Contract shift', shiftRows[1], 'Contract 8');

  // ---------- 4. log form rate type ----------
  await p.click('[data-tabbtn=log]');
  await p.selectOption('#f-ratetype', '1'); eq('picking Class 2 fills its rate', await p.inputValue('#f-rate'), '17.13');
  await p.fill('#f-date', '2026-12-09'); await p.fill('#f-worked', '12'); await p.fill('#f-paid', '12'); await p.click('#save');
  eq('saved day remembers Class 2', await p.evaluate(() => JSON.parse(localStorage.getItem('realrate:v1')).entries['2026-12-09'].rateName), 'Class 2');
  await p.click('button[data-mode=week]');
  eq('day list shows the rate type', /Class 2/.test(await p.textContent('#log')), true);
  await p.selectOption('#f-ratetype', '0'); await p.fill('#f-rate', '15'); await p.dispatchEvent('#f-rate', 'input');
  eq('typing another rate switches to Other rate', await p.inputValue('#f-ratetype'), 'other');

  // ---------- 5. editing rates leaves logged shifts alone ----------
  await p.click('[data-tabbtn=payday]');
  if (!(await p.isVisible('#pd-rates [data-rval="1"]'))) await p.click('#pd-setup summary');
  await p.fill('#pd-rates [data-rval="1"]', '17.5');
  eq('logged Class 2 shift keeps £17.13', await p.evaluate(() => JSON.parse(localStorage.getItem('realrate:v1')).entries['2026-12-09'].rate), 17.13);
  eq('pickers show the new rate', await p.$$eval('#ps-type option', o => o[1].textContent), 'Class 2 (£17.50)');
  await p.click('#pd-addrate'); await p.fill('#pd-rates [data-rname="2"]', 'Class 1'); await p.fill('#pd-rates [data-rval="2"]', '19');
  eq('new rate offered when logging', await p.$$eval('#f-ratetype option', o => o.map(x => x.textContent)), ['Contract (£13.49)', 'Class 2 (£17.50)', 'Class 1 (£19.00)', 'Other rate']);
  await p.waitForTimeout(800);

  // ---------- 6. saved and restored ----------
  await p.reload(); await p.click('[data-tabbtn=payday]');
  eq('schedule saved', [await p.inputValue('#pd-cutwhich'), await p.inputValue('#pd-cutday'), await p.inputValue('#pd-payday'), await p.inputValue('#pd-xshifts')], ['date', '20', '28', '3']);
  await p.click('[data-tabbtn=log]'); await p.click('text=Backup and restore'); await p.click('#b-show');
  const backup = await p.inputValue('#b-text');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.click('text=Backup and restore'); await p.fill('#b-text', backup); await p.click('#b-load'); await p.waitForTimeout(300);
  await p.click('[data-tabbtn=payday]');
  eq('rates restored from backup', await p.$$eval('#ps-type option', o => o.map(x => x.textContent)), ['Contract (£13.49)', 'Class 2 (£17.50)', 'Class 1 (£19.00)']);
  eq('rate types on days restored', await p.evaluate(() => JSON.parse(localStorage.getItem('realrate:v1')).entries['2026-12-09'].rateName), 'Class 2');
  await p.screenshot({ path: process.argv[2] ? process.argv[2] + '/payday.png' : '/dev/null', fullPage: true }).catch(() => {});

  // ---------- 6b. 24 months of 2nd-to-last-Friday cut-offs, paid on the 28th ----------
  {
    const q = await fresh();
    await setCut(q, '-2', 5); await setPay(q, 28);
    if (!(await q.isChecked('#pd-weekend'))) await q.click('#pd-weekend');
    const fridays = (y, m) => { const out = []; for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) if (new Date(y, m, d).getDay() === 5) out.push(d); return out; };
    const cut = (y, m) => { const x = new Date(y, m, 1), f = fridays(x.getFullYear(), x.getMonth()); return new Date(x.getFullYear(), x.getMonth(), f[f.length - 2]); };
    const payFor = end => { let pd = new Date(end.getFullYear(), end.getMonth(), Math.min(28, new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate()));
      if (pd < end) pd = new Date(end.getFullYear(), end.getMonth() + 1, 28);
      if (pd.getDay() === 6) pd.setDate(pd.getDate() - 1); else if (pd.getDay() === 0) pd.setDate(pd.getDate() - 2); return pd; };
    const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const short = d => d.getDate() + ' ' + M[d.getMonth()], long = d => D[d.getDay()] + ' ' + d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear();
    let y = 2026, m = 11, bad = 0;
    for (let i = 0; i < 24; i++) {
      const end = cut(y, m), prevEnd = cut(y, m - 1), start = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() + 1);
      const want = (start.getFullYear() === end.getFullYear() ? short(start) : short(start) + ' ' + start.getFullYear()) + ' – ' + short(end) + ' ' + end.getFullYear();
      const got = await q.textContent('#pd-period'), when = await head(q);
      if (got !== want || !when.includes('Paid ' + long(payFor(end))) || !when.includes('cut-off ' + long(end))) { bad++; if (bad < 4) fails.push(`month ${y}-${m + 1}: "${got}" / "${when}", expected "${want}", paid ${long(payFor(end))}`); }
      await q.click('#pd-next'); m++; if (m > 11) { m = 0; y++; }
    }
    eq('24 months of cut-offs and pay days match', bad, 0);
    await q.click('#pd-now');
    for (let i = 0; i < 4; i++) await q.click('#pd-next');
    eq('April 2027 (month ends on a Friday)', await q.textContent('#pd-period'), '20 Mar – 23 Apr 2027');
    await q.click('#pd-now');
    eq('upcoming list shows 4 periods', await q.$$eval('#pd-upcoming tbody tr', r => r.length), 4);
    await q.waitForTimeout(800); await q.reload(); await q.click('[data-tabbtn=payday]');
    eq('cut-off rule saved', [await q.inputValue('#pd-cutwhich'), await q.inputValue('#pd-cutday'), await q.inputValue('#pd-payday')], ['-2', '5', '28']);
    eq('period after reload', await q.textContent('#pd-period'), '21 Nov – 18 Dec 2026');
    await q.context().close();
  }

  // ---------- 6b2. paid on the last Friday of the month ----------
  {
    const q = await fresh();
    await setCut(q, '-2', 5); await setPayRule(q, '-1', 5);
    eq('pay day choices include Last + Friday', [await q.inputValue('#pd-paywhich'), await q.inputValue('#pd-payday')], ['-1', '5']);
    eq('summary says last Friday', (await q.textContent('#pd-whensum')).replace('Change', ''), 'Cut-off the 2nd to last Friday of the month, paid on the last Friday');
    eq('cut-off Fri 18 Dec, paid Fri 25 Dec', /Paid Fri 25 Dec 2026 \(in 14 days\)/.test(await head(q)), true);
    const fridays = (y, m) => { const x = new Date(y, m, 1), out = []; for (let d = 1; d <= new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); d++) if (new Date(x.getFullYear(), x.getMonth(), d).getDay() === 5) out.push(new Date(x.getFullYear(), x.getMonth(), d)); return out; };
    const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const long = d => D[d.getDay()] + ' ' + d.getDate() + ' ' + M[d.getMonth()] + ' ' + d.getFullYear();
    let y = 2026, m = 11, bad = 0;
    for (let i = 0; i < 24; i++) {
      const f = fridays(y, m), cut = f[f.length - 2], pay = f[f.length - 1]; // last Friday is always after the 2nd to last
      const when = await head(q);
      if (!when.includes('Paid ' + long(pay)) || !when.includes('cut-off ' + long(cut))) { bad++; if (bad < 4) fails.push(`${y}-${m + 1}: "${when}", expected cut-off ${long(cut)}, paid ${long(pay)}`); }
      await q.click('#pd-next'); m++; if (m > 11) { m = 0; y++; }
    }
    eq('24 months: cut-off 2nd to last Friday, paid the last Friday', bad, 0);
    await q.click('#pd-now');
    // a last-Friday pay day before the cut-off rolls into the next month
    await setCut(q, 'date', 28);
    eq('cut-off Sat 28 Nov is paid on the next last Friday, 25 Dec', /Paid Fri 25 Dec 2026[\s\S]*cut-off Sat 28 Nov 2026/.test(await head(q)), true);
    await q.click('#pd-next');
    eq('cut-off Mon 28 Dec: last Friday (25 Dec) has passed, so paid Fri 29 Jan 2027', /Paid Fri 29 Jan 2027[\s\S]*cut-off Mon 28 Dec 2026/.test(await head(q)), true);
    await q.click('#pd-now');
    // the 12 Dec view between cut-off and pay day
    await setCut(q, '-2', 5);
    await q.clock.setFixedTime(new Date('2026-12-21T10:00:00')); await q.reload(); await q.click('[data-tabbtn=payday]');
    eq('21 Dec: still shows the 25 Dec pay', [await q.textContent('#pd-period'), /Paid Fri 25 Dec 2026 \(in 4 days\)/.test(await head(q))], ['21 Nov – 18 Dec 2026', true]);
    eq('saved after reload', [await q.inputValue('#pd-paywhich'), await q.inputValue('#pd-payday')], ['-1', '5']);
    await q.context().close();
  }

  // ---------- 6c. usual week: 48 h a week, swaps and extras ----------
  {
    const q = await fresh();
    await setSchedule(q, 20, 28, 'same', true);
    await setCut(q, '-2', 5);
    eq('usual week is the default method', await q.getAttribute('#pd-basis [data-basis=simple]', 'aria-pressed'), 'true');
    eq('not-booked box hidden in usual-week mode', await q.isHidden('#pd-xbox'), true);
    await q.fill('#pd-shours', '48'); await q.dispatchEvent('#pd-shours', 'input');
    const st = async () => q.$$eval('#pdOut .stat', s => Object.fromEntries(s.map(x => [x.querySelector('.k').textContent, x.querySelector('.v').textContent])));
    const rows = async () => q.$$eval('#pdOut table', t => [...t[0].querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent)));
    const takeHome = g => g - incomeTax(g * 12) / 12 - natIns(g * 12) / 12;
    // 21 Nov - 18 Dec 2026 is 28 days = 4 weeks
    eq('weeks in period', (await st())['Weeks in this period'], '4 (28 days)');
    let g = 48 * 4 * 13.49;
    near('usual pay only', (await rows()).slice(-1)[0][3], g);
    near('take-home', await q.textContent('#pdOut .big'), takeHome(g));
    eq('no changes yet', /None\. This pay period is your usual hours/.test(await q.textContent('#pd-adj')), true);
    // swap 12 h to Class 2
    await q.click('#pd-addswap');
    eq('swap defaults to the other rate', await q.inputValue('#pd-adj .adjrow select[data-ak=rate]'), 'Class 2');
    g += 12 * (17.13 - 13.49);
    let r = await rows();
    eq('rows after swap', r.map(x => x[0] + ' ' + x[1]), ['Contract 180', 'Class 2 12', 'Total before tax 192']);
    near('total after swapping 12 h', r.slice(-1)[0][3], g);
    // 12 extra hours of Class 2 at time and a half
    await q.click('#pd-addextra');
    const extra = q.locator('#pd-adj .adjrow').nth(1);
    await extra.locator('select[data-ak=rate]').selectOption('Class 2');
    await extra.locator('input[data-ak=mult]').fill('1.5'); await extra.locator('input[data-ak=mult]').dispatchEvent('input');
    g += 12 * 17.13 * 1.5;
    r = await rows();
    eq('rows with extra', r.map(x => x[0] + ' ' + x[1]), ['Contract 180', 'Class 2 12', 'Class 2 ×1.5 12', 'Total before tax 204']);
    near('total with extra hours', r.slice(-1)[0][3], g);
    near('take-home with changes', await q.textContent('#pdOut .big'), takeHome(g));
    const s2 = await st(); eq('stats', [s2['Usual hours'], s2['Swapped to another rate'], s2['Extra hours']], ['192', '12 h', '12 h']);
    // switch the swap into an extra and back via the type picker
    await q.locator('#pd-adj .adjrow').nth(0).locator('select[data-ak=kind]').selectOption('extra');
    near('swap changed to extra adds the full hours', (await rows()).slice(-1)[0][3], 48 * 4 * 13.49 + 12 * 17.13 + 12 * 17.13 * 1.5);
    await q.locator('#pd-adj .adjrow').nth(0).locator('select[data-ak=kind]').selectOption('swap');
    // too many swapped hours warns
    await q.locator('#pd-adj .adjrow').nth(0).locator('input[data-ak=hours]').fill('200'); await q.locator('#pd-adj .adjrow').nth(0).locator('input[data-ak=hours]').dispatchEvent('input');
    eq('warns when swapping more than usual hours', /You have swapped 200 h/.test(await q.textContent('#pdOut')), true);
    await q.locator('#pd-adj .adjrow').nth(0).locator('input[data-ak=hours]').fill('12'); await q.locator('#pd-adj .adjrow').nth(0).locator('input[data-ak=hours]').dispatchEvent('input');
    // next period: 19 Dec - 22 Jan = 35 days = 5 weeks, no changes carried over
    await q.click('#pd-next');
    eq('next period has 5 weeks', (await st())['Weeks in this period'], '5 (35 days)');
    near('next period is usual pay only', (await rows()).slice(-1)[0][3], 48 * 5 * 13.49);
    eq('changes belong to their own period', /None\./.test(await q.textContent('#pd-adj')), true);
    await q.click('#pd-now');
    eq('changes still there on this period', await q.$$eval('#pd-adj .adjrow', x => x.length), 2);
    // remove the extra
    await q.locator('#pd-adj .adjrow').nth(1).locator('[data-adel]').click();
    near('after removing the extra', (await rows()).slice(-1)[0][3], 48 * 4 * 13.49 + 12 * (17.13 - 13.49));
    await q.waitForTimeout(800); await q.reload(); await q.click('[data-tabbtn=payday]');
    eq('usual week and changes saved', [await q.inputValue('#pd-shours'), await q.$$eval('#pd-adj .adjrow', x => x.length)], ['48', 1]);
    near('same total after reload', (await rows()).slice(-1)[0][3], 48 * 4 * 13.49 + 12 * (17.13 - 13.49));
    // switching method
    await q.click('#pd-basis [data-basis=logged]');
    eq('logged mode shows the shifts view', /No shifts logged between/.test(await q.textContent('#pdOut')), true);
    await q.click('#pd-basis [data-basis=simple]');
    await q.context().close();
  }

  // ---------- 7. phone ----------
  const m = await b.newPage({ viewport: { width: 360, height: 800 } }); m.on('pageerror', e => errs.push(e.message));
  await m.goto(URL + '#payday');
  eq('phone: no sideways scroll', await m.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  eq('phone: no tab label cut off', await m.$$eval('.tabs button', bs => bs.filter(x => x.scrollWidth > x.clientWidth).length), 0);

  console.log(`Pay day: PASSED ${pass}, FAILED ${fail}`); fails.forEach(f => console.log('  FAIL ' + f));
  console.log('page errors:', errs.length ? errs : 'none');
  await b.close(); process.exit(fail || errs.length ? 1 : 0);
})();
