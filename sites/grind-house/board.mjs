export function parseJobs(text) {
  const jobs = text.trim().split(/\r?\n\s*\r?\n/).map(block => {
    const [title, ...points] = block.split('\n').map(line => line.trim());
    if (!title || !points.length) throw Error('Each post needs a title and at least one requirement on the next line.');
    if (title.length > 120 || points.some(p => p.length > 300)) {
      throw Error('Keep titles under 121 characters and each requirement under 301.');
    }
    return { title, points };
  });
  if (jobs.length > 20 || jobs.flatMap(job => job.points).length > 60) {
    throw Error('Use up to 20 posts and 60 requirements in total.');
  }
  return jobs;
}

export function ranked(jobs, results) {
  return results.flatMap((checks, index) => {
    const job = jobs[index];
    if (checks.length !== job.points.length) return [];
    const passes = checks.filter(check => check.result === 'met').length;
    return [{ ...job, checks, passes, fit: passes / checks.length, index }];
  }).sort((a, b) => b.fit - a.fit);
}

export function accuracy(key, results) {
  const answers = results.flat();
  const labels = key.flat();
  if (answers.length !== labels.length) throw Error('Incomplete recording');
  return ['met', 'partly', 'missing', 'all'].map(label => {
    const sample = labels.flatMap((expected, i) =>
      label === 'all' || expected === label ? [answers[i].result === expected] : []);
    return { label, right: sample.filter(Boolean).length, total: sample.length };
  });
}

export function evidence(check, profile) {
  const last = check.tries.at(-1);
  if (check.result === 'unconfirmed') return `Could not verify after ${check.tries.length} tries (${last.check}).`;
  if (check.result === 'missing') return 'No supporting line found.';
  const line = profile.split('\n').find(row => row.includes(last.quote));
  return `“${line ?? last.quote}”`;
}

export function verdict(result) {
  return result === 'met' ? 'Pass' : `Fail · ${result}`;
}

export function asText(ranking, profile) {
  return ranking.map(({title, passes, checks}, rank) => [
    `${rank + 1}. ${title} (${passes}/${checks.length} passed)`,
    ...checks.map(check => `${check.point}: ${verdict(check.result)} — ${evidence(check, profile)}`),
  ].join('\n')).join('\n\n');
}
