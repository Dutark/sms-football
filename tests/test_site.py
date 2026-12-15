"""Vérifie que le site généré est complet et sans lien interne cassé."""
import re
from pathlib import Path

import pytest

from builder.build import SRC, build, load_data

DIST = None


@pytest.fixture(scope="module")
def dist():
    return build()


def test_toutes_les_pages_existent(dist):
    data = load_data()
    attendues = {"index", "equipes", "organigrammes", "sponsors", "benevoles", "404"}
    attendues |= {f'equipe-{t["slug"]}' for t in data["equipes"]}
    assert attendues <= {p.stem for p in dist.glob("*.html")}


def test_liens_internes_valides(dist):
    for page in dist.glob("*.html"):
        html = page.read_text(encoding="utf-8")
        for cible in re.findall(r'(?:href|src)="([^"#:]+)(?:#[^"]*)?"', html):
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
