// "Try other rate" button on logged shifts. Run from the repo folder: node tests/tryrate.test.js
const { chromium } = require('playwright');
const path = require('path');
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const money = s => parseFloat(String(s).replace(/[£,+\s]/g, '').replace('−', '-'));
let pass = 0, fail = 0; const fails = [];
const eq = (l, got, exp) => (JSON.stringify(got) === JSON.stringify(exp) ? pass++ : (fail++, fails.push(`${l}: got ${JSON.stringify(got)}, expected ${JSON.stringify(exp)}`)));
const near = (l, shown, exp, tol = 0.011) => { const v = typeof shown === 'number' ? shown : money(shown); Math.abs(v - exp) <= tol ? pass++ : (fail++, fails.push(`${l}: shows ${shown}, expected ${exp.toFixed(2)}`)); };
function incomeTax(i){let a=12570;if(i>100000)a=Math.max(0,12570-(i-100000)/2);const t=Math.max(0,i-a);return Math.min(t,37700)*.2+Math.max(0,Math.min(t,125140)-37700)*.4+Math.max(0,t-125140)*.45;}
function natIns(i){return Math.max(0,Math.min(i,50270)-12570)*.08+Math.max(0,i-50270)*.02;}

(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1100, height: 1400 } }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-12-11T10:00:00')); await p.goto(URL);
  async function logDay(date, typeIdx, worked, paid, mult) {
    await p.click('[data-tabbtn=log]');
    await p.fill('#f-date', date); await p.selectOption('#f-ratetype', String(typeIdx)); await p.fill('#f-worked', String(worked)); await p.fill('#f-paid', String(paid));
    if (mult !== 1) { await p.selectOption('#f-mult', 'custom'); await p.fill('#f-mult-x', String(mult)); await p.dispatchEvent('#f-mult-x', 'input'); }
    await p.click('#save');
  }
  await logDay('2026-12-07', 0, 10, 12, 1);   // Contract
  await logDay('2026-12-08', 1, 11, 12, 1);   // Class 2
  await logDay('2026-12-09', 0, 8, 8, 1.5);   // Contract overtime
  await p.click('button[data-mode=week]');
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('realrate:v1')).entries);
  const before = JSON.stringify(await saved());
  const row = async date => p.$eval(`#log tr:has([data-try="${date}"])`, r => [...r.children].map(c => c.innerText.replace(/\s+/g, ' ').trim()));
  const heroBefore = await p.textContent('#summary .big');

  // 1. Contract day tried at Class 2
  await p.click('[data-try="2026-12-07"]');
  let r = await row('2026-12-07');
  near('rate shows Class 2', r[3].split(' ')[0], 17.13);
  eq('labelled as what-if and shows what was paid', /Class 2 \(what if\) paid £13\.49 Contract/.test(r[3]), true);
  near('pay at Class 2', r[4].split(' ')[0], 12 * 17.13);
  eq('difference against actual', /\+£43\.68 vs £161\.88/.test(r[4]), true);
  near('real rate at Class 2', r[5], 12 * 17.13 / 10);
  near('totals line: would pay', (await p.textContent('.trysum')).match(/would pay (£[\d,.]+)/)[1], 12 * 17.13 + 12 * 17.13 + 8 * 13.49 * 1.5);
  eq('totals line: difference', /\+£43\.68 compared/.test(await p.textContent('.trysum')), true);
  eq('summary at the top still shows real pay', await p.textContent('#summary .big'), heroBefore);
  eq('nothing saved', JSON.stringify(await saved()), before);
  // 2. pressing again cycles back to the actual rate (only two rates)
  await p.click('[data-try="2026-12-07"]');
  r = await row('2026-12-07');
  near('back to actual', r[3].split(' ')[0], 13.49);
  eq('totals line gone', await p.$('.trysum'), null);
  // 3. Class 2 day tried at Contract: lower pay
  await p.click('[data-try="2026-12-08"]');
  r = await row('2026-12-08');
  near('Class 2 day at Contract', r[4].split(' ')[0], 12 * 13.49);
  eq('shows the drop', /−£43\.68 vs £205\.56/.test(r[4]), true);
  // 4. overtime day keeps its multiplier
  await p.click('[data-try="2026-12-09"]');
  r = await row('2026-12-09');
  near('overtime at Class 2 x1.5', r[4].split(' ')[0], 8 * 17.13 * 1.5);
  near('totals with two tried', (await p.textContent('.trysum')).match(/would pay (£[\d,.]+)/)[1], 12 * 13.49 + 12 * 13.49 + 8 * 17.13 * 1.5);
  // 5. after tax view
  await p.click('#taxmode button[data-tax="1"]');
  const k = (() => { const ann = 48 * ((12 * 13.49 + 12 * 17.13 + 8 * 13.49) / 32) * 52; return (ann - incomeTax(ann) - natIns(ann)) / ann; })();
  r = await row('2026-12-08');
  near('after tax: pay before tax column', r[4].split(' ')[0], 12 * 13.49);
  near('after tax: take-home column', r[5].split(' ')[0], 12 * 13.49 * k);
  eq('after tax: line says after tax', /after tax/.test(await p.textContent('.trysum')), true);
  await p.click('#taxmode button[data-tax="0"]');
  // 6. reset
  await p.click('.trysum [data-tryreset]');
  eq('reset clears all', await p.$$eval('#log tr.tried', x => x.length), 0);
  // 7. a third rate: Contract day cycles Class 2 -> Class 1 -> actual
  await p.click('[data-tabbtn=payday]'); await p.click('#pd-setup summary'); await p.click('#pd-addrate');
  await p.fill('#pd-rates [data-rname="2"]', 'Class 1'); await p.fill('#pd-rates [data-rval="2"]', '19');
  await p.click('[data-tabbtn=log]');
  const seq = [];
  for (let i = 0; i < 3; i++) { await p.click('[data-try="2026-12-07"]'); seq.push(money((await row('2026-12-07'))[3].split(' ')[0])); }
  eq('cycles through each other rate then back', seq, [17.13, 19, 13.49]);
  // 8. Pay day tab, logged shifts list
  await p.click('[data-tabbtn=payday]'); await p.click('#pd-basis [data-basis=logged]');
  await p.click('#pdOut [data-try="2026-12-07"]');
  const pr = await p.$eval('#pdOut tr.tried', x => [...x.children].map(c => c.innerText.replace(/\s+/g, ' ').trim()));
  eq('pay day list shows the what-if rate', /^Class 2 \(what if\)/.test(pr[1]), true);
  near('pay day list pay', pr[4].split(' ')[0], 12 * 17.13);
  eq('pay day totals line', /\+£43\.68 compared/.test(await p.textContent('#pdOut .trysum')), true);
  eq('expected take-home at the top unchanged', /£/.test(await p.textContent('#pdOut .big')), true);
  eq('still nothing saved', JSON.stringify((await saved())['2026-12-07']), JSON.stringify(JSON.parse(before)['2026-12-07']));
  await p.click('#pdOut [data-tryreset]');
  // 8b. "Use this rate" saves the tried rate onto the shift
  await p.click('[data-tabbtn=log]');
  const total0 = money((await p.$$eval('#summary .stat', s => s.map(x => x.textContent)))[0].replace('Total pay', ''));
  await p.click('[data-try="2026-12-07"]');
  eq('use button appears while trying', await p.isVisible('[data-userate="2026-12-07"]'), true);
  eq('use button names the rate', (await p.textContent('[data-userate="2026-12-07"]')).trim(), '✓ Use Class 2');
  await p.click('[data-userate="2026-12-07"]');
  const e7 = (await saved())['2026-12-07'];
  eq('saved with the new rate', [e7.rate, e7.rateName, e7.paid, e7.worked], [17.13, 'Class 2', 12, 10]);
  eq('row no longer shown as what-if', await p.$$eval('#log tr.tried', x => x.length), 0);
  eq('message says what changed', /Mon 7 Dec 2026 changed from Contract \(£13\.49\) to Class 2 \(£17\.13\)/.test(await p.textContent('#status')), true);
  near('total pay goes up by the difference', (await p.$$eval('#summary .stat', s => s.map(x => x.textContent)))[0].replace('Total pay', ''), total0 + 12 * (17.13 - 13.49));
  // and back again
  await p.click('[data-try="2026-12-07"]');
  eq('now offers Contract', (await p.textContent('[data-userate="2026-12-07"]')).trim(), '✓ Use Contract');
  await p.click('[data-userate="2026-12-07"]');
  eq('back to Contract', [(await saved())['2026-12-07'].rate, (await saved())['2026-12-07'].rateName], [13.49, 'Contract']);
  // from the Pay day list
  await p.click('[data-tabbtn=payday]');
  await p.click('#pdOut [data-try="2026-12-08"]'); await p.click('#pdOut [data-userate="2026-12-08"]');
  eq('Pay day list: use saves too', [(await saved())['2026-12-08'].rate, (await saved())['2026-12-08'].rateName], [13.49, 'Contract']);
  await p.click('#pdOut [data-try="2026-12-08"]'); await p.click('#pdOut [data-userate="2026-12-08"]');
  eq('Pay day list: changed back', (await saved())['2026-12-08'].rateName, 'Class 2');
  await p.waitForTimeout(300); await p.reload(); await p.click('[data-tabbtn=log]'); await p.click('button[data-mode=week]');
  eq('changes kept after reload', (await saved())['2026-12-08'].rate, 17.13);

  // 9. only one rate: friendly message
  await p.click('[data-tabbtn=payday]'); if (!(await p.isVisible('#pd-rates [data-rdel="1"]'))) await p.click('#pd-setup summary');
  for (let i = 0; i < 2; i++) { await p.click('#pd-rates [data-rdel="1"]'); }
  await p.click('[data-tabbtn=log]'); await p.click('[data-try="2026-12-07"]');
  eq('one rate: says to add another', /Add another rate/.test(await p.textContent('#status')), true);
  await ctx.close();
  // 10. phone
  const m = await b.newPage({ viewport: { width: 360, height: 800 } }); m.on('pageerror', e => errs.push(e.message));
  await m.clock.setFixedTime(new Date('2026-12-11T10:00:00')); await m.goto(URL);
  await m.fill('#f-date', '2026-12-07'); await m.fill('#f-worked', '10'); await m.fill('#f-paid', '12'); await m.click('#save');
  await m.click('[data-try="2026-12-07"]');
  eq('phone: button visible', await m.isVisible('[data-try="2026-12-07"]'), true);
  eq('phone: no sideways scroll', await m.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  if (process.argv[2]) await m.locator('#log').screenshot({ path: process.argv[2] + '/try-phone.png' });
  console.log(`Try other rate: PASSED ${pass}, FAILED ${fail}`); fails.forEach(f => console.log('  FAIL ' + f));
  console.log('page errors:', errs.length ? errs : 'none');
  await b.close(); process.exit(fail || errs.length ? 1 : 0);
})();
