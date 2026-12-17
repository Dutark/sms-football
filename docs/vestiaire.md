# Vestiaire (Séniors A, B et C)

La page `vestiaire.html` est l'espace privé de chaque équipe, sur le modèle d'une appli de gestion d'équipe :

- **Planning :** séances, matchs et activités, avec une option de répétition chaque semaine. Chaque événement est soit pour **tous les Séniors** (le choix par défaut : par exemple un entraînement commun, où tous les joueurs des A, B et C répondent sur le même événement), soit pour une seule équipe (un match, par exemple).
- **Présences :** chaque joueur répond présent ou absent, avec un commentaire facultatif. Tout le monde voit qui vient.
- **Composition des équipes :** pour un match, les joueurs répondent « disponible » ou « indisponible ».
  - Le coach clique sur **Faire les équipes** et place chaque joueur en A, B ou C. Par exemple, on crée un seul événement « Matchs du week-end » pour tous les Séniors, avec les trois rencontres dans les infos.
  - Les joueurs ne voient la composition qu'une fois le coach passé sur **Publier les équipes**. Chacun voit alors « Tu joues en Séniors B » et les listes des trois équipes.
- **Fil d'actualité :** un fil commun à toutes les équipes du vestiaire (Séniors A, B et C). Les coachs y écrivent, tous les joueurs validés le lisent.
- **Effectif :** demandes d'accès, coachs et joueurs.

Rien n'est public. Il faut être connecté et membre de l'équipe pour voir quoi que ce soit.

## Qui fait quoi

| Rôle | Comment on l'obtient | Ce qu'il peut faire |
|---|---|---|
| Coach | fiche membre listée dans `vest_coachs`, avec un compte **validé** relié à cette fiche (page Mon compte) | créer, modifier et supprimer les événements ; composer et publier les équipes d'un match ; écrire et supprimer dans le fil ; valider, refuser ou retirer des joueurs |
| Joueur | n'importe quel compte du site : il demande à rejoindre l'équipe sur la page, puis un coach valide la demande | voir le planning, le fil et l'effectif ; répondre pour lui-même jusqu'au début de l'événement ; quitter l'équipe |
| Autres comptes | — | voir la liste des équipes et faire une demande |

Coachs au départ : **Thibaud MOUCHET** et **Mylan RICHARD**, sur les trois équipes.

Toutes ces règles sont appliquées par la base, par les règles RLS de `supabase/vestiaire.sql`. Le navigateur ne fait qu'afficher ce que la base autorise. L'auteur et la date des messages et des événements sont fixés par le serveur.

## Mise en route (une seule fois)

1. **Supabase → SQL Editor :** coller le contenu de `supabase/vestiaire.sql`, puis **Run**. Le script peut être relancé sans risque.
2. **Comptes des coachs :** chaque coach se connecte sur la page **Mon compte**, demande le lien avec sa fiche (« Thibaud MOUCHET », « Mylan RICHARD »), puis un admin valide la demande.
3. **Authentication → URL Configuration → Redirect URLs :** ajouter l'adresse de `vestiaire.html` sur le site publié, et `http://localhost:8000/vestiaire.html` pour les tests en local.
4. **Joueurs :** leur envoyer le lien de la page, par exemple `vestiaire.html#seniors-a`. Chacun crée un compte, fait sa demande, et le coach la valide dans l'onglet **Effectif**.

## Administration (SQL Editor)

```sql
-- Ajouter un coach (slug de sa fiche membre : nom en minuscules, sans accents, avec des tirets)
insert into public.vest_coachs (equipe, membre) values ('seniors-b', 'jerome-colin');

-- Retirer un coach
delete from public.vest_coachs where equipe = 'seniors-b' and membre = 'mylan-richard';

-- Ouvrir le vestiaire à une autre équipe : la créer ici, puis ajouter son slug
-- dans src/data/club.json → "vestiaire" (onglet sur la page, bannière sur la page équipe)
insert into public.vest_equipes (slug, nom) values ('u17-a', 'U17 A');
```

## Tester le SQL sans toucher à la base

Comme pour les pronos, le SQL se teste en local dans PGlite, avec des bouchons pour `auth.uid()` et le reste de Supabase. Points vérifiés :
- **Accès :** un visiteur ou un compte hors de l'équipe ne voit rien.
- **Demandes :** un joueur ne peut pas se valider seul.
- **Réponses :** elles sont refusées après le début de l'événement, et on ne répond pas à la place d'un autre.
- **Coachs :** seuls les coachs écrivent dans le fil et gèrent le planning.
- **Messages :** l'auteur est forcé par le serveur.
- **Départ :** un joueur retiré perd l'accès.
