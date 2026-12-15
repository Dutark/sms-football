# -*- coding: utf-8 -*-
"""Données du site SMS Football L'Herbergement (reprises du site historique smsfootball.fr)."""

CLUB = {
    "nom": "SMS Football",
    "ville": "L'Herbergement",
    "facebook": "https://fr-fr.facebook.com/SMSFOOTBALL85/",
    "instagram": "https://www.instagram.com/smsfootball85",
    "boutique": "https://www.espace-des-marques-clubs.com/35-sms-football-l-herbergement",
    "scorenco": "https://scorenco.com/football/clubs/sms-football-l-herbergement/",
    "semaine_widget": "https://widgets.scorenco.com/week-events/39059",
    "description": "Site officiel du club de football SMS L'Herbergement : équipes, résultats, organigrammes, sponsors et bénévoles.",
}

# (slug, libellé menu, widget Score'n'co, famille, lignes d'encadrement)
W_TEAM = "https://widgets.scorenco.com/team/%s"
W_OLD = "https://scorenco.com/widget/%s/?auto_height=true"

FAMILLES = [
    ("seniors", "Séniors", "Football à 11, du championnat de district aux loisirs."),
    ("groupement", "Groupement", "Les catégories U13 à U18, en groupement."),
    ("ecole", "École de foot", "De 6 à 13 ans : on apprend, on joue, on s'amuse."),
]

EQUIPES = [
    dict(slug="seniors-a", nom="Séniors A", niveau="D1", famille="seniors", widget=W_TEAM % "48907",
         staff=[("Thibaud MOUCHET", "Responsable Séniors et coach", "06 67 62 78 09"),
                ("Lilian CHEREL", "Dirigeant", ""), ("Mickaël RIVAUD", "Dirigeant", ""),
                ("Lucien ORIEUX", "Dirigeant", ""), ("Pierre TOURNEUX", "Dirigeant", "")]),
    dict(slug="seniors-b", nom="Séniors B", niveau="D4", famille="seniors", widget=W_TEAM % "56079",
         staff=[("Didier TINTAUD", "Coach", ""), ("Romain MOCQUET", "Dirigeant", ""),
                ("Sébastien BROHON", "Dirigeant", "")]),
    dict(slug="seniors-c", nom="Séniors C", niveau="D5", famille="seniors", widget=W_TEAM % "37232", staff=[]),
    dict(slug="seniors-f", nom="Séniors F", niveau="D2", famille="seniors", widget=W_TEAM % "157002",
         staff=[("Fabien GROLLEAU", "Responsable et coach", "06 35 20 97 60"),
                ("Temes LATOUCHE", "Coach adjoint", ""), ("Jonathan LOISEAU", "Dirigeant", ""),
                ("Manon DENOUE", "Dirigeante", "")]),
    dict(slug="loisirs", nom="Loisirs", niveau="", famille="seniors", widget=None,
         staff=[("Julien GRELIER", "Responsable", "")]),
    dict(slug="u18-a", nom="U18 A", niveau="D2", famille="groupement", widget=W_OLD % "63626c1452c47d090c59b40f",
         staff=[("Cyril DELACOUR", "Éducateur", ""), ("Jean-Michel SOULARD", "Éducateur", "")]),
    dict(slug="u18-b", nom="U18 B", niveau="D3", famille="groupement", widget=W_OLD % "636ea9bf787d6209d3ff9f7c",
         staff=[("Martin CLOCHARD", "Éducateur", ""), ("Manoël GALLOT", "Éducateur", ""),
                ("Temes LATOUCHE", "Éducateur", "")]),
    dict(slug="u15-a", nom="U15 A", niveau="D1", famille="groupement", widget=W_OLD % "636eaabb53781809d333d66c",
         staff=[("Thibaud VERDON", "Responsable technique", "06 10 56 13 83"), ("Geoffrey BABIN", "Éducateur", "")]),
    dict(slug="u15-b", nom="U15 B", niveau="D3", famille="groupement", widget=W_OLD % "636eaaf8169c6709d5186921",
         staff=[("David PRIOUL", "Éducateur", ""), ("Emmanuel CLEMENT", "Éducateur", "")]),
    dict(slug="u15-f", nom="U15 F", niveau="D1", famille="groupement", widget=W_OLD % "63d910a1852c8909c412f2f7", staff=[]),
    dict(slug="u13-f", nom="U13 F", niveau="DS", famille="groupement", widget=W_OLD % "63d911679b8d1d09cbcf4fe2",
         staff=[("Sébastien DAHERON", "Éducateur", "06 22 04 51 37"), ("Lisa GUILLOTON", "Éducatrice", "")]),
    dict(slug="u13-a", nom="U13 A", niveau="D2", famille="ecole", widget=W_OLD % "635fc260124e21659bbf4d0c",
         staff=[("Sébastien BROHON", "Éducateur", ""), ("Emmanuel CLEMENT", "Éducateur", ""),
                ("Benoit PAVAGEAU", "Éducateur", "")]),
    dict(slug="u13-b", nom="U13 B", niveau="D4", famille="ecole", widget=W_OLD % "635fc26abf285d09d3129da7",
         staff=[("Sébastien BROHON", "Éducateur", ""), ("Emmanuel CLEMENT", "Éducateur", ""),
                ("Benoit PAVAGEAU", "Éducateur", "")]),
    dict(slug="u11-a", nom="U11 A", niveau="N2", famille="ecole", widget=None,
         staff=[("Basile POTIER", "Éducateur U10/U11", ""), ("Romain DENIEUL", "Éducateur U10/U11", ""),
                ("Benoit PORTIER", "Éducateur U10/U11", ""), ("Stéphane COUILLAUD", "Éducateur U10/U11", ""),
                ("Anthony MOINARD", "Éducateur U10/U11", ""), ("Éric PETIOT", "Éducateur U10/U11", ""),
                ("Clovis BOUTET", "Éducateur U10/U11", "")]),
    dict(slug="u11-b", nom="U11 B", niveau="N4", famille="ecole", widget=None,
         staff=[("Basile POTIER", "Éducateur U10/U11", ""), ("Romain DENIEUL", "Éducateur U10/U11", ""),
                ("Benoit PORTIER", "Éducateur U10/U11", ""), ("Stéphane COUILLAUD", "Éducateur U10/U11", ""),
                ("Anthony MOINARD", "Éducateur U10/U11", ""), ("Éric PETIOT", "Éducateur U10/U11", ""),
                ("Clovis BOUTET", "Éducateur U10/U11", "")]),
    dict(slug="u8-u9", nom="U8/U9", niveau="", famille="ecole", widget=None,
         staff=[("Mathis MABIT", "Éducateur", ""), ("Lorenzo BROHON", "Éducateur", ""),
                ("Nathan DENIS", "Éducateur", ""), ("Maxime MACE", "Éducateur", ""),
                ("Julien MINGUET", "Éducateur", "")]),
    dict(slug="u6-u7", nom="U6/U7", niveau="", famille="ecole", widget=None,
         staff=[("Mathis MABIT", "Éducateur", ""), ("Romain DENIEUL", "Éducateur", ""),
                ("Pauline SIMONNEAU", "Éducatrice", ""), ("Laurie GAUTHIER", "Éducatrice", ""),
                ("Manon DENOUE", "Éducatrice", "")]),
]

SAISON = "2022-23"

# Organigrammes (transcrits depuis les visuels de la saison 2022-23)
BUREAU = [
    ("Présidence", [("Corentin MERIEAU", "Président", "06 10 26 51 70"),
                    ("Frédéric BELOIN", "Vice-président", "06 22 62 24 05")]),
    ("Secrétariat", [("Emilie DAHERON", "Secrétaire", "06 29 61 21 66"),
                     ("Hélène BOISSEAU", "Secrétaire adjointe", "")]),
    ("Trésorerie", [("Vincent RAVELEAU", "Trésorier", "")]),
    ("Membres", [(n, "Membre", "") for n in [
        "Logane CRABEIL", "Martin CLOCHARD", "Lilian CHEREL", "Alexis DOUAUD",
        "Romain DENIEUL", "Benoit PAVAGEAU", "Jean-Michel SOULARD"]]),
]

COMMISSIONS = [
    ("Com' Traceurs", [(n, "", "") for n in [
        "Marcel BELOIN", "Jean-Pierre MINGUET", "Joël BAREAU", "Gaby CAILLAUD", "Luc RAMBAUD",
        "Bernard LOUINEAU", "Christian LEBRETON", "Jean-Paul NEAU", "Pierre LOIRET", "Jean-Louis PAVAGEAU"]]),
    ("Com' Arbitrage", [("Sébastien BOISSEAU", "Responsable", "06 24 61 45 78")] + [(n, "", "") for n in [
        "Ethan BOISSEAU", "Emilie DAHERON", "Myriam BROCHARD", "Dimitri BRAMIN", "Bruno GOURAUD"]]),
    ("Com' Sponsors", [("Frédéric BELOIN", "Responsable", "06 22 62 24 05")] + [(n, "", "") for n in [
        "Patrice CHAPELEAU", "Christophe ROBERT", "Manoël GALLOT", "Florent BRAUD",
        "Martin CLOCHARD", "Simon FINOT"]]),
    ("Com' Com", [("Logane CRABEIL", "Responsable", "06 78 71 21 09")] + [(n, "", "") for n in [
        "Benoit PAVAGEAU", "Carla PAVAGEAU", "Pauline SIMONNEAU", "Tom POTIER", "Elodie DELAVAUD"]]),
    ("Com' Fête", [("Lilian CHEREL", "Responsable", "06 65 90 55 99"),
                   ("Amandine JOUINEAU", "Responsable bar", "06 30 59 57 89")] + [(n, "", "") for n in [
        "Mickael RIVAUD", "Cyril Epaulais", "Tom POTIER", "Romain GIRAUD", "Gaëtan MANGONE",
        "Samuel MACE", "Jean-Michel SOULARD", "Christophe BRAMIN", "Samuel AIRIEAU"]]),
]

SPORTIF = [
    ("Direction", [("Corentin MERIEAU", "Président", "06 10 26 51 70"),
                   ("Frédéric BELOIN", "Vice-président", "06 22 62 24 05")]),
    ("Arbitrage", [("Sébastien BOISSEAU", "Référent arbitrage", "")] + [(n, "Arbitre", "") for n in [
        "Sébastien BOISSEAU", "Ethan BOISSEAU", "Bruno GOURAUD", "Dimitri BRAMIN"]]),
    ("Séniors", [("Thibaud MOUCHET", "Séniors A · responsable Séniors et coach", "06 67 62 78 09"),
                 ("Lilian CHEREL", "Séniors A · dirigeant", ""), ("Mickaël RIVAUD", "Séniors A · dirigeant", ""),
                 ("Lucien ORIEUX", "Séniors A · dirigeant", ""), ("Pierre TOURNEUX", "Séniors A · dirigeant", ""),
                 ("Didier TINTAUD", "Séniors B · coach", ""), ("Romain MOCQUET", "Séniors B · dirigeant", ""),
                 ("Sébastien BROHON", "Séniors B · dirigeant", ""), ("Julien GRELIER", "Loisirs · responsable", ""),
                 ("Fabien GROLLEAU", "Féminines · responsable et coach", "06 35 20 97 60"),
                 ("Temes LATOUCHE", "Féminines · coach adjoint", ""), ("Jonathan LOISEAU", "Féminines · dirigeant", ""),
                 ("Manon DENOUE", "Féminines · dirigeante", "")]),
    ("Jeunes — direction technique", [("Jean-François MARTIN", "Responsable technique jeunes", "06 12 16 75 06"),
                                       ("Mathis MABIT", "Stagiaire BPJEPS APT", "")]),
    ("Foot à 11", [("Hélène BOISSEAU", "Responsable administrative", "06 30 92 38 28"),
                   ("Frédéric BELOIN", "Responsable Herbergement", "06 22 62 24 05"),
                   ("Yohan GUILLOTON", "Responsable technique", ""),
                   ("Cyril DELACOUR", "U18 A", ""), ("Jean-Michel SOULARD", "U18 A", ""),
                   ("Martin CLOCHARD", "U18 B", ""), ("Manoël GALLOT", "U18 B", ""), ("Temes LATOUCHE", "U18 B", ""),
                   ("Thibaud VERDON", "Responsable technique · U15 A", "06 10 56 13 83"),
                   ("Geoffrey BABIN", "U15 A", ""), ("David PRIOUL", "U15 B", ""), ("Emmanuel CLEMENT", "U15 B", "")]),
    ("Foot à 8", [("Sébastien BROHON", "U13 garçons", ""), ("Emmanuel CLEMENT", "U13 garçons", ""),
                  ("Benoit PAVAGEAU", "U13 garçons", ""),
                  ("Sébastien DAHERON", "U13 féminines", "06 22 04 51 37"), ("Lisa GUILLOTON", "U13 féminines", "")] +
                 [(n, "U10/U11", "") for n in ["Basile POTIER", "Romain DENIEUL", "Benoit PORTIER",
                  "Stéphane COUILLAUD", "Anthony MOINARD", "Éric PETIOT", "Clovis BOUTET"]]),
    ("Foot à 5 et à 3", [(n, "U8/U9", "") for n in ["Mathis MABIT", "Lorenzo BROHON", "Nathan DENIS",
                         "Maxime MACE", "Julien MINGUET"]] +
                        [(n, "U6/U7", "") for n in ["Mathis MABIT", "Romain DENIEUL", "Pauline SIMONNEAU",
                         "Laurie GAUTHIER", "Manon DENOUE"]]),
]

BENEVOLES_TITRE = "Un terrain aux petits oignons"
BENEVOLES_TEXTE = [
    "Au-delà de l'entretien régulier effectué par la mairie (tonte, sablage, entretien des abords, des vestiaires…), nos traceurs ne se limitent pas à tirer les cordeaux.",
    "Non, ils ne ramassent pas les champignons, mais arrachent une à une les mauvaises herbes, notamment le plantain qui, avec ses larges feuilles, étouffe la pelouse.",
    "Un travail précieux qui permet de maintenir une belle pelouse sur notre terrain A.",
    "Merci aux travailleurs de l'ombre !",
]
BENEVOLES_PHOTOS = ["1-1024x743.jpg", "2-1024x709.jpg", "3-1024x734.jpg", "4-906x1024.jpg"]
