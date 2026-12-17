# Vestiaire (Séniors)

La page `vestiaire.html` est l'espace privé des Séniors, sur le modèle d'une appli de gestion d'équipe.

Les joueurs appartiennent au **groupe Séniors**, pas à une équipe. Un joueur de C peut jouer en B une semaine et revenir en C la suivante. Les équipes A, B et C n'existent qu'au moment de composer un match.

- **Planning :** séances, matchs et activités, avec une option de répétition chaque semaine.
- **Présences :** chaque joueur répond présent ou absent, avec un commentaire facultatif. Pour un match, les boutons deviennent « disponible » ou « indisponible ». Tout le monde voit les réponses.
- **Composition des équipes :** pour un match, par exemple un événement « Matchs du week-end » avec les trois rencontres dans les infos, le coach clique sur **Faire les équipes**. Il place chaque joueur en A, B ou C d'un clic, les disponibles en premier.
  - Les joueurs ne voient la composition qu'après **Publier les équipes**. Chacun voit alors « Tu joues en Séniors B » et les listes des trois équipes.
- **Fil d'actualité :** les messages des coachs à tous les Séniors.
- **Effectif :** demandes d'accès, coachs et joueurs.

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
