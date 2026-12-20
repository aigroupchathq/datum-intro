import './styles/road.css';
import './sound.js';   // optional engine sound for REV: a tiny toggle; the synth loads on first use
import { isOverviewPath, sectionInView, showView } from './view.js';

const html = document.documentElement;
const take = document.querySelector('.take-drive');
const fallBack = (err) => { console.error(err); html.classList.replace('drive', 'still-mode'); };

/* Nobody is left on the loading screen. If the road has not drawn its first frame within 10 s
   (a slow connection or a slow graphics chip), the calm page takes over; drive.js stands down
   when it sees window.datumDriveGaveUp, and on any error in its loop. */
const drive = (opts) => {
  const watchdog = setTimeout(() => {
    if (window.datumDriveReady || window.datumDriveGaveUp) return;   // index.html keeps the same watch on the first visit
    window.datumDriveGaveUp = true;
    document.getElementById('ignition')?.remove();
    fallBack(new Error('The drive did not start within 10 s, so the page is shown without it.'));
  }, 10000);
  addEventListener('datum:drive-ready', () => clearTimeout(watchdog), { once: true });
  import('./drive.js').then((m) => m.start(opts)).catch((err) => { clearTimeout(watchdog); fallBack(err); });
};

/* Only load the 3D drive when it will actually run.
   Reduced motion or no WebGL gets the same content as a calm page, with no 3D download. */
if (html.classList.contains('drive')) {
  drive();
} else if (take && html.hasAttribute('data-webgl')) {
  // The whole-page view (/overview.html, reduced motion or ?drive=0) offers the drive. The 3D
  // is fetched only if asked for, and the road opens at the section being read.
  take.hidden = false;
  take.addEventListener('click', () => {
    const at = sectionInView();
    take.hidden = true;
    if (isOverviewPath()) showView('drive');
    html.classList.replace('still-mode', 'drive');
    drive({ startAt: at });
  }, { once: true });
}

// the phone menu closes on a tap outside it, on Escape, and when the page grows to desktop width
{
  const menu = document.querySelector('.top .menu');
  if (menu) {
    addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
    matchMedia('(min-width:960px)').addEventListener('change', (m) => { if (m.matches) menu.open = false; });
  }
}
