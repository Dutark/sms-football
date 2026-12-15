// Agenda de l'accueil : affiches des événements à venir, publiées par les admins (supabase/agenda.sql).
// Une affiche reste visible jusqu'au jour de l'événement inclus. Un clic l'ouvre en grand.
(function () {
  'use strict';
  function meta(n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content : ''; }
  var url = meta('sb-url'), key = meta('sb-key'), root = document.getElementById('agenda');
  if (!url || !key || !root) return;
  var TZ = 'Europe/Paris';
  var auj = new Intl.DateTimeFormat('fr-CA', { timeZone: TZ }).format(new Date()); // AAAA-MM-JJ

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function jour(d) { return new Date(d + 'T12:00:00'); }
  function dateLongue(d) {
    var t = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(jour(d));
    return t.charAt(0).toUpperCase() + t.slice(1); // « Samedi 19 décembre »
  }
  function dans(d) {
    var n = Math.round((jour(d) - jour(auj)) / 864e5);
    return n === 0 ? 'Aujourd\'hui !' : n === 1 ? 'Demain' : 'Dans ' + n + ' jours';
  }
  function image(a) {
    var img = new Image();
    img.src = url + '/storage/v1/object/public/affiches/' + encodeURI(a.path);
    img.alt = 'Affiche : ' + a.titre + ', ' + dateLongue(a.date_evenement);
    img.loading = 'lazy';
    if (a.largeur && a.hauteur) { img.width = a.largeur; img.height = a.hauteur; }
    return img;
  }

  // Visionneuse plein écran
  var liste = [], courant = 0, dlg = null;
  function visionneuse() {
    dlg = el('dialog', 'ag-dlg');
    dlg.setAttribute('aria-label', 'Affiche en grand');
    var fermer = el('button', 'ag-x', '×'); fermer.type = 'button'; fermer.setAttribute('aria-label', 'Fermer');
    var prec = el('button', 'ag-nav prec', '‹'); prec.type = 'button'; prec.setAttribute('aria-label', 'Affiche précédente');
    var suiv = el('button', 'ag-nav suiv', '›'); suiv.type = 'button'; suiv.setAttribute('aria-label', 'Affiche suivante');
    var fig = el('figure'), cap = el('figcaption');
    fig.appendChild(el('span', 'ag-img')); fig.appendChild(cap);
    dlg.appendChild(fermer); dlg.appendChild(prec); dlg.appendChild(fig); dlg.appendChild(suiv);
    fermer.onclick = function () { dlg.close(); };
    prec.onclick = function () { voir(courant - 1); };
    suiv.onclick = function () { voir(courant + 1); };
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); }); // clic en dehors
    dlg.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') voir(courant - 1); if (e.key === 'ArrowRight') voir(courant + 1); });
    document.body.appendChild(dlg);
  }
  function voir(i) {
    courant = (i + liste.length) % liste.length;
    var a = liste[courant], zone = dlg.querySelector('.ag-img'), cap = dlg.querySelector('figcaption');
    zone.textContent = ''; zone.appendChild(image(a));
    cap.textContent = '';
    cap.appendChild(el('b', '', a.titre));
    cap.appendChild(el('span', '', dateLongue(a.date_evenement) + ' · ' + dans(a.date_evenement)));
    dlg.querySelectorAll('.ag-nav').forEach(function (b) { b.hidden = liste.length < 2; });
    if (!dlg.open) dlg.showModal();
  }
  function ouvrir(i) { return function () { if (!dlg) visionneuse(); voir(i); }; }

  function carte(a, i, une) {
    var b = el('button', une ? 'ag-une' : 'ag-carte');
    b.type = 'button';
    var cadre = el('span', 'ag-cadre');
    cadre.appendChild(image(a));
    if (!une) cadre.appendChild(el('span', 'ag-quand', dans(a.date_evenement)));
    b.appendChild(cadre);
    var txt = el('span', 'ag-txt');
    if (une) txt.appendChild(el('small', '', 'Prochain événement'));
    txt.appendChild(el('b', '', a.titre));
    txt.appendChild(el('span', 'ag-date', dateLongue(a.date_evenement)));
    if (une) { txt.appendChild(el('span', 'ag-compte', dans(a.date_evenement))); txt.appendChild(el('span', 'ag-voir', 'Voir l\'affiche en grand →')); }
    b.appendChild(txt);
    b.onclick = ouvrir(i);
    return b;
  }

  fetch(url + '/rest/v1/affiches?select=titre,date_evenement,path,largeur,hauteur&date_evenement=gte.' + auj + '&order=date_evenement.asc,created_at.asc', { headers: { apikey: key } })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (rows) {
      liste = Array.isArray(rows) ? rows : [];
      if (!liste.length) return;
      root.textContent = '';
      var h = el('div', 'ag-h');
      h.appendChild(el('h3', '', 'À l\'affiche'));
      h.appendChild(el('span', '', liste.length > 1 ? liste.length + ' événements à venir' : '1 événement à venir'));
      root.appendChild(h);
      if (liste.length === 1) {
        root.appendChild(carte(liste[0], 0, true));
      } else {
        var rail = el('div', 'ag-rail');
        liste.forEach(function (a, i) { rail.appendChild(carte(a, i, false)); });
        root.appendChild(rail);
      }
      root.hidden = false;
    })
    .catch(function () { /* hors ligne : pas d'agenda */ });
})();
