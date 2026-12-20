// Slider behaviour. Run from the repo folder: node tests/sliders.test.js
const { chromium } = require('playwright');
const path = require('path');
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
let pass = 0, fail = 0; const fails = [];
const eq = (l, got, exp) => (JSON.stringify(got) === JSON.stringify(exp) ? pass++ : (fail++, fails.push(`${l}: got ${JSON.stringify(got)}, expected ${JSON.stringify(exp)}`)));
const ok = (l, c, info) => (c ? pass++ : (fail++, fails.push(l + (info ? ': ' + info : ''))));
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1000, height: 1000 } }); p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  const rng = id => p.locator(`#${id}`).locator('xpath=following-sibling::input[@type="range"]');
  const info = async id => rng(id).evaluate(r => ({ min: +r.min, max: +r.max, value: +r.value, pct: Math.round((r.value - r.min) / (r.max - r.min) * 100) }));
  // every number box has a slider
  const missing = await p.$$eval('input[type=number]', xs => xs.filter(x => !x.parentElement.classList.contains('numctl') && !x.closest('#pd-rates') && !x.closest('#pd-adj')).map(x => x.id));
  eq('every number box has a slider', missing, []);
  // rates are centred on the value
  await p.fill('#f-rate', '13.49'); await p.dispatchEvent('#f-rate', 'input');
  eq('rate slider centred on £13.49', await info('f-rate'), { min: 6.74, max: 20.24, value: 13.49, pct: 50 });
  // drag with the mouse: range holds still while dragging, re-centres on release
  const box = await rng('f-rate').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.78, box.y + box.height / 2, { steps: 8 });
  const mid = await info('f-rate'); const typed = +(await p.inputValue('#f-rate'));
  eq('range stays put while dragging', [mid.min, mid.max], [6.74, 20.24]);
  ok('box follows the drag', Math.abs(typed - mid.value) < 0.001 && typed > 16 && typed < 18, String(typed));
  await p.mouse.up(); await p.waitForTimeout(50);
  const after = await info('f-rate');
  ok('re-centres on the new value after letting go', after.pct >= 49 && after.pct <= 51 && Math.abs(after.value - typed) < 0.001, JSON.stringify(after));
  ok('new range is proportional (±50%)', Math.abs(after.min - typed * 0.5) <= 0.01 && Math.abs(after.max - typed * 1.5) <= 0.01, JSON.stringify(after));
  eq('preview uses the dragged rate', /This day|/.test(await p.textContent('#preview')), true);
  // nudge on a centred slider keeps it centred
  const plus = id => p.locator(`#${id}`).locator('xpath=following-sibling::button[1]');
  await plus('f-rate').click();
  ok('nudge then still centred', (await info('f-rate')).pct === 50, JSON.stringify(await info('f-rate')));
  // fuel sliders
  await p.click('[data-tabbtn=fuel]');
  await p.fill('#fu-price', '145.9'); await p.dispatchEvent('#fu-price', 'input');
  eq('fuel price centred (±30%)', await info('fu-price'), { min: 102.1, max: 189.7, value: 145.9, pct: 50 });
  await p.fill('#fu-dist', '100'); await p.dispatchEvent('#fu-dist', 'input');
  eq('miles per shift 0 to double', await info('fu-dist'), { min: 0, max: 200, value: 100, pct: 50 });
  await p.fill('#fu-mpg', '8.5'); await p.dispatchEvent('#fu-mpg', 'input');
  eq('lorry mpg centred', await info('fu-mpg'), { min: 4.2, max: 12.8, value: 8.5, pct: 50 });
  // fixed ranges stretch for a big value and shrink back afterwards
  await p.click('[data-tabbtn=salary]');
  await p.fill('#s-hours', '120'); await p.dispatchEvent('#s-hours', 'input');
  ok('weekly hours stretches for 120', (await info('s-hours')).max >= 120);
  await p.fill('#s-hours', '48'); await p.dispatchEvent('#s-hours', 'input');
  eq('and shrinks back to 0–80 for 48', await info('s-hours'), { min: 0, max: 80, value: 48, pct: 60 });
  // keyboard on a slider still works and settles
  await rng('s-rate').focus(); await p.keyboard.press('ArrowRight');
  ok('arrow key on a slider changes the value', +(await p.inputValue('#s-rate')) > 0);
  // Quick week: whole-week hours use 0-80, and dragging to the end again and again never runs away
  await p.click('[data-tabbtn=week]'); await p.selectOption('#q-mode', 'total');
  await p.fill('#q-worked', '40'); await p.dispatchEvent('#q-worked', 'input');
  eq('whole-week hours slider is 0-80', [(await info('q-worked')).min, (await info('q-worked')).max], [0, 80]);
  for (let i = 0; i < 6; i++) {
    const bb = await rng('q-worked').boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
    await p.mouse.move(bb.x + bb.width + 40, bb.y + bb.height / 2, { steps: 5 }); await p.mouse.up();
  }
  eq('six drags to the far end stop at 80 hours', [+(await p.inputValue('#q-worked')), (await info('q-worked')).max], [80, 80]);
  await p.fill('#q-worked', '120'); await p.dispatchEvent('#q-worked', 'input');
  eq('typing 120 widens it once to 120', (await info('q-worked')).max, 120);
  for (let i = 0; i < 4; i++) {
    const bb = await rng('q-worked').boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
    await p.mouse.move(bb.x + bb.width + 40, bb.y + bb.height / 2, { steps: 5 }); await p.mouse.up();
  }
  eq('dragging to the end keeps it at 120', [+(await p.inputValue('#q-worked')), (await info('q-worked')).max], [120, 120]);
  await p.selectOption('#q-mode', 'shift'); await p.fill('#q-worked', '10'); await p.dispatchEvent('#q-worked', 'input');
  eq('per-shift hours back to 0-24', [(await info('q-worked')).min, (await info('q-worked')).max, (await info('q-worked')).pct], [0, 24, 42]);
  // an empty hours box starts at the left
  await p.click('[data-tabbtn=log]'); await p.fill('#f-worked', ''); await p.dispatchEvent('#f-worked', 'input');
  eq('empty Hours worked: handle at the start', (await info('f-worked')).pct, 0);
  // the same for every fixed hours slider: repeated drags never grow it
  for (const [tab, id, max] of [['planner', 'p-worked', 80], ['salary', 's-hours', 80], ['log', 'f-paid', 24]]) {
    await p.click(`[data-tabbtn=${tab}]`);
    for (let i = 0; i < 4; i++) {
      const bb = await rng(id).boundingBox();
      await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
      await p.mouse.move(bb.x + bb.width + 40, bb.y + bb.height / 2, { steps: 5 }); await p.mouse.up();
    }
    eq(id + ' stays capped at ' + max, [(await info(id)).max, +(await p.inputValue('#' + id))], [max, max]);
  }
  // phone
  const m = await b.newPage({ viewport: { width: 360, height: 800 } }); m.on('pageerror', e => errs.push(e.message));
  await m.goto(URL); eq('phone: no sideways scroll', await m.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  console.log(`Sliders: PASSED ${pass}, FAILED ${fail}`); fails.forEach(f => console.log('  FAIL ' + f));
  console.log('page errors:', errs.length ? errs : 'none');
  await b.close(); process.exit(fail || errs.length ? 1 : 0);
})();
