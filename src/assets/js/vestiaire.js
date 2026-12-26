// Vestiaire (page vestiaire.html) : planning, disponibilités, composition des équipes, fil d'actualité et effectif
// d'un groupe de joueurs (les Séniors). Les joueurs sont dans le groupe ; les équipes A, B, C ne servent qu'aux compositions.
// Les droits (coachs, joueurs validés, réponses fermées au début de l'événement) sont appliqués
// par la base Supabase (supabase/vestiaire.sql) ; ce script n'affiche que ce qu'elle autorise.
(function () {
  'use strict';
  var TZ = 'Europe/Paris';
  function meta(n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content : ''; }
  var sb = window.supabase.createClient(meta('sb-url'), meta('sb-key'));
  var $ = function (id) { return document.getElementById(id); };
  var root = $('vest-app');
  var MEMBRES = JSON.parse(root.dataset.membres || '{}');
  var TYPES = { seance: 'Séance', match: 'Match', activite: 'Activité' };
  var REPONSES = [['present', 'Présent'], ['absent', 'Absent']];
  var etat = {
    session: null, membre: null, groupes: [], equipes: [], coachs: [], mesDemandes: {}, courante: null, vue: 'planning',
    mode: 'login', edition: null, evenements: [], reponses: [], joueurs: [], tous: [], messages: [], commentaires: [], convocations: [], compoOuverte: null, detail: null,
    conversation: null, photos: {}, cheminsPhotos: {}, comptesCoachs: []
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function show(id, on) { $(id).hidden = !on; }
  function ok(r) { if (r.error) throw r.error; return r.data; }
  function fmt(d, opts) { return new Intl.DateTimeFormat('fr-FR', Object.assign({ timeZone: TZ }, opts)).format(new Date(d)); }
  function quand(d) { return fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + fmt(d, { hour: '2-digit', minute: '2-digit' }); }
  // Heure de la dernière réponse, en court : « 14:05 », « hier 14:05 », « lun. 14:05 » ou « 12/12 »
  function quandRep(d) {
    var jour = function (x) { return fmt(x, { year: 'numeric', month: '2-digit', day: '2-digit' }); };
    var heure = fmt(d, { hour: '2-digit', minute: '2-digit' });
    var maintenant = new Date(), hier = new Date(maintenant.getTime() - 864e5);
    if (jour(d) === jour(maintenant)) return heure;
    if (jour(d) === jour(hier)) return 'hier ' + heure;
    if (maintenant - new Date(d) < 6 * 864e5) return fmt(d, { weekday: 'short' }) + ' ' + heure;
    return fmt(d, { day: '2-digit', month: '2-digit' });
  }
  function nomMembre(slug) { return (MEMBRES[slug] && MEMBRES[slug].nom) || 'Coach'; }
  function msg(text, type) {
    var m = $('vs-msg');
    m.textContent = text || ''; m.className = 'msg ' + (type || ''); m.hidden = !text;
  }
  // Messages d'erreur : selon le texte renvoyé par Supabase Auth, ou le code Postgres / PostgREST
  var ERREURS_AUTH = [
    [/Invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
    [/Email not confirmed/i, 'Confirmez d\'abord votre e-mail grâce au lien reçu.'],
    [/already registered/i, 'Un compte existe déjà avec cet e-mail : connectez-vous.'],
    [/Password should be/i, 'Le mot de passe doit contenir au moins 8 caractères.']
  ];
  var ERREURS_CODE = {
    '23505': 'Vous avez déjà fait une demande.',
    '23514': 'Texte invalide (vérifiez la longueur, sans < > & ").',
    '42501': 'Action non autorisée (ou trop tard : l\'événement a commencé).',
    '42P01': 'Le vestiaire ouvre très bientôt : revenez dans quelques jours !'
  };
  ERREURS_CODE.PGRST205 = ERREURS_CODE.PGRST202 = ERREURS_CODE['42P01'];
  function traduire(e) {
    var texte = (e && e.message) || String(e);
    var auth = ERREURS_AUTH.find(function (x) { return x[0].test(texte); });
    if (auth) return auth[1];
    return ERREURS_CODE[e && e.code] || 'Erreur : ' + texte;
  }
  async function action(boutons, fn) {
    boutons = [].concat(boutons);
    boutons.forEach(function (b) { b.disabled = true; });
    try { msg(''); await fn(); } catch (e) { msg(traduire(e), 'err'); }
    boutons.forEach(function (b) { b.disabled = false; });
  }
  function bouton(texte, cls, fn) {
    var b = el('button', cls, texte);
    b.type = 'button';
    b.onclick = function () { void action(b, fn); };
    return b;
  }
  function estCoach(g) { return etat.coachs.some(function (c) { return c.groupe === g && c.membre === etat.membre; }); }
  function monStatut(e) { return etat.mesDemandes[e] || null; }
  function membreDe(e) { return estCoach(e) || monStatut(e) === 'valide'; }

  // --- Chargement ---
  async function rendre() {
    etat.session = ok(await sb.auth.getSession()).session;
    show('vs-auth', !etat.session);
    show('vs-app', !!etat.session);
    if (!etat.session) return;
    var uid = etat.session.user.id;
    var res = await Promise.all([
      sb.from('vest_groupes').select('slug,nom').order('slug'),
      sb.from('vest_coachs').select('groupe,membre'),
      sb.from('comptes').select('membre,statut').eq('user_id', uid).maybeSingle(),
      sb.from('vest_joueurs').select('groupe,statut,nom').eq('user_id', uid),
      sb.from('vest_equipes').select('slug,groupe,nom,ordre').order('ordre')
    ]);
    etat.groupes = ok(res[0]) || [];
    etat.coachs = ok(res[1]) || [];
    var compte = ok(res[2]);
    etat.membre = compte && compte.statut === 'valide' ? compte.membre : null;
    etat.mesDemandes = {};
    etat.monNom = '';
    (ok(res[3]) || []).forEach(function (j) { etat.mesDemandes[j.groupe] = j.statut; etat.monNom = j.nom; });
    etat.toutesEquipes = ok(res[4]) || [];
    $('vs-qui').textContent = 'Connecté : ' + (etat.membre ? nomMembre(etat.membre) : etat.monNom || etat.session.user.email);
    var voulue = location.hash.slice(1);
    var slugs = etat.groupes.map(function (g) { return g.slug; });
    if (slugs.indexOf(voulue) === -1) voulue = etat.courante;
    if (slugs.indexOf(voulue) === -1) voulue = slugs.filter(membreDe)[0] || slugs[0];
    etat.courante = voulue;
    // Équipes du groupe courant (pour les compositions)
    etat.equipes = etat.toutesEquipes.filter(function (q) { return q.groupe === voulue; });
    rendreGroupes();
    await rendreEquipe();
  }

  // Un seul groupe pour l'instant (Séniors) : les onglets n'apparaissent qu'à partir de deux
  function rendreGroupes() {
    var nav = $('vs-groupes');
    nav.replaceChildren();
    nav.hidden = etat.groupes.length < 2;
    etat.groupes.forEach(function (e) {
      var a = el('a', e.slug === etat.courante ? 'on' : '');
      a.href = '#' + e.slug;
      a.appendChild(el('b', '', e.nom));
      var s = monStatut(e.slug);
      a.appendChild(el('span', '', estCoach(e.slug) ? 'Coach' : s === 'valide' ? 'Mon groupe' : s === 'en_attente' ? 'Demande envoyée' : 'Rejoindre'));
      nav.appendChild(a);
    });
  }

  async function rendreEquipe() {
    var e = etat.courante;
    if (!e) return;
    var coach = estCoach(e), statut = monStatut(e), dedans = coach || statut === 'valide';
    var groupe = etat.groupes.find(function (g) { return g.slug === e; });
    $('vs-nom-groupe').textContent = groupe ? groupe.nom : '';
    show('vs-rejoindre', !dedans && !statut);
    show('vs-attente', !dedans && statut === 'en_attente');
    show('vs-equipe', dedans);
    if (!dedans) return;
    show('b-vs-nouveau', coach);
    show('f-vs-message', coach);
    show('b-vs-quitter', !coach && statut === 'valide');
    show('b-vs-tab-presences', coach);
    if (!coach && etat.vue === 'presences') choisirVue('planning');
    if (!coach) fermerFormulaire();
    void majAppli();
    await charger();
  }

  async function charger() {
    var e = etat.courante;
    var maintenant = new Date();
    var depuis = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
    var qEv = sb.from('vest_evenements').select('*').eq('groupe', e);
    // Seuls les événements du jour et à venir : la veille et avant, ils disparaissent du planning
    qEv = qEv.gte('debut', depuis.toISOString()).order('debut').limit(60);
    var res = await Promise.all([
      qEv,
      sb.from('vest_joueurs').select('groupe,user_id,nom,statut,created_at').eq('groupe', e).order('nom'),
      sb.from('vest_messages').select('*').eq('groupe', e).order('created_at', { ascending: false }).limit(50),
      sb.rpc('vest_staff', { g: e }),
      sb.from('vest_photos').select('user_id,path').eq('groupe', e)
    ]);
    etat.evenements = ok(res[0]) || [];
    etat.joueurs = ok(res[1]) || [];
    etat.messages = ok(res[2]) || [];
    // Les coachs répondent aussi : ils figurent avec les joueurs dans les présences et les compositions
    etat.staff = (ok(res[3]) || []).filter(function (c) {
      return !etat.joueurs.some(function (j) { return j.user_id === c.user_id; });
    }).map(function (c) { return { user_id: c.user_id, nom: nomMembre(c.membre), statut: 'valide', coach: true }; });
    etat.tous = etat.joueurs.concat(etat.staff);
    etat.comptesCoachs = ok(res[3]) || [];
    await chargerPhotos(ok(res[4]) || []);
    var ids = etat.evenements.map(function (x) { return x.id; });
    var suite = ids.length ? await Promise.all([
      sb.from('vest_reponses').select('*').in('evenement_id', ids),
      sb.from('vest_convocations').select('*').in('evenement_id', ids)
    ]) : null;
    etat.reponses = suite ? ok(suite[0]) || [] : [];
    etat.convocations = suite ? ok(suite[1]) || [] : [];
    await chargerCommentaires();
    rendrePlanning();
    rendreFil();
    rendreEffectif();
  }

  // --- Photos (bucket privé : liens signés, valables une heure, réutilisés tant qu'ils sont frais) ---
  var liensSignes = {};
  async function chargerPhotos(lignes) {
    etat.cheminsPhotos = {};
    lignes.forEach(function (p) { etat.cheminsPhotos[p.user_id] = p.path; });
    var aSigner = lignes.map(function (p) { return p.path; }).filter(function (c) {
      return !liensSignes[c] || liensSignes[c].expire < Date.now();
    });
    if (aSigner.length) {
      var r = await sb.storage.from('vestiaire').createSignedUrls(aSigner, 3600);
      (r.data || []).forEach(function (x) {
        if (x.signedUrl) liensSignes[x.path] = { url: x.signedUrl, expire: Date.now() + 50 * 60000 };
      });
    }
    etat.photos = {};
    lignes.forEach(function (p) { if (liensSignes[p.path]) etat.photos[p.user_id] = liensSignes[p.path].url; });
  }
  // Pastille ronde : la photo si elle existe, sinon les initiales
  function avatar(uid, nom, cls) {
    var a = el('span', 'vs-av' + (cls ? ' ' + cls : ''));
    var url = uid && etat.photos[uid];
    if (url) {
      var img = el('img');
      img.src = url; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      a.classList.add('photo');
      a.appendChild(img);
    } else {
      a.textContent = (nom || '?').split(/\s+/).map(function (p) { return p.charAt(0); }).join('').slice(0, 2).toUpperCase();
    }
    return a;
  }
  // Recadrage carré au centre, 320 px, JPEG léger (orientation de l'appareil photo respectée)
  async function photoCarree(fichier) {
    var image;
    try { image = await createImageBitmap(fichier, { imageOrientation: 'from-image' }); }
    catch (e) { throw new Error('ce fichier n\'est pas une image lisible.'); }
    var cote = Math.min(image.width, image.height), toile = document.createElement('canvas');
    toile.width = toile.height = 320;
    toile.getContext('2d').drawImage(image, (image.width - cote) / 2, (image.height - cote) / 2, cote, cote, 0, 0, 320, 320);
    if (image.close) image.close();
    return new Promise(function (resolve, reject) {
      toile.toBlob(function (b) { if (b) resolve(b); else reject(new Error('conversion de la photo impossible.')); }, 'image/jpeg', 0.82);
    });
  }
  var photoPour = null;
  function choisirPhoto(uid) { photoPour = uid; $('vs-photo-fichier').value = ''; $('vs-photo-fichier').click(); }
  $('vs-photo-fichier').onchange = function () {
    var fichier = this.files && this.files[0], uid = photoPour, g = etat.courante;
    if (!fichier || !uid) return;
    void action([], async function () {
      msg('Envoi de la photo…');
      var blob = await photoCarree(fichier);
      var chemin = g + '/' + uid + '/' + Date.now() + '.jpg';
      var depot = sb.storage.from('vestiaire');
      ok(await depot.upload(chemin, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
      var ancien = etat.cheminsPhotos[uid];
      var r = ancien
        ? await sb.from('vest_photos').update({ path: chemin }).eq('groupe', g).eq('user_id', uid)
        : await sb.from('vest_photos').insert({ groupe: g, user_id: uid, path: chemin });
      if (r.error) { await depot.remove([chemin]); throw r.error; }
      if (ancien) await depot.remove([ancien]);
      await charger();
      msg('Photo enregistrée.', 'ok');
    });
  };
  async function retirerPhoto(uid) {
    var chemin = etat.cheminsPhotos[uid];
    if (!chemin) return;
    ok(await sb.from('vest_photos').delete().eq('groupe', etat.courante).eq('user_id', uid));
    await sb.storage.from('vestiaire').remove([chemin]);
    await charger();
  }

  // --- Planning ---
  function nomJoueur(uid) {
    var j = etat.tous.find(function (x) { return x.user_id === uid; });
    return j ? j.nom : 'Joueur';
  }
  // Personnes concernées par un événement : les joueurs validés et les coachs du groupe
  function concernes() {
    return etat.tous.filter(function (j) { return j.statut === 'valide'; });
  }
  function nomEquipe(slug) {
    var e = etat.equipes.find(function (x) { return x.slug === slug; });
    return e ? e.nom : slug;
  }
  // Libellés des réponses : « Disponible / Indisponible » pour un match, « Présent / Absent » sinon
  function libelle(ev, code) {
    if (ev.type === 'match') return code === 'present' ? 'Disponible' : 'Indisponible';
    return REPONSES.find(function (r) { return r[0] === code; })[1];
  }
  // Adversaire d'une équipe pour ce match (saisi par le coach), ou ''
  function adversaire(ev, slug) { return ((ev.adversaires || {})[slug] || '').trim(); }
  // Heure de rendez-vous d'une équipe (« 13:45 » → « 13h45 »), ou ''
  function rdv(ev, slug) { var h = (ev.rendez_vous || {})[slug]; return h ? h.replace(':', 'h') : ''; }
  // Heure du match et terrain (domicile / extérieur) de chaque équipe
  function coupEnvoi(ev, slug) { var h = (ev.coups_envoi || {})[slug]; return h ? h.replace(':', 'h') : ''; }
  var TERRAINS = { domicile: 'Domicile', exterieur: 'Extérieur' };
  var COMPETITIONS = [['championnat', 'Championnat'], ['amical', 'Amical'], ['coupe_vendee', 'Coupe de Vendée'],
    ['challenge_vendee', 'Challenge de Vendée'], ['coupe_pdl', 'Coupe Pays de la Loire'], ['coupe_france', 'Coupe de France'],
    ['challenge_reserves', 'Challenge des réserves']];
  function competition(ev, slug) {
    var c = COMPETITIONS.find(function (x) { return x[0] === (ev.competitions || {})[slug]; });
    return c ? c[1] : '';
  }
  // Équipes qui jouent ce match (liste vide = toutes : anciens matchs)
  function equipesDuMatch(ev) {
    var j = ev.equipes_jouent || [];
    return etat.equipes.filter(function (q) { return !j.length || j.indexOf(q.slug) !== -1; });
  }
  function terrain(ev, slug) { return TERRAINS[(ev.terrains || {})[slug]] || ''; }
  // Nom du stade où joue l'équipe, ou ''
  function stade(ev, slug) { return ((ev.stades || {})[slug] || '').trim(); }
  // « Tiffauges · 15h00 · Domicile · RDV 13h45 »
  function affiche(ev, slug, avecContre) {
    var contre = adversaire(ev, slug);
    return [competition(ev, slug), contre && avecContre ? 'contre ' + contre : contre, coupEnvoi(ev, slug), terrain(ev, slug), stade(ev, slug), rdv(ev, slug) ? 'RDV ' + rdv(ev, slug) : '']
      .filter(Boolean).join(' · ');
  }
  function tuJoues(ev, slug) {
    var contre = adversaire(ev, slug);
    return ['Tu joues en ' + nomEquipe(slug) + (contre ? ' contre ' + contre : ''), coupEnvoi(ev, slug), terrain(ev, slug), stade(ev, slug),
      rdv(ev, slug) ? 'RDV ' + rdv(ev, slug) : ''].filter(Boolean).join(' · ');
  }
  function court(slug) { return nomEquipe(slug).replace(/^Séniors\s+/i, ''); }

  // Composition des équipes : affichage pour tous (une fois publiée), outil de placement pour les coachs
  function blocCompo(ev, valides, reps, coach) {
    var moi = etat.session.user.id;
    var conv = etat.convocations.filter(function (x) { return x.evenement_id === ev.id; });
    var box = el('div', 'vs-compo');
    var equipesPossibles = equipesDuMatch(ev).map(function (x) { return x.slug; });
    if (conv.length && (ev.compo_publiee || coach)) {
      var mienne = conv.find(function (x) { return x.user_id === moi; });
      if (mienne) box.appendChild(el('p', 'vs-convoc', tuJoues(ev, mienne.equipe)));
      else if (ev.compo_publiee && !coach && valides.some(function (j) { return j.user_id === moi; })) box.appendChild(el('p', 'vs-convoc non', 'Pas retenu cette fois'));
      var grille = el('div', 'vs-compo-grille');
      equipesPossibles.forEach(function (eq) {
        var liste = conv.filter(function (x) { return x.equipe === eq; });
        if (!liste.length) return;
        var col = el('div', 'vs-compo-col');
        col.appendChild(el('h4', '', nomEquipe(eq) + ' (' + liste.length + ')'));
        if (affiche(ev, eq)) col.appendChild(el('p', 'vs-contre', affiche(ev, eq, true)));
        var ul = el('ul');
        liste.map(function (x) { return nomJoueur(x.user_id); }).sort(function (a, b) { return a.localeCompare(b, 'fr'); }).forEach(function (n) { ul.appendChild(el('li', '', n)); });
        col.appendChild(ul);
        grille.appendChild(col);
      });
      box.appendChild(grille);
    }
    if (coach && ev.compo_publiee && conv.length) {
      box.appendChild(el('p', 'muted small', 'Équipes publiées : les joueurs ont été prévenus. La composition est définitive.'));
    }
    // Composition : brouillon tant qu'elle n'est pas publiée, puis définitive (publiée une seule fois)
    if (coach && !ev.compo_publiee && etat.compoOuverte === ev.id) {
      box.appendChild(el('p', 'muted small', 'Brouillon : les joueurs ne voient pas encore les équipes.'));
      var ordre = { present: 0, sans: 1, absent: 2 };
      var lignes = valides.map(function (j) {
        var r = reps.find(function (x) { return x.user_id === j.user_id; });
        return { j: j, rep: r ? r.reponse : 'sans' };
      }).sort(function (a, b) { return ordre[a.rep] - ordre[b.rep] || a.j.nom.localeCompare(b.j.nom); });
      var ul = el('ul', 'vs-placer');
      lignes.forEach(function (l) {
        var actuelle = conv.find(function (x) { return x.user_id === l.j.user_id; });
        var li = el('li', 'rep-' + l.rep);
        li.appendChild(avatar(l.j.user_id, l.j.nom, 'xs'));
        li.appendChild(el('span', 'vs-nom', l.j.nom));
        li.appendChild(el('span', 'vs-etat', l.rep === 'sans' ? 'sans réponse' : libelle(ev, l.rep).toLowerCase()));
        var choix = el('span', 'vs-placer-choix');
        equipesPossibles.concat(['']).forEach(function (eq) {
          var on = eq ? actuelle && actuelle.equipe === eq : !actuelle;
          choix.appendChild(bouton(eq ? court(eq) : '–', 'vs-pl' + (on ? ' on' : ''), async function () {
            var cible = sb.from('vest_convocations');
            if (!eq) { if (actuelle) ok(await cible.delete().eq('evenement_id', ev.id).eq('user_id', l.j.user_id)); }
            else if (actuelle) ok(await cible.update({ equipe: eq }).eq('evenement_id', ev.id).eq('user_id', l.j.user_id));
            else ok(await cible.insert({ evenement_id: ev.id, user_id: l.j.user_id, equipe: eq }));
            await charger();
          }));
        });
        li.appendChild(choix);
        ul.appendChild(li);
      });
      box.appendChild(ul);
      box.appendChild(bouton('Publier les équipes', 'mini', async function () {
        if (!window.confirm('Publier les équipes ? Chaque joueur sera prévenu (retenu ou non) et la composition ne pourra plus être modifiée.')) return;
        ok(await sb.from('vest_evenements').update({ compo_publiee: true }).eq('id', ev.id));
        etat.compoOuverte = null;
        await charger();
        msg('Équipes publiées : chaque joueur est prévenu, retenu ou non.', 'ok');
      }));
    }
    return box.childNodes.length ? box : null;
  }

  // Carte d'un événement : résumée dans le planning (toucher = ouvrir le détail), complète dans le détail
  function carteEvenement(ev, plein) {
    var coach = estCoach(etat.courante);
    var moi = etat.session.user.id;
    var ouvert = new Date(ev.debut) > new Date();
    var c = el('article', 'card vs-ev vs-' + ev.type + (ouvert ? '' : ' passe') + (plein ? ' plein' : ''));
    c.dataset.ev = ev.id;
    var top = el('div', 'vs-ev-top');
    top.appendChild(el('span', 'vs-type', TYPES[ev.type] || ev.type));
    top.appendChild(el('b', '', quand(ev.debut)));
    c.appendChild(top);
    c.appendChild(el('h3', 'vs-ev-titre', ev.titre));
    if (ev.lieu) c.appendChild(el('p', 'vs-lieu', '📍 ' + ev.lieu));
    if (ev.type === 'match') {
      var affiches = equipesDuMatch(ev);
      if (affiches.length) {
        var ula = el('ul', 'vs-affiches');
        affiches.forEach(function (q) {
          var li = el('li');
          li.appendChild(el('b', '', court(q.slug)));
          li.appendChild(el('span', '', affiche(ev, q.slug) || 'Joue ce week-end'));
          ula.appendChild(li);
        });
        c.appendChild(ula);
      }
    }
    if (ev.details) c.appendChild(el('p', 'vs-details', ev.details));

    var reps = etat.reponses.filter(function (r) { return r.evenement_id === ev.id; });
    var valides = concernes();
    var compte = el('div', 'vs-compte');
    REPONSES.forEach(function (r) {
      var n = reps.filter(function (x) { return x.reponse === r[0]; }).length;
      compte.appendChild(el('span', 'vs-n ' + r[0], n + ' ' + libelle(ev, r[0]).toLowerCase() + (n > 1 ? 's' : '')));
    });
    var sans = valides.filter(function (j) { return !reps.some(function (x) { return x.user_id === j.user_id; }); });
    compte.appendChild(el('span', 'vs-n sans', sans.length + ' sans réponse'));
    c.appendChild(compte);

    // Ma réponse (joueurs validés et coachs, avant le début)
    var joueur = coach || valides.some(function (j) { return j.user_id === moi; });
    var mienne = reps.find(function (x) { return x.user_id === moi; });
    if (joueur && ouvert) {
      var choix = el('div', 'vs-choix');
      REPONSES.forEach(function (r) {
        var b = bouton(libelle(ev, r[0]), 'vs-rep ' + r[0] + (mienne && mienne.reponse === r[0] ? ' on' : ''), async function () {
          // Pas d'upsert : la base n'autorise la modification que de la réponse et du commentaire
          // Changer de réponse efface le commentaire (il concernait l'ancienne réponse)
          if (mienne && mienne.reponse === r[0]) return;
          if (mienne) ok(await sb.from('vest_reponses').update({ reponse: r[0], commentaire: '' }).eq('evenement_id', ev.id).eq('user_id', moi));
          else ok(await sb.from('vest_reponses').insert({ evenement_id: ev.id, user_id: moi, reponse: r[0] }));
          await charger();
        });
        choix.appendChild(b);
      });
      c.appendChild(choix);
      if (mienne && plein) {
        var f = el('form', 'vs-com');
        var i = el('input');
        i.name = 'commentaire'; i.maxLength = 140; i.placeholder = 'Un commentaire ? (retard, blessure…)'; i.value = mienne.commentaire || '';
        var ok2 = el('button', 'mini ghost', 'OK'); ok2.type = 'submit';
        f.appendChild(i); f.appendChild(ok2);
        f.onsubmit = function (x) {
          x.preventDefault();
          void action(ok2, async function () {
            ok(await sb.from('vest_reponses').update({ commentaire: i.value.trim() }).eq('evenement_id', ev.id).eq('user_id', moi));
            await charger();
            msg('Commentaire enregistré.', 'ok');
          });
        };
        c.appendChild(f);
      }
    } else if (joueur && mienne) {
      c.appendChild(el('p', 'muted small', 'Ma réponse : ' + libelle(ev, mienne.reponse)));
    }

    // Détail des réponses
    if (plein && (reps.length || sans.length)) {
      var d = el('div', 'vs-qui');
      REPONSES.forEach(function (r) {
        var liste = reps.filter(function (x) { return x.reponse === r[0]; });
        if (!liste.length) return;
        d.appendChild(el('h4', r[0], libelle(ev, r[0]) + 's (' + liste.length + ')'));
        var ul = el('ul', 'vs-l ' + r[0]);
        liste.forEach(function (x) {
          var li = el('li');
          var t = el('time', 'vs-maj', quandRep(x.maj));
          t.dateTime = x.maj;
          t.title = 'Réponse du ' + quand(x.maj);
          li.appendChild(t);
          li.appendChild(avatar(x.user_id, nomJoueur(x.user_id), 'xs'));
          li.appendChild(el('span', '', nomJoueur(x.user_id) + (x.commentaire ? ' — ' + x.commentaire : '')));
          ul.appendChild(li);
        });
        d.appendChild(ul);
      });
      if (sans.length) {
        d.appendChild(el('h4', 'sans', 'Sans réponse (' + sans.length + ')'));
        var ul2 = el('ul', 'vs-l sans');
        sans.forEach(function (j) {
          var li = el('li');
          li.appendChild(avatar(j.user_id, j.nom, 'xs'));
          li.appendChild(el('span', '', j.nom));
          ul2.appendChild(li);
        });
        d.appendChild(ul2);
      }
      c.appendChild(d);
    }

    if (plein) {
      var compo = blocCompo(ev, valides, reps, coach);
      if (compo) c.appendChild(compo);
    } else {
      // Dans le planning : seulement « Tu joues en … » une fois les équipes publiées
      var convoc = ev.compo_publiee && etat.convocations.find(function (x) { return x.evenement_id === ev.id && x.user_id === moi; });
      if (convoc) c.appendChild(el('p', 'vs-convoc', tuJoues(ev, convoc.equipe)));
      c.classList.add('cliquable');
      c.tabIndex = 0;
      c.onclick = function (x) {
        if (x.target.closest('button, a, input, select, textarea, label, form')) return;
        ouvrirDetail(ev.id);
      };
      c.onkeydown = function (x) { if (x.key === 'Enter' && x.target === c) ouvrirDetail(ev.id); };
    }

    if (coach && plein) {
      var outils = el('div', 'vs-ev-outils');
      if (ev.type === 'match' && !ev.compo_publiee) {
        var fe = el('button', 'lnk', etat.compoOuverte === ev.id ? 'Fermer la composition' : 'Faire les équipes'); fe.type = 'button';
        fe.onclick = function () { etat.compoOuverte = etat.compoOuverte === ev.id ? null : ev.id; rendrePlanning(); };
        outils.appendChild(fe);
      }
      var m = el('button', 'lnk', 'Modifier'); m.type = 'button';
      m.onclick = function () { quitterDetail(); ouvrirFormulaire(ev); };
      outils.appendChild(m);
      outils.appendChild(bouton('Supprimer', 'lnk', async function () {
        if (!window.confirm('Supprimer « ' + ev.titre + ' » du ' + quand(ev.debut) + ' ? Les réponses seront effacées.')) return;
        ok(await sb.from('vest_evenements').delete().eq('id', ev.id));
        await charger();
      }));
      c.appendChild(outils);
    }
    return c;
  }
  function rendrePlanning() {
    var box = $('vs-planning');
    box.replaceChildren();
    if (!etat.evenements.length) {
      box.appendChild(el('p', 'empty', estCoach(etat.courante)
        ? 'Aucun événement prévu. Ajoutez la prochaine séance avec « + Nouvel événement ».'
        : 'Aucun événement prévu pour l\'instant.'));
    }
    etat.evenements.forEach(function (ev) { box.appendChild(carteEvenement(ev, false)); });
    rendreDetail();
  }

  // --- Détail d'un événement : plein écran (une « page » sur téléphone), fermé par Retour ---
  // Une entrée d'historique est ajoutée : le bouton retour du téléphone ramène au planning.
  var historique = false;
  function ouvrirDetail(id) {
    etat.detail = id;
    if (!historique) { history.pushState({ vsDetail: id }, ''); historique = true; }
    rendreDetail();
    $('vs-detail').scrollTop = 0;
  }
  function rendreDetail() {
    if (etat.detail == null) return;
    var ev = etat.evenements.find(function (x) { return x.id === etat.detail; });
    if (!ev) { quitterDetail(); return; }
    $('vs-detail-titre').textContent = (TYPES[ev.type] || ev.type) + ' · ' + quand(ev.debut);
    $('vs-detail-corps').replaceChildren(carteEvenement(ev, true));
    show('vs-detail', true);
    document.body.classList.add('vs-plein');
  }
  function fermerDetail() {
    etat.detail = null;
    etat.compoOuverte = null;
    show('vs-detail', false);
    document.body.classList.remove('vs-plein');
  }
  function quitterDetail() {
    if (historique) history.back(); else fermerDetail();
  }
  $('b-vs-retour').onclick = quitterDetail;
  window.addEventListener('popstate', function () {
    if (!historique) return;
    historique = false;
    var id = etat.detail;
    fermerDetail();
    rendrePlanning();
    // Retour au planning : on revient sur la carte qu'on vient de quitter
    var carte = id != null && $('vs-planning').querySelector('[data-ev="' + id + '"]');
    if (carte) carte.scrollIntoView({ block: 'center' });
  });
  document.addEventListener('keydown', function (x) { if (x.key === 'Escape' && etat.detail != null) quitterDetail(); });

  // --- Formulaire d'événement (coachs) ---
  function deuxChiffres(n) { return (n < 10 ? '0' : '') + n; }
  function ouvrirFormulaire(ev) {
    var f = $('f-vs-evenement');
    etat.edition = ev || null;
    f.reset();
    $('vs-form-titre').textContent = ev ? 'Modifier l\'événement' : 'Nouvel événement';
    show('vs-repeter', !ev);
    champsAdversaires(ev || {});
    if (ev) {
      var d = new Date(ev.debut);
      f.type.value = ev.type; f.titre.value = ev.titre; f.lieu.value = ev.lieu; f.details.value = ev.details;
      f.date.value = d.getFullYear() + '-' + deuxChiffres(d.getMonth() + 1) + '-' + deuxChiffres(d.getDate());
      f.heure.value = deuxChiffres(d.getHours()) + ':' + deuxChiffres(d.getMinutes());
    }
    typeChoisi();
    show('f-vs-evenement', true);
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    f.titre.focus({ preventScroll: true });
  }
  // Pour chaque équipe du groupe (matchs seulement) : adversaire et heure de rendez-vous
  function champ(libelle, cls, controle) {
    var l = el('label', cls, libelle);
    l.appendChild(controle);
    return l;
  }
  function liste(nom, options, valeur) {
    var t = el('select');
    t.name = nom;
    options.forEach(function (o) { var opt = el('option', '', o[1]); opt.value = o[0]; t.appendChild(opt); });
    t.value = valeur || '';
    return t;
  }
  function champsAdversaires(ev) {
    var box = $('vs-adv-champs');
    box.replaceChildren();
    var jouent = new Set(equipesDuMatch(ev).map(function (q) { return q.slug; }));
    etat.equipes.forEach(function (q) {
      var ligne = el('div', 'vs-adv-ligne');
      // Case « joue ce week-end » : décochée, l'équipe est ignorée (pas de match, pas de composition)
      var joue = el('input');
      joue.type = 'checkbox'; joue.name = 'joue-' + q.slug; joue.checked = jouent.has(q.slug);
      var tete = el('label', 'vs-adv-eq');
      tete.appendChild(joue);
      tete.appendChild(el('b', '', nomEquipe(q.slug) + ' joue ce week-end'));
      ligne.appendChild(tete);
      var corps = el('div', 'vs-adv-corps');
      corps.hidden = !joue.checked;
      joue.onchange = function () { corps.hidden = !joue.checked; };
      corps.appendChild(champ('Compétition', 'vs-adv-nom', liste('competition-' + q.slug, COMPETITIONS, (ev.competitions || {})[q.slug] || 'championnat')));
      var i = el('input');
      i.name = 'adv-' + q.slug; i.maxLength = 80; i.placeholder = 'ex. Tiffauges';
      i.value = (ev.adversaires || {})[q.slug] || '';
      corps.appendChild(champ('Adversaire', 'vs-adv-nom', i));
      var m = el('input');
      m.type = 'time'; m.name = 'match-' + q.slug; m.value = (ev.coups_envoi || {})[q.slug] || '';
      corps.appendChild(champ('Heure du match', '', m));
      var r = el('input');
      r.type = 'time'; r.name = 'rdv-' + q.slug; r.value = (ev.rendez_vous || {})[q.slug] || '';
      corps.appendChild(champ('Rendez-vous', '', r));
      corps.appendChild(champ('Lieu', '', liste('terrain-' + q.slug, [['', '—'], ['domicile', 'Domicile'], ['exterieur', 'Extérieur']], (ev.terrains || {})[q.slug])));
      var s = el('input');
      s.name = 'stade-' + q.slug; s.maxLength = 120; s.placeholder = 'ex. Stade de Tiffauges';
      s.value = (ev.stades || {})[q.slug] || '';
      corps.appendChild(champ('Stade', 'vs-adv-nom', s));
      ligne.appendChild(corps);
      box.appendChild(ligne);
    });
  }
  // Match : le lieu est donné équipe par équipe (stade de chacune), pas pour tout l'événement
  function typeChoisi() {
    var match = $('f-vs-evenement').type.value === 'match';
    show('vs-adversaires', match);
    show('vs-lieu-general', !match);
    show('vs-heure-generale', !match);
    $('f-vs-evenement').heure.required = !match;
  }
  $('f-vs-evenement').type.onchange = typeChoisi;
  function fermerFormulaire() { etat.edition = null; show('f-vs-evenement', false); }
  $('b-vs-nouveau').onclick = function () { ouvrirFormulaire(null); };
  $('b-vs-form-annuler').onclick = fermerFormulaire;
  $('f-vs-evenement').onsubmit = function (x) {
    x.preventDefault();
    var f = x.target;
    void action(f.querySelectorAll('button'), async function () {
      // Match : l'événement commence à l'heure du premier match des équipes qui jouent (15h si aucune)
      var heure = f.heure.value;
      if (f.type.value === 'match') {
        heure = etat.equipes.map(function (q) {
          return f['joue-' + q.slug] && f['joue-' + q.slug].checked && f['match-' + q.slug].value.slice(0, 5);
        }).filter(Boolean).sort(function (a, b) { return a.localeCompare(b); })[0] || '15:00';
      }
      var debut = new Date(f.date.value + 'T' + heure);
      if (Number.isNaN(debut.getTime())) throw new Error('Date ou heure invalide.');
      var champs = { type: f.type.value, titre: f.titre.value.trim(), lieu: f.lieu.value.trim(), details: f.details.value.trim(), adversaires: {}, rendez_vous: {}, coups_envoi: {}, terrains: {}, stades: {}, competitions: {}, equipes_jouent: [] };
      if (champs.type === 'match') {
        champs.lieu = '';
        etat.equipes.forEach(function (q) {
          if (!f['joue-' + q.slug] || !f['joue-' + q.slug].checked) return;
          champs.equipes_jouent.push(q.slug);
          champs.competitions[q.slug] = f['competition-' + q.slug].value;
          var v = f['adv-' + q.slug] && f['adv-' + q.slug].value.trim();
          if (v) champs.adversaires[q.slug] = v;
          var h = f['rdv-' + q.slug] && f['rdv-' + q.slug].value;
          if (h) champs.rendez_vous[q.slug] = h.slice(0, 5);
          var m = f['match-' + q.slug] && f['match-' + q.slug].value;
          if (m) champs.coups_envoi[q.slug] = m.slice(0, 5);
          var t = f['terrain-' + q.slug] && f['terrain-' + q.slug].value;
          if (t) champs.terrains[q.slug] = t;
          var st = f['stade-' + q.slug] && f['stade-' + q.slug].value.trim();
          if (st) champs.stades[q.slug] = st;
        });
        if (!champs.equipes_jouent.length) throw new Error('Cochez au moins une équipe qui joue ce week-end.');
      }
      if (etat.edition) {
        ok(await sb.from('vest_evenements').update(Object.assign({ debut: debut.toISOString() }, champs)).eq('id', etat.edition.id));
      } else {
        var lignes = [];
        for (var k = 0; k < Number(f.repeter.value); k++) {
          var d = new Date(debut); d.setDate(d.getDate() + 7 * k);
          lignes.push(Object.assign({ groupe: etat.courante, debut: d.toISOString() }, champs));
        }
        ok(await sb.from('vest_evenements').insert(lignes));
      }
      var n = etat.edition ? 0 : Number(f.repeter.value);
      fermerFormulaire();
      await charger();
      msg(n > 1 ? n + ' événements ajoutés au planning.' : 'Planning mis à jour.', 'ok');
    });
  };

  // --- Fil d'actualité ---
  // Commentaires des publications affichées (tous les membres du groupe peuvent commenter)
  async function chargerCommentaires() {
    var ids = etat.messages.map(function (m) { return m.id; });
    etat.commentaires = ids.length
      ? ok(await sb.from('vest_commentaires').select('*').in('message_id', ids).order('created_at')) || [] : [];
  }
  function ligneCommentaire(c, coach) {
    var nom = nomJoueur(c.user_id);
    var ligne = el('div', 'vs-com');
    ligne.appendChild(avatar(c.user_id, nom, 'xs'));
    var corps = el('div', 'vs-com-corps');
    var tete = el('div', 'vs-com-top');
    tete.appendChild(el('b', '', nom));
    tete.appendChild(el('span', 'muted small', quandRep(c.created_at)));
    if (coach || c.user_id === etat.session.user.id) {
      tete.appendChild(bouton('Retirer', 'lnk vs-suppr', async function () {
        if (!window.confirm('Retirer ce commentaire ?')) return;
        ok(await sb.from('vest_commentaires').delete().eq('id', c.id));
        await chargerCommentaires();
        rendreFil();
      }));
    }
    corps.appendChild(tete);
    corps.appendChild(el('p', 'vs-com-texte', c.texte));
    ligne.appendChild(corps);
    return ligne;
  }
  // Dans le fil : les 2 premiers commentaires, la conversation complète s'ouvre dans une fenêtre
  var COMS_VISIBLES = 2;
  function blocCommentaires(m, coach, tout) {
    var box = el('div', 'vs-coms');
    var liste = etat.commentaires.filter(function (c) { return c.message_id === m.id; });
    var visibles = tout ? liste : liste.slice(0, COMS_VISIBLES);
    visibles.forEach(function (c) { box.appendChild(ligneCommentaire(c, coach)); });
    if (liste.length > visibles.length) {
      var reste = liste.length - visibles.length;
      var voir = el('button', 'lnk vs-coms-tout', 'Voir toute la conversation (' + reste + ' autre' + (reste > 1 ? 's' : '') + ' commentaire' + (reste > 1 ? 's' : '') + ')');
      voir.type = 'button';
      voir.onclick = function () { ouvrirConversation(m.id); };
      box.appendChild(voir);
    }
    var f = el('form', 'vs-com-form');
    var champ = el('input');
    champ.name = 'texte'; champ.required = true; champ.maxLength = 500; champ.autocomplete = 'off';
    champ.placeholder = 'Écrire un commentaire…'; champ.setAttribute('aria-label', 'Commentaire');
    f.appendChild(champ);
    var envoyer = el('button', 'mini', 'Envoyer');
    envoyer.type = 'submit';
    f.appendChild(envoyer);
    f.onsubmit = function (x) {
      x.preventDefault();
      var texte = champ.value.trim();
      if (!texte) return;
      void action([envoyer], async function () {
        ok(await sb.from('vest_commentaires').insert({ message_id: m.id, texte: texte }));
        await chargerCommentaires();
        rendreFil();
        if (tout) { var corps = $('vs-conv-corps'); corps.scrollTop = corps.scrollHeight; }
      });
    };
    box.appendChild(f);
    return box;
  }

  // Fenêtre « conversation » : la publication et tous ses commentaires.
  // Une entrée d'historique est ajoutée : le bouton retour du téléphone la ferme.
  var histoConv = false;
  function ouvrirConversation(id) {
    etat.conversation = id;
    rendreConversation();
    var d = $('vs-conv');
    if (!d.open) d.showModal();
    if (!histoConv) { history.pushState({ vsConv: id }, ''); histoConv = true; }
    var corps = $('vs-conv-corps'); corps.scrollTop = 0;
  }
  function rendreConversation() {
    if (etat.conversation == null) return;
    var m = etat.messages.find(function (x) { return x.id === etat.conversation; });
    if (!m) { $('vs-conv').close(); return; }
    var corps = $('vs-conv-corps'), haut = corps.scrollTop;
    var pub = el('div', 'vs-conv-pub');
    var h = el('div', 'vs-msg-top');
    h.appendChild(el('b', '', nomMembre(m.auteur_membre)));
    h.appendChild(el('span', 'muted small', fmt(m.created_at, { weekday: 'short', day: 'numeric', month: 'short' }) + ' à ' + fmt(m.created_at, { hour: '2-digit', minute: '2-digit' })));
    pub.appendChild(h);
    pub.appendChild(el('p', 'vs-texte', m.texte));
    corps.replaceChildren(pub, blocCommentaires(m, estCoach(etat.courante), true));
    corps.scrollTop = haut;
  }
  $('b-vs-conv-x').onclick = function () { $('vs-conv').close(); };
  $('vs-conv').addEventListener('click', function (x) { if (x.target === this) this.close(); }); // clic à côté
  $('vs-conv').addEventListener('close', function () {
    etat.conversation = null;
    if (histoConv) { histoConv = false; history.back(); }
  });
  window.addEventListener('popstate', function () {
    if (!histoConv) return;
    histoConv = false;
    $('vs-conv').close();
  });
  function rendreFil() {
    var box = $('vs-fil');
    box.replaceChildren();
    var coach = estCoach(etat.courante);
    if (!etat.messages.length) { box.appendChild(el('p', 'empty', 'Aucun message pour l\'instant.')); return; }
    etat.messages.forEach(function (m) {
      var a = el('article', 'card vs-msg');
      var h = el('div', 'vs-msg-top');
      h.appendChild(el('b', '', nomMembre(m.auteur_membre)));
      h.appendChild(el('span', 'muted small', fmt(m.created_at, { weekday: 'short', day: 'numeric', month: 'short' }) + ' à ' + fmt(m.created_at, { hour: '2-digit', minute: '2-digit' })));
      a.appendChild(h);
      a.appendChild(el('p', 'vs-texte', m.texte));
      a.appendChild(blocCommentaires(m, coach));
      if (coach) {
        a.appendChild(bouton('Supprimer', 'lnk vs-suppr', async function () {
          if (!window.confirm('Supprimer ce message ?')) return;
          ok(await sb.from('vest_messages').delete().eq('id', m.id));
          await charger();
        }));
      }
      box.appendChild(a);
    });
    rendreConversation();
  }
  $('f-vs-message').onsubmit = function (x) {
    x.preventDefault();
    var f = x.target;
    void action(f.querySelectorAll('button'), async function () {
      ok(await sb.from('vest_messages').insert({ groupe: etat.courante, texte: f.texte.value.trim() }));
      f.reset();
      await charger();
      msg('Message publié.', 'ok');
    });
  };

  // --- Effectif ---
  function ligneMembre(nom, extra, uid) {
    var li = el('li');
    li.appendChild(avatar(uid, nom));
    li.appendChild(el('span', 'vs-nom', nom));
    (extra || []).forEach(function (x) { li.appendChild(x); });
    return li;
  }
  // Boutons photo : pour soi, et pour tout le monde du groupe quand on est coach
  function boutonsPhoto(uid, coach) {
    if (!uid || !(coach || uid === etat.session.user.id)) return [];
    var b = [];
    var choisir = el('button', 'lnk', etat.cheminsPhotos[uid] ? 'Changer la photo' : 'Ajouter une photo');
    choisir.type = 'button';
    choisir.onclick = function () { choisirPhoto(uid); };
    b.push(choisir);
    if (etat.cheminsPhotos[uid]) b.push(bouton('Enlever la photo', 'lnk', function () { return retirerPhoto(uid); }));
    return b;
  }
  function rendreEffectif() {
    var e = etat.courante, coach = estCoach(e);
    var attente = etat.joueurs.filter(function (j) { return j.statut === 'en_attente'; });
    var valides = etat.joueurs.filter(function (j) { return j.statut === 'valide'; });
    show('vs-demandes', coach && attente.length > 0);
    $('vs-badge').textContent = attente.length;
    show('vs-badge', coach && attente.length > 0);
    var ld = $('vs-demandes-liste'); ld.replaceChildren();
    attente.forEach(function (j) {
      ld.appendChild(ligneMembre(j.nom, [
        bouton('Valider', 'mini', async function () {
          ok(await sb.from('vest_joueurs').update({ statut: 'valide' }).eq('groupe', e).eq('user_id', j.user_id));
          await charger();
        }),
        bouton('Refuser', 'mini ghost', async function () {
          ok(await sb.from('vest_joueurs').delete().eq('groupe', e).eq('user_id', j.user_id));
          await charger();
        })
      ]));
    });
    var lc = $('vs-coachs'); lc.replaceChildren();
    etat.coachs.filter(function (c) { return c.groupe === e; }).forEach(function (c) {
      var compte = etat.comptesCoachs.find(function (x) { return x.membre === c.membre; });
      var uid = compte && compte.user_id;
      lc.appendChild(ligneMembre(nomMembre(c.membre), boutonsPhoto(uid, coach), uid));
    });
    var lj = $('vs-joueurs'); lj.replaceChildren();
    if (!valides.length) lj.appendChild(el('li', 'muted', coach ? 'Aucun joueur : partagez le lien de cette page aux joueurs, chacun fait sa demande.' : 'Aucun joueur pour l\'instant.'));
    valides.forEach(function (j) {
      lj.appendChild(ligneMembre(j.nom, boutonsPhoto(j.user_id, coach).concat(coach ? [bouton('Retirer du vestiaire', 'lnk', async function () {
        if (!window.confirm('Retirer ' + j.nom + ' du vestiaire ?')) return;
        ok(await sb.from('vest_joueurs').delete().eq('groupe', e).eq('user_id', j.user_id));
        await charger();
      })] : []), j.user_id));
    });
  }

  // --- Présences de la saison (coachs) ---
  // Saison : du 1er août au 31 juillet. Seuls les événements passés comptent (séances et matchs),
  // et pour chaque joueur seulement ceux qui ont eu lieu après son arrivée au vestiaire.
  function debutSaison() {
    var auj = new Intl.DateTimeFormat('fr-CA', { timeZone: TZ }).format(new Date()).split('-');
    var annee = +auj[0] - (+auj[1] < 8 ? 1 : 0);
    return new Date(annee + '-08-01T00:00:00Z').toISOString();
  }
  async function rendrePresences() {
    var box = $('vs-presences'), e = etat.courante;
    box.replaceChildren(el('p', 'mw-msg', 'Chargement…'));
    var evs = ok(await sb.from('vest_evenements').select('id,type,debut').eq('groupe', e).in('type', ['seance', 'match'])
      .gte('debut', debutSaison()).lt('debut', new Date().toISOString()).order('debut')) || [];
    var ids = evs.map(function (x) { return x.id; }), reps = [], conv = [];
    if (ids.length) {
      var r = await Promise.all([
        sb.from('vest_reponses').select('evenement_id,user_id,reponse').in('evenement_id', ids),
        sb.from('vest_convocations').select('evenement_id,user_id,equipe').in('evenement_id', ids)
      ]);
      reps = ok(r[0]) || []; conv = ok(r[1]) || [];
    }
    box.replaceChildren();
    if (!evs.length) { box.appendChild(el('p', 'muted', 'Aucune séance ni aucun match passé cette saison pour l\'instant.')); return; }
    var nbS = evs.filter(function (x) { return x.type === 'seance'; }).length;
    box.appendChild(el('p', 'vs-pres-total', nbS + ' séance' + (nbS > 1 ? 's' : '') + ' et ' + (evs.length - nbS) + ' match' + (evs.length - nbS > 1 ? 's' : '') + ' passés cette saison'));
    var lignes = concernes().map(function (j) {
      var depuis = j.created_at || '';
      var s = { j: j, seance: [0, 0], match: [0, 0], absent: 0, sans: 0, equipes: {} }, comptes = {};
      evs.forEach(function (ev) {
        if (depuis && ev.debut < depuis) return;
        comptes[ev.id] = true;
        var rep = reps.find(function (x) { return x.evenement_id === ev.id && x.user_id === j.user_id; });
        s[ev.type][1]++;
        if (!rep) s.sans++;
        else if (rep.reponse === 'present') s[ev.type][0]++;
        else s.absent++;
      });
      conv.forEach(function (c) { if (c.user_id === j.user_id && comptes[c.evenement_id]) s.equipes[c.equipe] = (s.equipes[c.equipe] || 0) + 1; });
      s.taux = s.seance[1] ? s.seance[0] / s.seance[1] : -1;
      return s;
    }).sort(function (a, b) { return b.taux - a.taux || b.match[0] - a.match[0] || a.j.nom.localeCompare(b.j.nom, 'fr'); });
    var ul = el('ul', 'vs-pres-liste');
    lignes.forEach(function (s) {
      var li = el('li', 'vs-pres-l');
      li.appendChild(avatar(s.j.user_id, s.j.nom));
      var c = el('div', 'vs-pres-c');
      c.appendChild(el('b', '', s.j.nom));
      var barre = el('div', 'vs-pres-barre');
      var pct = s.taux < 0 ? 0 : Math.round(s.taux * 100);
      var jauge = el('span', pct >= 75 ? 'bon' : pct >= 50 ? 'moyen' : 'faible'); jauge.style.width = pct + '%';
      barre.appendChild(jauge);
      c.appendChild(barre);
      var det = el('div', 'vs-pres-d');
      det.appendChild(el('span', '', 'Séances ' + s.seance[0] + '/' + s.seance[1] + (s.taux < 0 ? '' : ' · ' + pct + ' %')));
      var convs = etat.equipes.filter(function (q) { return s.equipes[q.slug]; }).map(function (q) { return court(q.slug) + ' ×' + s.equipes[q.slug]; });
      det.appendChild(el('span', '', 'Matchs ' + s.match[0] + '/' + s.match[1] + (convs.length ? ' · convoqué ' + convs.join(', ') : '')));
      if (s.absent) det.appendChild(el('span', 'abs', s.absent + ' absence' + (s.absent > 1 ? 's' : '')));
      if (s.sans) det.appendChild(el('span', 'sans', s.sans + ' sans réponse'));
      c.appendChild(det);
      li.appendChild(c);
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }

  // --- Rejoindre / quitter ---
  $('f-vs-rejoindre').onsubmit = function (x) {
    x.preventDefault();
    var f = x.target;
    void action(f.querySelectorAll('button'), async function () {
      ok(await sb.from('vest_joueurs').insert({ groupe: etat.courante, user_id: etat.session.user.id, nom: f.nom.value.trim() }));
      f.reset();
      await rendre();
      msg('Demande envoyée aux coachs.', 'ok');
    });
  };
  $('b-vs-annuler').onclick = function () {
    void action($('b-vs-annuler'), async function () {
      ok(await sb.from('vest_joueurs').delete().eq('groupe', etat.courante).eq('user_id', etat.session.user.id));
      await rendre();
    });
  };
  $('b-vs-quitter').onclick = function () {
    if (!window.confirm('Quitter le vestiaire ? Il faudra refaire une demande pour revenir.')) return;
    void action($('b-vs-quitter'), async function () {
      ok(await sb.from('vest_joueurs').delete().eq('groupe', etat.courante).eq('user_id', etat.session.user.id));
      await rendre();
    });
  };

  // --- Onglets ---
  var VUES = ['planning', 'fil', 'effectif', 'presences'];
  function choisirVue(vue) {
    etat.vue = vue;
    document.querySelectorAll('.vs-tabs button').forEach(function (x) { x.classList.toggle('on', x.dataset.vue === vue); });
    VUES.forEach(function (v) { show('v-' + v, v === vue); });
    if (vue === 'presences') void rendrePresences().catch(function (err) { msg(traduire(err), 'err'); });
  }
  document.querySelectorAll('.vs-tabs button').forEach(function (b) {
    b.onclick = function () { choisirVue(b.dataset.vue); };
  });
  window.addEventListener('hashchange', function () {
    if (!etat.session) return;
    fermerFormulaire();
    void rendre().catch(function (e) { msg(traduire(e), 'err'); });
  });

  // --- Connexion ---
  document.querySelectorAll('#vs-auth .tabs button').forEach(function (b) {
    b.onclick = function () {
      etat.mode = b.dataset.mode;
      document.querySelectorAll('#vs-auth .tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      $('b-vs-auth').textContent = etat.mode === 'login' ? 'Se connecter' : 'Créer mon compte';
      $('f-vs-auth').password.autocomplete = etat.mode === 'login' ? 'current-password' : 'new-password';
    };
  });
  $('f-vs-auth').onsubmit = function (x) {
    x.preventDefault();
    var f = x.target;
    void action(f.querySelectorAll('button'), async function () {
      var identifiants = { email: f.email.value.trim(), password: f.password.value };
      var inscription = etat.mode !== 'login';
      var r = inscription
        ? await sb.auth.signUp(Object.assign(identifiants, { options: { emailRedirectTo: location.origin + location.pathname } }))
        : await sb.auth.signInWithPassword(identifiants);
      if (!ok(r).session) {
        msg('Compte créé ! Cliquez sur le lien reçu par e-mail pour l\'activer, puis revenez ici.', 'ok');
        return;
      }
      await rendre();
    });
  };
  // À la déconnexion, ce téléphone ne reçoit plus les notifications de ce compte
  $('b-vs-logout').onclick = function () {
    void abonnement().then(function (a) { return a ? sb.from('vest_abonnements').delete().eq('endpoint', a.endpoint) : null; })
      .catch(function () { /* hors ligne */ })
      .then(function () { return sb.auth.signOut(); }).then(rendre);
  };

  // Retour sur la page après un moment : réponses et messages à jour
  var vu = Date.now();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && etat.session && Date.now() - vu > 60000) {
      vu = Date.now();
      if (!$('vs-equipe').hidden) void charger().catch(function () { /* hors ligne : on garde l'affichage */ });
    }
  });

  // --- Appli installable et notifications ---
  var VAPID = root.dataset.vapid || '';
  var installee = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var pushPossible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!VAPID;
  var invite = null;
  var enregistrement = 'serviceWorker' in navigator
    ? navigator.serviceWorker.register('sw.js').catch(function () { return null; })
    : Promise.resolve(null);
  async function abonnement() {
    var reg = pushPossible ? await enregistrement : null;
    return reg ? reg.pushManager.getSubscription() : null;
  }
  function cle(b64) {
    var s = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, function (c) { return c.charCodeAt(0); });
  }
  async function enregistrer(a) {
    var j = a.toJSON();
    ok(await sb.rpc('vest_abonner', { p_endpoint: a.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }));
  }
  // Bandeau au-dessus du planning : installer l'appli, puis activer les notifications
  async function majAppli() {
    var texte = '', installer = false, activer = false, couper = false;
    var a = await abonnement().catch(function () { return null; });
    if (a && Notification.permission === 'granted') {
      couper = true;
      texte = '🔔 Notifications activées sur cet appareil.';
      // L'appareil reste rattaché au compte connecté (utile si quelqu'un d'autre s'y était connecté avant)
      void enregistrer(a).catch(function () { /* hors ligne */ });
    } else if (pushPossible && Notification.permission === 'denied') {
      texte = 'Notifications bloquées : autorisez-les dans les réglages du téléphone pour être prévenu.';
    } else if (pushPossible) {
      activer = true;
      texte = 'Soyez prévenu des nouveaux événements, des messages du coach et du rappel du lundi 20h.';
    } else if (ios && !installee) {
      texte = '📲 Sur iPhone : touchez Partager puis « Sur l\'écran d\'accueil », ouvrez l\'appli Vestiaire SMS et activez les notifications.';
    }
    if (!installee && invite) installer = true;
    show('b-vs-installer', installer);
    show('b-vs-notifs', activer);
    show('b-vs-notifs-off', couper);
    $('vs-appli-texte').textContent = texte;
    show('vs-appli', !!texte || installer);
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); invite = e;
    if (!$('vs-equipe').hidden) void majAppli();
  });
  $('b-vs-installer').onclick = function () {
    if (!invite) return;
    invite.prompt();
    void invite.userChoice.then(function () { invite = null; return majAppli(); });
  };
  $('b-vs-notifs').onclick = function () {
    void action($('b-vs-notifs'), async function () {
      var permission = await Notification.requestPermission();
      if (permission === 'granted') {
        var reg = await enregistrement;
        if (!reg) throw new Error('appli non disponible hors ligne, réessayez.');
        var a = await reg.pushManager.getSubscription()
          || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle(VAPID) });
        await enregistrer(a);
        msg('C\'est fait : vous serez prévenu sur cet appareil.', 'ok');
      }
      await majAppli();
    });
  };
  $('b-vs-notifs-off').onclick = function () {
    void action($('b-vs-notifs-off'), async function () {
      var a = await abonnement();
      if (a) {
        ok(await sb.from('vest_abonnements').delete().eq('endpoint', a.endpoint));
        await a.unsubscribe();
      }
      msg('Notifications coupées sur cet appareil.', 'ok');
      await majAppli();
    });
  };

  void rendre().catch(function (e) { msg(traduire(e), 'err'); });
})();
