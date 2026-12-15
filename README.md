# SMS Football L'Herbergement — site du club

Refonte complète du site <https://smsfootball.fr/>, avec les mêmes informations (équipes, organigrammes, sponsors, bénévoles, boutique, matchs de la semaine).

Site statique, sans dépendance : HTML + CSS + un peu de JS, responsive (mobile compris).

## Structure

- `index.html`, `equipes.html`, `equipe-*.html`, `organigrammes.html`, `sponsors.html`, `benevoles.html` : pages générées.
- `assets/` : CSS, JS, logo, logos des sponsors, photos des bénévoles, organigrammes d'origine.
- `tools/data.py` : **toutes les données du club** (équipes, encadrement, organigrammes, textes).
- `tools/sponsors.json` : liste des sponsors (nom + fichier du logo).
- `tools/build.py` : génère les pages.

## Modifier le contenu

```bash
# 1. éditer tools/data.py (ou tools/sponsors.json)
# 2. régénérer le site
python3 tools/build.py
```

Pour ajouter un sponsor : déposer le logo dans `assets/sponsors/` et l'ajouter dans `tools/sponsors.json`.

## Visualiser en local

```bash
python3 -m http.server 8000
```

## Notes

- Les classements et résultats sont des widgets [Score'n'co](https://scorenco.com/football/clubs/sms-football-l-herbergement/), comme sur l'ancien site.
- Les organigrammes sont ceux de la saison 2022-23 (seules données publiées sur l'ancien site) ; les images d'origine restent accessibles depuis la page.
