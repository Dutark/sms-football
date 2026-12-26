"""Génère les images d'aperçu de partage (py -m builder.partage, sous Windows avec Edge).

Une image 1200×630 par page qui le mérite : accueil (image par défaut), boutique, organigrammes
et chaque équipe qui a une photo. Elles sont enregistrées dans src/assets/img/partage/ et
versionnées : à relancer seulement quand une photo d'équipe change. Une page sans image
dédiée utilise l'image par défaut (voir apercu() dans build.py).
"""
import html
import json
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from builder.build import ROOT, SRC, load_data

SORTIE = SRC / "assets" / "img" / "partage"
IMG = SRC / "assets" / "img"
EDGE = [Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe")]

STYLE = """
*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;overflow:hidden;background:#101114;color:#fff;
font-family:"Bahnschrift SemiBold Condensed","Bahnschrift Condensed","Bahnschrift","Arial Narrow",sans-serif}
.barre{position:absolute;left:0;right:0;bottom:0;height:10px;background:linear-gradient(100deg,#f26522,#e21e22)}
.pan{position:absolute;left:0;top:0;bottom:0;width:360px;padding:44px 36px 56px;display:flex;flex-direction:column}
.club{display:flex;align-items:center;gap:14px}.club img{height:92px}
.club b{display:block;font-size:30px;line-height:1;text-transform:uppercase;letter-spacing:.02em}
.club small{display:block;margin-top:4px;font-size:17px;color:#f26522;text-transform:uppercase;letter-spacing:.12em}
.bas{margin-top:auto}.kick{display:inline-block;background:linear-gradient(100deg,#f26522,#e21e22);font-size:20px;
text-transform:uppercase;letter-spacing:.1em;padding:6px 14px;margin-bottom:16px}
h1{margin:0;font-size:68px;line-height:.95;text-transform:uppercase;letter-spacing:.01em}h1 em{font-style:normal;color:#f26522}
.droite{position:absolute;left:360px;top:0;width:840px;height:620px;object-fit:cover}
"""


def page(corps):
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{STYLE}</style></head><body>{corps}<div class="barre"></div></body></html>'


def uri(p):
    return Path(p).resolve().as_uri()


def panneau(kicker, titre):
    return (f'<div class="pan"><div class="club"><img src="{uri(IMG / "logo.png")}" alt=""><span><b>SMS Football</b>'
            f'<small>L\'Herbergement</small></span></div><div class="bas"><span class="kick">{html.escape(kicker)}</span>'
            f'<h1>{titre}</h1></div></div>')


def images(data):
    """Nom de fichier -> HTML de l'image."""
    accueil = (
        f'<img class="droite" style="left:0;width:1200px;filter:brightness(.55)" src="{uri(IMG / "accueil-equipe.jpg")}" alt="">'
        '<div style="position:absolute;inset:0;background:linear-gradient(90deg,#101114 18%,#10111400 75%)"></div>'
        f'<div class="pan" style="width:760px;padding:56px 64px 64px">'
        f'<div class="club"><img src="{uri(IMG / "logo.png")}" alt="" style="height:120px"><span><b style="font-size:40px">SMS Football</b>'
        f'<small style="font-size:22px">L\'Herbergement · Vendée</small></span></div>'
        '<div class="bas"><span class="kick">Site officiel du club</span><h1 style="font-size:104px">Ensemble,<br><em>pour le maillot</em></h1></div></div>')
    yield "site", page(accueil)

    arts = [a for a in data["boutique"]["articles"] if a["id"] in {"4886", "4889", "4891", "4898"}] or data["boutique"]["articles"][:4]
    grille = "".join(f'<span style="background:#fff;padding:14px;min-height:0"><img src="{uri(IMG / a["image"])}" alt="" '
                     'style="width:100%;height:100%;object-fit:contain;display:block"></span>' for a in arts[:4])
    yield "boutique", page(panneau("Boutique officielle", "Portez les<br><em>couleurs</em>") +
                           f'<div class="droite" style="display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:8px;padding:8px;background:#e8e6e2">{grille}</div>')

    yield "organigrammes", page(panneau("Le club", "Qui fait<br><em>quoi ?</em>") +
                                f'<img class="droite" src="{uri(IMG / "photos" / "bureau.jpg")}" alt="">')

    for t in data["equipes"]:
        if t.get("photos"):
            niveau = f'<br><em>{html.escape(t["niveau"])}</em>' if t.get("niveau") else ""
            yield f'equipe-{t["slug"]}', page(panneau("Équipe", html.escape(t["nom"]) + niveau) +
                                               f'<img class="droite" src="{uri(IMG / t["photos"][0]["src"])}" alt="">')


def capture(edge, fichier_html, png, profil):
    png.unlink(missing_ok=True)
    subprocess.run([str(edge), "--headless=new", f"--user-data-dir={profil}", "--hide-scrollbars", "--force-device-scale-factor=1",
                    "--window-size=1200,630", "--virtual-time-budget=3000", "--allow-file-access-from-files",
                    f"--screenshot={png}", fichier_html.as_uri()], check=False, capture_output=True)
    for _ in range(60):  # Edge peut rendre la main avant d'avoir écrit l'image
        if png.exists() and png.stat().st_size:
            return
        time.sleep(0.5)
    raise SystemExit(f"Capture impossible : {png.name}")


def en_jpeg(pngs, dossier):
    """PNG -> JPEG qualité 82 (léger : WhatsApp n'affiche pas d'aperçu au-delà d'environ 300 Ko)."""
    script = ("Add-Type -AssemblyName System.Drawing;"
              "$c=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|?{$_.MimeType -eq 'image/jpeg'};"
              "$p=New-Object System.Drawing.Imaging.EncoderParameters 1;"
              "$p.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality,[long]82);"
              f"Get-ChildItem '{dossier}' -Filter *.png|%{{$i=[System.Drawing.Image]::FromFile($_.FullName);"
              f"$i.Save((Join-Path '{SORTIE}' ($_.BaseName+'.jpg')),$c,$p);$i.Dispose()}}")
    subprocess.run(["powershell", "-NoProfile", "-Command", script], check=True)


def main():
    edge = next((e for e in EDGE if e.exists()), None)
    if not edge:
        raise SystemExit("Microsoft Edge introuvable : ce script se lance sous Windows.")
    data = load_data()
    SORTIE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        noms = []
        for nom, doc in images(data):
            f = tmp / f"{nom}.html"
            f.write_text(doc, encoding="utf-8")
            capture(edge, f, tmp / f"{nom}.png", tmp / f"profil-{nom}")
            noms.append(nom)
            print(f"  {nom}")
        for p in tmp.glob("profil-*"):
            shutil.rmtree(p, ignore_errors=True)
        en_jpeg(noms, tmp)
    for vieux in SORTIE.glob("*.jpg"):
        if vieux.stem not in noms:
            vieux.unlink()
    print(f"{len(noms)} images dans {SORTIE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
