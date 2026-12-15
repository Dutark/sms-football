# Architecture

Générateur de site statique minimal : les **données** (JSON), la **présentation** (templates + CSS) et le **code de génération** sont séparés. La sortie (`dist/`) n'est jamais versionnée.

```
sms-football/
├── src/
│   ├── data/            # contenu éditable par un non-développeur
│   │   ├── club.json            liens, saison, description
│   │   ├── equipes.json         familles + équipes (niveau, widget, encadrement)
│   │   ├── organigrammes.json   bureau, commissions, sportif
│   │   ├── sponsors.json        nom + fichier du logo
│   │   ├── supabase.json        URL + clé publique Supabase (vide = comptes désactivés)
│   │   └── benevoles.json
│   ├── templates/       # Jinja2
│   │   ├── base.html            squelette commun (head, header, footer)
│   │   ├── partials/            header, footer, bandeau sponsors, liste de personnes
│   │   └── pages/               une page = un template (equipe.html est instancié par équipe)
│   └── assets/
│       ├── css/                 base, header, hero, components, footer, responsive
│       ├── js/                  site.js (menu, photos de profil), compte.js (page Mon compte)
│       ├── vendor/              supabase.js 2.120.1 (copie figée, aucun CDN)
│       ├── img/                 logo, favicon, photos, organigrammes d'origine
│       └── sponsors/            logos
├── supabase/schema.sql   # tables, règles de sécurité et stockage des photos (voir docs/supabase.md)
├── builder/build.py     # charge les données, rend les templates, assemble dist/
├── tests/test_site.py   # pages présentes, liens et ancres valides, logos présents
├── dist/                # sortie générée (ignorée par git)
├── .github/workflows/deploy.yml   # tests + build, déploiement GitHub Pages depuis main
├── Makefile · requirements.in (dépendances directes) · requirements.txt (verrouillé avec empreintes)
└── docs/architecture.md
```

## Principes

- **Une source de vérité** : pour changer un horaire, un niveau d'équipe ou un membre du bureau, on édite un JSON, jamais du HTML.
- **Pas de HTML dans le code Python** : toute la mise en page est dans `src/templates/`.
- **Échappement automatique** (Jinja `autoescape`) et variables manquantes en erreur (`StrictUndefined`) : un oubli casse le build au lieu de produire une page vide.
- **CSS modulaire**, concaténé en un seul `style.css` au build (ordre dans `builder/build.py`).
- **Tests de cohérence** exécutés en CI avant tout déploiement.

## Ajouter…

| Quoi | Où |
|---|---|
| une équipe | `src/data/equipes.json` (la page `equipe-<slug>.html` est créée automatiquement) |
| un sponsor | logo dans `src/assets/sponsors/` + entrée dans `src/data/sponsors.json` |
| une page | template dans `src/templates/pages/` + ligne dans `PAGES` de `builder/build.py` |

## Dépendances

`requirements.txt` est généré (`pip-compile --generate-hashes requirements.in`) et installé avec `--require-hashes --only-binary :all:` : aucune version flottante, aucun script de build exécuté.
