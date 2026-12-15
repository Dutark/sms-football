// Page « L'appli » : détecte l'appareil, propose l'installation de l'appli web (PWA)
// et facilite le partage du lien.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var ua = navigator.userAgent;
  // iPadOS se présente comme un Mac : on le reconnaît à l'écran tactile
  var ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var android = /android/i.test(ua);
  var os = ios ? 'ios' : android ? 'android' : 'pc';
  var installee = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  var etat = $('ap-etat');

  // La carte de l'appareil détecté passe en premier et est mise en avant
  var carte = $('os-' + os);
  carte.classList.add('moi');
  carte.parentNode.insertBefore(carte, carte.parentNode.firstChild);

  if (installee) {
    etat.textContent = 'L\'appli est installée sur cet appareil ✓';
  } else if (ios) {
    etat.textContent = 'Sur iPhone et iPad, l\'installation se fait depuis Safari : suivez les 3 étapes ci-dessous.';
  } else if (/firefox/i.test(ua) && !android) {
    etat.textContent = 'Firefox ne sait pas installer les applis web : ouvrez cette page dans Chrome ou Edge.';
  }

  // Installation en un clic (Chrome, Edge, Android, Samsung Internet…)
  var invite = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    invite = e;
    $('b-installer').hidden = false;
    etat.textContent = 'Votre navigateur peut installer l\'appli en un clic.';
  });
  $('b-installer').onclick = function () {
    if (!invite) return;
    invite.prompt();
    void invite.userChoice.then(function (choix) {
      invite = null;
      $('b-installer').hidden = true;
      etat.textContent = choix.outcome === 'accepted' ? 'Installation en cours… retrouvez l\'appli sur votre écran d\'accueil ✓' : 'Installation annulée : vous pourrez la relancer plus tard.';
    });
  };
  window.addEventListener('appinstalled', function () {
    $('b-installer').hidden = true;
    etat.textContent = 'L\'appli est installée ✓';
  });

  // Copier / partager le lien
  var lien = $('ap-lien').textContent;
  $('b-copier').onclick = function () {
    var b = this;
    function fait() { b.textContent = 'Lien copié ✓'; setTimeout(function () { b.textContent = 'Copier le lien'; }, 2500); }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(lien).then(fait, function () { window.prompt('Copiez ce lien :', lien); });
    } else {
      window.prompt('Copiez ce lien :', lien);
    }
  };
  if (navigator.share) {
    $('b-partager').hidden = false;
    $('b-partager').onclick = function () {
      navigator.share({ title: 'L\'appli Pronos SMS', text: 'Pronostique les matchs des Séniors A de la SMS !', url: lien }).catch(function () { /* partage annulé */ });
    };
  }

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* facultatif */ });
})();
