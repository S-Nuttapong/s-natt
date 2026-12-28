/** Turns an error from the browser or the library into something a visitor can act on. */
export function explain(e: unknown): string {
  const s = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/quota|storage/i.test(s)) return 'This browser ran out of room for the model. Free some disk space, or leave private browsing, then try again.';
  if (/device.*lost|out of memory|\boom\b|allocat|createbuffer|mapasync/i.test(s)) return 'The graphics card stopped or ran out of memory. Close other tabs, or pick the smaller model, then try again.';
  if (/network|fetch|load failed|err_|connection/i.test(s)) return 'The download stopped. The parts that finished are kept, so press the button again to carry on.';
  if (/gpu|adapter/i.test(s)) return 'This browser couldn’t reach a graphics card, so the model can’t run here. Watch the recorded run instead.';
  return `Something went wrong: ${s.slice(0, 160)}`;
}
