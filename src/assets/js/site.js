// Menu mobile : ouverture par le bouton burger, fermeture après un clic sur un lien
(function () {
  var burger = document.querySelector('.burger');
  function setOpen(open) {
    document.body.classList.toggle('open', open);
    if (burger) burger.setAttribute('aria-expanded', String(open));
  }
  if (burger) burger.addEventListener('click', function () { setOpen(!document.body.classList.contains('open')); });
  document.querySelectorAll('.menu a').forEach(function (a) {
    a.addEventListener('click', function () { setOpen(false); });
  });
  // Ombre sous l'en-tête une fois la page défilée
  var top = document.querySelector('.top');
  function onScroll() { if (top) top.classList.toggle('scrolled', window.scrollY > 10); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();

// Photos de profil : remplace les initiales par la photo déposée par le membre (Supabase)
(function () {
  function meta(n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content : ''; }
  var url = meta('sb-url'), key = meta('sb-key');
  if (!url || !key || !document.querySelector('.av[data-membre]')) return;
  window.SMS_PHOTO = function (el, src) {
    var img = new Image();
    img.alt = '';
    img.onload = function () { el.textContent = ''; el.appendChild(img); el.classList.add('photo'); };
    img.src = src;
  };
  fetch(url + '/rest/v1/avatars?select=membre,path', { headers: { apikey: key } })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (rows) {
      rows.forEach(function (row) {
        var src = url + '/storage/v1/object/public/avatars/' + encodeURI(row.path);
        document.querySelectorAll('.av[data-membre="' + row.membre + '"]').forEach(function (el) { window.SMS_PHOTO(el, src); });
      });
    })
    .catch(function () { /* hors ligne : on garde les initiales */ });
})();

// Mode sombre : bouton dans la barre du haut ; sans choix mémorisé, on suit le réglage de l'appareil
(function () {
  var root = document.documentElement, btn = document.querySelector('.theme-btn');
  function memorise() { try { return localStorage.getItem('theme'); } catch (e) { return null; } }
  function maj() {
    if (!btn) return;
    var sombre = root.dataset.theme === 'dark';
    btn.setAttribute('aria-pressed', String(sombre));
    btn.title = sombre ? 'Passer en mode clair' : 'Passer en mode sombre';
  }
  if (btn) btn.addEventListener('click', function () {
    var t = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = t;
    try { localStorage.setItem('theme', t); } catch (e) { /* navigation privée : choix non mémorisé */ }
    maj();
  });
  var mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  if (mq && mq.addEventListener) mq.addEventListener('change', function (e) {
    if (!memorise()) { root.dataset.theme = e.matches ? 'dark' : 'light'; maj(); }
  });
  maj();
})();
