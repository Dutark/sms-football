// Ferme le menu mobile après un clic sur un lien
document.querySelectorAll('.menu a').forEach(function (a) {
  a.addEventListener('click', function () { document.body.classList.remove('open'); });
});
