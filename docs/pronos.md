# Jeu de pronostics (Séniors A)

Une page `pronostics.html`, installable comme une appli sur téléphone, où chacun pronostique le score des matchs des Séniors A. Le jeu est gratuit, sans mise ni lot.

- **Barème :** **3 pts** pour le score exact, **1 pt** pour le bon résultat (victoire, nul ou défaite), 0 sinon.
- **Clôture :** les pronostics se ferment au coup d'envoi.
- **Comptes :** les comptes sont ceux du site (Supabase). N'importe qui peut s'inscrire et jouer sans validation ; un pseudo public est demandé au premier passage. Le lien avec une fiche membre (pour la photo) reste à part et passe toujours par la validation d'un admin.

## Fonctionnement

| Élément | Où |
|---|---|
| Matchs et scores | recopiés de Score'n'co dans `pronos_matchs` par `pronos_sync()`, toutes les 20 minutes (pg_cron). Si Score'n'co recrée un match sous un nouvel identifiant, l'ancienne version est supprimée et ses pronos sont reportés sur la nouvelle |
| Fermeture au coup d'envoi | règles RLS de `pronostics` (fonction `pronos_ouvert`) : la base refuse tout prono tardif, même envoyé hors du site |
| Pronos des autres | visibles seulement une fois le match commencé |
| Classement | fonction `pronos_classement()`, publique, qui n'expose que les pseudos |
| Page et appli | `src/templates/pages/pronostics.html`, `src/assets/js/pronos.js`, `src/static/` (manifeste et service worker copiés à la racine du site) |

L'équipe affichée est réglée dans `src/data/club.json` → `pronos` (`team_id` Score'n'co et slug de la page d'équipe qui affiche la bannière).

## Mise en route (une seule fois)

1. **Supabase → SQL Editor** : coller le contenu de `supabase/pronos.sql` → **Run**. Le script active les extensions `http` et `pg_cron`, crée les tables, programme la synchronisation, puis la lance une première fois. Le résultat `matchs_recopies` doit être supérieur à 0.
2. **Authentication → URL Configuration → Redirect URLs** : ajouter l'adresse de `pronostics.html` sur le site publié, et `http://localhost:8000/pronostics.html` pour les tests en local. Le lien de confirmation d'inscription ramène sur cette page.

## Administration (SQL Editor)

```sql
-- Relancer la synchro tout de suite (après un report de match, par exemple)
select public.pronos_sync();

-- Retirer un pseudo inapproprié (ses pronos sont supprimés avec lui)
delete from public.pronos_joueurs where pseudo = 'xxx';

-- Ouvrir le jeu à une autre équipe plus tard : l'ajouter ici, puis adapter la page
insert into public.pronos_equipes (team_id, club_id, nom) values (48816, 111863, 'Séniors B');
```

## Tester le SQL sans toucher à la base

Le SQL a été vérifié dans PGlite (PostgreSQL en WebAssembly), avec des bouchons pour `auth`, `storage`, `http` et `pg_cron`. 26 vérifications passent, notamment :

- refus d'un prono après le coup d'envoi ;
- impossibilité de jouer à la place d'un autre joueur ;
- pronos des autres cachés avant le match ;
- calcul des points et classement ;
- synchro qui résiste à une panne de Score'n'co ;
- doublons d'un match recréé par Score'n'co : supprimés, pronos reportés, rien de supprimé si la réponse est vide.

## L'appli à installer (`appli.html`)

**Le lien à partager :** https://dutark.github.io/sms-football/appli.html

Cette page reconnaît l'appareil (iPhone, Android ou ordinateur) et met ses étapes d'installation en premier. Quand le navigateur le permet (Chrome, Edge, Android), elle affiche un bouton « Installer l'appli ». Elle contient aussi un QR code à scanner depuis un ordinateur, et des boutons pour copier ou partager le lien.

Une fois installée, l'appli s'ouvre directement sur le jeu. Un appui long sur son icône propose les raccourcis Classement et Résultats.

**Régénérer le QR code** (après le passage au nom de domaine smsfootball.fr, par exemple) : changer `site_url` dans `club.json`, puis lancer

```
py -m pip install segno
py -c "import segno; segno.make('https://NOUVELLE-ADRESSE/appli.html', error='m').save('src/assets/img/qr-appli.svg', scale=8, border=2, dark='#101114', light='#ffffff', xmldecl=False, svgclass=None, lineclass=None)"
```

Sans régénération, l'ancien QR code continue de fonctionner : GitHub Pages redirige l'adresse github.io vers le domaine personnalisé.
