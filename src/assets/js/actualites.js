// Actualités du club, publiées par les admins depuis Mon compte (supabase/actualites.sql).
// Accueil (#actus) : les 3 dernières en cartes ; page actualites.html (#actus-page) : toutes, en entier.
(function () {
  'use strict';
  function meta(n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content : ''; }
  var url = meta('sb-url'), key = meta('sb-key');
  var accueil = document.getElementById('actus'), page = document.getElementById('actus-page');
  if (!url || !key || !(accueil || page)) return;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function dateLongue(d) {
    return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d));
  }
  function photo(a, alt) {
    var img = new Image();
    img.src = url + '/storage/v1/object/public/actualites/' + encodeURI(a.path);
    img.alt = alt || '';
    img.loading = 'lazy';
    if (a.largeur && a.hauteur) { img.width = a.largeur; img.height = a.hauteur; }
    return img;
  }
  function extrait(t, n) {
    t = t.replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, t.lastIndexOf(' ', n) > 0 ? t.lastIndexOf(' ', n) : n) + '…' : t;
  }
  // Texte : paragraphes séparés par une ligne vide, retours à la ligne conservés
  function paragraphes(t) {
    var f = document.createDocumentFragment();
    t.trim().split(/\n\s*\n/).forEach(function (bloc) {
      var p = el('p');
      bloc.split('\n').forEach(function (ligne, i) { if (i) p.appendChild(el('br')); p.appendChild(document.createTextNode(ligne)); });
      f.appendChild(p);
    });
    return f;
  }

  function carte(a) {
    var c = el('a', 'nc actu-c');
    c.href = 'actualites.html#a-' + a.id;
    var im = el('span', 'img' + (a.path ? '' : ' actu-sans'));
    if (a.path) im.appendChild(photo(a));
    else { var logo = new Image(); logo.src = 'assets/img/logo.png'; logo.alt = ''; im.appendChild(logo); }
    c.appendChild(im);
    c.appendChild(el('span', 'tag', dateLongue(a.created_at)));
    var bd = el('span', 'bd');
    bd.appendChild(el('h3', '', a.titre));
    bd.appendChild(el('p', '', extrait(a.texte, 140)));
    bd.appendChild(el('b', '', 'Lire la suite'));
    c.appendChild(bd);
    return c;
  }

  function article(a) {
    var art = el('article', 'actu');
    art.id = 'a-' + a.id;
    if (a.path) {
      var lien = el('a', 'actu-photo');
      lien.href = url + '/storage/v1/object/public/actualites/' + encodeURI(a.path);
      lien.target = '_blank'; lien.rel = 'noopener';
      lien.appendChild(photo(a, a.titre));
      art.appendChild(lien);
    }
    var bd = el('div', 'actu-bd');
    bd.appendChild(el('time', 'actu-date', dateLongue(a.created_at))).dateTime = a.created_at;
    bd.appendChild(el('h2', '', a.titre));
    var txt = el('div', 'actu-txt');
    txt.appendChild(paragraphes(a.texte));
    bd.appendChild(txt);
    art.appendChild(bd);
    return art;
  }

  var champs = 'id,titre,texte,path,largeur,hauteur,created_at';
  fetch(url + '/rest/v1/actualites?select=' + champs + '&order=created_at.desc' + (page ? '' : '&limit=3'), { headers: { apikey: key } })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      if (accueil) {
        if (!rows.length) return;
        rows.slice(0, 3).forEach(function (a) { accueil.appendChild(carte(a)); });
        document.getElementById('actus-sec').hidden = false;
      }
      if (page) {
        page.textContent = '';
        if (!rows.length) { page.appendChild(el('p', 'empty', 'Aucune actualité pour l\'instant.')); return; }
        rows.forEach(function (a) { page.appendChild(article(a)); });
        // Lien direct vers un article (#a-…) : le contenu arrive après le chargement, on y va une fois affiché
        var cible = location.hash && document.getElementById(location.hash.slice(1));
        if (cible) cible.scrollIntoView();
      }
    })
    .catch(function () {
      if (page) page.replaceChildren(el('p', 'empty', 'Les actualités ne peuvent pas être chargées pour l\'instant.'));
    });
})();
