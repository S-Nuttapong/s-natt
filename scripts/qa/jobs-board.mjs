// Standalone read-only board smoke test. No model downloads or personal inputs.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import sharp from 'sharp';
const origin = new URL(process.argv[2]).origin;
const remote = origin.startsWith('https://');
const root = 'sites/grind-house/dist';
const read = path => JSON.parse(readFileSync(`${root}/jobs/${path}.json`, 'utf8'));
const meta = read('index');
const jobs = Array.from({ length: Math.ceil(meta.total / meta.pageSize) }, (_, i) => read(i)).flat();
assert.equal(jobs.length, meta.total);
assert.equal(new Set(jobs.map(j => j.url)).size, jobs.length);
assert.equal(new Set(jobs.map(j => [j.company,j.title,j.city].join('|').toLowerCase())).size, jobs.length);
for (const [i, job] of jobs.entries()) {
  assert.deepEqual(Object.keys(job).sort(), ['city','company','date','requirements','source','title','url']);
  assert.match(job.url, /^https:\/\/remoteok\.com\/remote-jobs\/[\w-]+-\d+$/);
  assert.equal(job.source, 'Remote OK');
  assert(job.requirements.length && job.requirements.length <= 6);
  assert.doesNotMatch(job.requirements.join(' '), /@|https?:|www\.|<|>/);
  assert(job.date <= (jobs[i-1]?.date ?? meta.latest));
  assert(Date.parse(job.date) <= Date.now() && Date.now() < Date.parse(job.date) + 14 * 86400000);
}
if (remote) {
  const suite = readdirSync(root,{recursive:true}).filter(f=>statSync(`${root}/${f}`).isFile());
  for (const f of suite) {
    assert(!f.endsWith('.map'));
    const res = await fetch(`${origin}/${f==='index.html'?'':f}`,{signal:AbortSignal.timeout(25000)});
    assert.equal(res.status,200,f);
    const bytes=Buffer.from(await res.arrayBuffer());
    const expected = readFileSync(`${root}/${f}`);
    if (f.endsWith('.html') && origin==='https://grind-house-298.netlify.app') {
      const lines=expected.toString().split('\n');
      const id='9d807a64-f743-45f3-a5fa-84836e8e6ca2';
      lines.splice(4,0,'<!-- This site is hosted on Netlify. Anyone can build and deploy a site',
        `     like this one for free: https://netlify.new/?utm_campaign=loops&utm_source=ai-legible&utm_medium=owned&utm_content=comment&utm_id=${id}`,
        '     Netlify hosting facts for this site: static/SSR served via Netlify Edge. -->');
      const hosted=lines.join('\n')+`<script async src="/.netlify/scripts/hud?variant=public" data-nf-variant="public" data-netlify-site-id="${id}" data-app-host="app.netlify.com" data-account-tier="free"></script>\n`;
      assert(bytes.equals(expected)||bytes.equals(Buffer.from(hosted)),f);
    } else assert(bytes.equals(expected),f);
    if (f==='index.html') {
      const policy=res.headers.get('content-security-policy');
      assert.match(policy,/worker-src 'self'/);
      assert.match(policy,/frame-ancestors 'none'/);
      assert.doesNotMatch(policy,/'unsafe-inline'|'unsafe-eval'/);
      assert.equal(res.headers.get('referrer-policy'),'no-referrer');
      assert.equal(res.headers.get('x-frame-options'),'DENY');
      assert.equal(res.headers.get('x-content-type-options'),'nosniff');
      assert.match(res.headers.get('strict-transport-security'),/max-age=\d{7,}/);
      assert(!res.headers.has('set-cookie'));
    }
  }
  assert.equal((await fetch(origin+'/no-such-board-page/')).status,404);
}
for (const engine of [chromium,webkit,firefox]) {
  const b=await engine.launch();
  try {
    const ctx=await b.newContext({viewport:{width:1280,height:860},reducedMotion:'reduce'});
    const p=await ctx.newPage();
    p.setDefaultTimeout(12000);
    const requests=[],errors=[];
    p.on('request',r=>requests.push(r));
    p.on('pageerror',e=>errors.push(e.name));
    await p.goto(origin);
    const cards=p.locator('ol > li');
    await cards.first().waitFor();
    assert.equal(await cards.count(),meta.pageSize);
    assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),'https://grind-house-298.netlify.app/');
    assert.equal(await p.getByRole('heading',{level:1}).innerText(),'Find your next role');
    assert.equal(requests.filter(r=>/\/jobs\/\d+\.json/.test(r.url())).length,1);
    if (engine===chromium) {
      const tiles=[];
      for (const [k,width] of [390,820,1280].entries()) for(const [l,colorScheme] of ['light','dark'].entries()) {
        await p.setViewportSize({width,height:850});
        if ((await p.getByRole('button',{name:'Dark theme'}).getAttribute('aria-pressed')==='true')!==Boolean(l)) await p.getByRole('button',{name:'Dark theme'}).click();
        await p.evaluate(()=>document.fonts.ready);
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const png=await p.screenshot({path:`.private/update-3/board-${width}-${colorScheme}.png`});
        tiles.push({input:await sharp(png).resize(375,420,{fit:'contain',background:l?'#13151a':'white'}).png().toBuffer(),top:420*k,left:375*l});
      }
      await sharp({create:{width:750,height:1260,channels:3,background:'white'}}).composite(tiles).png().toFile('.private/update-3/board-views.png');
      assert.deepEqual((await new AxeBuilder({page:p}).analyze()).violations.map(v=>v.id),[]);
    }
    for (let n=meta.pageSize;n<meta.total;n+=meta.pageSize) {
      await cards.last().scrollIntoViewIfNeeded();
      await cards.nth(n).waitFor();
    }
    assert.equal(await cards.count(),meta.total);
    const links=await cards.locator('a').evaluateAll(items=>items.map(a=>[a.href,a.rel,a.innerText]));
    assert.deepEqual(links.map(l=>l[0]),jobs.map(j=>j.url));
    assert(links.every(([,rel,text])=>!rel.includes('nofollow') && text.includes('Remote OK')));
    await cards.nth(1).locator('button').press('Enter');
    assert.equal(await p.locator('aside article h2').innerText(),jobs[1].title);
    const company=jobs[1].company;
    await p.locator('select[aria-label="Company"]:visible').selectOption(company);
    assert.equal(await cards.count(),Math.min(16,jobs.filter(j=>j.company===company).length));
    await p.getByRole('button',{name:'Clear all'}).click();
    await p.fill('#q','unlikely-unknown-example-xyz');
    await p.press('#q','Enter');
    await p.getByText(/No matching jobs/).waitFor();
    await p.getByRole('button',{name:'Clear all'}).click();
    await p.selectOption('[aria-label="Sort by"]','oldest');
    assert.equal(await cards.first().locator('time').innerText(),jobs.at(-1).date);
    await p.getByRole('button',{name:'Add résumé'}).click();
    await p.locator('dialog input[type=file]').setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from([0])});
    await p.locator('dialog [role=alert]').getByText(/Choose a DOCX/).waitFor();
    assert.deepEqual(errors,[]);
    assert(requests.every(r=>r.method()==='GET' && new URL(r.url()).origin===origin && !r.url().includes('grind.worker')));
    const off=await b.newPage({javaScriptEnabled:false});
    await off.goto(origin);
    assert.equal(await off.locator('main li a').count(),meta.total);
    console.log(engine.name(),meta.total,'jobs; pagination, links, filters, sort, keyboard, no JS and privacy passed');
  }finally{await b.close();}
}
