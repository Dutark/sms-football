// Jeu de pronostics (page pronostics.html) : matchs à jouer, résultats, classement.
// Les règles (fermeture au coup d'envoi, calcul des points, confidentialité) sont appliquées
// par la base Supabase (supabase/pronos.sql) ; ce script n'affiche que ce qu'elle autorise.
(function () {
  'use strict';
  var TZ = 'Europe/Paris';
  var LOGOS_OK = ['https://media.scorenco.com/', 'https://assets.scorenco.com/'];
  function meta(n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content : ''; }
  var sb = window.supabase.createClient(meta('sb-url'), meta('sb-key'));
  var $ = function (id) { return document.getElementById(id); };
  var root = $('pronos-app');
  var EQUIPE = Number(root.dataset.equipe);
  var etat = { session: null, joueur: null, matchs: [], mes: {}, mode: 'login', minuteurs: [] };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function show(id, on) { $(id).hidden = !on; }
  function ok(r) { if (r.error) throw r.error; return r.data; }
  function fmt(d, opts) { return new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: TZ }, opts)).format(d); }
  function msg(text, type) {
    var m = $('pr-msg');
    m.textContent = text || ''; m.className = 'msg ' + (type || ''); m.hidden = !text;
  }
  function traduire(e) {
    var m = (e && e.message) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
    if (/Email not confirmed/i.test(m)) return 'Confirmez d\'abord votre e-mail grâce au lien reçu.';
    if (/already registered/i.test(m)) return 'Un compte existe déjà avec cet e-mail : connectez-vous.';
    if (/Password should be/i.test(m)) return 'Le mot de passe doit contenir au moins 8 caractères.';
    if (e && e.code === '23505') return 'Ce pseudo est déjà pris.';
    if (e && e.code === '23514') return 'Pseudo invalide (2 à 20 caractères, sans < > & ").';
    if (e && e.code === '42501') return 'Trop tard : ce match a commencé.';
    if (e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202')) return 'Le jeu ouvre très bientôt : revenez dans quelques jours !';
    return 'Erreur : ' + m;
  }
  async function action(form, fn) {
    var boutons = form.querySelectorAll('button');
    boutons.forEach(function (b) { b.disabled = true; });
    try { msg(''); await fn(); } catch (e) { msg(traduire(e), 'err'); }
    boutons.forEach(function (b) { b.disabled = false; });
  }
  function logo(url, nom) {
    var w = el('span', 'mt-logo');
    if (typeof url === 'string' && LOGOS_OK.some(function (p) { return url.indexOf(p) === 0; })) {
      var img = new Image(); img.alt = ''; img.loading = 'lazy'; img.src = url; w.appendChild(img);
    } else {
      w.textContent = (nom || '?').trim().charAt(0).toUpperCase();
    }
    return w;
  }
  // --- Forme des équipes : 5 derniers matchs de championnat, lus sur Score'n'co ---
  // Le classement de la poule donne la « série » de chaque équipe (2 victoire, 1 nul, 0 défaite,
  // la plus récente en premier). On relie chaque match à ses équipes par le calendrier du club.
  var formes = {};      // team_in_season_id → série, ou null si inconnue
  var divisions = {};   // team_in_season_id → nom de sa poule (« Départemental 2 - Poule C »)
  var equipesDe = {};   // id du match → { dom, ext } (team_in_season_id)
  var formesChargees = null;
  function iso(d) { return fmt(d, { year: 'numeric' }) + '-' + fmt(d, { month: '2-digit' }) + '-' + fmt(d, { day: '2-digit' }); }
  async function lireJson(url) {
    var r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function chargerFormes(matchs) {
    var d = root.dataset;
    if (!matchs.length || !d.apiSemaine || !d.apiClassement) return;
    var cal = await lireJson(d.apiSemaine + '?clubId=' + encodeURIComponent(d.club) + '&startDate=' + iso(new Date())
      + '&endDate=' + iso(new Date(matchs[matchs.length - 1].coup_envoi)));
    (cal.competitions_event_detail_by_club_id_between_dates || []).forEach(function (e) {
      if (!Array.isArray(e.teams)) return;
      var dom = e.teams.filter(function (t) { return t.role === 'home'; })[0];
      var ext = e.teams.filter(function (t) { return t !== dom; })[0];
      if (dom && ext) equipesDe[e.id] = { dom: dom.team_in_season_id, ext: ext.team_in_season_id };
    });
    var aLire = [];
    matchs.forEach(function (m) {
      var q = equipesDe[m.id];
      if (q) [q.dom, q.ext].forEach(function (t) { if (t && aLire.indexOf(t) === -1) aLire.push(t); });
    });
    // Une poule lue sert pour toutes ses équipes : on ne lit que les classements manquants
    for (var i = 0; i < aLire.length; i++) {
      var tis = aLire[i];
      if (tis in formes) continue;
      try {
        var t = (await lireJson(d.apiClassement + '?teamId=' + encodeURIComponent(tis))).teams_team_detail_by_pk[0];
        var comp = t.team_in_season.last_competition_with_ranking[0];
        var poule = String(comp.name || '').replace(/\s+/g, ' ').replace(/ - \d+$/, '').replace(/POULE/g, 'Poule').trim();
        comp.rankings.forEach(function (l) {
          if (Array.isArray(l.serie)) formes[l.team_in_season_id] = l.serie.slice(0, 5);
          if (poule) divisions[l.team_in_season_id] = poule;
        });
      } catch (e) { /* équipe sans classement (coupe, amical) : pas de forme */ }
      if (!(tis in formes)) formes[tis] = null;
    }
  }
  // Niveau : la division sans la poule (« Départemental 2 - Poule C » → « Départemental 2 »)
  function niveau(poule) { return poule.split(' - ')[0]; }
  function sansAccents(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function remplirFormes() {
    var parId = {};
    etat.matchs.forEach(function (m) { parId[m.id] = m; });
    document.querySelectorAll('.pm-forme[data-match]').forEach(function (f) {
      var q = equipesDe[f.dataset.match], tis = q && q[f.dataset.cote], serie = tis && formes[tis];
      var m = parId[f.dataset.match];
      f.textContent = '';
      // Coupe, challenge, amical : le niveau de l'adversaire (sa division en championnat)
      var adverse = m && f.dataset.cote === (m.sms_dom ? 'ext' : 'dom');
      var poule = tis && divisions[tis];
      if (adverse && poule && sansAccents(poule).indexOf(sansAccents(m.competition)) !== 0) {
        var niv = el('span', 'pm-niv', niveau(poule));
        niv.title = 'Championnat : ' + poule;
        niv.setAttribute('aria-label', 'Niveau : ' + poule);
        f.appendChild(niv);
      }
      if (!serie || !serie.length) return;
      var mots = { 2: ['v', 'V', 'victoire'], 1: ['n', 'N', 'nul'], 0: ['d', 'D', 'défaite'] };
      var lus = [];
      serie.slice().reverse().forEach(function (x) {
        var m = mots[x];
        if (!m) return;
        f.appendChild(el('i', m[0], m[1]));
        lus.push(m[2]);
      });
      f.setAttribute('aria-label', 'Forme, du plus ancien au plus récent : ' + lus.join(', '));
      f.title = '5 derniers matchs de championnat, le plus récent à droite';
    });
  }

  function ouvert(m) { return (m.statut === 'to_come' || m.statut === 'postponed') && new Date(m.coup_envoi) > new Date(); }
  function delai(d) {
    var min = Math.round((new Date(d) - new Date()) / 60000);
    if (min < 60) return min + ' min';
    if (min < 48 * 60) return Math.round(min / 60) + ' h';
    return Math.round(min / 1440) + ' j';
  }
  function points(p, m) {
    if (!p || m.score_dom == null || m.score_ext == null || m.statut !== 'finish') return null;
    if (p.buts_dom === m.score_dom && p.buts_ext === m.score_ext) return 3;
    return Math.sign(p.buts_dom - p.buts_ext) === Math.sign(m.score_dom - m.score_ext) ? 1 : 0;
  }

  // --- Carte d'un match ---
  function entete(m) {
    var h = el('div', 'pm-top');
    h.appendChild(el('b', '', fmt(new Date(m.coup_envoi), { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + fmt(new Date(m.coup_envoi), { hour: '2-digit', minute: '2-digit' })));
    h.appendChild(el('span', '', m.competition));
    return h;
  }
  function ligne(nom, url, sms, droite, forme) {
    var l = el('div', 'pm-row' + (sms ? ' sms' : ''));
    l.appendChild(logo(url, nom));
    var n = el('span', 'pm-nom', sms ? 'SMS L\'Herbergement' : nom);
    if (forme) { n = el('span', 'pm-noms'); n.appendChild(el('span', 'pm-nom', sms ? 'SMS L\'Herbergement' : nom)); n.appendChild(forme); }
    l.appendChild(n);
    l.appendChild(droite);
    return l;
  }

  function carteAJouer(m) {
    var p = etat.mes[m.id] || null;
    var val = { dom: p ? p.buts_dom : null, ext: p ? p.buts_ext : null };
    var actif = !!etat.joueur && ouvert(m);
    var c = el('article', 'pm' + (p ? ' fait' : ''));
    c.appendChild(entete(m));
    var statut = el('span', 'pm-etat' + (p ? ' ok' : ''), p ? 'Enregistré ✓' : (etat.joueur ? 'À compléter' : ''));
    var minuteur;
    function stepper(cote) {
      var s = el('span', 'pm-step');
      var moins = el('button', '', '−'), plus = el('button', '', '+'), v = el('output', '', val[cote] == null ? '?' : String(val[cote]));
      moins.type = plus.type = 'button';
      moins.setAttribute('aria-label', 'Un but de moins'); plus.setAttribute('aria-label', 'Un but de plus');
      moins.disabled = plus.disabled = !actif;
      function regle(delta) {
        val[cote] = val[cote] == null ? 0 : Math.max(0, Math.min(30, val[cote] + delta));
        v.textContent = String(val[cote]);
        if (val.dom == null || val.ext == null) { statut.textContent = 'Complétez l\'autre score'; return; }
        statut.textContent = 'Enregistrement…'; statut.className = 'pm-etat';
        clearTimeout(minuteur);
        minuteur = setTimeout(enregistrer, 600);
      }
      moins.onclick = function () { regle(-1); };
      plus.onclick = function () { regle(1); };
      s.appendChild(moins); s.appendChild(v); s.appendChild(plus);
      return s;
    }
    async function enregistrer() {
      try {
        var r = ok(await sb.from('pronostics').upsert({ user_id: etat.session.user.id, match_id: m.id, buts_dom: val.dom, buts_ext: val.ext }).select().single());
        etat.mes[m.id] = r;
        c.classList.add('fait');
        statut.textContent = 'Enregistré ✓'; statut.className = 'pm-etat ok';
      } catch (e) {
        statut.textContent = traduire(e); statut.className = 'pm-etat err';
      }
    }
    function forme(cote) { var f = el('span', 'pm-forme'); f.dataset.match = m.id; f.dataset.cote = cote; return f; }
    c.appendChild(ligne(m.dom_nom, m.dom_logo, m.sms_dom, stepper('dom'), forme('dom')));
    c.appendChild(ligne(m.ext_nom, m.ext_logo, !m.sms_dom, stepper('ext'), forme('ext')));
    var bas = el('div', 'pm-foot');
    var verrou = el('span', 'pm-lock', 'Fermeture dans ' + delai(m.coup_envoi));
    etat.minuteurs.push({ m: m, el: verrou });
    bas.appendChild(verrou);
    bas.appendChild(statut);
    c.appendChild(bas);
    return c;
  }

  function carteResultat(m, stats) {
    var p = etat.mes[m.id], pts = points(p, m);
    var c = el('article', 'pm res' + ({ 3: ' exact', 1: ' bon', 0: ' rate' }[pts] || ''));
    c.appendChild(entete(m));
    function score(v) { return el('b', 'pm-score', v == null ? '–' : String(v)); }
    c.appendChild(ligne(m.dom_nom, m.dom_logo, m.sms_dom, score(m.score_dom)));
    c.appendChild(ligne(m.ext_nom, m.ext_logo, !m.sms_dom, score(m.score_ext)));
    var bas = el('div', 'pm-foot');
    if (m.statut !== 'finish') bas.appendChild(el('span', 'pm-lock', m.statut === 'live' ? 'En cours' : 'Score en attente'));
    else bas.appendChild(el('span', 'pm-lock', stats ? stats.n + ' prono' + (stats.n > 1 ? 's' : '') + ' · ' + stats.exacts + ' exact' + (stats.exacts > 1 ? 's' : '') : ''));
    if (p) {
      var t = el('span', 'pm-pts', 'Mon prono ' + p.buts_dom + '-' + p.buts_ext + (pts != null ? ' · +' + pts + ' pt' + (pts > 1 ? 's' : '') : ''));
      bas.appendChild(t);
    } else if (etat.joueur) {
      bas.appendChild(el('span', 'pm-pts vide', 'Pas joué'));
    }
    c.appendChild(bas);
    return c;
  }

  // --- Vues ---
  function rendreMatchs(stats) {
    var avenir = etat.matchs.filter(ouvert);
    var passes = etat.matchs.filter(function (m) { return !ouvert(m); }).reverse().slice(0, 12);
    var a = $('pr-avenir'), r = $('pr-passes');
    a.textContent = ''; r.textContent = ''; etat.minuteurs = [];
    if (!avenir.length) a.appendChild(el('p', 'mw-msg', 'Aucun match à pronostiquer pour l\'instant.'));
    avenir.slice(0, 8).forEach(function (m) { a.appendChild(carteAJouer(m)); });
    if (!passes.length) r.appendChild(el('p', 'mw-msg', 'Pas encore de résultat.'));
    passes.forEach(function (m) { r.appendChild(carteResultat(m, stats[m.id])); });
  }
  function rendreClassement(lignes) {
    var tb = $('pr-classement');
    tb.textContent = '';
    if (!lignes.length) {
      var tr = el('tr'), td = el('td', 'vide', 'Personne n\'a encore joué : soyez le premier !');
      td.colSpan = 6; tr.appendChild(td); tb.appendChild(tr);
    }
    lignes.forEach(function (l) {
      var tr = el('tr', l.moi ? 'nous' : '');
      tr.appendChild(el('td', 'pos', String(l.rang)));
      tr.appendChild(el('td', 'eq', l.pseudo));
      tr.appendChild(el('td', 'pts', String(l.points)));
      tr.appendChild(el('td', '', String(l.exacts)));
      tr.appendChild(el('td', 'm', String(l.bons)));
      tr.appendChild(el('td', 'm', String(l.joues)));
      tb.appendChild(tr);
    });
    var moi = lignes.filter(function (l) { return l.moi; })[0];
    $('pr-points').textContent = moi ? String(moi.points) : '0';
    $('pr-rang').textContent = moi && Number(moi.joues) ? moi.rang + (Number(moi.rang) === 1 ? 'er' : 'e') + ' / ' + lignes.length : '–';
  }

  async function charger() {
    var res = await Promise.all([
      sb.from('pronos_matchs').select('*').eq('team_id', EQUIPE).order('coup_envoi'),
      sb.rpc('pronos_classement')
    ]);
    etat.matchs = ok(res[0]);
    etat.mes = {};
    var stats = {};
    if (etat.joueur) {
      // Mes pronos, et ceux de tous sur les matchs commencés (la base cache les autres)
      var tous = ok(await sb.from('pronostics').select('user_id,match_id,buts_dom,buts_ext'));
      var parMatch = {};
      etat.matchs.forEach(function (m) { parMatch[m.id] = m; });
      tous.forEach(function (p) {
        if (p.user_id === etat.session.user.id) etat.mes[p.match_id] = p;
        var m = parMatch[p.match_id];
        if (!m || ouvert(m)) return;
        var s = stats[m.id] || (stats[m.id] = { n: 0, exacts: 0 });
        s.n++;
        if (points(p, m) === 3) s.exacts++;
      });
    }
    rendreMatchs(stats);
    remplirFormes();
    // Forme des équipes : lue une fois par visite, sans bloquer le jeu si Score'n'co ne répond pas
    if (!formesChargees) {
      formesChargees = chargerFormes(etat.matchs.filter(ouvert).slice(0, 8))
        .then(remplirFormes)
        .catch(function (e) { console.warn('Forme des équipes indisponible :', e); });
    }
    rendreClassement(ok(res[1]) || []);
  }

  async function rendre() {
    etat.session = ok(await sb.auth.getSession()).session;
    etat.joueur = null;
    if (etat.session) etat.joueur = ok(await sb.from('pronos_joueurs').select('pseudo').eq('user_id', etat.session.user.id).maybeSingle());
    show('pr-auth', !etat.session);
    show('pr-pseudo', !!etat.session && !etat.joueur);
    show('pr-moi', !!etat.joueur);
    if (!etat.joueur) show('f-pr-renommer', false);
    if (etat.joueur) $('pr-pseudo-nom').textContent = etat.joueur.pseudo;
    await charger();
  }

  // --- Onglets (#resultats ou #classement dans l'adresse ouvre l'onglet : lien partageable) ---
  var VUES = ['jouer', 'resultats', 'classement'];
  function onglet(vue) {
    document.querySelectorAll('.pr-tabs button').forEach(function (x) { x.classList.toggle('on', x.dataset.vue === vue); });
    VUES.forEach(function (v) { show('v-' + v, v === vue); });
  }
  document.querySelectorAll('.pr-tabs button').forEach(function (b) {
    b.onclick = function () { onglet(b.dataset.vue); history.replaceState(null, '', '#' + b.dataset.vue); };
  });
  if (VUES.indexOf(location.hash.slice(1)) !== -1) onglet(location.hash.slice(1));
  document.querySelectorAll('#pr-auth .tabs button').forEach(function (b) {
    b.onclick = function () {
      etat.mode = b.dataset.mode;
      document.querySelectorAll('#pr-auth .tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      $('b-pr-auth').textContent = etat.mode === 'login' ? 'Se connecter' : 'Créer mon compte';
      $('f-pr-auth').password.autocomplete = etat.mode === 'login' ? 'current-password' : 'new-password';
    };
  });

  // --- Formulaires ---
  $('f-pr-auth').onsubmit = function (ev) {
    ev.preventDefault();
    var f = ev.target;
    void action(f, async function () {
      var id = { email: f.email.value.trim(), password: f.password.value };
      if (etat.mode === 'login') {
        ok(await sb.auth.signInWithPassword(id));
      } else {
        var r = ok(await sb.auth.signUp(Object.assign(id, { options: { emailRedirectTo: location.origin + location.pathname } })));
        if (!r.session) { msg('Compte créé ! Cliquez sur le lien reçu par e-mail pour l\'activer, puis revenez ici.', 'ok'); return; }
      }
      await rendre();
    });
  };
  $('f-pr-pseudo').onsubmit = function (ev) {
    ev.preventDefault();
    var f = ev.target;
    void action(f, async function () {
      ok(await sb.from('pronos_joueurs').insert({ user_id: etat.session.user.id, pseudo: f.pseudo.value.trim() }));
      await rendre();
      msg('Bienvenue ! Pronostiquez les prochains matchs ci-dessous.', 'ok');
    });
  };
  // Changer de pseudo : la base vérifie qu'il est libre et valide
  $('b-pr-renommer').onclick = function () {
    var f = $('f-pr-renommer');
    f.pseudo.value = etat.joueur ? etat.joueur.pseudo : '';
    show('f-pr-renommer', true);
    f.pseudo.focus(); f.pseudo.select();
  };
  $('b-pr-renommer-annuler').onclick = function () { show('f-pr-renommer', false); };
  $('f-pr-renommer').onsubmit = function (ev) {
    ev.preventDefault();
    var f = ev.target, nouveau = f.pseudo.value.trim();
    void action(f, async function () {
      if (nouveau === etat.joueur.pseudo) { show('f-pr-renommer', false); return; }
      ok(await sb.from('pronos_joueurs').update({ pseudo: nouveau }).eq('user_id', etat.session.user.id));
      show('f-pr-renommer', false);
      await rendre();
      msg('Pseudo modifié : vous apparaissez maintenant comme « ' + nouveau + ' » dans le classement.', 'ok');
    });
  };
  $('b-pr-logout').onclick = function () {
    void sb.auth.signOut().then(rendre);
  };

  // Chaque minute : comptes à rebours ; un match qui ferme fait recharger la liste.
  function recharger() { void charger().catch(function () { /* hors ligne : on garde l'affichage */ }); }
  setInterval(function () {
    if (document.hidden) return;
    var ferme = etat.minuteurs.some(function (x) { return !ouvert(x.m); });
    if (ferme) { recharger(); return; }
    etat.minuteurs.forEach(function (x) { x.el.textContent = 'Fermeture dans ' + delai(x.m.coup_envoi); });
  }, 60000);
  // Retour sur l'appli après un moment : scores et classement à jour
  var cache = Date.now();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - cache > 120000) { cache = Date.now(); recharger(); }
  });

  void rendre().catch(function (e) { msg(traduire(e), 'err'); });

  // --- Appli installable (PWA) ---
  if ('serviceWorker' in navigator) void navigator.serviceWorker.register('sw.js').catch(function () { /* facultatif */ });
  // Dans l'appli installée, le lien d'installation n'a plus de sens
  var installee = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (installee) show('pr-install', false);
  var invite = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); invite = e; show('b-install', true);
  });
  $('b-install').onclick = function () {
    if (!invite) return;
    invite.prompt();
    void invite.userChoice.then(function () { invite = null; show('b-install', false); });
  };
})();
