"""Génère le site statique dans dist/ à partir de src/ (python -m builder.build)."""
import json
import re
import shutil
import unicodedata
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
DIST = ROOT / "dist"
CSS_ORDER = ["base", "header", "hero", "components", "footer", "responsive"]

# page -> (fichier, template, titre, rubrique active du menu)
PAGES = [
    ("index.html", "index.html", "SMS Football L'Herbergement — Site officiel du club", "home"),
    ("equipes.html", "equipes.html", "Équipes — SMS Football L'Herbergement", "teams"),
    ("organigrammes.html", "organigrammes.html", "Organigrammes — SMS Football L'Herbergement", "org"),
    ("sponsors.html", "sponsors.html", "Nos sponsors — SMS Football L'Herbergement", "sponsors"),
    ("benevoles.html", "benevoles.html", "Bénévoles — SMS Football L'Herbergement", "ben"),
    ("compte.html", "compte.html", "Mon compte — SMS Football L'Herbergement", "compte"),
    ("404.html", "404.html", "Page introuvable — SMS Football", ""),
]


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


def scorenco_equipes(data):
    """Équipe Score'n'co (team_id) -> nom affiché et page du site, pour le bloc des matchs."""
    carte = {tid: {"nom": nom, "href": ""} for tid, nom in data["club"]["scorenco_noms"].items()}
    for t in data["equipes"]:
        for tid in t["scorenco"]:
            carte[str(tid)] = {"nom": t["nom"], "href": f'equipe-{t["slug"]}.html'}
    return carte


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
    # JSON placé dans un attribut data-json : l'échappement automatique de Jinja suffit
    data["membres_json"] = json.dumps(collect_membres(data), ensure_ascii=False)
    data["scorenco_json"] = json.dumps(scorenco_equipes(data), ensure_ascii=False)
    if DIST.exists():
        shutil.rmtree(DIST)
    (DIST / "assets").mkdir(parents=True)

    def render(fichier, template, title, active, **extra):
        html = env.get_template(template).render(title=title, active=active, description=None, **data, **extra)
        (DIST / fichier).write_text(html, encoding="utf-8")

    for fichier, template, title, active in PAGES:
        render(fichier, template, title, active)

    familles = {f["id"]: f for f in data["familles"]}
    for t in data["equipes"]:
        titre = f'{t["nom"]} {t["niveau"]}'.strip() + " — SMS Football L'Herbergement"
        render(f'equipe-{t["slug"]}.html', "equipe.html", titre, "teams",
               equipe=t, famille=familles[t["famille"]])

    css = "\n".join((SRC / "assets" / "css" / f"{n}.css").read_text(encoding="utf-8") for n in CSS_ORDER)
    (DIST / "assets" / "style.css").write_text(css, encoding="utf-8")
    for js in (SRC / "assets" / "js").glob("*.js"):
        shutil.copy(js, DIST / "assets" / js.name)
    shutil.copytree(SRC / "assets" / "vendor", DIST / "assets" / "vendor")
    shutil.copytree(SRC / "assets" / "img", DIST / "assets" / "img")
    shutil.copytree(SRC / "assets" / "sponsors", DIST / "assets" / "sponsors")
    (DIST / ".nojekyll").touch()
    return DIST


if __name__ == "__main__":
    print(f"Site généré dans {build()}")
