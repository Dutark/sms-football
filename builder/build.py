"""Génère le site statique dans dist/ à partir de src/ (python -m builder.build)."""
import json
import shutil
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
    ("404.html", "404.html", "Page introuvable — SMS Football", ""),
]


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
    }


def build():
    data = load_data()
    env = Environment(
        loader=FileSystemLoader(SRC / "templates" / "pages"),
        autoescape=select_autoescape(["html"]),
        undefined=StrictUndefined,
    )
    env.loader.searchpath.append(str(SRC / "templates"))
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
    shutil.copy(SRC / "assets" / "js" / "site.js", DIST / "assets" / "site.js")
    shutil.copytree(SRC / "assets" / "img", DIST / "assets" / "img")
    shutil.copytree(SRC / "assets" / "sponsors", DIST / "assets" / "sponsors")
    (DIST / ".nojekyll").touch()
    return DIST


if __name__ == "__main__":
    print(f"Site généré dans {build()}")
