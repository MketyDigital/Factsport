const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const axeSource = require('axe-core').source;

const baseUrl = process.env.FACTSPORT_STAGING_BASE;
const token = process.env.FACTSPORT_STAGING_TOKEN;
const matchId = process.env.FACTSPORT_STAGING_MATCH_ID;
const outputDir = process.env.FACTSPORT_VISUAL_OUTPUT || 'artifacts/factsport-media-visual';

const publicBrowser = process.env.FACTSPORT_PUBLIC_BROWSER_AUDIT === '1';
if (!baseUrl || (!token && !publicBrowser) || !matchId) {
  throw new Error('Missing staging browser audit configuration.');
}

const routes = [
  '/', '/about', '/matches', '/matches?team=Arsenal', '/live', '/standings', '/tournaments', '/news', '/highlights', '/search', '/search?q=Arsenal', `/match/${matchId}`,
];
const viewports = [
  { width: 320, height: 800 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];
const safeName = (route) => route === '/' ? 'home' : route.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');

async function main() {
  await fs.mkdir(outputDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const stagingOrigin = new URL(baseUrl).origin;
  const report = { baseUrl, publicBrowser, matchId, checkedAt: new Date().toISOString(), pages: [], axe: [], keyboard: [] };

  try {
    // Render original static share-card variants using the deployed renderer,
    // no article generation, R2 write, paid AI or external social delivery.
    const artCases=[
      {type:'article',title:'Factsport football editorial',category:'Football'},
      {type:'article',title:'Factsport transfer editorial',category:'Transfers'},
      {type:'live',home:'North FC',away:'South FC',league:'Illustration test',homeScore:2,awayScore:1},
      {type:'result',home:'North FC',away:'South FC',league:'Illustration test',homeScore:2,awayScore:1}
    ];
    const artHeaders=publicBrowser?{}:{'x-factsport-staging-token':token};
    report.artwork=[];
    for(const [index,payload] of artCases.entries()){
      const url=new URL('/api/og',baseUrl);
      url.searchParams.set('data',Buffer.from(JSON.stringify(payload)).toString('base64url'));
      const response=await fetch(url,{headers:artHeaders,signal:AbortSignal.timeout(30000),redirect:'manual'});
      const bytes=Buffer.from(await response.arrayBuffer());
      if(!response.ok||!String(response.headers.get('content-type')).startsWith('image/png')||bytes.length<1000||
         bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.readUInt32BE(16)!==1200||bytes.readUInt32BE(20)!==630)throw Error('Original artwork render failed: '+payload.type+' HTTP '+response.status);
      const filename='artwork-'+index+'.png';
      await fs.writeFile(path.join(outputDir,filename),bytes);
      report.artwork.push({type:payload.type,filename,width:1200,height:630,bytes:bytes.length});
    }
    console.log('Original artwork render receipts: '+JSON.stringify(report.artwork));
    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      await page.route('**/*', async (route) => {
        const requestUrl = new URL(route.request().url());
        const headers = { ...route.request().headers() };
        if (!publicBrowser && requestUrl.origin === stagingOrigin) headers['x-factsport-staging-token'] = token;
        else delete headers['x-factsport-staging-token'];
        await route.continue({ headers });
      });
      for (const route of routes) {
        const runtimeErrors = [];
        const onPageError = (error) => runtimeErrors.push(error.message);
        page.on('pageerror', onPageError);
        const url = new URL(route, baseUrl).toString();
        let response;
        for (let attempt = 1; attempt <= 3; attempt++) {
          response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
          if (response?.status() === 200) {
            if (route !== '/' && !route.startsWith('/match/')) break;
            // SSR streaming or a transient edge challenge may delay the heading.
            // Never treat HTTP 200 alone as proof the real Media page loaded.
            const ready=await page.locator('h1').first().waitFor({state:'attached',timeout:10000}).then(()=>true,()=>false);
            if(ready)break;
          }
          if (attempt < 3) await page.waitForTimeout(1000 * attempt);
        }
        if (!response || response.status() !== 200) {
          throw new Error(`${route} returned HTTP ${response?.status() ?? 'no response'} at ${viewport.width}px.`);
        }
        await page.waitForTimeout(900);

        const layout = await page.evaluate(() => ({
          viewportWidth: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          title: document.title,
          heading: document.querySelector('h1')?.textContent?.trim() || null,
          documentLanguage: document.documentElement.lang,
          frameworkError: Boolean(document.querySelector('#__next_error__, [data-factsport-page-error]')),
          publicMainText: document.querySelector('main')?.innerText?.slice(0,180)||null,
          imageCount: document.images.length,
          missingAltImages: [...document.images].filter((image) => !image.hasAttribute('alt')).length,
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        }));
        if (layout.frameworkError || !layout.documentLanguage || (route.startsWith('/search') && layout.heading !== 'Search football news')) {
          const diagnostic = {route,...viewport,status:response.status(),...layout,runtimeErrors:[...runtimeErrors]};
          report.pages.push(diagnostic);
          await page.screenshot({path:path.join(outputDir,`${safeName(route)}-${viewport.width}-document-error.png`),animations:'disabled'}).catch(()=>{});
          await fs.writeFile(path.join(outputDir,'visual-audit.json'),JSON.stringify(report,null,2));
          console.log('Invalid Media document: '+JSON.stringify(diagnostic));
          throw new Error(`${route} returned an invalid Media document at ${viewport.width}px.`);
        }
        if (route.startsWith('/search') && !(await page.getByRole('searchbox',{name:'Search published FactSport coverage'}).count())) {
          throw new Error(`${route} is missing its accessible search input.`);
        }
        if ((route === '/' || route.startsWith('/match/')) && !layout.heading) {
          const diagnostic={route,...viewport,status:response.status(),...layout,runtimeErrors:[...runtimeErrors],edgeChallenge:!!await page.locator('#challenge-form, #cf-challenge-running').count()};
          report.pages.push(diagnostic);
          await page.screenshot({path:path.join(outputDir,`${safeName(route)}-${viewport.width}-heading-error.png`),animations:'disabled'}).catch(()=>{});
          await fs.writeFile(path.join(outputDir,'visual-audit.json'),JSON.stringify(report,null,2));
          console.log('Missing Media heading: '+JSON.stringify(diagnostic));
          throw new Error(`${route} has no primary page heading at ${viewport.width}px.`);
        }
        if (route === '/about') {
          const aboutText = await page.locator('body').innerText();
          const requiredAttribution = 'Football data is also provided by the Football-Data.org API';
          if (!aboutText.includes(requiredAttribution)) {
            throw new Error('The visitor-facing About page is missing the required football-data attribution.');
          }
        }
        if (route.startsWith('/match/') && [375, 1440].includes(viewport.width)) {
          const statsTab = page.getByRole('tab', { name: /Match Stats/i }).first();
          const lineupTab = page.getByRole('tab', { name: /Starting XI/i }).first();
          if (await statsTab.count() && await lineupTab.count()) {
            await statsTab.focus();
            for (const action of [
              { key: 'End', target: 'lineups' },
              { key: 'ArrowRight', target: 'stats' },
              { key: 'ArrowLeft', target: 'lineups' },
              { key: 'Home', target: 'stats' },
            ]) {
              await page.keyboard.press(action.key);
              const focusedTab = await page.evaluate(() => ({
                selected: document.activeElement?.getAttribute('aria-selected'),
                controls: document.activeElement?.getAttribute('aria-controls') || '',
              }));
              if (focusedTab.selected !== 'true' || !focusedTab.controls.endsWith(`${action.target}-panel`)) {
                throw new Error(`${route} ${action.key} did not focus and select the ${action.target} tab at ${viewport.width}px.`);
              }
            }
            report.keyboard.push({ route, width: viewport.width, keys: ['End', 'ArrowRight', 'ArrowLeft', 'Home'], result: 'passed' });
          } else {
            throw new Error(`${route} is missing the Match Stats or Starting XI tab at ${viewport.width}px.`);
          }
        }
        if (route.startsWith('/matches?team=') && [375, 1440].includes(viewport.width)) {
          const teamTablist = page.getByRole('tablist', { name: /Arsenal matches/i });
          await teamTablist.waitFor({ state: 'visible', timeout: 5000 });
          const fixturesTab = teamTablist.getByRole('tab', { name: /Fixtures/i });
          const resultsTab = teamTablist.getByRole('tab', { name: /Results/i });
          if (!(await fixturesTab.count()) || !(await resultsTab.count())) {
            throw new Error(`${route} is missing accessible Fixtures/Results tabs at ${viewport.width}px.`);
          }
          await fixturesTab.focus();
          for (const action of [
            { key: 'End', target: 'results' },
            { key: 'ArrowRight', target: 'fixtures' },
            { key: 'ArrowLeft', target: 'results' },
            { key: 'Home', target: 'fixtures' },
          ]) {
            await page.keyboard.press(action.key);
            const focusedTab = await page.evaluate(() => ({
              selected: document.activeElement?.getAttribute('aria-selected'),
              controls: document.activeElement?.getAttribute('aria-controls') || '',
            }));
            if (focusedTab.selected !== 'true' || !focusedTab.controls.startsWith(`${action.target}-`)) {
              throw new Error(`${route} ${action.key} did not focus and select the ${action.target} tab at ${viewport.width}px.`);
            }
          }
          report.keyboard.push({ route, width: viewport.width, keys: ['End', 'ArrowRight', 'ArrowLeft', 'Home'], result: 'passed' });
        }
        if (layout.viewportWidth !== viewport.width || layout.documentWidth > viewport.width || layout.bodyWidth > viewport.width) {
          const overflow = await page.evaluate((expectedWidth) => [...document.querySelectorAll('body *')].map(e => {
            const r = e.getBoundingClientRect();
            const style = getComputedStyle(e);
            return { tag: e.tagName, cls: String(e.className).slice(0, 160), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), scrollWidth: e.scrollWidth, overflowX: style.overflowX, minWidth: style.minWidth, insideScroller: Boolean(e.closest('.overflow-x-auto')) };
          }).filter(e => e.width > 0 && (e.right > expectedWidth || e.left < 0) && !e.insideScroller).sort((a, b) => b.width - a.width).slice(0, 16), viewport.width);
          console.log('Horizontal overflow diagnostic: '+JSON.stringify({ expectedWidth: viewport.width, ...layout, elements: overflow }));
          report.pages.push({ route, ...viewport, status: response.status(), ...layout, runtimeErrors: [...runtimeErrors], overflow });
          await page.screenshot({ path: path.join(outputDir, `${safeName(route)}-${viewport.width}-overflow.png`), animations: 'disabled' }).catch(() => {});
          await fs.writeFile(path.join(outputDir, 'visual-audit.json'), JSON.stringify(report, null, 2));
          throw new Error(`${route} overflows at ${viewport.width}px (inner/document/body: ${layout.viewportWidth}/${layout.documentWidth}/${layout.bodyWidth}px).`);
        }
        await page.screenshot({
          path: path.join(outputDir, `${safeName(route)}-${viewport.width}.png`),
          fullPage: true,
          animations: 'disabled',
        });
        report.pages.push({ route, ...viewport, status: response.status(), ...layout, runtimeErrors: [...runtimeErrors] });

        // Exercise the match center's in-page tabs in mobile and desktop layouts,
        // capturing their rendered states as part of the visual review package.
        if (route.startsWith('/match/') && [320, 375, 768, 1440].includes(viewport.width)) {
          for (const tabName of ['Stats & XI', 'Table', 'Live Chat']) {
            const tab = page.getByRole('tab', { name: tabName, exact:true }).first();
            if (await tab.count() && await tab.isVisible()) {
              await tab.click();
              await page.waitForTimeout(tabName==='Live Chat'?1600:500);
              const tabLayout = await page.evaluate(() => ({
                documentWidth: document.documentElement.scrollWidth,
                bodyWidth: document.body.scrollWidth,
                viewportWidth: window.innerWidth,
                pageOffsetX: window.scrollX,
                heading: document.querySelector('h1')?.textContent?.trim() || null,
              }));
              if (tabLayout.documentWidth > tabLayout.viewportWidth || tabLayout.bodyWidth > tabLayout.viewportWidth || tabLayout.pageOffsetX!==0) {
                throw new Error(`${route} tab ${tabName} overflows at ${viewport.width}px (${tabLayout.documentWidth}px).`);
              }
              await page.screenshot({
                path: path.join(outputDir, `${safeName(route)}-${viewport.width}-tab-${safeName(tabName)}.png`),
                fullPage: true,
                animations: 'disabled',
              });
              report.pages.push({ route, ...viewport, state: `tab:${tabName}`, ...tabLayout });
              await page.addScriptTag({ content: axeSource });
              const tabAxe = await page.evaluate(async () => window.axe.run(document, {
                runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
              }));
              report.axe.push({
                route,
                width: viewport.width,
                state: `tab:${tabName}`,
                violations: tabAxe.violations.map((violation) => ({
                  id: violation.id,
                  impact: violation.impact,
                  help: violation.help,
                  nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
                })),
              });
            }
          }
        }

        if ([320, 1440].includes(viewport.width)) {
          await page.addScriptTag({ content: axeSource });
          const axe = await page.evaluate(async () => window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          }));
          report.axe.push({ route, width: viewport.width, violations: axe.violations.map((violation) => ({
            id: violation.id,
            impact: violation.impact,
            help: violation.help,
            nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
          })) });
        }
        page.off('pageerror', onPageError);
      }
      await context.close();
    }

    await fs.writeFile(path.join(outputDir, 'visual-audit.json'), JSON.stringify(report, null, 2));
    const critical = report.axe.flatMap((entry) => entry.violations
      .filter((violation) => violation.impact === 'critical')
      .map((violation) => `${entry.route}@${entry.width}px: ${violation.id}`));
    if (critical.length) throw new Error(`Critical accessibility violations: ${critical.join('; ')}`);
    const serious = report.axe.flatMap((entry) => entry.violations
      .filter((violation) => violation.impact === 'serious')
      .map((violation) => `${entry.route}@${entry.width}px: ${violation.id}`));
    console.log(`Media browser visual audit passed: ${report.pages.length} viewport/page captures; ${serious.length} serious axe findings recorded.`);
    if (serious.length) console.log(`Serious findings: ${serious.join('; ')}`);
    if (serious.length) {
      for(const entry of report.axe)for(const violation of entry.violations.filter(v=>v.impact==='serious'))for(const node of violation.nodes.slice(0,8))console.log(JSON.stringify({route:entry.route,width:entry.width,rule:violation.id,target:node.target,summary:node.summary}));
      throw new Error(`Serious accessibility violations: ${serious.join('; ')}`);
    }
    const runtimeErrors = report.pages.flatMap((page) => (page.runtimeErrors || []).map((error) => `${page.route}@${page.width}px: ${error}`));
    if (runtimeErrors.length) throw new Error(`Browser runtime errors: ${runtimeErrors.join('; ')}`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Media browser visual audit failed.');
  process.exitCode = 1;
});
