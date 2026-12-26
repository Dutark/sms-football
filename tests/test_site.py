"""Vérifie que le site généré est complet et sans lien interne cassé."""
import base64
import hashlib
import re
from pathlib import Path

import pytest

import json

from builder.build import ROOT, SRC, arbre, build, collect_membres, load_data, scorenco_equipes, slug

DIST = None


@pytest.fixture(scope="module")
def dist():
    return build()


def test_toutes_les_pages_existent(dist):
    data = load_data()
    attendues = {"index", "equipes", "organigrammes", "sponsors", "benevoles", "compte", "pronostics", "appli", "vestiaire", "boutique", "actualites", "404"}
    attendues |= {f'equipe-{t["slug"]}' for t in data["equipes"]}
    assert attendues <= {p.stem for p in dist.glob("*.html")}


def test_liens_internes_valides(dist):
    for page in dist.glob("*.html"):
        html = page.read_text(encoding="utf-8")
        for cible in re.findall(r'(?:href|src)="([^"#:?]+)(?:[?#][^"]*)?"', html):
            assert (dist / cible).exists(), f"{page.name} : lien cassé vers {cible}"


def test_ancres_valides(dist):
    for page in dist.glob("*.html"):
        for cible, ancre in re.findall(r'href="([^"#:]+\.html)#([^"]+)"', page.read_text(encoding="utf-8")):
            assert f'id="{ancre}"' in (dist / cible).read_text(encoding="utf-8"), f"{page.name} -> {cible}#{ancre}"


def test_logos_sponsors_presents():
    for s in load_data()["sponsors"]:
        assert (SRC / "assets" / "sponsors" / s["fichier"]).exists(), s["fichier"]


def test_slugs_equipes_uniques_et_familles_connues():
    d = load_data()
    slugs = [t["slug"] for t in d["equipes"]]
    assert len(slugs) == len(set(slugs))
    assert {t["famille"] for t in d["equipes"]} <= {f["id"] for f in d["familles"]}


def test_pas_de_variable_non_rendue(dist):
    for page in dist.glob("*.html"):
        assert "{{" not in page.read_text(encoding="utf-8"), page.name


def test_slug_unifie_les_variantes_d_ecriture():
    assert slug("Émilie DAHERON") == slug("Emilie DAHERON") == "emilie-daheron"
    assert slug("Jean Michel SOULARD") == slug("Jean-Michel SOULARD") == "jean-michel-soulard"


def test_avatars_pointent_vers_des_membres_connus(dist):
    membres = collect_membres(load_data())
    assert all(m["nom"] and m["roles"] for m in membres.values())
    for page in dist.glob("*.html"):
        for s in re.findall(r'data-membre="([^"]*)"', page.read_text(encoding="utf-8")):
            assert s in membres and re.fullmatch(r"[a-z0-9-]+", s), f"{page.name} : {s}"


def test_schema_supabase_protege_les_tables():
    sql = (ROOT / "supabase" / "schema.sql").read_text(encoding="utf-8")
    for table in ("comptes", "admins", "avatars"):
        assert f"alter table public.{table}" in sql and "enable row level security" in sql, table


def test_config_supabase_complete():
    cfg = json.loads((SRC / "data" / "supabase.json").read_text(encoding="utf-8"))
    assert set(cfg) <= {"url", "cle_publique", "vapid_public"}
    assert bool(cfg["url"]) == bool(cfg["cle_publique"]), "url et cle_publique vont ensemble"
    # Clé PUBLIQUE des notifications (65 octets, commence par 0x04) : jamais la clé privée (32 octets)
    if cfg.get("vapid_public"):
        cle = base64.urlsafe_b64decode(cfg["vapid_public"] + "==")
        assert len(cle) == 65 and cle[0] == 4, "vapid_public doit être la clé publique"


def test_correspondance_scorenco():
    d = load_data()
    ids = [i for t in d["equipes"] for i in t["scorenco"]]
    assert all(isinstance(i, int) for i in ids)
    assert len(ids) == len(set(ids)), "une équipe Score'n'co reliée à deux pages"
    assert not set(map(str, ids)) & set(d["club"]["scorenco_noms"]), "équipe à la fois reliée et nommée à part"
    carte = scorenco_equipes(d)
    assert carte["20721"] == {"nom": "Séniors A", "href": "equipe-seniors-a.html"}
    for cle in ("scorenco_api_semaine", "scorenco_api_classement"):
        assert d["club"][cle].startswith("https://cache.scorenco.com/"), cle


def test_arbre_organigramme():
    """Organigramme en arbre : responsables en haut, membres rangés par équipe, personne perdu."""
    g = {"titre": "Foot à 11", "membres": [
        {"nom": "A", "role": "Responsable", "tel": ""},
        {"nom": "B", "role": "U18 A", "tel": ""},
        {"nom": "C", "role": "Responsable technique · U15 A", "tel": ""},
        {"nom": "D", "role": "Séniors A · dirigeant", "tel": ""},
    ]}
    a = arbre(g)
    assert [p["nom"] for p in a["tetes"][0]] == ["A"]
    assert {b["titre"]: [m["nom"] for m in b["membres"]] for b in a["branches"]} == {
        "U18 A": ["B"], "U15 A": ["C"], "Séniors A": ["D"]}
    for k, o in load_data()["organigrammes"].items():
        if k != "saison":
            for grp in o["groupes"]:
                t = arbre(grp)
                n = sum(map(len, t["tetes"])) + sum(len(b["membres"]) for b in t["branches"])
                assert n == len(grp["membres"]), grp["titre"]


def test_clubs_groupement():
    """Les clubs de groupement sont des identifiants Score'n'co et apparaissent dans les pages de matchs."""
    club = load_data()["club"]
    assert all(isinstance(c, int) for c in club.get("scorenco_clubs_associes", []))
    build()
    html = (ROOT / "dist" / "equipe-seniors-f.html").read_text(encoding="utf-8")
    attendu = ",".join(map(str, [club["scorenco_club_id"], *club.get("scorenco_clubs_associes", [])]))
    assert f'data-club="{attendu}"' in html


def test_pronos_appli_installable(dist):
    """Appli Pronos : manifeste valide avec ses icônes, service worker à la racine, page reliée au manifeste."""
    manifeste = json.loads((dist / "manifest.webmanifest").read_text(encoding="utf-8"))
    assert (dist / manifeste["start_url"]).exists()
    for icone in manifeste["icons"]:
        assert (dist / icone["src"]).exists(), icone["src"]
    assert {i["sizes"] for i in manifeste["icons"]} >= {"192x192", "512x512"}
    assert (dist / "sw.js").exists()
    html = (dist / "pronostics.html").read_text(encoding="utf-8")
    assert 'rel="manifest"' in html and "assets/pronos.js" in html
    club = load_data()["club"]
    assert f'data-equipe="{club["pronos"]["team_id"]}"' in html
    equipe = (dist / f'equipe-{club["pronos"]["equipe"]}.html').read_text(encoding="utf-8")
    assert ('href="pronostics.html"' in equipe) == club["modules"]["pronos"]


def test_pronos_forme_des_equipes(dist):
    """Pronos : la forme des équipes vient des API publiques de Score'n'co, dont les adresses sont dans la page."""
    club = load_data()["club"]
    html = (dist / "pronostics.html").read_text(encoding="utf-8")
    assert f'data-club="{club["scorenco_club_id"]}"' in html
    assert f'data-api-semaine="{club["scorenco_api_semaine"]}"' in html
    assert f'data-api-classement="{club["scorenco_api_classement"]}"' in html
    assert "pm-forme" in (dist / "assets" / "pronos.js").read_text(encoding="utf-8")


def test_pronos_securite_sql():
    """Le jeu repose sur la base : RLS partout, pronostics fermés au coup d'envoi, synchro réservée."""
    sql = (ROOT / "supabase" / "pronos.sql").read_text(encoding="utf-8")
    for table in ("pronos_equipes", "pronos_matchs", "pronos_joueurs", "pronostics"):
        assert f"alter table public.{table:<14} enable row level security" in sql or f"alter table public.{table} enable row level security" in sql, table
    assert sql.count("public.pronos_ouvert(match_id)") >= 4  # lecture, ajout, modification, retrait
    assert "coup_envoi > now()" in sql
    assert "revoke all on function public.pronos_sync() from public, anon" in sql
    # Les matchs ne sont modifiables que par la synchro : aucune écriture accordée aux visiteurs
    assert "grant select on public.pronos_equipes, public.pronos_matchs to anon, authenticated;" in sql


def test_page_appli(dist):
    """Page de téléchargement : QR code présent, lien public cohérent, installable (manifeste + service worker)."""
    club = load_data()["club"]
    assert club["site_url"].startswith("https://") and club["site_url"].endswith("/")
    html = (dist / "appli.html").read_text(encoding="utf-8")
    assert f'{club["site_url"]}appli.html' in html
    assert 'rel="manifest"' in html and "assets/appli.js" in html
    assert (dist / "assets" / "img" / "qr-appli.svg").exists()
    manifeste = json.loads((dist / "manifest.webmanifest").read_text(encoding="utf-8"))
    for raccourci in manifeste.get("shortcuts", []):
        assert (dist / raccourci["url"].split("#")[0]).exists()
    # Lien dans le pied de page, sauf si le module Pronos est masqué
    assert ('href="appli.html"' in (dist / "index.html").read_text(encoding="utf-8")) == club["modules"]["pronos"]


def test_pas_de_debordement_horizontal(dist):
    """Aucun élément positionné au-delà de l'écran : sur iPhone, Safari laisserait dézoomer et la page deviendrait minuscule."""
    css = (dist / "assets" / "style.css").read_text(encoding="utf-8")
    # (un léger décalage dans un bloc overflow:hidden, comme le filigrane de l'accueil, reste permis)
    assert not re.search(r"(left|right)\s*:\s*-(\d+vmax|\d{2,}vw)", css), "décalage hors écran : utiliser left:50%;width:100vw;transform:translateX(-50%)"
    assert "main{overflow-x:clip}" in css.replace(" ", "")


def test_agenda_affiches(dist):
    """Agenda : bloc présent sur l'accueil, formulaire réservé aux admins, écriture admin seulement côté base."""
    html = (dist / "index.html").read_text(encoding="utf-8")
    assert 'id="agenda"' in html and "assets/agenda.js" in html
    assert 'id="f-affiche"' in (dist / "compte.html").read_text(encoding="utf-8")
    sql = (ROOT / "supabase" / "agenda.sql").read_text(encoding="utf-8")
    assert "alter table public.affiches enable row level security" in sql
    for regle in ("affiches: ajout admin", "affiches: modification admin", "affiches: suppression admin", "affiches: depot admin"):
        bloc = sql.split(f'"{regle}"')[-1].split(";")[0]
        assert "public.est_admin()" in bloc, regle


def test_vestiaire_appli_notifications(dist):
    """Vestiaire installable et notifié : manifeste, service worker push, abonnements protégés."""
    manifeste = json.loads((dist / "manifest-vestiaire.webmanifest").read_text(encoding="utf-8"))
    assert manifeste["start_url"] == "vestiaire.html" and manifeste["id"] != "pronostics.html"
    for icone in manifeste["icons"]:
        assert (dist / icone["src"]).exists(), icone["src"]
    html = (dist / "vestiaire.html").read_text(encoding="utf-8")
    assert 'href="manifest-vestiaire.webmanifest"' in html and 'id="b-vs-notifs"' in html
    sw = (dist / "sw.js").read_text(encoding="utf-8")
    assert "addEventListener('push'" in sw and "addEventListener('notificationclick'" in sw
    sql = (ROOT / "supabase" / "vestiaire.sql").read_text(encoding="utf-8")
    # Photos : bucket privé, table protégée
    assert "values ('vestiaire', 'vestiaire', false," in sql
    assert "alter table public.vest_photos enable row level security" in sql
    for table in ("vest_abonnements", "vest_notifs"):
        assert f"alter table public.{table} enable row level security" in sql, table
    assert "revoke all on public.vest_notifs from anon, authenticated;" in sql
    assert "to service_role;" in sql and "'0 18,19 * * 1'" in sql
    # Composition publiée : une notification par joueur, sans fonction à redéployer (cible « joueur:<id> »)
    assert "after update of compo_publiee on public.vest_evenements" in sql
    assert "p_cible = 'joueur:' || j.user_id" in sql
    fonction = (ROOT / "supabase" / "functions" / "vestiaire-push" / "index.ts").read_text(encoding="utf-8")
    assert 'env("VAPID_PRIVATE_KEY")' in fonction and "PRIVATE KEY-----" not in fonction


def test_vestiaire(dist):
    """Vestiaire : page réservée (rien de public côté base), coachs déclarés en SQL, lien depuis les pages équipe."""
    club = load_data()["club"]
    html = (dist / "vestiaire.html").read_text(encoding="utf-8")
    assert "assets/vestiaire.js" in html and 'id="vest-app"' in html
    for e in club["vestiaire"]:  # lien depuis les pages équipe, sauf si le module est masqué
        assert ('href="vestiaire.html"' in (dist / f"equipe-{e}.html").read_text(encoding="utf-8")) == club["modules"]["vestiaire"]
    sql = (ROOT / "supabase" / "vestiaire.sql").read_text(encoding="utf-8")
    tables = ("vest_groupes", "vest_equipes", "vest_coachs", "vest_joueurs", "vest_evenements", "vest_reponses",
              "vest_convocations", "vest_messages")
    for t in tables:
        assert re.search(rf"alter table public\.{t}\s+enable row level security", sql), t
    # Aucun droit pour les visiteurs non connectés
    assert not re.search(r"grant [^;]*to anon", sql)
    # Les coachs ne s'ajoutent qu'en SQL : aucune écriture accordée sur vest_coachs
    assert "grant select on public.vest_groupes, public.vest_equipes, public.vest_coachs to authenticated;" in sql
    assert "vest_coachs: ajout" not in sql
    # Réponses fermées au début de l'événement, auteur des messages fixé par le serveur
    assert "e.debut > now()" in sql and "new.auteur := auth.uid()" in sql
    slugs = set(collect_membres(load_data()))
    coachs = re.findall(r"\('seniors', '([a-z0-9-]+)'\)", re.search(r"insert into public\.vest_coachs .*", sql).group(0))
    assert coachs and set(coachs) <= slugs, coachs


def test_mode_sombre(dist):
    """Mode sombre : thème posé dans <head> avant l'affichage, bouton sur toutes les pages, palette sombre dans le CSS."""
    for page in ["index.html", "pronostics.html", "vestiaire.html", "appli.html"]:
        html = (dist / page).read_text(encoding="utf-8")
        assert html.index("dataset.theme") < html.index("</head>"), page
        assert 'class="theme-btn"' in html, page
    css = (dist / "assets" / "style.css").read_text(encoding="utf-8")
    assert ":root[data-theme=dark]{" in css and "--surf:" in css


def test_css_js_versionnes(dist):
    """Les liens CSS/JS portent l'empreinte de leur contenu : jamais d'ancienne version gardée en cache."""
    html = (dist / "index.html").read_text(encoding="utf-8")
    for nom in ["assets/style.css", "assets/site.js"]:
        v = re.search(re.escape(nom) + r'\?v=([0-9a-f]{10})"', html)
        assert v, nom
        assert hashlib.sha256((dist / nom).read_bytes()).hexdigest().startswith(v.group(1))


def test_vitrine_boutique(dist):
    articles = load_data()["boutique"]["articles"]
    assert articles
    page = (dist / "boutique.html").read_text(encoding="utf-8")
    for a in articles:
        assert (SRC / "assets" / "img" / a["image"]).is_file()
        assert a["lien"].startswith("https://") and f'href="{a["lien"]}"' in page
    accueil = (dist / "index.html").read_text(encoding="utf-8")
    assert accueil.count('class="art"') == 4 and 'href="boutique.html"' in accueil


def test_apercus_de_partage(dist):
    site = load_data()["club"]["site_url"]
    for page in dist.glob("*.html"):
        html = page.read_text(encoding="utf-8")
        image = re.search(r'<meta property="og:image" content="([^"]+)"', html).group(1)
        assert image.startswith(site) and (dist / image[len(site):]).is_file(), page.name
        assert 'name="twitter:card" content="summary_large_image"' in html
    assert "partage/equipe-seniors-a.jpg" in (dist / "equipe-seniors-a.html").read_text(encoding="utf-8")


def test_actualites(dist):
    accueil = (dist / "index.html").read_text(encoding="utf-8")
    assert 'id="actus"' in accueil and "assets/actualites.js" in accueil
    page = (dist / "actualites.html").read_text(encoding="utf-8")
    assert 'id="actus-page"' in page and "assets/actualites.js" in page
    assert 'id="f-actu"' in (dist / "compte.html").read_text(encoding="utf-8")
    sql = (ROOT / "supabase" / "actualites.sql").read_text(encoding="utf-8")
    assert "enable row level security" in sql and "public.est_admin()" in sql


def test_images_legeres():
    # Logos affichés en 90 px de haut au plus : un fichier lourd ralentit l'accueil et chaque page d'équipe
    for f in (SRC / "assets" / "sponsors").iterdir():
        assert f.stat().st_size < 200_000, f"logo trop lourd : {f.name} (le réduire à 400×200 px)"
    # Chaque photo d'équipe a sa version légère pour téléphone (photos/800/)
    for f in (SRC / "assets" / "img" / "photos").glob("*.jpg"):
        assert (f.parent / "800" / f.name).is_file(), f"version 800 px manquante : photos/800/{f.name}"


def test_referencement(dist):
    site = load_data()["club"]["site_url"]
    plan = (dist / "sitemap.xml").read_text(encoding="utf-8")
    assert f"<loc>{site}</loc>" in plan and f"<loc>{site}equipe-seniors-a.html</loc>" in plan
    assert "compte.html" not in plan and "vestiaire.html" not in plan and "404.html" not in plan
    assert f"Sitemap: {site}sitemap.xml" in (dist / "robots.txt").read_text(encoding="utf-8")
    assert '<meta name="robots" content="noindex">' in (dist / "compte.html").read_text(encoding="utf-8")
    accueil = (dist / "index.html").read_text(encoding="utf-8")
    assert 'name="robots"' not in accueil
    ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', accueil).group(1))
    assert ld["@type"] == "SportsOrganization" and ld["address"]["postalCode"] == "85260"
    equipe = (dist / "equipe-seniors-a.html").read_text(encoding="utf-8")
    assert json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', equipe).group(1))["@type"] == "SportsTeam"


def test_modules_masques(dist):
    """Pronos / Vestiaire masqués (club.json → modules) : pages en ligne, mais sans lien ni référencement."""
    modules = load_data()["club"]["modules"]
    plan = (dist / "sitemap.xml").read_text(encoding="utf-8")
    pages = {"pronos": ["pronostics.html", "appli.html"], "vestiaire": ["vestiaire.html"]}
    for module, fichiers in pages.items():
        for f in fichiers:
            assert (dist / f).is_file()  # l'appli installée et les liens des notifications marchent toujours
            if not modules[module]:
                assert f"/{f}<" not in plan and '<meta name="robots" content="noindex">' in (dist / f).read_text(encoding="utf-8")
        if not modules[module]:
            for page in ("index.html", "equipes.html", "equipe-seniors-a.html", "boutique.html"):
                html = (dist / page).read_text(encoding="utf-8")
                assert not any(f'href="{f}"' in html for f in fichiers), (module, page)


def test_anciennes_adresses(dist):
    """Chaque ancienne adresse WordPress (/seniors-a-d1/…) renvoie vers une page qui existe."""
    redirections = json.loads((SRC / "data" / "redirections.json").read_text(encoding="utf-8"))
    for ancien, cible in redirections.items():
        if ancien.startswith("_"):
            continue
        page = (dist / ancien / "index.html").read_text(encoding="utf-8")
        url = re.search(r'http-equiv="refresh" content="0; url=([^"]*)"', page).group(1)
        fichier = (dist / ancien / url.split("#")[0]).resolve()
        assert (fichier / "index.html" if fichier.is_dir() else fichier).is_file(), (ancien, url)
        ancre = cible.partition("#")[2]
        if ancre:
            assert f'id="{ancre}"' in (dist / cible.split("#")[0]).read_text(encoding="utf-8"), (ancien, cible)


def test_mentions_legales(dist):
    """Page mentions légales complète et liée depuis le pied de page de chaque page."""
    page = (dist / "mentions-legales.html").read_text(encoding="utf-8")
    m = json.loads((SRC / "data" / "club.json").read_text(encoding="utf-8"))["mentions"]
    for champ in ("raison_sociale", "adresse", "siret", "directeur"):
        assert m[champ] and m[champ] in page.replace("&#39;", "'"), champ
    assert "Hébergement" in page and "RGPD" in page
    assert 'href="mentions-legales.html"' in (dist / "index.html").read_text(encoding="utf-8")
