// Matchs lus sur le cache public de Score'n'co et affichés avec le style du site.
//  - #matchs-app (accueil) : les matchs du club, semaine par semaine ;
//    en cas d'échec, le widget officiel Score'n'co est affiché à la place.
//  - #equipe-matchs (page d'équipe) : bilan de la saison, prochains matchs et derniers résultats.
//  - #equipes-app (page Équipes) : classement, prochain match et forme de chaque équipe.
(function () {
  'use strict';
  var TZ = 'Europe/Paris';
  var LOGOS_OK = ['https://media.scorenco.com/', 'https://assets.scorenco.com/'];
  function logoSur(url) { return typeof url === 'string' && LOGOS_OK.some(function (p) { return url.indexOf(p) === 0; }); }
  var STATUTS = {
    to_come: 'À venir', live: 'En direct', finish: 'Terminé',
    postponed: 'Reporté', withdrawal: 'Forfait', canceled: 'Annulé', cancelled: 'Annulé', unknown: 'Non renseigné'
  };
  var RESULTATS = { v: 'Victoire', n: 'Nul', d: 'Défaite' };

  // --- Outils ---
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function plus(d, n) { var r = new Date(d); r.setDate(r.getDate() + n); return r; }
  function fmt(d, opts) { return new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: TZ }, opts)).format(d); }
  function jourDe(dateStr) { return new Date(dateStr + 'T12:00:00'); }
  function quand(e) { return e.time || e.date; }

  // Matchs de tous les clubs de data-club (notre club et les groupements), sans doublon
  function charger(root, debut, fin) {
    var clubs = String(root.dataset.club).split(',');
    return Promise.all(clubs.map(function (club) {
      var url = root.dataset.api + '?clubId=' + encodeURIComponent(club) + '&startDate=' + iso(debut) + '&endDate=' + iso(fin);
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (d) {
        var liste = d && d.competitions_event_detail_by_club_id_between_dates;
        if (!Array.isArray(liste)) throw new Error('format inattendu');
        return liste;
      });
    })).then(function (listes) {
      var vus = {};
      return [].concat.apply([], listes).filter(function (e) {
        if (!Array.isArray(e.teams) || !e.teams.length || vus[e.id]) return false;
        vus[e.id] = true;
        return true;
      });
    });
  }

  // --- Carte d'un match ---
  // opts.equipes : correspondance team_id -> {nom, href} ; opts.nous : test « est-ce notre équipe ? »
  // opts.titre(e, moi) : texte en haut de carte ; opts.lien(e, moi) : adresse de la carte (ou '')
  function carte(e, opts) {
    var EQ = opts.equipes;
    function info(t) {
      var m = t.is_team_of_club && EQ[String(t.team_id)];
      return m ? { nom: m.nom, href: m.href } : { nom: t.name_in_competition || t.name_in_club || '?', href: '' };
    }
    function logo(t) {
      var w = el('span', 'mt-logo');
      if (logoSur(t.logo)) {
        var img = new Image(); img.alt = ''; img.loading = 'lazy'; img.src = t.logo; w.appendChild(img);
      } else {
        w.textContent = (t.name_in_competition || '?').trim().charAt(0).toUpperCase();
      }
      return w;
    }
    var equipes = e.teams.slice().sort(function (a, b) { return (a.role === 'home' ? 0 : 1) - (b.role === 'home' ? 0 : 1); });
    var nous = equipes.filter(opts.nous)[0] || equipes[0];
    var eux = equipes.filter(function (t) { return t !== nous; })[0];
    var moi = info(nous);
    var lien = opts.lien(e, moi);
    var a = el(lien ? 'a' : 'article', 'mt');
    if (lien) {
      a.href = lien;
      if (/^https?:/.test(lien)) { a.target = '_blank'; a.rel = 'noopener'; }
    }

    var res = resultat(e, nous, eux);
    // Match passé resté « à venir » chez Score'n'co : score jamais saisi
    var statut = e.status === 'to_come' && e.date < iso(new Date()) ? 'unknown' : e.status;
    a.classList.add('st-' + (res || statut));

    var haut = el('div', 'mt-top');
    haut.appendChild(el('b', '', opts.titre(e, moi)));
    haut.appendChild(el('span', '', e.level_name || ''));
    a.appendChild(haut);

    var corps = el('div', 'mt-body');
    equipes.forEach(function (t, i) {
      var cote = el('div', 'mt-side' + (t === nous ? ' sms' : ''));
      cote.appendChild(logo(t));
      cote.appendChild(el('span', 'mt-name', info(t).nom));
      corps.appendChild(cote);
      if (i === 0) {
        var centre = el('div', 'mt-score');
        if (e.status === 'finish' || e.status === 'live') {
          centre.textContent = (equipes[0].score != null ? equipes[0].score : '–') + ' - ' + (equipes[1] && equipes[1].score != null ? equipes[1].score : '–');
        } else if (statut === 'to_come' && e.time) {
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
    if (res) bas.appendChild(el('span', 'badge ' + res, RESULTATS[res]));
    else bas.appendChild(el('span', 'badge ' + statut, STATUTS[statut] || statut));
    bas.appendChild(el('span', '', nous.role === 'home' ? 'Domicile' : 'Extérieur'));
    a.appendChild(bas);
    return a;
  }

  // Résultat du point de vue de notre équipe : 'v', 'n', 'd' ou '' si non joué
  function resultat(e, nous, eux) {
    if (e.status !== 'finish' || !eux || nous.score == null || eux.score == null) return '';
    return nous.score > eux.score ? 'v' : nous.score < eux.score ? 'd' : 'n';
  }

  // --- Accueil : matchs du club semaine par semaine ---
  function accueil(root) {
    var EQUIPES = JSON.parse(root.dataset.equipes || '{}');
    var opts = {
      equipes: EQUIPES,
      nous: function (t) { return t.is_team_of_club; },
      titre: function (e, moi) { return moi.nom; },
      lien: function (e, moi) { return moi.href; }
    };
    var decalage = 0, cache = {};

    function lundi(offset) {
      var d = new Date(); d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7 * offset);
      return d;
    }
    function secours() {
      root.textContent = '';
      var f = el('div', 'frame'), i = document.createElement('iframe');
      i.src = root.dataset.secours; i.title = 'Matchs de la semaine'; i.height = 460;
      f.appendChild(i); root.appendChild(f);
    }
    function rendre(liste) {
      var debut = lundi(decalage), fin = plus(debut, 6);
      root.textContent = '';
      var nav = el('div', 'mw-nav');
      var prec = el('button', 'mw-arrow', '‹'); prec.type = 'button'; prec.setAttribute('aria-label', 'Semaine précédente');
      var suiv = el('button', 'mw-arrow', '›'); suiv.type = 'button'; suiv.setAttribute('aria-label', 'Semaine suivante');
      var titre = el('div', 'mw-title');
      titre.appendChild(el('b', '', { '0': 'Cette semaine', '-1': 'Semaine dernière', '1': 'Semaine prochaine' }[decalage] || 'Semaine'));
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
      var jour = null, grille = null;
      liste.slice().sort(function (x, y) { return quand(x).localeCompare(quand(y)); }).forEach(function (e) {
        if (e.date !== jour) {
          jour = e.date;
          root.appendChild(el('h4', 'mw-day', fmt(jourDe(e.date), { weekday: 'long', day: 'numeric', month: 'long' })));
          grille = el('div', 'mw-grid'); root.appendChild(grille);
        }
        grille.appendChild(carte(e, opts));
      });
    }
    function aller(offset) {
      decalage = offset;
      var debut = lundi(offset), cle = iso(debut);
      root.setAttribute('aria-busy', 'true');
      (cache[cle] ? Promise.resolve(cache[cle]) : charger(root, debut, plus(debut, 6)))
        .then(function (liste) { cache[cle] = liste; rendre(liste); })
        .catch(function (err) { console.warn('Score\'n\'co indisponible, widget de secours :', err); secours(); })
        .finally(function () { root.removeAttribute('aria-busy'); });
    }
    // ?semaine=-1 dans l'adresse ouvre directement la semaine dernière (lien partageable)
    var demande = Number.parseInt(new URLSearchParams(location.search).get('semaine'), 10);
    aller(Number.isFinite(demande) && Math.abs(demande) <= 52 ? demande : 0);
  }

  // Saison en cours : du 1er juillet au 30 juin
  function saison() {
    var auj = new Date(), an = auj.getMonth() >= 6 ? auj.getFullYear() : auj.getFullYear() - 1;
    return [new Date(an, 6, 1, 12), new Date(an + 1, 5, 30, 12)];
  }

  // Classement d'une équipe : {comp, lignes} lus sur Score'n'co
  function lireClassement(api, tis) {
    return fetch(api + '?teamId=' + encodeURIComponent(tis)).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      var t = d && d.teams_team_detail_by_pk && d.teams_team_detail_by_pk[0];
      var comp = t && t.team_in_season && t.team_in_season.last_competition_with_ranking && t.team_in_season.last_competition_with_ranking[0];
      if (!comp || !Array.isArray(comp.rankings) || !comp.rankings.length) throw new Error('pas de classement');
      return { nom: comp.name.replace(/\s+/g, ' ').replace(/ - \d+$/, ''), lignes: comp.rankings.slice().sort(function (a, b) { return a.rank - b.rank; }) };
    });
  }

  // --- Page Équipes : un résumé en direct sur chaque carte ---
  function listeEquipes(root) {
    var cartes = Array.prototype.slice.call(root.querySelectorAll('.tc[data-ids]'));
    if (!cartes.length) return;
    var s = saison(), aujourdhui = iso(new Date());
    function ligne(parent, label, valeur) {
      var r = el('div', 'tc-row');
      r.appendChild(el('span', 'tc-l', label));
      if (typeof valeur === 'string') r.appendChild(el('span', 'tc-v', valeur)); else r.appendChild(valeur);
      parent.appendChild(r);
      return r;
    }
    function adversaire(e, estNous) {
      var eux = e.teams.filter(function (t) { return !estNous(t); })[0];
      return eux ? (eux.name_in_competition || eux.name_in_club || '?') : '?';
    }
    function remplir(carte, liste) {
      var ids = carte.dataset.ids.split(',');
      function estNous(t) { return t.is_team_of_club && ids.indexOf(String(t.team_id)) !== -1; }
      var miens = liste.filter(function (e) { return e.teams.some(estNous); })
        .sort(function (x, y) { return quand(x).localeCompare(quand(y)); });
      var live = carte.querySelector('.tc-live');
      live.textContent = '';
      if (!miens.length) { live.appendChild(el('p', 'tc-note', 'Pas de match cette saison sur Score\'n\'co.')); return; }

      var rang = ligne(live, 'Classement', '…');
      var prochain = miens.filter(function (e) {
        return e.status === 'live' || ((e.status === 'to_come' || e.status === 'postponed') && e.date >= aujourdhui);
      })[0];
      if (prochain) {
        var nous = prochain.teams.filter(estNous)[0];
        ligne(live, 'Prochain match', fmt(jourDe(prochain.date), { weekday: 'short', day: 'numeric', month: 'short' }) +
          (nous && nous.role === 'home' ? ' · reçoit ' : ' · à ') + adversaire(prochain, estNous)).classList.add('col');
      } else {
        ligne(live, 'Prochain match', 'Aucun de prévu');
      }
      var forme = el('span', 'tc-v fo-in');
      miens.filter(function (e) { return e.status === 'finish'; }).slice(-5).forEach(function (e) {
        var n = e.teams.filter(estNous)[0], eux = e.teams.filter(function (t) { return t !== n; })[0];
        var r = resultat(e, n, eux);
        if (!r) return;
        var f = el('i', 'f ' + r, { v: 'V', n: 'N', d: 'D' }[r]);
        f.title = RESULTATS[r] + ' ' + n.score + '-' + eux.score + ' contre ' + adversaire(e, estNous);
        forme.appendChild(f);
      });
      if (forme.childNodes.length) ligne(live, 'Forme', forme);

      // Classement : identifiant de l'équipe pour la saison, lu sur son match le plus récent
      var tis = null;
      miens.slice().reverse().some(function (e) { var t = e.teams.filter(estNous)[0]; tis = t && t.team_in_season_id; return !!tis; });
      var v = rang.querySelector('.tc-v');
      if (!tis) { v.textContent = '–'; return; }
      lireClassement(root.dataset.classement, tis).then(function (c) {
        var l = c.lignes.filter(function (x) { return x.team_in_season_id === tis; })[0];
        if (!l) throw new Error('équipe absente du classement');
        v.textContent = '';
        v.appendChild(el('b', 'tc-rang', l.rank + (l.rank === 1 ? 'er' : 'e')));
        v.appendChild(document.createTextNode(' sur ' + c.lignes.length + ' · ' + l.pts + ' pts'));
        if (l.rank === 1) carte.classList.add('lead');
        carte.querySelector('.tc-niv').title = c.nom;
      }).catch(function () { v.textContent = '–'; });
    }
    charger(root, s[0], s[1]).then(function (liste) {
      cartes.forEach(function (c) { remplir(c, liste); });
    }).catch(function (err) {
      console.warn('Score\'n\'co indisponible :', err);
      cartes.forEach(function (c) { var l = c.querySelector('.tc-live'); l.textContent = ''; l.appendChild(el('p', 'tc-note', 'Résultats et classement sur la page de l\'équipe.')); });
    });
  }

  // --- Page d'équipe : bilan, prochains matchs, derniers résultats de la saison ---
  function equipe(root) {
    var EQUIPES = JSON.parse(root.dataset.equipes || '{}');
    var IDS = root.dataset.ids.split(',');
    var MAX = 4;
    function estNous(t) { return t.is_team_of_club && IDS.indexOf(String(t.team_id)) !== -1; }
    var opts = {
      equipes: EQUIPES,
      nous: estNous,
      titre: function (e) { return fmt(jourDe(e.date), { weekday: 'short', day: 'numeric', month: 'short' }); },
      lien: function (e) { return typeof e.url === 'string' && e.url.charAt(0) === '/' ? 'https://scorenco.com' + e.url : ''; }
    };
    // Saison : du 1er juillet au 30 juin
    var s = saison(), debut = s[0], fin = s[1];

    function grille(titre, liste) {
      root.appendChild(el('h4', 'mw-day', titre));
      if (!liste.length) { root.appendChild(el('p', 'mw-msg', 'Aucun match.')); return; }
      var g = el('div', 'mw-grid');
      liste.forEach(function (e) { g.appendChild(carte(e, opts)); });
      root.appendChild(g);
    }
    function rendre(liste) {
      var miens = liste.filter(function (e) { return e.teams.some(estNous); });
      root.textContent = '';
      if (!miens.length) { root.appendChild(el('p', 'mw-msg', 'Aucun match trouvé cette saison sur Score\'n\'co.')); return miens; }

      var b = { v: 0, n: 0, d: 0, bp: 0, bc: 0 };
      miens.forEach(function (e) {
        var nous = e.teams.filter(estNous)[0], eux = e.teams.filter(function (t) { return t !== nous; })[0];
        var r = resultat(e, nous, eux);
        if (!r) return;
        b[r]++; b.bp += nous.score; b.bc += eux.score;
      });
      var joues = b.v + b.n + b.d;
      if (joues) {
        var bilan = el('div', 'bilan');
        [['Joués', joues, ''], ['Victoires', b.v, 'v'], ['Nuls', b.n, 'n'], ['Défaites', b.d, 'd'], ['Buts pour', b.bp, ''], ['Buts contre', b.bc, '']]
          .forEach(function (x) { var c = el('div', 'bl ' + x[2]); c.appendChild(el('b', '', String(x[1]))); c.appendChild(el('span', '', x[0])); bilan.appendChild(c); });
        root.appendChild(bilan);
      }
      var tri = function (x, y) { return quand(x).localeCompare(quand(y)); };
      // Un match passé resté « à venir » chez Score'n'co (score jamais saisi) n'est pas un prochain match
      var aujourdhui = iso(new Date());
      var avenir = miens.filter(function (e) {
        return e.status === 'live' || ((e.status === 'to_come' || e.status === 'postponed') && e.date >= aujourdhui);
      }).sort(tri);
      var passes = miens.filter(function (e) { return e.status === 'finish' || e.status === 'withdrawal'; }).sort(tri).reverse();
      grille('Prochains matchs', avenir.slice(0, MAX));
      grille('Derniers résultats', passes.slice(0, MAX));
      return miens;
    }
    var cRoot = document.getElementById('equipe-classement');
    function indispo(cible, texte) {
      cible.textContent = '';
      var p = el('p', 'mw-msg', texte + ' ');
      var a = el('a', '', 'Voir sur Score\'n\'co'); a.href = root.dataset.scorenco; a.target = '_blank'; a.rel = 'noopener';
      p.appendChild(a); cible.appendChild(p);
    }
    root.setAttribute('aria-busy', 'true');
    charger(root, debut, fin).then(function (liste) {
      var miens = rendre(liste);
      if (!cRoot) return;
      // Identifiant de l'équipe pour la saison en cours, lu sur son match le plus récent
      var tis = null;
      miens.slice().sort(function (x, y) { return quand(y).localeCompare(quand(x)); }).some(function (e) {
        var t = e.teams.filter(estNous)[0];
        tis = t && t.team_in_season_id;
        return !!tis;
      });
      if (!tis) { indispo(cRoot, 'Pas de classement pour cette équipe cette saison.'); return; }
      return classement(cRoot, tis).catch(function (err) {
        console.warn('Classement Score\'n\'co indisponible :', err);
        classementSecours(cRoot, 'Classement momentanément indisponible.');
      });
    }).catch(function (err) {
      console.warn('Score\'n\'co indisponible :', err);
      indispo(root, 'Résultats momentanément indisponibles.');
      if (cRoot) classementSecours(cRoot, 'Classement momentanément indisponible.');
    }).finally(function () { root.removeAttribute('aria-busy'); });

    // En cas d'échec : le widget officiel s'il existe, sinon un message
    function classementSecours(cible, texte) {
      if (cible.dataset.secours) {
        cible.textContent = '';
        var f = el('div', 'frame'), i = document.createElement('iframe');
        i.src = cible.dataset.secours; i.title = 'Classement'; i.height = 500; i.loading = 'lazy';
        f.appendChild(i); cible.appendChild(f);
      } else {
        indispo(cible, texte);
      }
    }
  }

  // --- Tableau de classement de la compétition de l'équipe ---
  function classement(cible, tis) {
    return lireClassement(cible.dataset.api, tis).then(function (c) {
      var lignes = c.lignes;
      cible.textContent = '';
      cible.appendChild(el('h4', 'mw-day', c.nom));
      var wrap = el('div', 'rk-wrap'), table = el('table', 'rk');
      var cols = [['#', ''], ['Équipe', 'eq'], ['Pts', 'pts'], ['J', ''], ['G', 'm'], ['N', 'm'], ['P', 'm'], ['BP', 'm'], ['BC', 'm'], ['Diff', ''], ['Forme', 'fo']];
      var thead = el('thead'), tr = el('tr');
      cols.forEach(function (c) { var th = el('th', c[1], c[0]); th.scope = 'col'; tr.appendChild(th); });
      thead.appendChild(tr); table.appendChild(thead);
      var tbody = el('tbody');
      lignes.forEach(function (l) {
        var row = el('tr', l.team_in_season_id === tis ? 'nous' : '');
        row.appendChild(el('td', 'pos', String(l.rank)));
        // Les cellules restent des cellules de tableau : la mise en page flex est dans un élément intérieur
        var nom = el('td', 'eq'), inNom = el('span', 'eq-in'), lg = el('span', 'mt-logo');
        if (logoSur(l.logo)) { var img = new Image(); img.alt = ''; img.loading = 'lazy'; img.src = l.logo; lg.appendChild(img); }
        else lg.textContent = (l.name_in_competition || '?').charAt(0);
        inNom.appendChild(lg); inNom.appendChild(el('span', '', l.name_in_competition || '?'));
        nom.appendChild(inNom); row.appendChild(nom);
        row.appendChild(el('td', 'pts', String(l.pts)));
        [l.played, l.win, l.even, l.lost, l.gf, l.ga].forEach(function (v, i) { row.appendChild(el('td', i ? 'm' : '', String(v != null ? v : '–'))); });
        row.appendChild(el('td', '', (l.gd > 0 ? '+' : '') + (l.gd != null ? l.gd : '–')));
        var forme = el('td', 'fo'), inForme = el('span', 'fo-in');
        (Array.isArray(l.serie) ? l.serie : []).forEach(function (x) {
          var r = { 2: 'v', 1: 'n', 0: 'd' }[x];
          if (r) { var s = el('i', 'f ' + r, { v: 'V', n: 'N', d: 'D' }[r]); s.title = RESULTATS[r]; inForme.appendChild(s); }
        });
        forme.appendChild(inForme); row.appendChild(forme);
        tbody.appendChild(row);
      });
      table.appendChild(tbody); wrap.appendChild(table); cible.appendChild(wrap);
    });
  }

  var accueilRoot = document.getElementById('matchs-app');
  if (accueilRoot) accueil(accueilRoot);
  var equipeRoot = document.getElementById('equipe-matchs');
  if (equipeRoot) equipe(equipeRoot);
  var equipesRoot = document.getElementById('equipes-app');
  if (equipesRoot) listeEquipes(equipesRoot);
})();
