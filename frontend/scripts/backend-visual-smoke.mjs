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

  // Open Full Library + Lineage Stacks
  await page.getByRole('button', { name: 'Open Full Library', exact: true }).click();
  await page.waitForTimeout(400);
  await snap(page, '02-full-library-grid');
  const stacksBtn = page.locator('button[title="Lineage stacks view"]');
  if (await stacksBtn.isVisible().catch(() => false)) {
    await stacksBtn.click();
    await snap(page, '03-full-library-lineage-stacks');
  }
  await page.keyboard.press('Escape');

  // Switch to Board tab
  await page.getByRole('tab', { name: 'Board' }).click();
  await snap(page, '04-canvas-v2-board');
  await page.getByRole('tab', { name: 'Main image' }).click();

  // Trigger a dry-run generation through the live FastAPI queue
  await page.getByRole('button', { name: 'Open generation setup' }).click();
  const dryRunSwitch = page.getByRole('checkbox', { name: /Dry Run/i }).first();
  if (await dryRunSwitch.isVisible().catch(() => false)) {
    if (!(await dryRunSwitch.isChecked())) await dryRunSwitch.click();
  }
  await page.getByRole('button', { name: 'Close generation setup' }).click();
  await page.getByRole('textbox', { name: 'Generation prompt' }).fill('Synthetic dry-run smoke screenshot');
  await page.locator('.generate-button').click();
  await page.waitForTimeout(3200);
  await snap(page, '05-after-dry-run-generation');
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
