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
