// Bloc « Les matchs de la semaine » : lit les matchs du club sur le cache public de Score'n'co
// et les affiche avec le style du site. En cas d'échec (API modifiée, hors ligne…),
// le widget officiel Score'n'co est affiché à la place.
(function () {
  'use strict';
  var root = document.getElementById('matchs-app');
  if (!root) return;
  var API = root.dataset.api, CLUB = root.dataset.club, SECOURS = root.dataset.secours;
  var EQUIPES = JSON.parse(root.dataset.equipes || '{}');
  var TZ = 'Europe/Paris';
  var LOGO_OK = 'https://media.scorenco.com/';
  var STATUTS = {
    to_come: 'À venir', live: 'En direct', finish: 'Terminé',
    postponed: 'Reporté', withdrawal: 'Forfait', canceled: 'Annulé', cancelled: 'Annulé'
  };
  var decalage = 0; // 0 = cette semaine, -1 = semaine dernière…
  var cache = {};

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function lundi(offset) {
    var d = new Date(); d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7 * offset);
    return d;
  }
  function plus(d, n) { var r = new Date(d); r.setDate(r.getDate() + n); return r; }
  function fmt(d, opts) { return new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: TZ }, opts)).format(d); }
  function jourDe(dateStr) { return new Date(dateStr + 'T12:00:00'); }

  function secours() {
    root.textContent = '';
    var f = el('div', 'frame'), i = document.createElement('iframe');
    i.src = SECOURS; i.title = 'Matchs de la semaine'; i.height = 460;
    f.appendChild(i); root.appendChild(f);
  }

  function charger(offset) {
    var debut = lundi(offset), fin = plus(debut, 6), cle = iso(debut);
    if (cache[cle]) return Promise.resolve(cache[cle]);
    var url = API + '?clubId=' + encodeURIComponent(CLUB) + '&startDate=' + iso(debut) + '&endDate=' + iso(fin);
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      var liste = d && d.competitions_event_detail_by_club_id_between_dates;
      if (!Array.isArray(liste)) throw new Error('format inattendu');
      cache[cle] = liste;
      return liste;
    });
  }

  // Nom affiché pour une équipe : la nôtre (via la correspondance) ou l'adversaire
  function infoEquipe(t) {
    if (t.is_team_of_club && EQUIPES[String(t.team_id)]) return { nom: EQUIPES[String(t.team_id)].nom, href: EQUIPES[String(t.team_id)].href, nous: true };
    return { nom: t.name_in_competition || t.name_in_club || '?', href: '', nous: !!t.is_team_of_club };
  }

  function logo(t) {
    var w = el('span', 'mt-logo');
    if (typeof t.logo === 'string' && t.logo.indexOf(LOGO_OK) === 0) {
      var img = new Image(); img.alt = ''; img.loading = 'lazy'; img.src = t.logo; w.appendChild(img);
    } else {
      w.textContent = (t.name_in_competition || '?').trim().charAt(0).toUpperCase();
    }
    return w;
  }

  function carte(e) {
    var equipes = e.teams.slice().sort(function (a, b) { return (a.role === 'home' ? 0 : 1) - (b.role === 'home' ? 0 : 1); });
    var nous = equipes.filter(function (t) { return t.is_team_of_club; })[0] || equipes[0];
    var eux = equipes.filter(function (t) { return t !== nous; })[0];
    var moi = infoEquipe(nous);
    var a = el(moi.href ? 'a' : 'article', 'mt');
    if (moi.href) a.href = moi.href;

    // Résultat du point de vue de la SMS
    var fini = e.status === 'finish' && nous.score != null && eux && eux.score != null;
    var res = '';
    if (fini) res = nous.score > eux.score ? 'v' : nous.score < eux.score ? 'd' : 'n';
    a.classList.add('st-' + (res || e.status));

    var haut = el('div', 'mt-top');
    haut.appendChild(el('b', '', moi.nom));
    haut.appendChild(el('span', '', e.level_name || ''));
    a.appendChild(haut);

    var corps = el('div', 'mt-body');
    equipes.forEach(function (t, i) {
      var cote = el('div', 'mt-side' + (t.is_team_of_club ? ' sms' : ''));
      cote.appendChild(logo(t));
      cote.appendChild(el('span', 'mt-name', infoEquipe(t).nom));
      corps.appendChild(cote);
      if (i === 0) {
        var centre = el('div', 'mt-score');
        if (e.status === 'finish' || e.status === 'live') {
          centre.textContent = (equipes[0].score != null ? equipes[0].score : '–') + ' - ' + (equipes[1] && equipes[1].score != null ? equipes[1].score : '–');
        } else if (e.status === 'to_come' && e.time) {
          centre.textContent = fmt(new Date(e.time), { hour: '2-digit', minute: '2-digit' });
          centre.classList.add('heure');
        } else {
          centre.textContent = '–';
        }
        corps.appendChild(centre);
      }
    });
    a.appendChild(corps);

    var bas = el('div', 'mt-foot');
    if (res) bas.appendChild(el('span', 'badge ' + res, { v: 'Victoire', n: 'Nul', d: 'Défaite' }[res]));
    else bas.appendChild(el('span', 'badge ' + e.status, STATUTS[e.status] || e.status));
    bas.appendChild(el('span', '', nous.role === 'home' ? 'Domicile' : 'Extérieur'));
    a.appendChild(bas);
    return a;
  }

  function rendre(liste) {
    var debut = lundi(decalage), fin = plus(debut, 6);
    root.textContent = '';
    var nav = el('div', 'mw-nav');
    var prec = el('button', 'mw-arrow', '‹'); prec.type = 'button'; prec.setAttribute('aria-label', 'Semaine précédente');
    var suiv = el('button', 'mw-arrow', '›'); suiv.type = 'button'; suiv.setAttribute('aria-label', 'Semaine suivante');
    var titre = el('div', 'mw-title');
    titre.appendChild(el('b', '', decalage === 0 ? 'Cette semaine' : decalage === -1 ? 'Semaine dernière' : decalage === 1 ? 'Semaine prochaine' : 'Semaine'));
    titre.appendChild(el('span', '', 'du ' + fmt(debut, { day: 'numeric', month: 'long' }) + ' au ' + fmt(fin, { day: 'numeric', month: 'long' })));
    prec.onclick = function () { aller(decalage - 1); };
    suiv.onclick = function () { aller(decalage + 1); };
    nav.appendChild(prec); nav.appendChild(titre); nav.appendChild(suiv);
    if (decalage !== 0) {
      var auj = el('button', 'mw-today', 'Revenir à cette semaine'); auj.type = 'button';
      auj.onclick = function () { aller(0); };
      nav.appendChild(auj);
    }
    root.appendChild(nav);

    if (!liste.length) { root.appendChild(el('p', 'mw-msg', 'Aucun match cette semaine.')); return; }
    liste.sort(function (x, y) { return (x.time || x.date).localeCompare(y.time || y.date); });
    var jour = null, grille = null;
    liste.forEach(function (e) {
      if (!Array.isArray(e.teams) || !e.teams.length) return;
      if (e.date !== jour) {
        jour = e.date;
        root.appendChild(el('h4', 'mw-day', fmt(jourDe(e.date), { weekday: 'long', day: 'numeric', month: 'long' })));
        grille = el('div', 'mw-grid'); root.appendChild(grille);
      }
      grille.appendChild(carte(e));
    });
  }

  function aller(offset) {
    decalage = offset;
    root.setAttribute('aria-busy', 'true');
    charger(offset).then(rendre).catch(function (err) {
      console.warn('Score\'n\'co indisponible, widget de secours :', err);
      secours();
    }).finally(function () { root.removeAttribute('aria-busy'); });
  }

  // ?semaine=-1 dans l'adresse ouvre directement la semaine dernière (lien partageable)
  var demande = Number.parseInt(new URLSearchParams(location.search).get('semaine'), 10);
  aller(Number.isFinite(demande) && Math.abs(demande) <= 52 ? demande : 0);
})();
