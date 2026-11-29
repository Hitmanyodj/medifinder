// Browser test of the main journeys. Needs: npm run build, and Playwright installed.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const shots = process.env.SHOTS;
const app = await createServer({ now: () => 720 });
await new Promise((r) => app.server.listen(0, r));
const base = `http://localhost:${app.server.address().port}`;
const browser = await chromium.launch();
const errors = [];

async function open(viewport = { width: 1280, height: 850 }) {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => (d.message().includes('XSS') ? errors.push('XSS ran') : d.accept()));
  await page.route(/tile\.openstreetmap/, (r) => r.abort());
  await page.goto(base);
  return page;
}
const step = (name) => console.log('✓', name);
const shot = (p, name) => shots && p.screenshot({ path: `${shots}/${name}.png` });

try {
  const c = await open();
  await c.getByLabel('Email').fill('user@medifinder.demo');
  await c.getByLabel('Password').fill('wrong1');
  await c.getByRole('button', { name: 'Log in' }).click();
  await c.getByRole('alert').getByText('Wrong login').waitFor();
  await c.getByLabel('Password').fill('123456');
  await c.getByRole('button', { name: 'Log in' }).click();
  await c.getByText('You have no active reservations.').waitFor();
  step('wrong password refused; new account has no fake reservation');

  const s = await open();
  await s.getByRole('link', { name: 'Pharmacy login' }).click();
  await s.getByRole('button', { name: 'Fill in' }).click();
  await s.getByRole('button', { name: 'Log in' }).click();
  await s.getByText('Medicines listed').waitFor();
  await s.goto(`${base}/#/profile`);
  await s.waitForURL(/#\/pharmacy$/);
  await s.getByRole('link', { name: /Inventory/ }).first().click();
  await s.getByLabel('Search inventory').fill('antacid');
  assert.equal(await s.locator('tbody tr').count(), 1);
  assert.equal(await s.locator('.sidebar .nav-item.active').count(), 1);
  step('pharmacy login, customer pages blocked, inventory search, one menu item highlighted');

  await c.goto(`${base}/#/search`);
  const box = c.locator('#medicine-search');
  await box.fill('<img src=x onerror=alert("XSS")>');
  await c.getByText('No exact match').waitFor();
  assert.equal(await c.locator('.suggest img').count(), 0);
  await box.fill('Vitamin C');
  await c.locator('.suggest button').first().waitFor();
  assert.deepEqual(await c.locator('.suggest button strong').allTextContents(), ['Vitamin C 500 mg']);
  await box.press('Enter');
  await box.fill('Antacid');
  await c.locator('.suggest button').first().click();
  await c.getByTestId('match').first().waitFor();
  assert.equal(await c.getByTestId('match').count(), 6);
  await shot(c, 'search');
  step('HTML shown as text; exact search; 6 pharmacies ranked');

  const city = c.getByTestId('match').filter({ hasText: 'CityCare Pharmacy' });
  await city.locator('.flex-between').filter({ hasText: 'Antacid Chewable' }).last().getByRole('button', { name: '+ Add to cart' }).click();
  await c.reload();
  await c.getByLabel('Cart', { exact: true }).click();
  await c.getByTestId('cart-group').waitFor();
  step('cart survives refresh');

  await c.getByLabel('Quantity of Antacid Chewable').selectOption('2');
  await c.getByRole('button', { name: /Reserve 1 medicine/ }).click();
  await c.getByText('Waiting for the pharmacy').waitFor();
  const t1 = await c.getByTestId('countdown').textContent();
  await c.waitForTimeout(2100);
  assert.notEqual(await c.getByTestId('countdown').textContent(), t1);
  const detail = c.url();
  await c.reload();
  await c.getByText('Waiting for the pharmacy').waitFor();
  step('reservation made, timer counts down, survives refresh');

  await s.getByRole('link', { name: /Reservations/ }).first().click();
  const order = s.getByTestId('order').first();
  await order.getByRole('button', { name: 'Confirm' }).click();
  await c.locator('.card').getByText('Confirmed', { exact: true }).waitFor();
  await order.getByRole('button', { name: 'Mark ready' }).click();
  await c.locator('.card').getByText('Ready for pickup').waitFor();
  await shot(s, 'orders');
  await order.getByRole('button', { name: 'Picked up' }).click();
  await c.locator('.card').getByText('Completed', { exact: true }).waitFor();
  step('customer sees pharmacy actions live, without refreshing');

  await c.goto(`${base}/#/reservations`);
  await c.getByRole('button', { name: 'Completed' }).click();
  await c.getByRole('link', { name: 'View details' }).click();
  assert.equal(c.url(), detail);
  step('View details opens the right reservation');

  await c.goto(`${base}/#/pharmacies/1`);
  await c.getByRole('button', { name: 'Add Omeprazole 20 mg' }).waitFor();
  assert.ok(await c.getByRole('button', { name: 'Add Omeprazole 20 mg' }).isDisabled());
  await s.getByRole('link', { name: /Inventory/ }).first().click();
  await s.getByLabel('Edit Omeprazole 20 mg').click();
  await s.getByLabel('Available stock').fill('9');
  await s.getByRole('button', { name: 'Save' }).click();
  await c.locator('tr').filter({ hasText: 'Omeprazole' }).getByText('In stock').waitFor();
  assert.ok(await c.getByRole('button', { name: 'Add Omeprazole 20 mg' }).isEnabled());
  step('stock edit is saved and appears live for the customer');

  await s.getByRole('button', { name: '+ Add Medicine' }).click();
  await s.getByRole('combobox', { name: 'Medicine' }).selectOption('new');
  await s.getByLabel('Name', { exact: true }).fill('Demo Tablet 5 mg');
  await s.getByLabel('Generic name').fill('Demoium');
  await s.getByLabel('Dosage form').fill('Tablet');
  await s.getByLabel('Price (₹)').fill('12.5');
  await s.getByLabel('Available stock').fill('3');
  await s.getByRole('button', { name: 'Save' }).click();
  await s.getByLabel('Search inventory').fill('Demo Tablet');
  await s.getByLabel('Edit Demo Tablet 5 mg').waitFor();
  await s.getByLabel('Remove Demo Tablet 5 mg').click();
  await s.getByText('No medicines match.').waitFor();
  await s.getByRole('link', { name: /Analytics/ }).first().click();
  await s.getByText('Most searched').waitFor();
  await shot(s, 'analytics');
  step('add and remove medicine; analytics page');

  await c.goto(`${base}/#/pharmacies/999`);
  await c.getByText('Pharmacy not found.').waitFor();
  step('wrong pharmacy link says not found');

  await c.goto(`${base}/#/prescription`);
  await c.getByRole('button', { name: 'Use sample prescription' }).click();
  await c.getByTestId('detected').first().waitFor({ timeout: 60000 });
  assert.equal(await c.getByTestId('detected').count(), 4);
  await shot(c, 'prescription');
  await c.getByRole('button', { name: /I have checked these/ }).click();
  await c.getByTestId('match').first().getByText(/\/4 available/).waitFor();
  step('prescription image read, confirmed and matched');

  await c.goto(`${base}/#/`);
  await c.getByRole('button', { name: 'Toggle dark mode' }).click();
  await c.waitForTimeout(500);
  await shot(c, 'home-dark');
  await c.getByRole('button', { name: 'Toggle dark mode' }).click();

  for (const [who, paths] of [
    [['user@medifinder.demo', '123456', 'login'], ['/', '/search', '/pharmacies', '/pharmacies/1', '/cart', '/prescription', '/reservations', '/profile', '/settings', '/help', '/notifications']],
    [['pharmacy1', 'pharmacy123', 'pharmacy/login'], ['/pharmacy', '/pharmacy/inventory', '/pharmacy/reservations', '/pharmacy/analytics', '/pharmacy/profile']],
  ]) {
    for (const width of [320, 390]) {
      const m = await open({ width, height: 780 });
      await m.waitForURL(/#\/login/);
      await m.goto(`${base}/#/${who[2]}`);
      await m.getByRole('heading', { name: who[2] === 'login' ? 'Welcome back to MediFinder' : 'Pharmacy Login' }).waitFor();
      await m.locator('#login').fill(who[0]);
      await m.locator('#password').fill(who[1]);
      await m.getByRole('button', { name: 'Log in' }).click();
      await m.getByRole('button', { name: 'Menu' }).waitFor();
      for (const path of paths) {
        await m.goto(`${base}/#${path}`);
        await m.waitForTimeout(350);
        const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(over <= 0, `${path} is ${over}px too wide at ${width}px`);
        if (width === 390 && ['/', '/pharmacy/inventory'].includes(path)) await shot(m, `phone${path.replaceAll('/', '-')}`);
      }
      await m.getByRole('button', { name: 'Menu' }).click();
      await m.locator('.sidebar.open').waitFor();
    }
  }
  step('no sideways scrolling on phones; menu button opens the menu');

  assert.deepEqual(errors, []);
  console.log('ALL BROWSER CHECKS PASSED');
} finally {
  await browser.close();
  await app.close();
}
