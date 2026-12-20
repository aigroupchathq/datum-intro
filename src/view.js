/* Shared by main.js and drive.js: which view the address asks for, and where the reader is. */

export const isOverviewPath = () => /\/overview\.html$/.test(location.pathname);

// Give the address the view being shown: the road at this folder's home, the whole page at
// overview.html beside it. Relative, so the site also works from a folder (a preview copy);
// the query is kept, and a refusal (a sandboxed frame) leaves the address as it was and the
// switch itself goes ahead.
export function showView(view, hash = '') {
  const url = new URL(view === 'overview' ? 'overview.html' : './', location.href);
  url.search = location.search;
  url.hash = hash;
  try { history.pushState({ datum: view }, '', url); } catch { /* the view still changes */ }
}

// The section nearest the top of the screen, so switching views keeps the reader's place.
export function sectionInView() {
  const line = innerHeight * 0.35;
  let at = 0;
  document.querySelectorAll('.stop').forEach((s, i) => { if (s.getBoundingClientRect().top <= line) at = i; });
  return at;
}
