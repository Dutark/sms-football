"""Met à jour la vitrine de la boutique (py -m builder.boutique).

Lit les articles de la boutique en ligne du club (nom complet, prix, photo, lien),
télécharge les photos dans src/assets/img/boutique/ et écrit src/data/boutique.json.
La commande reste sur le site externe : la vitrine renvoie vers la fiche de chaque article.
"""
import html
import json
import re
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "data" / "boutique.json"
IMG = ROOT / "src" / "assets" / "img" / "boutique"
UA = {"User-Agent": "Mozilla/5.0 (vitrine boutique SMS Football)"}


def lire(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read()


def texte(s):
    return html.unescape(re.sub(r"\s+", " ", s)).strip()


def prix(s):
    return texte(s).replace("*", "").strip() if s else None


def categorie(nom):
    n = nom.lower()
    if re.search(r"sac|casquette|bonnet|gourde", n):
        return "Accessoires"
    if re.search(r"short|pantalon|legging", n):
        return "Bas"
    return "Hauts"


def articles(url_liste):
    page = lire(url_liste).decode("utf-8")
    vus = set()
    for bloc in re.split(r"js-product-miniature", page)[1:]:
        lien = re.search(r'product-title[^>]*>\s*<a href="([^"]+)"', bloc)
        if not lien or lien.group(1) in vus:
            continue
        vus.add(lien.group(1))
        fiche = lire(lien.group(1)).decode("utf-8")
        nom = texte(re.search(r"<h1[^>]*>(.*?)</h1>", fiche, re.S).group(1))
        actuel = re.search(r'class="price[^"]*"[^>]*>([^<]+)', bloc)
        barre = re.search(r'class="regular-price"[^>]*>([^<]+)', bloc)
        photo = re.search(r'<img[^>]+src="([^"]+)"', bloc).group(1)  # format « medium » 452 px, assez pour une card
        ident = re.search(r'data-id-product="(\d+)"', bloc).group(1)
        yield {
            "id": ident,
            "nom": nom,
            "categorie": categorie(nom),
            "prix": prix(actuel.group(1)) if actuel else None,
            "prix_barre": prix(barre.group(1)) if barre else None,
            "lien": lien.group(1),
            "photo_url": photo,
        }


def main():
    club = json.loads((ROOT / "src" / "data" / "club.json").read_text(encoding="utf-8"))
    # Tout est lu avant d'écrire quoi que ce soit : en cas d'erreur, rien n'est modifié
    liste, photos = [], {}
    for a in articles(club["boutique"]):
        octets = lire(a.pop("photo_url"))
        fichier = a["id"] + (".png" if octets.startswith(b"\x89PNG") else ".jpg")
        photos[fichier] = octets
        a["image"] = f"boutique/{fichier}"
        liste.append(a)
        print(f'  {a["nom"]} — {a["prix"]}')
    if not liste:
        raise SystemExit("Aucun article trouvé (boutique indisponible ou page modifiée) : rien n'est changé.")
    IMG.mkdir(parents=True, exist_ok=True)
    for fichier, octets in photos.items():
        (IMG / fichier).write_bytes(octets)
    for vieux in IMG.iterdir():
        if vieux.name not in photos:
            vieux.unlink()
    # La date de relevé ne change que si les articles ont changé
    ancien = json.loads(DATA.read_text(encoding="utf-8")) if DATA.exists() else {}
    maj = ancien["maj"] if ancien.get("articles") == liste else date.today().isoformat()
    contenu = {"maj": maj, "articles": liste}
    DATA.write_text(json.dumps(contenu, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(liste)} articles enregistrés dans {DATA.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
