"""Génère le site statique dans dist/ à partir de src/ (python -m builder.build)."""
import hashlib
import json
import re
import shutil
import unicodedata
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape
from markupsafe import Markup

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
DIST = ROOT / "dist"
CSS_ORDER = ["base", "header", "hero", "components", "footer", "responsive", "dark"]

# page -> (fichier, template, titre, rubrique active du menu)
PAGES = [
    ("index.html", "index.html", "SMS Football L'Herbergement — Site officiel du club", "home"),
    ("equipes.html", "equipes.html", "Équipes — SMS Football L'Herbergement", "teams"),
    ("organigrammes.html", "organigrammes.html", "Organigrammes — SMS Football L'Herbergement", "org"),
    ("sponsors.html", "sponsors.html", "Nos sponsors — SMS Football L'Herbergement", "sponsors"),
    ("actualites.html", "actualites.html", "Actualités — SMS Football L'Herbergement", "org"),
    ("boutique.html", "boutique.html", "Boutique officielle — SMS Football L'Herbergement", "boutique"),
    ("benevoles.html", "benevoles.html", "Bénévoles — SMS Football L'Herbergement", "ben"),
    ("compte.html", "compte.html", "Mon compte — SMS Football L'Herbergement", "compte"),
    ("pronostics.html", "pronostics.html", "Pronos Séniors A — SMS Football L'Herbergement", "pronos"),
    ("vestiaire.html", "vestiaire.html", "Vestiaire — SMS Football L'Herbergement", "vestiaire"),
    ("appli.html", "appli.html", "L'appli Pronos SMS — à installer sur téléphone ou ordinateur", "pronos"),
    ("mentions-legales.html", "mentions.html", "Mentions légales — SMS Football L'Herbergement", ""),
    ("404.html", "404.html", "Page introuvable — SMS Football", ""),
]


# Description de chaque page (Google et aperçus de partage) ; sinon celle du club
DESCRIPTIONS = {
    "equipes.html": "Séniors, groupement jeunes et école de foot : toutes les équipes de la SMS Football L'Herbergement.",
    "organigrammes.html": "Bureau, commissions et encadrement sportif : qui fait quoi à la SMS Football L'Herbergement, avec les contacts.",
    "sponsors.html": "Les commerçants et entreprises partenaires qui soutiennent la SMS Football L'Herbergement toute la saison.",
    "actualites.html": "Résultats, événements et nouvelles de la SMS Football L'Herbergement.",
    "boutique.html": "Maillots, survêtements et accessoires aux couleurs de la SMS Football L'Herbergement.",
    "benevoles.html": "Terrain, buvette, arbitrage, encadrement des jeunes… Toutes les façons de devenir bénévole à la SMS Football L'Herbergement.",
    "pronostics.html": "Le jeu de pronostics des Séniors A de la SMS Football : pronostiquez chaque match et grimpez au classement.",
    "appli.html": "Installez l'appli Pronos de la SMS Football sur votre téléphone ou votre ordinateur.",
    "mentions-legales.html": "Mentions légales et données personnelles du site de la SMS Football L'Herbergement.",
    "vestiaire.html": "Le vestiaire des séniors de la SMS Football : événements, présences et fil d'actu.",
}
PARTAGE = SRC / "assets" / "img" / "partage"
# Pages privées ou sans intérêt pour Google : exclues de l'index et du plan du site
NOINDEX = {"compte.html", "vestiaire.html", "404.html"}


def json_ld(objet):
    """Données structurées (schema.org) à placer dans une balise <script> : « </ » échappé."""
    return Markup(json.dumps(objet, ensure_ascii=False).replace("</", "<\\/"))


def club_ld(club):
    """Le club pour Google (schema.org SportsOrganization) : nom, logo, ville, réseaux."""
    return {
        "@context": "https://schema.org", "@type": "SportsOrganization", "@id": club["site_url"] + "#club",
        "name": f'{club["nom"]} {club["ville"]}', "alternateName": "SMS Football", "sport": "Football",
        "url": club["site_url"], "logo": club["site_url"] + "assets/img/logo.png",
        "image": club["site_url"] + "assets/img/partage/site.jpg", "description": club["description"],
        "address": {"@type": "PostalAddress", "addressLocality": club["ville"], "postalCode": "85260",
                    "addressRegion": "Vendée", "addressCountry": "FR"},
        "sameAs": [club["facebook"], club["instagram"]],
    }


def apercu(fichier):
    """Image d'aperçu de partage de la page : la sienne si elle existe (py -m builder.partage), sinon celle du site."""
    nom = Path(fichier).stem
    return f"assets/img/partage/{nom if (PARTAGE / f'{nom}.jpg').exists() else 'site'}.jpg"


def srcset(src):
    """Attribut srcset d'une photo (« photos/x.jpg ») si sa version 800 px existe (photos/800/x.jpg) :
    les téléphones chargent la version légère, les grands écrans l'originale."""
    mini = SRC / "assets" / "img" / "photos" / "800" / Path(src).name
    if not src.startswith("photos/") or not mini.exists():
        return ""
    return Markup(f' srcset="assets/img/photos/800/{Path(src).name} 800w, assets/img/{src} 1400w"')


def slug(nom):
    """Identifiant stable d'une personne : « Émilie DAHERON » -> « emilie-daheron »."""
    ascii_ = unicodedata.normalize("NFKD", nom).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", ascii_).strip("-")


def initiales(nom):
    mots = [m for m in re.split(r"[\s-]+", nom) if m]
    return (mots[0][0] + (mots[-1][0] if len(mots) > 1 else "")).upper() if mots else "?"


def collect_membres(data):
    """Toutes les personnes citées (organigrammes + encadrement), dédoublonnées par slug."""
    membres = {}

    def add(p, contexte):
        m = membres.setdefault(slug(p["nom"]), {"nom": p["nom"], "initiales": initiales(p["nom"]), "roles": []})
        role = f'{contexte} · {p["role"]}' if p["role"] else contexte
        if role not in m["roles"]:
            m["roles"].append(role)

    for k, o in data["organigrammes"].items():
        if k != "saison":
            for g in o["groupes"]:
                for p in g["membres"]:
                    add(p, g["titre"])
    for t in data["equipes"]:
        for p in t["encadrement"]:
            add(p, t["nom"])
    return dict(sorted(membres.items(), key=lambda kv: kv[0]))


NIVEAUX = {"Président": 0, "Responsable": 0, "Vice-président": 1}
BRANCHE = re.compile(r"^(U\d|Séniors|Loisirs|Féminines|Foot à)")


def arbre(groupe):
    """Organise un groupe en arbre : têtes par niveau (en haut), puis branches.

    Niveau : champ « niveau » du membre, sinon déduit du rôle (Président, Responsable…).
    Branche : partie avant « · » du rôle (« U18 A · dirigeant ») ou rôle d'équipe (« U8/U9 »).
    """
    niveaux, reste = {}, []
    for p in groupe["membres"]:
        n = p.get("niveau", NIVEAUX.get(p.get("role", "")))
        if n is None:
            reste.append(p)
        else:
            niveaux.setdefault(n, []).append(p)
    branches = {}
    for p in reste:
        role = p.get("role", "")
        if " · " in role:
            titre, sous = role.split(" · ", 1)
            if not BRANCHE.match(titre) and BRANCHE.match(sous):  # « Responsable technique · U15 A »
                titre, sous = sous, titre
        elif BRANCHE.match(role):
            titre, sous = role, ""
        else:
            titre, sous = "", role
        branches.setdefault(titre, []).append({**p, "role": sous[:1].upper() + sous[1:]})
    if len(branches) > 1 and "" in branches:
        branches["Autres"] = branches.pop("")
    lst = [{"titre": t, "membres": m} for t, m in branches.items()]
    for b in lst:  # rôle identique pour tous : inutile de le répéter sur chaque carte
        if len(b["membres"]) > 1 and len({m["role"] for m in b["membres"]}) == 1:
            b["membres"] = [{**m, "role": ""} for m in b["membres"]]
    return {"tetes": [niveaux[k] for k in sorted(niveaux)], "branches": lst}


def scorenco_equipes(data):
    """Équipe Score'n'co (team_id) -> nom affiché et page du site, pour le bloc des matchs."""
    carte = {tid: {"nom": nom, "href": ""} for tid, nom in data["club"]["scorenco_noms"].items()}
    for t in data["equipes"]:
        for tid in t["scorenco"]:
            carte[str(tid)] = {"nom": t["nom"], "href": f'equipe-{t["slug"]}.html'}
    return carte


MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
        "septembre", "octobre", "novembre", "décembre"]


def date_fr(iso):
    """« 2026-12-26 » -> « 26 décembre 2026 »."""
    a, m, j = (int(x) for x in iso.split("-"))
    return f"{j} {MOIS[m - 1]} {a}"


def load_data():
    def read(name):
        return json.loads((SRC / "data" / f"{name}.json").read_text(encoding="utf-8"))

    eq = read("equipes")
    return {
        "club": read("club"),
        "familles": eq["familles"],
        "equipes": eq["equipes"],
        "organigrammes": read("organigrammes"),
        "sponsors": read("sponsors"),
        "benevoles": read("benevoles"),
        "supabase": read("supabase"),
        "boutique": read("boutique"),
    }


def build():
    data = load_data()
    env = Environment(
        loader=FileSystemLoader(SRC / "templates" / "pages"),
        autoescape=select_autoescape(["html"]),
        undefined=StrictUndefined,
    )
    env.loader.searchpath.append(str(SRC / "templates"))
    env.filters["slug"] = slug
    env.filters["initiales"] = initiales
    env.filters["arbre"] = arbre
    env.filters["date_fr"] = date_fr
    env.filters["srcset"] = srcset
    # JSON placé dans un attribut data-json : l'échappement automatique de Jinja suffit
    data["membres_json"] = json.dumps(collect_membres(data), ensure_ascii=False)
    data["scorenco_json"] = json.dumps(scorenco_equipes(data), ensure_ascii=False)
    # Notre club + les clubs de groupement (féminines) dont les matchs sont lus avec les nôtres
    data["scorenco_clubs"] = ",".join(map(str, [data["club"]["scorenco_club_id"], *data["club"].get("scorenco_clubs_associes", [])]))
    if DIST.exists():
        shutil.rmtree(DIST)
    (DIST / "assets").mkdir(parents=True)

    css = "\n".join((SRC / "assets" / "css" / f"{n}.css").read_text(encoding="utf-8") for n in CSS_ORDER)
    (DIST / "assets" / "style.css").write_text(css, encoding="utf-8")
    for js in (SRC / "assets" / "js").glob("*.js"):
        shutil.copy(js, DIST / "assets" / js.name)
    shutil.copytree(SRC / "assets" / "vendor", DIST / "assets" / "vendor")
    shutil.copytree(SRC / "assets" / "img", DIST / "assets" / "img")
    shutil.copytree(SRC / "assets" / "sponsors", DIST / "assets" / "sponsors")
    # Fichiers servis à la racine (appli installable : manifeste et service worker)
    for f in (SRC / "static").iterdir():
        shutil.copy(f, DIST / f.name)
    # Empreinte du contenu ajoutée aux liens CSS/JS : un fichier modifié change d'adresse,
    # le navigateur ne peut donc pas garder l'ancienne version en cache
    empreintes = {}

    def versionne(m):
        chemin = m.group(1)
        if chemin not in empreintes:
            empreintes[chemin] = hashlib.sha256((DIST / chemin).read_bytes()).hexdigest()[:10]
        return f'"{chemin}?v={empreintes[chemin]}"'

    pages_publiques = []
    # Module masqué (club.json → modules) : ses pages restent en ligne pour qui a le lien ou l'appli,
    # mais ne sont plus liées depuis le site ni proposées à Google
    masquees = set(NOINDEX)
    if not data["club"]["modules"]["pronos"]:
        masquees |= {"pronostics.html", "appli.html"}

    def render(fichier, template, title, active, description=None, jsonld=None, **extra):
        if fichier not in masquees:
            pages_publiques.append(fichier)
        html = env.get_template(template).render(
            title=title, active=active, description=description or DESCRIPTIONS.get(fichier),
            noindex=fichier in masquees, jsonld=json_ld(jsonld) if jsonld else None,
            page_url=data["club"]["site_url"] + ("" if fichier == "index.html" else fichier),
            apercu=data["club"]["site_url"] + apercu(fichier), **data, **extra)
        html = re.sub(r'"(assets/[\w/.-]+\.(?:css|js))"', versionne, html)
        (DIST / fichier).write_text(html, encoding="utf-8")

    for fichier, template, title, active in PAGES:
        render(fichier, template, title, active, jsonld=club_ld(data["club"]) if fichier == "index.html" else None)

    familles = {f["id"]: f for f in data["familles"]}
    for t in data["equipes"]:
        titre = f'{t["nom"]} {t["niveau"]}'.strip() + " — SMS Football L'Herbergement"
        nom = f'{t["nom"]} {t["niveau"]}'.strip()
        render(f'equipe-{t["slug"]}.html', "equipe.html", titre, "teams",
               description=f"{nom} de la SMS Football L'Herbergement : photo, encadrement, matchs et classement.",
               jsonld={"@context": "https://schema.org", "@type": "SportsTeam", "sport": "Football",
                       "name": f"SMS Football L'Herbergement — {nom}",
                       "url": f'{data["club"]["site_url"]}equipe-{t["slug"]}.html',
                       "memberOf": {"@id": data["club"]["site_url"] + "#club"}},
               equipe=t, famille=familles[t["famille"]])

    # Anciennes adresses du site WordPress (« /seniors-a-d1/ ») : une page qui renvoie aussitôt vers la nouvelle.
    # GitHub Pages ne fait pas de redirection serveur ; Google traite un meta refresh immédiat comme une redirection.
    redirections = {k: v for k, v in json.loads((SRC / "data" / "redirections.json").read_text(encoding="utf-8")).items()
                    if not k.startswith("_")}
    for ancien, cible in redirections.items():
        dossier = DIST / ancien
        dossier.mkdir(parents=True, exist_ok=True)
        relatif = "../" * (ancien.count("/") + 1) + ("" if cible == "index.html" else cible)
        absolu = data["club"]["site_url"] + ("" if cible == "index.html" else cible.split("#")[0])
        (dossier / "index.html").write_text(
            f'<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Page déplacée — SMS Football</title>'
            f'<link rel="canonical" href="{absolu}">'
            f'<meta http-equiv="refresh" content="0; url={relatif}"></head>'
            f'<body><p>Cette page a déménagé : <a href="{relatif}">continuer vers le nouveau site</a>.</p></body></html>',
            encoding="utf-8")

    # Plan du site et robots.txt pour les moteurs de recherche
    site = data["club"]["site_url"]
    urls = "".join(f"  <url><loc>{site}{'' if f == 'index.html' else f}</loc></url>\n" for f in pages_publiques)
    (DIST / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n'
                                      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + "</urlset>\n",
                                      encoding="utf-8")
    (DIST / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {site}sitemap.xml\n", encoding="utf-8")
    (DIST / ".nojekyll").touch()
    return DIST


if __name__ == "__main__":
    print(f"Site généré dans {build()}")
