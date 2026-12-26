# Comptes membres et photos de profil (Supabase)

Le site reste statique (GitHub Pages). Les comptes, la validation et les photos sont gérés par [Supabase](https://supabase.com), appelé depuis le navigateur. Tant que `src/data/supabase.json` est vide, le site fonctionne sans comptes : les membres apparaissent avec leurs initiales.

## Fonctionnement

1. Un membre crée un compte (e-mail + mot de passe) sur `compte.html`, puis choisit son nom dans la liste.
2. Un administrateur valide la demande sur la même page (section « Administration »).
3. Le membre validé peut alors changer sa photo. Elle est recadrée en carré (512 px, JPEG) dans le navigateur, puis envoyée.
4. Sur toutes les pages, chaque pastille `.av[data-membre]` est remplacée par la photo du membre.

Un membre est identifié par le *slug* de son nom (`Émilie DAHERON` → `emilie-daheron`), calculé au build à partir des organigrammes et de l'encadrement des équipes. La même personne citée à plusieurs endroits a donc une seule photo. **Renommer quelqu'un dans les JSON change son slug** : sa photo et son compte ne lui sont plus rattachés.

La sécurité est entièrement appliquée par la base (règles RLS de `supabase/schema.sql`), pas par le JavaScript :

| Action | Qui |
|---|---|
| voir les photos | tout le monde |
| demander à être relié à un membre | tout compte connecté (statut « en attente ») |
| valider, refuser ou révoquer une demande | admins |
| déposer ou supprimer la photo d'un membre | le compte validé de ce membre (et les admins pour supprimer) |
| devenir admin | uniquement en SQL, depuis le tableau de bord Supabase |

## Mise en route (une seule fois)

1. Créer un projet sur supabase.com (offre gratuite).
2. **SQL Editor** → coller le contenu de `supabase/schema.sql` → **Run**.
3. **Authentication → URL Configuration** : *Site URL* = l'adresse du site publié ; ajouter aussi `http://localhost:8000/compte.html` dans *Redirect URLs* pour tester en local.
4. **Project Settings → API** : copier l'URL du projet et la clé publique (*publishable* ou *anon*) dans `src/data/supabase.json`. Cette clé est faite pour être publique ; ne jamais y mettre la clé *secret* / *service_role*.
5. Rebuild (`py -m builder.build`), créer son propre compte sur `compte.html`, puis se déclarer admin dans **SQL Editor** :

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'adresse@exemple.fr';
   ```

6. Pour se relier soi-même à sa fiche : choisir son nom sur `compte.html`, puis valider sa propre demande dans la section Administration.

## Limites connues

- Supabase envoie les e-mails de confirmation avec un quota réduit sur l'offre gratuite ; pour un usage régulier, configurer un SMTP (Authentication → SMTP Settings).
- Le projet gratuit est mis en pause après une semaine sans activité ; il se réactive depuis le tableau de bord.

## Agenda : les affiches (`supabase/agenda.sql`)

Les admins publient des affiches d'événements (loto, fête du club, tournois…) sur `compte.html`, dans le bloc « Agenda : les affiches ». On indique un titre et la date de l'événement, puis une ou plusieurs images : plusieurs fichiers choisis d'un coup donnent plusieurs affiches avec le même titre et la même date.

- **Préparation des images :** elles sont réduites dans le navigateur (1600 px au plus, JPEG) sans être recadrées, pour que le texte reste lisible.
- **Affichage :** sur l'accueil, dans « À l'affiche », jusqu'au jour de l'événement inclus. Une affiche seule est mise en grand, avec un compte à rebours ; plusieurs défilent côte à côte. Un clic ouvre l'affiche en plein écran.
- **Affiches passées :** elles restent dans la liste admin (grisées) jusqu'à leur suppression.
- **Sécurité :** tout le monde peut lire les affiches ; seuls les comptes de `public.admins` peuvent en ajouter, en modifier ou en supprimer. C'est appliqué par la base et par le stockage.

**Mise en route :** SQL Editor → coller `supabase/agenda.sql` → Run (une seule fois).

## Actualités (`supabase/actualites.sql`)

Les admins publient de courts articles sur `compte.html`, dans le bloc « Actualités » : un titre, un texte (une ligne vide sépare deux paragraphes) et une photo facultative, réduite dans le navigateur (1600 px au plus, JPEG). Chaque actualité peut être modifiée (titre, texte, photo remplacée) ou supprimée.

- **Affichage :** les 3 dernières en cartes sur l'accueil (section « Actualités », masquée s'il n'y en a aucune) ; toutes, en entier, sur `actualites.html`. Une carte mène à l'article (`actualites.html#a-<id>`).
- **Sécurité :** tout le monde lit les actualités ; seuls les comptes de `public.admins` publient, modifient ou suppriment, dans la base comme dans le stockage (bucket public `actualites`).

**Mise en route :** SQL Editor → coller `supabase/actualites.sql` → Run (une seule fois).
