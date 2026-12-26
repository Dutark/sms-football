// Page bénévoles : visionneuse des photos (clic, flèches, Échap, glisser sur téléphone)
(function () {
  'use strict';
  var dlg = document.getElementById('bv-dlg');
  var liens = Array.prototype.slice.call(document.querySelectorAll('.bv-photos a'));
  if (!dlg || !dlg.showModal || !liens.length) return;
  var img = dlg.querySelector('img'), leg = dlg.querySelector('figcaption'), n = 0, x0 = null;

  function montrer(i) {
    n = (i + liens.length) % liens.length;
    img.src = liens[n].getAttribute('href');
    img.alt = leg.textContent = liens[n].dataset.legende || '';
  }
  liens.forEach(function (a, i) {
    a.addEventListener('click', function (e) { e.preventDefault(); montrer(i); dlg.showModal(); });
  });
  dlg.querySelector('.bv-prev').onclick = function () { montrer(n - 1); };
  dlg.querySelector('.bv-next').onclick = function () { montrer(n + 1); };
  dlg.querySelector('.bv-x').onclick = function () { dlg.close(); };
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowLeft') montrer(n - 1);
    if (e.key === 'ArrowRight') montrer(n + 1);
  });
  dlg.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  dlg.addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var d = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(d) > 50) montrer(d < 0 ? n + 1 : n - 1);
  });
})();
