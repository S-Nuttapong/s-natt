import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BriefcaseBusiness, MapPin, Contrast, Sparkles, Upload, X } from 'lucide-react';
import { SearchBar, Section } from './Search';
import { CompanyLogo, ScoreRing } from './Marks';
import { layout } from './layout';
import { points, readDocument, relevantLines } from './Documents';
import { load } from '../live.mjs';
import { costText } from '../../../src/grind/models.ts';
import { evidence } from '../board.mjs';
import { watchRuns } from '../../lit-algo/public/count.mjs';
import './board.css';

watchRuns('grind-house');
const number = new Intl.NumberFormat('en');
const place = job => job.city || 'Remote · see posting';
const label = value => value.replaceAll(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());
const score = checks => Math.round(100 * checks.filter(c => c.result === 'met').length / checks.length);
const types = '.docx,.txt,.md';
const empty = { q: '', where: '' };

async function page(n) {
  const response = await fetch(`/jobs/${n}.json`, { credentials: 'omit', redirect: 'error', mode: 'same-origin' });
  if (!response.ok) throw Error('Archive page unavailable.');
  return response.json();
}

function useListings(filters, sort) {
  const [jobs, setJobs] = useState([]);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(false);
  const [limit, setLimit] = useState(16);
  const [today, setToday] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setToday(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const fresh = useMemo(() => jobs.filter(j => Date.parse(j.date) + 14 * 86400000 > today), [jobs, today]);
  const marker = useRef(null);
  const matches = useMemo(() => {
    const list = fresh.filter(job => Object.entries(filters).every(([key, v]) => {
      if (!v) return true;
      if (key === 'q') return [job.title, job.company, ...job.requirements].join(' ').toLowerCase().includes(v.toLowerCase());
      if (key === 'where') return place(job).toLowerCase().includes(v.toLowerCase());
      if (key === 'days') return Date.parse(job.date) + Number(v) * 86400000 > today;
      return job[key] === v;
    }));
    if (sort === 'company') list.sort((a,b) => a.company.localeCompare(b.company));
    if (sort === 'oldest') list.reverse();
    return list;
  }, [fresh, filters, sort, today]);
  useEffect(() => { setLimit(16); }, [filters, sort]);
  const more = !meta || jobs.length < meta.total;
  const filtering = Object.values(filters).some(Boolean) || sort !== 'newest' || jobs.length !== fresh.length;
  useEffect(() => {
    if (error || !more || (!filtering && matches.length >= limit)) return;
    let current = true;
    (async () => {
      const data = meta ?? await page('index');
      const next = jobs.length / data.pageSize;
      const remaining = Math.ceil((data.total - jobs.length) / data.pageSize);
      const batch = await Promise.all(Array.from({ length: Math.min(filtering ? 5 : 1, remaining) }, (_, i) => page(next + i)));
      if (current) {
        setMeta(data);
        setJobs(prev => prev.concat(batch.flat()));
      }
    })().catch(() => current && setError(true));
    return () => { current = false; };
  }, [meta, jobs, limit, filtering, more, error, matches.length]);
  useEffect(() => {
    if (error || !marker.current || matches.length < limit) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setLimit(n => n + 16);
    }, { rootMargin: '320px' });
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [limit, matches.length, error]);
  return { list: matches.slice(0, limit), jobs: fresh, marker, meta, total: filtering ? matches.length : meta?.total,
    loading: more && (filtering || matches.length < limit), error, more: more || matches.length > limit,
    next: () => error ? setError(false) : setLimit(n => n + 16) };
}

function FilterSidebar({ jobs, filters, navigate, reset }) {
  return <aside aria-label="Filters" className="space-y-6">
    <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Filters</h2>
      <button className="text-sm text-primary" onClick={reset}>Clear all</button></div>
    {Object.entries({city:'Location',company:'Company'}).map(([key, title]) => {
      const values = [...new Set(jobs.map(job => job[key]).filter(Boolean))].sort();
      return <Section key={key} title={title}>
        <select className="field" aria-label={title} value={filters[key] || ''} onChange={e => navigate({[key]: e.target.value})}>
          <option value="">All</option>{values.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
      </Section>;
    })}
    <Section title="Date posted">{[1,3,7,14].map(n => <label key={n} className="flex items-center gap-2 text-sm">
      <input type="radio" name="days" checked={Number(filters.days || 14) === n} onChange={() => navigate({days:n===14?'':String(n)})}/>
      {n===1?'Today':`Last ${n} days`}
    </label>)}</Section>
  </aside>;
}

function JobCard({ job, selected, onPick, checks }) {
  return <li aria-current={selected ? 'true' : undefined} className={`${layout.card} ${selected ? layout.current : ''}`}>
    <div className="flex gap-4">
      <ScoreRing score={checks ? score(checks) : null}/>
      <div className="min-w-0 flex-1 space-y-2">
        <h3 className="leading-snug font-semibold">
          <button onClick={onPick} className={`${layout.title} text-left`}>{job.title}</button>
        </h3>
        <p className={layout.company}><CompanyLogo name={job.company} className="size-5 rounded text-[9px]"/><span className="truncate">{job.company}</span></p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1 text-muted-foreground"><MapPin className="size-3.5"/>{place(job)}</span>
          <span className="badge">Remote</span>
          <time className="text-muted-foreground">{job.date}</time>
          <a className="relative z-10 text-primary hover:underline" href={job.url} target="_blank" rel="noreferrer noopener">{job.source} ↗</a>
        </div>
        <p className="line-clamp-2 text-sm text-muted-foreground">{job.requirements.join(' ')}</p>
      </div>
    </div>
  </li>;
}

function Board() {
  const [filters, setFilters] = useState(empty);
  const [sort,setSort] = useState('newest');
  const [dark,setDark] = useState(matchMedia('(prefers-color-scheme: dark)').matches);
  const [selected,select] = useState(null);
  const [ready,setReady] = useState(false);
  const [scores,setScores] = useState(new Map());
  const [status,say] = useState('');
  const [running,setRunning] = useState(false);
  const [problem,setProblem] = useState('');
  const resume = useRef('');
  const active = useRef();
  const revision = useRef(0);
  const editor = useRef();
  const detail = useRef();
  const paste = useRef();
  const jd = useRef();
  const upload = useRef();
  const listing = useListings(filters,sort);
  const navigate = patch => { stop(); select(null); say(''); setFilters(prev => ({...prev,...patch})); };
  const job = selected && (!selected.url || listing.jobs.includes(selected)) ? selected : listing.list[0];
  const checks = scores.get(job);
  function stop() {
    active.current?.abort();
    active.current = null;
    setRunning(false);
  }
  function forget() {
    revision.current++;
    stop();
    resume.current = '';
    if (paste.current) paste.current.value = '';
    if (upload.current) upload.current.value = '';
    setReady(false);
    setScores(new Map());
    say('');
    setProblem('');
  }
  useEffect(() => {
    const clear = () => {
      forget();
      if (jd.current) jd.current.value = '';
      select(null);
      editor.current?.close();
    };
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', clear);
    return () => { window.removeEventListener('pagehide', clear); window.removeEventListener('pageshow', clear); };
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('dark',dark); }, [dark]);
  async function grade(item) {
    stop();
    select(item);
    if (innerWidth < 1024) requestAnimationFrame(() => detail.current?.scrollIntoView({block:'start'}));
    if (!resume.current || scores.has(item)) { say(''); return; }
    const task = active.current = new AbortController();
    const { signal } = task;
    setRunning(true);
    say('Preparing Qwen…');
    try {
      const model = await load('small', p => {
        if (!signal.aborted) say(p.stage === 'download' ? `Downloading · ${Math.floor(p.mb)} MB` : `Loading · ${Math.round(p.part * 100)}%`);
      }, signal);
      const answers = [];
      for (const point of item.requirements) {
        signal.throwIfAborted();
        say(`Checking ${answers.length + 1} of ${item.requirements.length}…`);
        const lines = relevantLines(resume.current, point);
        const result = await model.check(point, lines);
        signal.throwIfAborted();
        answers.push({point,result:result.result,line:evidence(result,lines)});
      }
      setScores(prev => new Map(prev).set(item, answers));
      say('Finished. Verify the evidence before relying on this score.');
      window.dispatchEvent(new Event('grind-house:run'));
    } catch (e) {
      if (!signal.aborted) say(e.message.startsWith('Incomplete model') ? e.message :
        /WebGPU/.test(e.message) ? 'WebGPU unavailable. Try Chrome with graphics acceleration.' : 'Could not run Qwen. Please try again.');
    } finally {
      if (active.current === task) stop();
    }
  }
  function useResume(text) {
    if (!text.trim()) return setProblem('Choose a résumé or paste some work experience.');
    forget();
    resume.current = text.trim();
    setReady(true);
    editor.current.close();
    say('Résumé ready. Select a job to check it.');
  }
  async function importFile(e, isResume) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (isResume) forget();
    const request = ++revision.current;
    try {
      const text = await readDocument(file);
      if (request !== revision.current) return;
      if (isResume) useResume(text);
      else jd.current.value = text;
    } catch {
      if (request === revision.current) setProblem('Choose a DOCX, Markdown or TXT file under 5 MB. For PDF, paste the text.');
    }
  }
  function manual() {
    const requirements = points(jd.current.value);
    if (!requirements.length || requirements.length > 60 || requirements.some(p => p.length > 300)) return setProblem('Use 1–60 requirements, each up to 300 characters.');
    setProblem('');
    jd.current.value = '';
    grade({title:'Your job description',company:'Manual entry',requirements});
  }
  return <>
    <header className={layout.header}><div className="mx-auto flex h-14 max-w-[2400px] items-center gap-3 px-4 sm:gap-6 lg:px-6">
      <a href="/" className="flex items-center gap-2 font-semibold tracking-tight" aria-label="Grindhouse">
        <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground"><BriefcaseBusiness className="size-4"/></span>
        <span className="hidden sm:inline">Grindhouse</span>
      </a>
      <nav className="flex items-center gap-1 text-sm"><a href="/" aria-current="page" className="rounded-md bg-accent px-3 py-1.5 font-medium text-accent-foreground">Board</a>
        <a className="px-2 text-muted-foreground" href="https://s-natt.dev/tools/">All tools</a></nav>
      <button aria-label="Dark theme" aria-pressed={dark} className="ml-auto p-2" onClick={() => setDark(!dark)}><Contrast size={17}/></button>
    </div></header>
    <main className={layout.shell}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">Find your next role</h1>
            <p className="text-sm text-muted-foreground">Browse jobs from <a className="text-primary underline" href="https://remoteok.com/" rel="noreferrer">Remote OK</a>. Add a résumé to check any job with Qwen in this tab. <a className="text-primary underline" href="https://s-natt.dev/systems/grind-house/">System design</a></p>
            <p className="text-xs text-muted-foreground max-sm:min-h-8">{listing.meta ? `Snapshot ${listing.meta.refreshed} UTC · newest posting ${listing.meta.latest} · refreshed manually · listings expire here after 14 days.` : 'Loading the latest snapshot…'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="primary" onClick={() => {setProblem(''); editor.current.showModal();}}><Upload size={15}/>{ready ? 'Replace résumé' : 'Add résumé'}</button>
            {ready && <button className="action" onClick={forget}>Remove résumé</button>}
          </div>
        </div>
        <dialog ref={editor} aria-labelledby="resume-heading" onClose={() => {revision.current++;paste.current.value='';upload.current.value='';setProblem('');}}>
          <div className="space-y-4">
            <div className="flex justify-between"><h2 id="resume-heading" className="text-xl font-semibold">Check your fit</h2><button aria-label="Close" onClick={() => editor.current.close()}><X/></button></div>
            <p className="text-sm">Your résumé and scores stay in memory only. Replacing or removing the résumé or refreshing the page clears them.</p>
            <p className="text-sm text-muted-foreground">{costText('small')}</p>
            <label className="block text-sm">Upload résumé · DOCX, TXT or Markdown<input ref={upload} className="field mt-2" type="file" accept={types} onChange={e => importFile(e,true)}/></label>
            <label className="block text-sm">Or paste résumé<textarea ref={paste} rows="6" className="field mt-2" spellCheck={false} autoComplete="off" maxLength="100000"/></label>
            <p role="alert">{problem}</p>
            <button className="primary" onClick={() => useResume(paste.current.value)}>Use pasted résumé</button>
          </div>
        </dialog>
        <SearchBar key={`${filters.q}|${filters.where}`} filters={filters} navigate={navigate}/>
        <div className={layout.board}>
          <div className="hidden xl:block"><div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-auto pr-2"><FilterSidebar jobs={listing.jobs} filters={filters} navigate={navigate} reset={() => setFilters(empty)}/></div></div>
          <section aria-label="Job results" className="min-w-0 space-y-3">
            <h2 className="sr-only">Job results</h2>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground" aria-live="polite"><span className="font-semibold text-foreground">{number.format(listing.total ?? 0)}</span> jobs · {listing.list.length} shown</p>
              <select className="action" aria-label="Sort by" value={sort} onChange={e=>setSort(e.target.value)}>
                <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="company">Company</option>
              </select>
            </div>
            <details className="xl:hidden"><summary className="action">Filters</summary><FilterSidebar jobs={listing.jobs} filters={filters} navigate={navigate} reset={() => setFilters(empty)}/></details>
            <details className="rounded-xl border bg-card p-3 text-sm">
              <summary className="cursor-pointer font-medium">Add a job description</summary>
              <label>Upload job description<input type="file" className="field" accept={types} onChange={e=>importFile(e,false)}/></label>
              <label>Or paste requirements<textarea className="field" rows="5" autoComplete="off" spellCheck={false} ref={jd} maxLength="18000"/></label>
              <button className="primary" onClick={manual}>Check description</button><p role="alert">{problem}</p>
            </details>
            <ol className="space-y-3">{listing.list.map(item => <JobCard key={item.url} job={item} selected={job===item} checks={scores.get(item)} onPick={() => grade(item)}/>)}</ol>
            {!listing.loading && !listing.list.length && <p>No matching jobs. Try fewer filters.</p>}
            {listing.more && (listing.error || listing.jobs.length > 0) && <button className="action" ref={listing.marker} disabled={listing.loading&&!listing.error} onClick={listing.next}>{listing.error?'Retry loading jobs':listing.loading?'Loading jobs…':'Load more'}</button>}
          </section>
          <aside aria-label="Job details" ref={detail} className={`min-w-0 scroll-mt-20 max-lg:row-start-1 ${selected?'':'max-lg:hidden'}`}>
            {job && <article key={job.url ?? 'manual'} className={`${layout.detail} space-y-5 max-lg:static max-lg:max-h-none`}>
              <header className="flex items-start gap-4"><CompanyLogo name={job.company} className="size-12 text-base"/>
                <div className="min-w-0 flex-1"><h2 className="text-xl leading-tight font-semibold tracking-tight">{job.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{job.company} {job.url && `· ${place(job)}`}</p></div>
              </header>
              {job.url && <div className="space-y-2">
                <a href={job.url} target="_blank" rel="noreferrer noopener" className="primary">View on Remote OK ↗</a>
                <p className="text-xs text-muted-foreground">Posted {job.date}. Check the original for current availability.</p>
              </div>}
              <section className={layout.match}>
                <h3 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-primary"/>Résumé fit {checks && `· ${score(checks)}%`}</h3>
                <p className="my-2 text-sm text-muted-foreground" role="status">{status || (ready?'Select a listing or grade this job.':'Add your résumé to compare the listed requirements.')}</p>
                {running ? <button className="action" onClick={() => {stop();say('Stopped.');}}>Stop</button> :
                  ready && !checks && <button className="primary" onClick={() => grade(job)}>{status.includes('Resume')?'Resume':'Grade this job'}</button>}
                {checks && <div className="space-y-3 text-sm">
                  <p>Share fully supported by the closest résumé lines. Check every quote; Qwen can be wrong.</p>
                  {[true,false].map(met=><div key={String(met)}><h4 className="font-semibold">{met?'Supporting evidence':'Gaps and partial matches'}</h4>
                    {checks.filter(c=>(c.result==='met')===met).map((c,i)=><div key={i} className="mt-2 border-t pt-2">
                      <strong>{label(c.result)}</strong> · {c.point}<p className="text-muted-foreground">{c.line}</p>
                    </div>)}</div>)}
                </div>}
              </section>
              <section className="prose-jd"><h3>Requirement excerpts</h3><ul>{job.requirements.map((p,i)=><li key={i}>{p}</li>)}</ul></section>
            </article>}
          </aside>
        </div>
      </div>
    </main>
  </>;
}

createRoot(document.getElementById('board')).render(<Board/>);
