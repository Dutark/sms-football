# Architecture

Générateur de site statique minimal : les **données** (JSON), la **présentation** (templates + CSS) et le **code de génération** sont séparés. La sortie (`dist/`) n'est jamais versionnée.

```
sms-football/
├── src/
│   ├── data/            # contenu éditable par un non-développeur
│   │   ├── club.json            liens, saison, description
│   │   ├── equipes.json         familles + équipes (niveau, widget, encadrement)
│   │   ├── organigrammes.json   bureau, commissions, sportif (affichés en arbre, voir arbre() dans build.py)
│   │   ├── sponsors.json        nom + fichier du logo
│   │   ├── boutique.json        vitrine de la boutique (généré par py -m builder.boutique)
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
| afficher ou masquer Pronos / Vestiaire | `src/data/club.json` → `"modules": {"pronos": …, "vestiaire": …}` (`true` = liens dans le menu, les pages équipe et le pied de page ; `false` = pages toujours en ligne pour qui a le lien ou l'appli, mais sans lien et hors de Google) |
| une ancienne adresse de smsfootball.fr à rediriger | `src/data/redirections.json` (`"ancienne-page": "nouvelle-page.html"`) : le build crée `ancienne-page/index.html` qui renvoie aussitôt vers la nouvelle |
| un sponsor | logo dans `src/assets/sponsors/` (réduit à 400×200 px au plus, moins de 200 Ko : vérifié par les tests) + entrée dans `src/data/sponsors.json` |
| une photo d'équipe | `src/assets/img/photos/x.jpg` (1400×1050) + sa version téléphone `photos/800/x.jpg` (800×600) : les pages proposent l'une ou l'autre selon l'écran |
| les images d'aperçu de partage (Facebook, WhatsApp…) | `py -m builder.partage` (Windows, avec Edge) régénère `src/assets/img/partage/` : à relancer quand une photo d'équipe change ; une page sans image utilise `site.jpg` |
| les articles de la boutique | automatique chaque lundi (`.github/workflows/boutique.yml`, publié directement sur main si quelque chose a changé) ; à la main : `py -m builder.boutique` relit la boutique en ligne (noms, prix, photos) et réécrit `src/data/boutique.json` + `src/assets/img/boutique/` ; les 4 articles de l'accueil sont choisis dans `src/templates/pages/index.html` |
| une page | template dans `src/templates/pages/` + ligne dans `PAGES` de `builder/build.py` |

## Dépendances

`requirements.txt` est généré (`pip-compile --generate-hashes requirements.in`) et installé avec `--require-hashes --only-binary :all:` : aucune version flottante, aucun script de build exécuté.

## Matchs de la semaine (Score'n'co)

Le bloc de l'accueil est rendu par `src/assets/js/matchs.js`, qui lit les matchs du club (`scorenco_club_id`) sur le cache public de Score'n'co (`scorenco_api_semaine` dans `club.json`) et les affiche avec le style du site. `?semaine=-1` dans l'adresse ouvre la semaine dernière.

- **Correspondance des équipes** : chaque équipe de `equipes.json` liste ses identifiants Score'n'co dans `scorenco` (la carte du match renvoie alors vers sa page) ; les équipes sans page ont un nom dans `club.json → scorenco_noms`. Pour trouver un identifiant : ouvrir l'URL de l'API sur une période large et lire `teams[].team_id` / `name_in_club`.
- **Pages d'équipe** : bilan, prochains matchs, derniers résultats et tableau de classement (`scorenco_api_classement`). Le classement est trouvé grâce au `team_in_season_id` du match le plus récent de l'équipe : rien à configurer d'une saison à l'autre. En cas d'échec, le widget de l'équipe (`widget` dans `equipes.json`) est affiché à la place.
- **API non officielle** : l'adresse contient un code interne de Score'n'co qui peut changer. En cas d'échec, le bloc affiche automatiquement le widget officiel (`semaine_widget`). Pour réparer : ouvrir `https://widgets.scorenco.com/week-events/39059`, chercher dans ses scripts `cache/30/getweekevents/…` et reporter le nouveau chemin dans `club.json`.

## Organigrammes en arbre

Chaque groupe est affiché du haut vers le bas, avec des flèches : le titre du pôle, puis les responsables, puis les membres.

- **Niveau d'un responsable :** il est lu dans le champ `"niveau"` du membre (0 = tout en haut). Sans ce champ, il est déduit du rôle : Président et Responsable valent 0, Vice-président vaut 1.
- **Branches :** les autres membres sont regroupés par équipe à partir de leur rôle. Par exemple, « U18 A · dirigeant » va dans la branche U18 A, et un rôle « U8/U9 » donne la branche U8/U9.
- **Groupe sans équipe :** les membres sont affichés en grille sous les responsables.

Pour placer quelqu'un en tête d'un groupe, il suffit d'ajouter `"niveau": 0` à sa fiche.

## Clubs de groupement (féminines)

Sur Score'n'co, les équipes féminines (Séniors F, U18 F, U15 F, U13 F) appartiennent au club du groupement **GF Chauchecop-St Denis-Herbergement**, et non au club SMS. Ce club est listé dans `scorenco_clubs_associes` (`club.json`).

Le site lit les matchs de notre club et ceux de ce club de groupement, puis les fusionne sans doublon. Pour relier une équipe du groupement à une page du site, on met son `team_id` dans `scorenco` (`equipes.json`), par exemple 5175818 pour les Séniors F.

## Jeu de pronostics

Voir [pronos.md](pronos.md) : page `pronostics.html` installable comme une appli, avec ses données dans Supabase (`supabase/pronos.sql`). Les fichiers de `src/static/` (manifeste et service worker) sont copiés à la racine du site.
