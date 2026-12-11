/**
 * Launches the real FastAPI backend with an isolated synthetic image library,
 * connects a headless Chromium browser to the built frontend, exercises core
 * UI + dry-run generation flows, and saves PNG screenshots to
 * `frontend/visual-review-backend/`.
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const outputDir = resolve('visual-review-backend');
await mkdir(outputDir, { recursive: true });

const pythonExe = process.env.ARK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const backendProc = spawn(pythonExe, ['../scripts/synthetic_studio.py', '--port', '0'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

let readyInfo = null;
let stderrLog = '';
backendProc.stderr.on('data', (chunk) => { stderrLog += chunk.toString(); });

await new Promise((resolveReady, rejectReady) => {
  const timer = setTimeout(() => {
    rejectReady(new Error(`Timed out waiting for synthetic backend.\n${stderrLog}`));
  }, 30000);
  let buf = '';
  backendProc.stdout.on('data', (chunk) => {
    buf += chunk.toString();
    for (const line of buf.split(/\r?\n/)) {
      if (line.startsWith('ARK_SYNTHETIC_READY ')) {
        clearTimeout(timer);
        readyInfo = JSON.parse(line.slice('ARK_SYNTHETIC_READY '.length));
        resolveReady();
      }
    }
  });
  backendProc.on('exit', (code) => {
    clearTimeout(timer);
    rejectReady(new Error(`Synthetic backend exited early (${code}).\n${stderrLog}`));
  });
});

if (!readyInfo?.frontendBuilt) {
  backendProc.kill();
  throw new Error('frontend/dist not found. Run `npm run build` inside frontend/ first.');
}

const report = {
  baseUrl: readyInfo.baseUrl,
  screenshots: [],
  errors: [],
  consoleErrors: [],
};

async function snap(page, name) {
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
    await Promise.race([
      Promise.all([...document.images].map((img) => img.decode().catch(() => {}))),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  });
  const path = join(outputDir, `${name}.png`);
  await page.screenshot({ path, animations: 'disabled', scale: 'css' });
  const brokenImages = await page.evaluate(() =>
    [...document.images]
      .filter((img) => img.getBoundingClientRect().width > 0 && img.complete && img.naturalWidth === 0)
      .map((img) => img.src),
  );
  report.screenshots.push({ name, path, brokenImages });
  if (brokenImages.length) {
    report.errors.push(`Broken images in ${name}: ${brokenImages.join(', ')}`);
  }
}

let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on('pageerror', (err) => report.errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') report.consoleErrors.push(msg.text());
  });

  await page.goto(readyInfo.launchUrl, { waitUntil: 'networkidle' });

  // Unlock privacy cover if active
  const revealBtn = page.getByRole('button', { name: 'Reveal Workspace', exact: true });
  if (await revealBtn.isVisible().catch(() => false)) {
    await revealBtn.click();
  }

  await page.locator('.gallery-panel img').first().waitFor({ state: 'visible', timeout: 10000 });
  await snap(page, '01-main-backend-workspace');

  // Open Full Library + Reference Vault category assignment
  await page.locator('header').getByRole('button', { name: 'Open Full Library', exact: true }).click();
  await page.waitForTimeout(400);
  await snap(page, '02-full-library-grid');
  const library = page.getByRole('dialog', { name: 'Full Image Library' });
  await library.getByRole('button', { name: /All references/ }).click();
  await snap(page, '03-reference-vault');
  const reference = library.locator('[data-asset-id="import_20260101_100000_000001"]');
  await reference.getByRole('button', { name: /View detailed information/ }).click();
  const category = library.getByLabel('Reference vault category');
  await category.waitFor();
  const updated = page.waitForResponse(
    (r) => r.url().includes('/api/assets/import_20260101_100000_000001') && r.request().method() === 'PATCH',
  );
  await category.selectOption('Styles');
  const categoryResponse = await updated;
  if (!categoryResponse.ok() || (await categoryResponse.json()).asset.vault_category !== 'Styles') {
    throw new Error('Vault category assignment failed');
  }
  await snap(page, '04-reference-category-assignment');
  await library.getByRole('button', { name: 'Close Full Library' }).click();

  // Open Patch Studio, draw rectangle mask, import synthetic patch, apply & save variant
  await page.getByRole('button', { name: 'Open in Patch Studio', exact: true }).click();
  const patchStudio = page.getByRole('dialog', { name: 'Patch Studio' });
  const surface = patchStudio.getByLabel('Patch Studio selection canvas');
  await surface.waitFor({ state: 'visible' });
  const bounds = await surface.boundingBox();
  if (!bounds || bounds.width < 20 || bounds.height < 20) throw new Error('Patch Studio canvas missing');
  await page.mouse.move(bounds.x + bounds.width * 0.25, bounds.y + bounds.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.72, bounds.y + bounds.height * 0.72, { steps: 8 });
  await page.mouse.up();

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEklEQVR42mP8z8AARAwMjDAGACeAAwG1pQ6XAAAAAElFTkSuQmCC',
    'base64',
  );
  await patchStudio.getByRole('tab', { name: /^Patch/ }).click();
  await patchStudio.locator('.ark-patch-file-btn input[type="file"]').setInputFiles({
    name: 'synthetic-patch.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await patchStudio.getByRole('button', { name: 'Apply patch', exact: true }).click();
  await snap(page, '05-patch-studio-applied');

  const result = page.waitForResponse((r) => r.url().endsWith('/api/assets/import') && r.request().method() === 'POST');
  await patchStudio.getByRole('button', { name: 'Save variant', exact: true }).click();
  const response = await result;
  if (!response.ok()) throw new Error(`Patch variant import failed: ${response.status()}`);
  const asset = (await response.json()).asset;
  const pathname = new URL(asset.image_url, 'http://127.0.0.1').pathname;
  if (!asset.parent_id || !pathname.endsWith('.png')) {
    throw new Error(`Derived asset lacks lineage or PNG extension: ${JSON.stringify(asset)}`);
  }
  report.derivedAsset = { id: asset.id, parentId: asset.parent_id };
  await patchStudio.waitFor({ state: 'hidden' });
  await snap(page, '06-patch-variant-saved');
} catch (err) {
  report.errors.push(err.message);
} finally {
  await browser?.close();
  backendProc.kill();
  await writeFile(join(outputDir, 'report.json'), JSON.stringify(report, null, 2));
}

if (report.errors.length) {
  console.error('Backend visual smoke failed:', report.errors);
  process.exitCode = 1;
} else {
  console.log('Backend visual smoke succeeded. Screenshots saved to', outputDir);
}
