// Compare every figure on every tab between two builds given the same inputs.
// Usage: node tests/compare-builds.js old/index.html index.html
const { chromium } = require('playwright');
const path = require('path');
const [A, B] = process.argv.slice(2).map(f => 'file://' + path.resolve(f));
async function run(b, url) {
  const p = await b.newPage({ viewport: { width: 1000, height: 1300 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-11-12T10:00:00')); await p.goto(url);
  const out = {};
  const fill = async (id, v) => { await p.fill('#' + id, String(v)); await p.dispatchEvent('#' + id, 'input'); };
  await p.click('summary:has-text("Defaults")'); await fill('d-hpw', 48); await p.dispatchEvent('#d-hpw', 'change');
  for (const [d, w, pd, r] of [['2026-11-09', 10, 12, 13.49], ['2026-11-10', 11, 12, 13.49], ['2026-11-11', 9, 12, 17.13]]) {
    await p.fill('#f-date', d); await p.fill('#f-worked', String(w)); await p.fill('#f-paid', String(pd)); await p.fill('#f-rate', String(r)); await p.dispatchEvent('#f-rate', 'input'); await p.click('#save');
  }
  await p.click('button[data-mode=week]');
  const txt = async sel => (await p.$$eval(sel, xs => xs.map(x => x.innerText))).join('\n').replace(/[ \t]+/g, ' ');
  out.summary = await txt('#summary'); out.chart = await txt('#chartBody');
  out.log = (await p.$$eval('#log tbody tr', rs => rs.map(r => [...r.children].slice(0, 6).map(c => c.innerText.replace(/\n.*$/s, '')).join(' | ')))).join('\n');
  await p.click('#taxmode button[data-tax="1"]'); out.summaryAfter = await txt('#summary'); await p.click('#taxmode button[data-tax="0"]');
  await p.click('[data-tabbtn=week]'); for (const [id, v] of [['q-shifts', 4], ['q-paid', 12], ['q-worked', 10], ['q-rate', 13.49], ['q-mult', 1]]) await fill(id, v); out.quick = await txt('#quickOut');
  await p.click('[data-tabbtn=salary]'); for (const [id, v] of [['s-hours', 48], ['s-rate', 13.49], ['s-weeks', 52], ['s-othours', 12], ['s-otmult', 1.5], ['pn-pct', 5], ['pn-emp', 3]]) await fill(id, v);
  out.salary = await txt('#salaryOut'); await p.click('#taxinfo summary'); out.taxinfo = await txt('#taxInfoBody');
  await p.click('[data-tabbtn=planner]'); for (const [id, v] of [['p-paid', 48], ['p-worked', 40], ['p-rate', 13.49], ['p-otpaid', 8], ['p-otworked', 6], ['p-otmult', 1.5], ['p-ottimes', 2]]) await fill(id, v); out.planner = await txt('#plannerOut');
  await p.click('[data-tabbtn=fuel]'); for (const [id, v] of [['fu-mpg', 40], ['fu-dist', 100], ['fu-shifts', 4], ['fu-price', 145.9]]) await fill(id, v); out.fuel = await txt('#fuelOut') + await txt('#fuelSteps') + await txt('#fuelPrices');
  await p.close(); return { out, errs };
}
(async () => {
  const b = await chromium.launch(); const a = await run(b, A), c = await run(b, B); let diffs = 0;
  for (const k of Object.keys(a.out)) { if (a.out[k] !== c.out[k]) { diffs++; console.log('DIFFERENT: ' + k + '\n--- before\n' + a.out[k].slice(0, 600) + '\n--- after\n' + c.out[k].slice(0, 600)); } else console.log('same: ' + k + ' (' + a.out[k].length + ' chars)'); }
  console.log('page errors before:', a.errs.length, 'after:', c.errs.length, '| sections that differ:', diffs);
  await b.close(); process.exit(diffs || c.errs.length ? 1 : 0);
})();
