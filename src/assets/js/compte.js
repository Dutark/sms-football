// Page « Mon compte » : connexion, lien compte ↔ membre, photo de profil, validation par un admin.
// Toute la sécurité est appliquée côté Supabase (règles RLS de supabase/schema.sql) ;
// ce script ne fait qu'afficher ce que la base autorise.
(function () {
  'use strict';
  function meta(n) { var m = document.querySelector('meta[name="' + n + '"]'); return m ? m.content : ''; }
  var SB_URL = meta('sb-url');
  var sb = window.supabase.createClient(SB_URL, meta('sb-key'));
  var MEMBRES = JSON.parse(document.getElementById('membres-data').dataset.json);
  var $ = function (id) { return document.getElementById(id); };
  var mode = 'login', recuperation = false, compte = null;
  var RETOUR = location.origin + location.pathname;

  function show(id, on) { $(id).hidden = !on; }
  function msg(text, type) { var m = $('msg'); m.textContent = text || ''; m.className = 'msg ' + (type || ''); m.hidden = !text; if (text) m.scrollIntoView({ block: 'nearest' }); }
  function nomDe(slug) { return MEMBRES[slug] ? MEMBRES[slug].nom : slug; }
  function photoUrl(path) { return SB_URL + '/storage/v1/object/public/avatars/' + encodeURI(path); }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }
  function traduire(e) {
    var m = (e && e.message) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
    if (/Email not confirmed/i.test(m)) return 'Confirmez d\'abord votre e-mail grâce au lien reçu.';
    if (/already registered/i.test(m)) return 'Un compte existe déjà avec cet e-mail.';
    if (/Password should be/i.test(m)) return 'Le mot de passe doit contenir au moins 8 caractères.';
    if (e && e.code === '23505') return 'Ce membre a déjà un compte validé.';
    return 'Erreur : ' + m;
  }
  async function action(form, fn) {
    var boutons = form ? form.querySelectorAll('button') : [];
    boutons.forEach(function (b) { b.disabled = true; });
    try { await fn(); } catch (e) { msg(traduire(e), 'err'); }
    boutons.forEach(function (b) { b.disabled = false; });
  }
  function ok(r) { if (r.error) throw r.error; return r.data; }

  // Liste des membres pour « Qui êtes-vous ? »
  Object.keys(MEMBRES).sort(function (a, b) { return MEMBRES[a].nom.localeCompare(MEMBRES[b].nom, 'fr'); }).forEach(function (slug) {
    var o = el('option', MEMBRES[slug].nom); o.value = slug; $('i-membre').appendChild(o);
  });

  function setAvatar(span, slug, path) {
    span.textContent = '';
    span.classList.toggle('photo', !!path);
    if (path) { var img = new Image(); img.alt = ''; img.src = photoUrl(path); span.appendChild(img); }
    else span.textContent = MEMBRES[slug] ? MEMBRES[slug].initiales : '?';
  }

  async function render() {
    var session = ok(await sb.auth.getSession()).session;
    ['v-auth', 'v-reset', 'v-moi'].forEach(function (id) { show(id, false); });
    if (session && recuperation) return show('v-reset', true);
    if (!session) return show('v-auth', true);
    show('v-moi', true);
    $('moi-email').textContent = session.user.email;
    var uid = session.user.id;
    var res = await Promise.all([
      sb.from('comptes').select('membre,statut').eq('user_id', uid).maybeSingle(),
      sb.from('admins').select('user_id').eq('user_id', uid).maybeSingle()
    ]);
    compte = ok(res[0]);
    var admin = !!ok(res[1]);
    var statut = compte ? compte.statut : null;
    show('v-choix', !compte || statut === 'refuse');
    show('refuse', statut === 'refuse');
    show('v-attente', statut === 'en_attente');
    show('v-profil', statut === 'valide');
    if (statut === 'en_attente') $('att-nom').textContent = nomDe(compte.membre);
    if (statut === 'valide') await renderProfil(compte.membre);
    show('v-admin', admin);
    show('v-agenda', admin);
    if (admin) await Promise.all([renderAdmin(), renderAffiches()]);
  }

  async function renderProfil(slug) {
    $('p-nom').textContent = nomDe(slug);
    var roles = $('p-roles'); roles.textContent = '';
    (MEMBRES[slug] ? MEMBRES[slug].roles : []).forEach(function (r) { roles.appendChild(el('li', r)); });
    var row = ok(await sb.from('avatars').select('path').eq('membre', slug).maybeSingle());
    setAvatar($('p-av'), slug, row && row.path);
    show('b-suppr', !!row);
  }

  async function renderAdmin() {
    var rows = ok(await sb.from('comptes').select('user_id,membre,statut,email,created_at').order('created_at'));
    var attente = $('adm-attente'), valides = $('adm-valides');
    attente.textContent = ''; valides.textContent = '';
    rows.forEach(function (r) {
      var li = el('li');
      var txt = el('span'); txt.appendChild(el('b', nomDe(r.membre))); txt.appendChild(el('small', r.email || ''));
      li.appendChild(txt);
      var actions = el('span', '', 'acts');
      function bouton(label, cls, fn) { var b = el('button', label, cls); b.type = 'button'; b.onclick = function () { void action(null, async function () { await fn(); msg(''); await render(); }); }; actions.appendChild(b); }
      if (r.statut === 'en_attente') {
        bouton('Valider', 'mini', function () { return sb.from('comptes').update({ statut: 'valide' }).eq('user_id', r.user_id).then(ok); });
        bouton('Refuser', 'mini ghost', function () { return sb.from('comptes').update({ statut: 'refuse' }).eq('user_id', r.user_id).then(ok); });
        li.appendChild(actions); attente.appendChild(li);
      } else if (r.statut === 'valide') {
        bouton('Révoquer', 'mini ghost', function () {
          if (!confirm('Retirer le lien entre ce compte et ' + nomDe(r.membre) + ' ?')) return Promise.resolve();
          return sb.from('comptes').delete().eq('user_id', r.user_id).then(ok);
        });
        li.appendChild(actions); valides.appendChild(li);
      }
    });
    if (!attente.children.length) attente.appendChild(el('li', 'Aucune demande en attente.', 'muted'));
    if (!valides.children.length) valides.appendChild(el('li', 'Aucun compte validé.', 'muted'));
  }

  // --- Agenda : affiches (admins) ---
  function afficheUrl(path) { return SB_URL + '/storage/v1/object/public/affiches/' + encodeURI(path); }
  function aujourdhui() { return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date()); } // AAAA-MM-JJ
  async function renderAffiches() {
    var rows = ok(await sb.from('affiches').select('id,titre,date_evenement,path').order('date_evenement', { ascending: false }));
    var ul = $('aff-liste'), auj = aujourdhui();
    ul.textContent = '';
    if (!rows.length) ul.appendChild(el('li', 'Aucune affiche pour l\'instant.', 'muted'));
    rows.forEach(function (r) {
      var li = el('li', '', r.date_evenement < auj ? 'passee' : '');
      var img = new Image(); img.src = afficheUrl(r.path); img.alt = ''; img.loading = 'lazy'; img.className = 'aff-mini';
      var txt = el('span');
      txt.appendChild(el('b', r.titre));
      txt.appendChild(el('small', new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(r.date_evenement + 'T12:00:00')) + (r.date_evenement < auj ? ' · passée, plus affichée' : '')));
      var b = el('button', 'Supprimer', 'mini ghost'); b.type = 'button';
      b.onclick = function () {
        if (!confirm('Supprimer l\'affiche « ' + r.titre + ' » ?')) return;
        void action(null, async function () {
          ok(await sb.from('affiches').delete().eq('id', r.id));
          await sb.storage.from('affiches').remove([r.path]);
          msg('Affiche supprimée.', 'ok'); await renderAffiches();
        });
      };
      li.appendChild(img); li.appendChild(txt); li.appendChild(b);
      ul.appendChild(li);
    });
  }

  // Réduit une image à 1600 px de côté maximum (JPEG), sans la recadrer : le texte de l'affiche reste lisible
  function reduireJpeg(file, max) {
    return new Promise(function (resolve, reject) {
      var u = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); // fond blanc pour les PNG transparents
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) { b ? resolve({ blob: b, largeur: c.width, hauteur: c.height }) : reject(new Error('conversion impossible')); }, 'image/jpeg', 0.88);
      };
      img.onerror = function () { URL.revokeObjectURL(u); reject(new Error('« ' + file.name + ' » n\'est pas une image lisible')); };
      img.src = u;
    });
  }

  $('f-affiche').onsubmit = function (ev) {
    ev.preventDefault();
    var f = ev.target, fichiers = Array.prototype.slice.call(f.fichiers.files);
    if (!fichiers.length) return;
    void action(f, async function () {
      for (var i = 0; i < fichiers.length; i++) {
        msg('Envoi de l\'affiche ' + (i + 1) + ' sur ' + fichiers.length + '…');
        var r = await reduireJpeg(fichiers[i], 1600);
        var path = f.date.value + '/' + Date.now() + '-' + i + '.jpg';
        ok(await sb.storage.from('affiches').upload(path, r.blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
        var ins = await sb.from('affiches').insert({ titre: f.titre.value.trim(), date_evenement: f.date.value, path: path, largeur: r.largeur, hauteur: r.hauteur });
        if (ins.error) { await sb.storage.from('affiches').remove([path]); throw ins.error; }
      }
      f.reset();
      msg(fichiers.length > 1 ? fichiers.length + ' affiches publiées sur la page d\'accueil.' : 'Affiche publiée sur la page d\'accueil.', 'ok');
      await renderAffiches();
    });
  };

  // Recadre au centre en carré et réduit à 512 px (JPEG), pour des fichiers légers
  function carreJpeg(file, taille) {
    return new Promise(function (resolve, reject) {
      var u = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
        c.width = c.height = taille;
        c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, taille, taille);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('conversion impossible')); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(u); reject(new Error('ce fichier n\'est pas une image lisible')); };
      img.src = u;
    });
  }

  // --- Événements ---
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.onclick = function () {
      mode = b.dataset.mode;
      document.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      $('b-auth').textContent = mode === 'login' ? 'Se connecter' : 'Créer mon compte';
      $('f-auth').password.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
      show('b-oubli', mode === 'login'); msg('');
    };
  });

  $('f-auth').onsubmit = function (ev) {
    ev.preventDefault();
    var f = ev.target, email = f.email.value.trim(), password = f.password.value;
    void action(f, async function () {
      if (mode === 'login') { ok(await sb.auth.signInWithPassword({ email: email, password: password })); msg(''); return; }
      var d = ok(await sb.auth.signUp({ email: email, password: password, options: { emailRedirectTo: RETOUR } }));
      msg(d.session ? 'Compte créé.' : 'Compte créé : cliquez sur le lien de confirmation reçu par e-mail, puis connectez-vous.', 'ok');
    });
  };

  $('b-oubli').onclick = function () {
    var email = $('f-auth').email.value.trim();
    if (!email) return msg('Saisissez d\'abord votre e-mail.', 'err');
    void action($('f-auth'), async function () {
      ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: RETOUR }));
      msg('Un lien pour choisir un nouveau mot de passe vous a été envoyé.', 'ok');
    });
  };

  $('f-reset').onsubmit = function (ev) {
    ev.preventDefault();
    void action(ev.target, async function () {
      ok(await sb.auth.updateUser({ password: ev.target.password.value }));
      recuperation = false; msg('Mot de passe modifié.', 'ok'); await render();
    });
  };

  $('b-logout').onclick = function () { void action(null, async function () { ok(await sb.auth.signOut()); msg(''); }); };

  $('f-choix').onsubmit = function (ev) {
    ev.preventDefault();
    var membre = $('i-membre').value;
    if (!membre) return;
    void action(ev.target, async function () {
      var uid = ok(await sb.auth.getUser()).user.id;
      if (compte) ok(await sb.from('comptes').delete().eq('user_id', uid)); // ancienne demande refusée
      ok(await sb.from('comptes').insert({ user_id: uid, membre: membre }));
      msg('Demande envoyée.', 'ok'); await render();
    });
  };

  $('b-annuler').onclick = function () {
    void action(null, async function () {
      var uid = ok(await sb.auth.getUser()).user.id;
      ok(await sb.from('comptes').delete().eq('user_id', uid));
      msg(''); await render();
    });
  };

  $('i-photo').onchange = function (ev) {
    var file = ev.target.files[0];
    ev.target.value = '';
    if (!file || !compte) return;
    msg('Envoi de la photo…');
    void action($('v-profil'), async function () {
      var blob = await carreJpeg(file, 512);
      var path = compte.membre + '/' + Date.now() + '.jpg';
      ok(await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
      var ancien = ok(await sb.from('avatars').select('path').eq('membre', compte.membre).maybeSingle());
      ok(await sb.from('avatars').upsert({ membre: compte.membre, path: path, updated_at: new Date().toISOString() }));
      if (ancien && ancien.path !== path) await sb.storage.from('avatars').remove([ancien.path]);
      msg('Photo mise à jour : elle apparaît maintenant sur le site.', 'ok');
      await renderProfil(compte.membre);
    });
  };

  $('b-suppr').onclick = function () {
    if (!compte || !confirm('Supprimer votre photo ?')) return;
    void action(null, async function () {
      var row = ok(await sb.from('avatars').select('path').eq('membre', compte.membre).maybeSingle());
      ok(await sb.from('avatars').delete().eq('membre', compte.membre));
      if (row) await sb.storage.from('avatars').remove([row.path]);
      msg('Photo supprimée.', 'ok'); await renderProfil(compte.membre);
    });
  };

  // Ne pas appeler Supabase directement dans ce rappel (verrou interne) : on diffère.
  sb.auth.onAuthStateChange(function (evenement) {
    if (evenement === 'PASSWORD_RECOVERY') recuperation = true;
    setTimeout(function () { void action(null, render); }, 0);
  });
})();
