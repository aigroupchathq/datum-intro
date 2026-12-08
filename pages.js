/* Datum Atelier, subpages: the life line.
   Decorative only. Without it the pages read exactly the same.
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
