import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const output = 'visual-review';
const base = 'http://127.0.0.1:5173/'; // Ark explicitly uses mock mode on this port.
await mkdir(output, { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], { stdio: 'inherit' });
let browser;
const report = { commit: process.env.ARK_HEAD_SHA || process.env.GITHUB_SHA || 'local', screenshots: [], errors: [], fallbackImages: [] };
const cache = new Map();

// Stable, non-private fixtures if the demo image CDN is unavailable.
function fallback(url) {
  const n = parseInt(createHash('sha256').update(url.split('?')[0]).digest('hex').slice(0, 6), 16);
  const hue = n % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"><defs><linearGradient id="s" x2=".2" y2="1"><stop stop-color="hsl(${hue},35%,27%)"/><stop offset="1" stop-color="hsl(${(hue+36)%360},44%,65%)"/></linearGradient></defs><rect width="1200" height="800" fill="url(#s)"/><circle cx="${250+n%600}" cy="220" r="90" fill="#f7dfaa" opacity=".85"/><path d="M0 540L260 290 500 530 760 330 1200 550V800H0Z" fill="hsl(${(hue+110)%360},23%,32%)"/><path d="M0 670Q350 450 700 650T1200 530V800H0Z" fill="hsl(${(hue+100)%360},24%,18%)"/></svg>`;
}
async function imageRoute(route) {
  const url = route.request().url();
  if (!cache.has(url)) cache.set(url, (async () => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error(String(response.status));
      return { body: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get('content-type') || 'image/jpeg' };
    } catch {
      report.fallbackImages.push(url);
      return { body: Buffer.from(fallback(url)), contentType: 'image/svg+xml' };
    }
  })());
  const asset = await cache.get(url);
  await route.fulfill({ status: 200, headers: {'Access-Control-Allow-Origin':'*'}, ...asset });
}
async function capture(page, name) {
  await page.mouse.move(0, 0);
  await page.evaluate(async () => {
    await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]);
    await Promise.race([Promise.all([...document.images].filter(i => i.loading !== 'lazy' || i.getBoundingClientRect().top < innerHeight).map(i => i.decode().catch(() => {}))), new Promise(r => setTimeout(r, 2000))]);
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(output, name + '.png'), animations: 'disabled', scale: 'css' });
  const layout = await page.evaluate(() => {
    const rect = s => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), bottom: Math.round(r.bottom), scrollHeight: e.scrollHeight, clientHeight: e.clientHeight };
    };
    return { viewport: [innerWidth, innerHeight], document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], canvas: rect('.image-stage'), controls: rect('.controls-panel'), gallery: rect('.gallery-panel'), toolbar: rect('.ark-canvas-toolbar'), generate: rect('.generate-button'), failedVisibleImages: [...document.images].filter(i => i.getBoundingClientRect().top < innerHeight && i.complete && !i.naturalWidth).length };
  });
  report.screenshots.push({ name, layout });
  if (layout.generate?.height && layout.controls?.height &&
      (layout.generate.bottom > layout.controls.bottom + 1 ||
       layout.generate.y < layout.controls.y ||
       layout.generate.bottom > layout.viewport[1] + 1)) {
    throw new Error('Generate action outside visible controls at ' + name);
  }
  if (layout.document[0] > layout.viewport[0] + 1 || layout.document[1] > layout.viewport[1] + 1) {
    throw new Error('Workspace overflows the browser viewport at ' + name);
  }
}
async function scenario(size) {
  const [width, height] = size;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    localStorage.setItem('ark-surface-theme', 'slate');
    localStorage.setItem('ark-mini-library-visible', 'true');
    localStorage.setItem('ark-mini-library-side', 'right');
    localStorage.setItem('ark-mini-columns', '2');
  });
  await context.route('https://images.unsplash.com/**', imageRoute);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => report.errors.push({ viewport: size, message: error.message }));
  const prefix = width + 'x' + height;
  try {
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-canvas-ready="true"]').waitFor({ state: 'visible' });
    const assertDockClear=async()=>{try{await page.waitForFunction(()=>{const d=document.querySelector('.ark-global-dock')?.getBoundingClientRect(),g=document.querySelector('.generate-button')?.getBoundingClientRect();return !!d&&!!g&&(d.right<=g.left||d.left>=g.right||d.bottom<=g.top||d.top>=g.bottom);},null,{timeout:3000});}catch(e){const diagnostics=await page.evaluate(()=>{const d=document.querySelector('.ark-global-dock'),g=document.querySelector('.generate-button');return {dock:d?.getBoundingClientRect().toJSON(),generate:g?.getBoundingClientRect().toJSON(),dockInline:d?.getAttribute('style'),computedLeft:d&&getComputedStyle(d).left,insideGrid:!!g?.closest('.ark-workspace-grid')};});throw Error('Dock overlap: '+JSON.stringify(diagnostics));}};
    await assertDockClear();
    await capture(page, prefix + '-library-open');
    await page.getByRole('combobox',{name:'Color theme'}).selectOption('graphite-black');
    if(await page.locator('.ark-app').getAttribute('data-theme')!=='graphite-black')throw Error('Graphite Black not applied');
    await capture(page,prefix+'-graphite-black');
    await page.getByRole('combobox',{name:'Color theme'}).selectOption('slate');
    const keyControls = await page.evaluate(()=>{
      const scroll=document.querySelector('.ark-controls-scroll')?.getBoundingClientRect();
      const ratio=document.querySelector('.ratio-field--quick')?.getBoundingClientRect();
      const buttons=document.querySelector('.ark-prompt-commands')?.getBoundingClientRect();
      return { visible: !!scroll&&!!ratio&&!!buttons&&ratio.bottom<=scroll.bottom+2&&buttons.bottom<=scroll.bottom+2, scrollBottom: scroll?.bottom, ratioBottom: ratio?.bottom, commandsBottom: buttons?.bottom };
    });
    if(!keyControls.visible) throw new Error('Prompt history or aspect ratio clipped in default workspace at '+prefix+': '+JSON.stringify(keyControls));
    if (width === 1440) {
      await page.getByRole('button', { name: 'Edit workspace layout' }).click();
      await capture(page, prefix + '-layout-edit');
      const dragPanel = async (source, target) => {
        const handle = page.getByRole('button', { name: 'Move ' + source, exact: true });
        const from = await handle.boundingBox();
        const to = await page.locator('[data-panel="' + target + '"]').boundingBox();
        if (!from || !to) throw new Error('Missing drag source or target');
        await page.mouse.move(from.x+from.width/2,from.y+from.height/2);
        await page.mouse.down();
        await page.mouse.move(to.x+to.width/2,to.y+Math.min(80,to.height/2),{steps:12});
        if (!(await page.locator('.ark-grid-drop-preview.is-primary').count())) throw new Error('No occupied drop preview');
        await page.mouse.up();
      };
      const geometry = async id => page.locator('[data-panel="' + id + '"]').evaluate(el => ['x','y','w','h'].map(k => Number(el.getAttribute('gs-'+k) || (k==='w'||k==='h'?1:0))));
      const canvasBefore = await geometry('canvas');
      const controlsBefore = await geometry('controls');
      await dragPanel('Studio controls','canvas');
      const controlsLeft = await geometry('controls');
      const canvasAfter = await geometry('canvas');
      if (controlsLeft[0] !== 0 || controlsLeft[2] !== controlsBefore[2] || canvasAfter[0] !== controlsBefore[2] || canvasAfter[2] !== canvasBefore[2]) throw new Error('Packed unequal-width panel reorder failed');
      await capture(page,prefix+'-controls-left');
      await dragPanel('Library','controls');
      if ((await geometry('library'))[0] !== 0) throw new Error('Packed Library reorder failed');
      await capture(page,prefix+'-library-left');
      await page.getByRole('button', { name: 'Reset workspace layout' }).click();
      const handle = page.getByRole('button', { name: 'Move Library', exact: true });
      await handle.focus();
      const tile = page.locator('[data-panel="library"]');
      const initialHeight = Number(await tile.getAttribute('gs-h') || 0);
      for (let i = 0; i < 5; i++) await handle.press('Shift+ArrowUp');
      if (Number(await tile.getAttribute('gs-h') || 0) >= initialHeight) throw new Error('Library keyboard resize failed');
      const beforeDrag = Number(await tile.getAttribute('gs-y') || 0);
      const bounds = await handle.boundingBox();
      const cellHeight = await page.locator('.ark-workspace-grid').evaluate(el => el.getBoundingClientRect().height / 24);
      if (!bounds) throw new Error('Library drag handle is not visible');
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 + cellHeight * 3, { steps: 12 });
      await page.mouse.up();
      const afterDrag = Number(await tile.getAttribute('gs-y') || 0);
      if (afterDrag === beforeDrag) throw new Error('Library did not move during layout drag');
      await capture(page, prefix + '-layout-custom');
      await page.getByRole('button', { name: 'Lock workspace layout' }).click();
      if (await page.locator('.ark-grid-handle:visible').count()) throw new Error('Layout handles visible after locking');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('[data-canvas-ready="true"]').waitFor({ state: 'visible' });
      if (Number(await tile.getAttribute('gs-y') || 0) !== afterDrag) throw new Error('Saved workspace was not restored');
      await capture(page, prefix + '-layout-persisted');
      await page.getByRole('button', { name: 'Edit workspace layout' }).click();
      await page.getByRole('button', { name: 'Reset workspace layout' }).click();
      if (Number(await tile.getAttribute('gs-y') || 0) !== 0 || Number(await tile.getAttribute('gs-h') || 0) !== initialHeight) throw new Error('Reset did not restore the default geometry');
      const prompt = page.getByRole('textbox', { name: 'Generation prompt' });
      const originalPrompt = await prompt.inputValue();
      await prompt.fill('GridStack state preservation test');
      await page.getByRole('button', { name: 'Lock workspace layout' }).click();
      if (await prompt.inputValue() !== 'GridStack state preservation test') throw new Error('Prompt lost when locking workspace');
      await prompt.fill(originalPrompt);
    }
    await page.locator('header button[aria-label="Collapse Mini Library"]').click();
    await assertDockClear();
    await capture(page, prefix + '-library-closed');
    if (width === 1440) {
      await page.getByRole('button', { name: 'Edit workspace layout' }).click();
      const handle = page.getByRole('button', { name: 'Move Studio controls', exact: true });
      await handle.focus();
      await handle.press('ArrowLeft');
      if (Number(await page.locator('[data-panel="controls"]').getAttribute('gs-x') || 0) !== 0) throw new Error('Packed two-panel keyboard reorder failed');
      await capture(page,prefix+'-two-panel-controls-left');
      await page.getByRole('button', { name: 'Reset workspace layout' }).click();
      await page.getByRole('button', { name: 'Lock workspace layout' }).click();
    }
    if (width === 1440) {
      for (const [name, label] of [['compare', 'Compare images'], ['mask', 'Paint mask'], ['pan', 'Pan image']]) {
        await page.getByRole('button', { name: label, exact: true }).click();
        await capture(page, prefix + '-' + name);
      }
      const canvasMenuSurface=page.locator('.ark-konva-surface');
      await canvasMenuSurface.click({button:'right',position:{x:30,y:30}});
      const canvasMenu=page.getByRole('menu');
      await canvasMenu.waitFor({state:'visible'});
      await capture(page,prefix+'-canvas-context');
      await canvasMenu.getByRole('menuitem',{name:/Edit asset tags/}).click();
      await canvasMenu.getByRole('textbox',{name:'Asset tags'}).fill('Landscape, Review');
      await canvasMenu.getByRole('button',{name:'Save tags',exact:true}).click();
      await canvasMenuSurface.click({button:'right',position:{x:30,y:30}});
      if(!(await canvasMenu.getByRole('menuitem',{name:'Edit asset tags (2)',exact:true}).isVisible()))throw Error('Asset tags not saved');
      await canvasMenu.getByRole('menuitem',{name:'Open in Extra image',exact:true}).click();
      if(await page.getByRole('tab',{name:'Extra image',exact:true}).getAttribute('aria-selected')!=='true')throw Error('Open in Extra failed');
      await page.getByRole('tab',{name:'Main image',exact:true}).click();
      await page.getByRole('button',{name:'Crop and transform',exact:true}).click();
      const view=await page.locator('.ark-konva-surface').boundingBox();
      if(!view)throw Error('Konva canvas missing');
      await page.mouse.move(view.x+view.width*.25,view.y+view.height*.3);
      await page.mouse.down();await page.mouse.move(view.x+view.width*.5,view.y+view.height*.65,{steps:10});await page.mouse.up();
      await capture(page,prefix+'-crop');
      await page.getByRole('button',{name:'Apply crop',exact:true}).click();
      await page.getByRole('button',{name:'Paint mask',exact:true}).click();
      await page.mouse.move(view.x+view.width*.30,view.y+view.height*.35);await page.mouse.down();await page.mouse.move(view.x+view.width*.40,view.y+view.height*.5,{steps:10});await page.mouse.up();
      await capture(page,prefix+'-mask-painted');
      const maskDownload=page.waitForEvent('download');
      await page.getByRole('button',{name:'Export mask',exact:true}).click();
      const maskFile=await maskDownload; if(!maskFile.suggestedFilename().endsWith('-mask.png'))throw Error('Mask export failed');
      const maskPath=await maskFile.path();
      const {readFile}=await import('node:fs/promises');
      const maskPng=await readFile(maskPath);
      if(maskPng.readUInt32BE(16)<1||maskPng.readUInt32BE(20)<1)throw Error('Mask export had invalid dimensions');
      await page.getByRole('button',{name:'Image adjustments',exact:true}).click();
      await capture(page,prefix+'-adjustments');
      await page.getByRole('button',{name:'Compare images',exact:true}).click();
      await page.getByRole('combobox',{name:'Comparison mode'}).selectOption('split');
      await capture(page,prefix+'-comparison-split');
      await page.getByRole('tab',{name:'Board',exact:true}).click();
      await page.getByRole('button',{name:'Add image',exact:true}).click();
      await page.waitForTimeout(500);
      await capture(page,prefix+'-board');
      if(await page.locator('[data-board-layer]').count()!==1)throw Error('Board image not added');
      await page.getByRole('button',{name:'Add image',exact:true}).click();
      await page.waitForFunction(()=>document.querySelectorAll('[data-board-layer]').length===2);
      const boardExport=page.waitForEvent('download');await page.getByRole('button',{name:'Export composition',exact:true}).click();
      const boardFile=await boardExport;if(boardFile.suggestedFilename()!=='ark-composition.png')throw Error('Board export failed');
      await page.getByRole('tab',{name:'Main image',exact:true}).click();
      await page.getByRole('tab',{name:'Board',exact:true}).click();
      if(await page.locator('[data-board-layer]').count()!==2)throw Error('Board lost on tab switch');
      await page.getByRole('tab',{name:'Main image',exact:true}).click();
      await page.getByRole('button',{name:'View and export options',exact:true}).click();
      await capture(page,prefix+'-view-options');
      await page.getByRole('button',{name:'Save canvas state',exact:true}).click();
      const stateSaved=await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('ark-canvas-snapshot-v1:')));
      if(!stateSaved)throw Error('Canvas state not saved');
      await page.getByRole('button',{name:'Restore canvas state',exact:true}).click();
      await page.getByRole('button',{name:'View and export options',exact:true}).click();
      await page.getByRole('button',{name:'Pan image',exact:true}).click();
      await page.locator('button[title="Show iterations"]').click();
      await capture(page, prefix + '-iterations');
      await page.locator('button[title="Collapse iterations"]').click();
      await page.getByRole('button', { name: 'Open generation setup' }).click();
      await capture(page, prefix + '-generation-settings');
      await page.getByRole('button', { name: 'Close generation setup' }).click();
      const add = page.getByRole('button',{name:'Add reference',exact:true});
      const count = await page.locator('.ark-attachment').count();
      await add.click();
      await capture(page, prefix + '-reference-picker');
      await page.getByRole('button',{name:/^Use .* as reference$/}).first().click();
      if(await page.locator('.ark-attachment').count()!==count+1) throw new Error('Reference picker did not append');
      await capture(page,prefix+'-reference-added');
      await page.locator('.ark-attachment').last().hover();
      await page.locator('.ark-attachment').last().getByRole('button',{name:'Clear reference'}).click();
      if(await page.locator('.ark-attachment').count()!==count) throw new Error('Reference removal failed');
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ZkAAAAASUVORK5CYII=','base64');
      await page.locator('.ark-reference-commands input[type=file]').setInputFiles({name:'test-reference.png',mimeType:'image/png',buffer:png});
      if(await page.locator('.ark-attachment').count()!==count+1) throw new Error('File import did not append reference');
      await page.locator('.ark-attachment').last().hover();
      await page.locator('.ark-attachment').last().getByRole('button',{name:'Clear reference'}).click();
      const paste = page.getByRole('button',{name:'Paste image',exact:true});
      await paste.evaluate((el,bytes)=>{const data=new DataTransfer();data.items.add(new File([new Uint8Array(bytes)],'paste.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},Array.from(png));
      if(await page.locator('.ark-attachment').count()!==count+1) throw new Error('Clipboard paste fallback failed');
      await page.locator('.ark-attachment').last().hover();
      await page.locator('.ark-attachment').last().getByRole('button',{name:'Clear reference'}).click();
      await page.getByRole('tab',{name:'Main image'}).click();
      await page.getByRole('button',{name:'Prompt history',exact:true}).click();
      await capture(page,prefix+'-prompt-history');
      const popup = await page.getByRole('dialog',{name:'Prompt history'}).boundingBox();
      const panel = await page.locator('.controls-panel').boundingBox();
      if(!popup||!panel||popup.x+popup.width>panel.x+1) throw new Error('History popup did not open toward canvas');
      await page.getByRole('button',{name:/^Restore prompt /}).first().click();
      if(!(await page.getByRole('textbox',{name:'Generation prompt'}).inputValue()).trim()) throw new Error('Prompt restore failed');
      if(await page.locator('.utility-section,.prompt-chips').count()) throw new Error('Retired controls remain');
      await page.getByRole('button',{name:'Hide Studio Controls',exact:true}).click();
      if(await page.locator('[data-panel="controls"]').isVisible()) throw new Error('Dock did not hide Studio Controls');
      await capture(page,prefix+'-canvas-only');
      await page.getByRole('button',{name:'Show Mini Library',exact:true}).last().click();
      if(!(await page.locator('[data-panel="library"]').isVisible())) throw new Error('Dock did not restore library');
      await capture(page,prefix+'-canvas-library');
      await page.getByRole('button',{name:'Show Studio Controls',exact:true}).click();
      if(!(await page.locator('[data-panel="controls"]').isVisible())) throw new Error('Dock did not restore Studio Controls');
      await assertDockClear();
      await capture(page,prefix+'-dock-restored');
    }
  } catch (error) {
    report.errors.push({ viewport: size, message: error.message });
    console.error(prefix, error.message);
    await page.screenshot({ path: join(output, prefix + '-failure.png') }).catch(() => {});
  } finally {
    await context.close();
  }
}
try {
  for (let i=0; i<40; i++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    if (i===39) throw new Error('Preview server did not start');
    await new Promise(r => setTimeout(r, 500));
  }
  browser = await chromium.launch({ headless: true });
  for (const size of [[1920,1080], [1440,900], [1280,720]]) await scenario(size);
} finally {
  await browser?.close();
  server.kill();
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
}
if (report.errors.length) process.exitCode = 1;
