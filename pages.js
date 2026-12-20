/* Datum Atelier, subpages.
   The phone menu closes on a tap outside it, on Escape, and when the page grows to desktop
   width, as on the home page. */
(function () {
  var menu = document.querySelector('.top .menu');
  if (!menu) return;
  document.addEventListener('click', function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); }
  });
  if (window.matchMedia) {
    var wide = matchMedia('(min-width:960px)');
    var shut = function (m) { if (m.matches) menu.open = false; };
    if (wide.addEventListener) wide.addEventListener('change', shut); else if (wide.addListener) wide.addListener(shut);
  }
})();

/* The life line. Decorative only. Without it the pages read exactly the same.
   The spine fills crimson behind the reader, the way the homepage's road keeps a crimson line
   behind the car, and each entry's marker lights as you reach it. */
(function () {
  var spine = document.querySelector('.spine');
  if (!spine) return;
  var marks = [].slice.call(spine.querySelectorAll('.mark'));
  var ticking = false;

  function update() {
    ticking = false;
    var vh = window.innerHeight;
    var line = vh * 0.55;
    var r = spine.getBoundingClientRect();
    // at the very end of the page, finish the line
    var atEnd = window.scrollY + vh >= document.documentElement.scrollHeight - 2;
    var fill = atEnd ? r.height : Math.max(0, Math.min(r.height, line - r.top));
    spine.style.setProperty('--life', fill.toFixed(0) + 'px');
    var here = -1;
    for (var i = 0; i < marks.length; i++) {
      var done = atEnd || marks[i].getBoundingClientRect().top < line;
      marks[i].classList.toggle('done', done);
      if (done) here = i;
    }
    for (var j = 0; j < marks.length; j++) marks[j].classList.toggle('here', j === here);
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();
})();

/* The illustrative specimen: the connector from the circled line to the entry's spine, the
   odometer drums, and the order things happen in when it comes into view. The page is complete
   without this: with motion reduced, or without JavaScript, everything shows in its final state. */
(function () {
  window.spReady = true;
  var sps = [].slice.call(document.querySelectorAll('.sp'));
  if (!sps.length) return;
  var root = document.documentElement;
  var motion = root.classList.contains('sp-motion') &&
    !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (!motion) root.classList.remove('sp-motion');
  var NS = 'http://www.w3.org/2000/svg';

  sps.forEach(function (sp) {
    var entry = sp.querySelector('.sp-entry');
    var line = sp.querySelector('.sp-hw .k4');

    // odometer: each digit becomes a drum of 0-9, turned to its figure
    var drums = [].slice.call(sp.querySelectorAll('.sp-drums i'));
    drums.forEach(function (i) {
      var d = parseInt(i.textContent, 10) || 0;
      var w = document.createElement('span');
      w.className = 'w';
      for (var n = 0; n <= 9; n++) { var s = document.createElement('span'); s.textContent = n; w.appendChild(s); }
      i.textContent = '';
      i.appendChild(w);
      i.setAttribute('data-d', d);
      w.style.transform = 'translateY(' + (motion ? 0 : -d * 10) + '%)';
    });

    // connector: from the circled line into the top of the entry's spine
    var svg = null, path = null, dot = null;
    if (entry && line) {
      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'sp-ink');
      svg.setAttribute('aria-hidden', 'true');
      path = document.createElementNS(NS, 'path');
      dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('r', '2.6');
      svg.appendChild(path);
      svg.appendChild(dot);
      sp.appendChild(svg);
    }
    function draw() {
      if (!svg) return;
      var r = sp.getBoundingClientRect(), a = line.getBoundingClientRect(), e = entry.getBoundingClientRect();
      var fs = parseFloat(getComputedStyle(entry).fontSize) || 14;
      var sx = a.left - r.left + a.width * 0.26, sy = a.bottom - r.top + 1;
      var ex = e.left - r.left + fs + 1, ey = e.top - r.top;
      var dy = Math.max(24, ey - sy);
      path.setAttribute('d', 'M' + sx.toFixed(1) + ' ' + sy.toFixed(1) +
        ' C ' + (sx + 4).toFixed(1) + ' ' + (sy + dy * 0.55).toFixed(1) + ', ' + ex.toFixed(1) + ' ' + (ey - dy * 0.7).toFixed(1) + ', ' + ex.toFixed(1) + ' ' + ey.toFixed(1));
      dot.setAttribute('cx', sx.toFixed(1));
      dot.setAttribute('cy', sy.toFixed(1));
      var len = path.getTotalLength();
      path.style.strokeDasharray = len + ' ' + len;
      if (!motion || sp.classList.contains('is-in')) path.style.strokeDashoffset = 0;
      else {
        path.style.strokeDashoffset = len;
        void getComputedStyle(path).strokeDashoffset; // commit the undrawn state, so the line can draw itself in
      }
    }
    draw();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
    window.addEventListener('resize', draw);
    sp._spDraw = draw;
  });

  function arrive(sp) {
    sp.classList.add('is-in');
    var path = sp.querySelector('.sp-ink path');
    if (path) path.style.strokeDashoffset = 0;
    var only = sp.classList.contains('sp--entry');
    var base = only ? 0.55 : 2.45;
    [].forEach.call(sp.querySelectorAll('.sp-drums i'), function (i, k) {
      var w = i.firstChild, d = +i.getAttribute('data-d');
      w.style.transitionDelay = (base + k * 0.09).toFixed(2) + 's';
      w.style.transform = 'translateY(' + (-d * 10) + '%)';
    });
  }

  if (!motion || !('IntersectionObserver' in window)) { sps.forEach(function (sp) { sp.classList.add('is-in'); }); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) { io.unobserve(en.target); requestAnimationFrame(function () { requestAnimationFrame(function () { arrive(en.target); }); }); }
    });
  }, { threshold: 0.35 });
  sps.forEach(function (sp) { io.observe(sp); });
})();
