# Vestiaire (Séniors)

La page `vestiaire.html` est l'espace privé des Séniors, sur le modèle d'une appli de gestion d'équipe.

Les joueurs appartiennent au **groupe Séniors**, pas à une équipe. Un joueur de C peut jouer en B une semaine et revenir en C la suivante. Les équipes A, B et C n'existent qu'au moment de composer un match.

- **Planning :** séances, matchs et activités, avec une option de répétition chaque semaine.
- **Photos :** chaque joueur (et chaque coach) peut mettre sa photo dans l'onglet Effectif ; un coach peut mettre ou enlever celle de n'importe qui. Les photos sont privées : stockées dans le bucket non public « vestiaire », elles ne sont visibles que par les membres du groupe (liens temporaires d'une heure).
- **Matchs :** le coach coche les équipes qui jouent (A, B, C) et, pour chacune, la compétition (championnat, amical, Coupe de Vendée, Challenge de Vendée, Coupe Pays de la Loire, Coupe de France, Challenge des réserves), l'adversaire, l'heure du match, le rendez-vous, domicile / extérieur et le stade (le champ « Lieu » général est masqué pour les matchs). Une équipe qui ne joue pas n'apparaît pas et ne peut pas être composée.
- **Présences :** chaque joueur, et chaque coach, répond présent ou absent, avec un commentaire facultatif. Les coachs apparaissent avec leur nom, comme les joueurs, et peuvent être placés dans une équipe. Pour un match, les boutons deviennent « disponible » ou « indisponible ». Tout le monde voit les réponses.
- **Composition des équipes :** pour un match, par exemple un événement « Matchs du week-end » avec les trois rencontres dans les infos, le coach clique sur **Faire les équipes**. Il place chaque joueur en A, B ou C d'un clic, les disponibles en premier.
  - Les joueurs ne voient la composition qu'après **Publier les équipes**. Chacun voit alors « Tu joues en Séniors B » et les listes des trois équipes.
- **Fil d'actualité :** les messages des coachs à tous les Séniors. Seuls les coachs publient ; tout le groupe (joueurs validés et coachs) peut commenter une publication. Chacun retire ses commentaires, un coach peut retirer n'importe lequel. Sous chaque publication, seuls les 2 premiers commentaires s'affichent ; « Voir toute la conversation » ouvre une fenêtre avec tous les commentaires, où l'on peut aussi répondre.
- **Effectif :** demandes d'accès, coachs et joueurs.
- **Présences de la saison (coachs seulement) :** onglet Présences. Pour chaque joueur, ses réponses aux séances et matchs passés depuis le 1er août (comptées à partir de son arrivée au vestiaire) : séances présent / total avec une jauge, matchs, convocations par équipe, absences et sans réponse. Calculé à partir des réponses : aucun réglage SQL.

Rien n'est public. Il faut être connecté et membre du groupe pour voir quoi que ce soit.

## Qui fait quoi

| Rôle | Comment on l'obtient | Ce qu'il peut faire |
|---|---|---|
| Coach | fiche membre listée dans `vest_coachs`, avec un compte **validé** relié à cette fiche (page Mon compte) | créer, modifier et supprimer les événements ; composer et publier les équipes ; écrire et supprimer dans le fil ; valider, refuser ou retirer des joueurs |
| Joueur | n'importe quel compte du site : il demande à rejoindre les Séniors sur la page, puis un coach valide la demande | voir le planning, les compositions publiées, le fil et l'effectif ; répondre pour lui-même jusqu'au début de l'événement ; quitter le vestiaire |
| Autres comptes | — | faire une demande |

Coachs au départ : **Thibaud MOUCHET** et **Mylan RICHARD**.

Toutes ces règles sont appliquées par la base, par les règles RLS de `supabase/vestiaire.sql`. Le navigateur ne fait qu'afficher ce que la base autorise. L'auteur et la date des messages et des événements sont fixés par le serveur.

## Mise en route (une seule fois)

1. **Supabase → SQL Editor :** coller le contenu de `supabase/vestiaire.sql`, puis **Run**. Le script peut être relancé sans risque.
2. **Comptes des coachs :** chaque coach se connecte sur la page **Mon compte**, demande le lien avec sa fiche (« Thibaud MOUCHET », « Mylan RICHARD »), puis un admin valide la demande.
3. **Authentication → URL Configuration → Redirect URLs :** ajouter l'adresse de `vestiaire.html` sur le site publié, et `http://localhost:8000/vestiaire.html` pour les tests en local.
4. **Joueurs :** leur envoyer le lien de la page. Chacun crée un compte, fait sa demande, et un coach la valide dans l'onglet **Effectif**.

## Appli et notifications

Le vestiaire s'installe comme une appli (manifeste `manifest-vestiaire.webmanifest`, même service worker `sw.js`
que les Pronos). Une fois dans le vestiaire, un bandeau propose d'**activer les notifications** sur l'appareil.
Sur iPhone (iOS 16.4 ou plus), il faut d'abord ajouter le vestiaire à l'écran d'accueil (Partager → « Sur l'écran
d'accueil ») et l'ouvrir depuis l'icône.

Notifications envoyées :

- **nouvel événement** au planning (plusieurs créés d'un coup = une seule notification) : à tout le groupe, sauf l'auteur ;
- **nouveau message** dans le fil d'actu : à tout le groupe, sauf l'auteur ;
- **nouveau commentaire** sous une publication : au coach qui l'a écrite (« Lucas Martin a commenté ta publication »), sauf s'il commente lui-même ;
- **équipes publiées** (match) : chaque joueur reçoit sa propre notification, « ✅ Tu joues en Séniors A » avec, sur trois lignes, l'adversaire et la compétition, le jour, l'heure du match et du rendez-vous, domicile / extérieur et le stade (saisis pour chaque équipe dans le match) ou « Pas retenu cette fois » ; ceux qui avaient répondu indisponible ne sont pas dérangés. La publication est définitive : une seule fois, puis plus de changement d'équipe ;
- **rappel du lundi 20h** (heure de Paris) : aux joueurs qui n'ont pas répondu à un événement des 7 jours suivants.
- **rappel la veille du match à 21h** (heure de Paris) : chaque joueur convoqué (équipes publiées) reçoit « ⚽ Demain, tu joues en Séniors A » avec adversaire, compétition, heure, domicile / extérieur, stade et rendez-vous de son équipe (match le dimanche → rappel le samedi à 21h). Une seule fois par joueur ; équipes publiées après 21h la veille : pas de rappel ;

Fonctionnement : chaque appareil s'enregistre dans `vest_abonnements` (`vest_abonner`). Les déclencheurs posent la
notification dans `vest_notifs` puis réveillent la fonction Supabase `vestiaire-push` (`pg_net`), qui envoie et
supprime les appareils désinscrits. Deux tâches `pg_cron` : `vest-rappel-lundi` (lundi 18h et 19h UTC, le SQL ne
garde que 20h à Paris, été comme hiver) et `vest-push` (toutes les 10 min, filet de sécurité).

Mise en place (une seule fois) :

1. Exécuter `supabase/vestiaire.sql` (active `pg_net` et `pg_cron`).
2. Supabase → **Edge Functions** → *Deploy a new function* → *Via Editor* : nom `vestiaire-push`, coller
   `supabase/functions/vestiaire-push/index.ts`, déployer. Dans ses réglages, **désactiver « Verify JWT »**
   (la fonction ne fait que vider la file : l'appeler n'envoie rien de plus).
3. Edge Functions → **Secrets** : `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
   La clé publique est aussi dans `src/data/supabase.json` (`vapid_public`) : les deux doivent correspondre.
   **La clé privée ne va jamais dans le dépôt.**

Changer de clés : générer une nouvelle paire (`npx web-push generate-vapid-keys`), mettre à jour les secrets et
`vapid_public`, puis chacun réactive les notifications (les anciens abonnements ne marchent plus :
`delete from public.vest_abonnements;`).

Suivi : `select * from public.vest_notifs order by id desc limit 20;` (colonne `envoyee_le`),
`select * from cron.job_run_details order by start_time desc limit 10;`, et les journaux de la fonction dans
Edge Functions → vestiaire-push → Logs.

## Administration (SQL Editor)

```sql
-- Ajouter un coach (slug de sa fiche membre : nom en minuscules, sans accents, avec des tirets)
insert into public.vest_coachs (groupe, membre) values ('seniors', 'jerome-colin');

-- Retirer un coach
delete from public.vest_coachs where groupe = 'seniors' and membre = 'mylan-richard';

-- Ouvrir le vestiaire à un autre groupe, avec ses équipes pour les compositions
insert into public.vest_groupes (slug, nom) values ('u17', 'U17');
insert into public.vest_equipes (slug, groupe, nom, ordre) values ('u17-a', 'u17', 'U17 A', 1), ('u17-b', 'u17', 'U17 B', 2);
```

Pour un autre groupe, il faut aussi adapter la page : son titre et la bannière des pages équipe, réglée dans `src/data/club.json` → `"vestiaire"`. Dès qu'il y a deux groupes, la page affiche des onglets pour passer de l'un à l'autre.

## Tester le SQL sans toucher à la base

Comme pour les pronos, le SQL se teste en local dans PGlite, avec des bouchons pour `auth.uid()` et le reste de Supabase. Points vérifiés :
- **Accès :** un visiteur ou un compte hors du groupe ne voit rien.
- **Demandes :** un joueur ne peut pas se valider seul.
- **Réponses :** elles sont refusées après le début de l'événement, et on ne répond pas à la place d'un autre.
- **Composition :** elle reste invisible des joueurs avant publication. Un joueur ne peut pas se placer lui-même, et un coach ne peut placer un joueur que dans une équipe du groupe.
- **Coachs :** seuls les coachs écrivent dans le fil et gèrent le planning.
- **Départ :** un joueur retiré perd l'accès.
- **Mise à jour :** la version précédente du script, déjà exécutée sur la base, est remplacée proprement.
