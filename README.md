# SMS Football L'Herbergement — site du club

Refonte complète du site <https://smsfootball.fr/>, avec les mêmes informations (équipes, organigrammes, sponsors, bénévoles, boutique, matchs de la semaine).

Site statique, sans dépendance : HTML + CSS + un peu de JS, responsive (mobile compris).

## Démarrage

```bash
make install   # jinja2 + pytest (versions figées, voir requirements.txt)
make test      # tests de cohérence du site
make serve     # génère dist/ et sert sur http://localhost:8000
```

## Contenu

Tout le contenu est dans `src/data/*.json` (équipes, encadrement, organigrammes, sponsors, bénévoles). Architecture détaillée : [docs/architecture.md](docs/architecture.md).

Le site est généré dans `dist/` (non versionné) et déployé sur GitHub Pages par la CI depuis `main`.

## Notes

- Les classements et résultats sont des widgets [Score'n'co](https://scorenco.com/football/clubs/sms-football-l-herbergement/), comme sur l'ancien site.
- Les organigrammes sont ceux de la saison 2022-23 (seules données publiées sur l'ancien site) ; les images d'origine restent accessibles depuis la page.
