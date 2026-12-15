# -*- coding: utf-8 -*-
"""Génère le site statique à la racine du dépôt : python3 tools/build.py"""
import html, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from data import *

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPONSORS = json.load(open(os.path.join(os.path.dirname(__file__), "sponsors.json"), encoding="utf-8"))
e = html.escape

def tel(t):
    return f'<a class="tel" href="tel:{t.replace(" ", "")}">{e(t)}</a>' if t else ""

def team_label(t):
    return t["nom"] + (f' <span class="lvl">{e(t["niveau"])}</span>' if t["niveau"] else "")

def nav(active):
    def a(href, label, key):
        return f'<a href="{href}"{" aria-current=page" if key == active else ""}>{label}</a>'
    teams = "".join(
        f'<div class="mm-col"><h4>{e(t)}</h4>' +
        "".join(f'<a href="equipe-{x["slug"]}.html">{team_label(x)}</a>' for x in EQUIPES if x["famille"] == k) +
        "</div>" for k, t, _ in FAMILLES)
    return f'''<header class="top"><div class="wrap bar">
<a class="brand" href="index.html"><img src="assets/img/logo.png" alt="" width="41" height="50"><span><b>SMS Football</b><small>L'Herbergement</small></span></a>
<button class="burger" aria-label="Menu" aria-expanded="false" onclick="document.body.classList.toggle('open');this.setAttribute('aria-expanded',document.body.classList.contains('open'))"><i></i><i></i><i></i></button>
<nav class="menu">
{a("index.html","Accueil","home")}
<div class="dd"><a href="equipes.html"{" aria-current=page" if active=="teams" else ""}>Équipes</a><div class="mm">{teams}</div></div>
<div class="dd"><a href="organigrammes.html"{" aria-current=page" if active=="org" else ""}>Organigrammes</a>
<div class="mm small"><div class="mm-col"><a href="organigrammes.html#bureau">Bureau</a><a href="organigrammes.html#commissions">Commissions</a><a href="organigrammes.html#sportif">Sportif</a></div></div></div>
{a("sponsors.html","Sponsors","sponsors")}
{a("benevoles.html","Bénévoles","ben")}
<a class="cta" href="{CLUB["boutique"]}" target="_blank" rel="noopener">Boutique ↗</a>
</nav></div></header>'''

def page(fname, title, active, body, desc=None, extra_head=""):
    desc = desc or CLUB["description"]
    out = f'''<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title><meta name="description" content="{e(desc)}">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:type" content="website">
<link rel="icon" href="assets/img/favicon.png"><link rel="stylesheet" href="assets/style.css">{extra_head}</head>
<body>{nav(active)}<main>{body}</main>
<footer><div class="wrap foot">
<div><img src="assets/img/logo.png" alt="" width="41" height="50"><b>SMS Football L'Herbergement</b><p>Club de football amateur · Vendée (85)</p></div>
<div><h4>Le club</h4><a href="equipes.html">Équipes</a><a href="organigrammes.html">Organigrammes</a><a href="sponsors.html">Sponsors</a><a href="benevoles.html">Bénévoles</a></div>
<div><h4>Suivez-nous</h4><a href="{CLUB["facebook"]}" target="_blank" rel="noopener">Facebook</a><a href="{CLUB["instagram"]}" target="_blank" rel="noopener">Instagram</a><a href="{CLUB["scorenco"]}" target="_blank" rel="noopener">Résultats Score'n'co</a><a href="{CLUB["boutique"]}" target="_blank" rel="noopener">Boutique</a></div>
</div></footer><script src="assets/site.js"></script></body></html>'''
    open(os.path.join(ROOT, fname), "w", encoding="utf-8").write(out)

def people(rows):
    return "".join(
        f'<li><span class="n">{e(n)}</span><span class="r">{e(r)}</span>{tel(t)}</li>' for n, r, t in rows)

def sponsors_strip():
    return '<div class="marquee" aria-label="Nos sponsors"><div class="track">' + "".join(
        f'<img src="assets/sponsors/{e(s["fichier"])}" alt="{e(s["nom"])}" loading="lazy">' for s in SPONSORS * 2) + "</div></div>"

# ---- Accueil
cards = "".join(
    f'<a class="card fam" href="equipes.html#{k}"><h3>{e(t)}</h3><p>{e(d)}</p>'
    f'<span class="chips">' + "".join(f'<i>{e(x["nom"])}</i>' for x in EQUIPES if x["famille"] == k) + "</span></a>"
    for k, t, d in FAMILLES)
home = f'''
<section class="hero"><div class="wrap hero-in">
<div><p class="kicker">Club de football · L'Herbergement</p><h1>Ensemble, <em>pour le maillot</em>.</h1>
<p class="lead">Séniors, jeunes, école de foot et bénévoles : retrouvez les matchs, les résultats et les visages de la SMS.</p>
<div class="actions"><a class="btn" href="equipes.html">Voir les équipes</a><a class="btn ghost" href="#matchs">Matchs de la semaine</a></div></div>
<img class="crest" src="assets/img/logo.png" alt="Écusson SMS Football L'Herbergement" width="205" height="250"></div></section>
<section class="wrap sec" id="matchs"><h2>Les matchs de la semaine</h2>
<div class="frame"><iframe src="{CLUB["semaine_widget"]}" title="Matchs de la semaine" loading="lazy" height="500"></iframe></div>
<p class="note">Données fournies par <a href="{CLUB["scorenco"]}" target="_blank" rel="noopener">Score'n'co</a>.</p></section>
<section class="wrap sec"><h2>Nos équipes</h2><div class="grid3">{cards}</div></section>
<section class="band"><div class="wrap sec"><h2>Merci à nos partenaires</h2>{sponsors_strip()}
<p class="center"><a class="btn ghost light" href="sponsors.html">Tous les sponsors</a></p></div></section>
<section class="wrap sec grid2">
<a class="card link" href="benevoles.html"><h3>Les bénévoles</h3><p>Les travailleurs de l'ombre qui entretiennent le terrain et font vivre le club.</p></a>
<a class="card link" href="{CLUB["boutique"]}" target="_blank" rel="noopener"><h3>La boutique</h3><p>Équipez-vous aux couleurs du club sur la boutique officielle ↗</p></a></section>'''
page("index.html", "SMS Football L'Herbergement — Site officiel du club", "home", home,
     "Site officiel du club de football SMS L'Herbergement : équipes, résultats, organigrammes, sponsors et bénévoles.")

# ---- Équipes
sec = ""
for k, t, d in FAMILLES:
    items = "".join(f'<a class="team" href="equipe-{x["slug"]}.html"><b>{e(x["nom"])}</b>'
                    f'<span>{e(x["niveau"]) if x["niveau"] else "Loisir" if x["slug"]=="loisirs" else "Animation"}</span></a>'
                    for x in EQUIPES if x["famille"] == k)
    sec += f'<section id="{k}" class="sec"><h2>{e(t)}</h2><p class="muted">{e(d)}</p><div class="teams">{items}</div></section>'
page("equipes.html", "Équipes — SMS Football L'Herbergement", "teams",
     f'<div class="wrap"><header class="ph"><h1>Nos équipes</h1><p>Cliquez sur une équipe pour voir ses résultats, son calendrier et son encadrement.</p></header>{sec}</div>')

# ---- Pages équipes
fam_name = {k: t for k, t, _ in FAMILLES}
for x in EQUIPES:
    if x["widget"]:
        if "widgets.scorenco.com" in x["widget"]:
            w = f'<iframe src="{x["widget"]}" title="Classement et résultats {e(x["nom"])}" loading="lazy" height="500"></iframe>'
        else:
            w = f'<iframe src="{x["widget"]}" title="Classement et résultats {e(x["nom"])}" loading="lazy" height="900" scrolling="no"></iframe>'
        res = f'<div class="frame">{w}</div><p class="note">Classement et résultats fournis par <a href="{CLUB["scorenco"]}" target="_blank" rel="noopener">Score\'n\'co</a>.</p>'
    else:
        res = '<p class="empty">Pas de classement en ligne pour cette équipe. Retrouvez l\'actualité du club sur <a href="%s" target="_blank" rel="noopener">Facebook</a> et <a href="%s" target="_blank" rel="noopener">Instagram</a>.</p>' % (CLUB["facebook"], CLUB["instagram"])
    staff = f'<aside class="card"><h3>Encadrement · {SAISON}</h3><ul class="people">{people(x["staff"])}</ul></aside>' if x["staff"] else ""
    body = f'''<div class="wrap"><header class="ph"><p class="crumb"><a href="equipes.html">Équipes</a> / <a href="equipes.html#{x["famille"]}">{e(fam_name[x["famille"]])}</a></p>
<h1>{team_label(x)}</h1></header>
<div class="split"><section><h2>Résultats &amp; classement</h2>{res}</section>{staff}</div>
<section class="sec"><h2>Nos sponsors</h2>{sponsors_strip()}</section></div>'''
    page(f'equipe-{x["slug"]}.html', f'{x["nom"]} {x["niveau"]} — SMS Football L\'Herbergement'.replace("  ", " "), "teams", body)

# ---- Organigrammes
def org_block(id_, titre, groups, img):
    cols = "".join(f'<div class="card"><h3>{e(g)}</h3><ul class="people">{people(r)}</ul></div>' for g, r in groups)
    return f'''<section id="{id_}" class="sec"><h2>{e(titre)} <small>{SAISON}</small></h2><div class="grid3">{cols}</div>
<p class="note"><a href="assets/img/{img}" target="_blank" rel="noopener">Voir l'organigramme d'origine (image)</a></p></section>'''
page("organigrammes.html", "Organigrammes — SMS Football L'Herbergement", "org",
     '<div class="wrap"><header class="ph"><h1>Organigrammes</h1><p>Le club de la SMS remercie tous les bénévoles qui œuvrent chaque jour à son bon fonctionnement. '
     f'Saison {SAISON}.</p></header>' +
     org_block("bureau", "Bureau", BUREAU, "Organigramme-Bureau.jpg") +
     org_block("commissions", "Commissions", COMMISSIONS, "Organigramme-Comissions.jpg") +
     org_block("sportif", "Organigramme sportif", SPORTIF, "Organigramme-Sportif.jpg") + "</div>")

# ---- Sponsors
grid = "".join(f'<figure class="sp"><img src="assets/sponsors/{e(s["fichier"])}" alt="{e(s["nom"])}" loading="lazy"><figcaption>{e(s["nom"])}</figcaption></figure>' for s in SPONSORS)
page("sponsors.html", "Nos sponsors — SMS Football L'Herbergement", "sponsors",
     f'<div class="wrap"><header class="ph"><h1>Nos sponsors</h1><p>La SMS Football remercie ses partenaires :</p></header><div class="sponsors">{grid}</div></div>')

# ---- Bénévoles
ph = "".join(f'<a href="assets/img/{e(f)}" target="_blank" rel="noopener"><img src="assets/img/{e(f)}" alt="Bénévoles au travail sur le terrain" loading="lazy"></a>' for f in BENEVOLES_PHOTOS)
page("benevoles.html", "Bénévoles — SMS Football L'Herbergement", "ben",
     f'<div class="wrap"><header class="ph"><h1>{e(BENEVOLES_TITRE)}</h1></header><div class="prose">' +
     "".join(f"<p>{e(p)}</p>" for p in BENEVOLES_TEXTE) + f'</div><div class="photos">{ph}</div></div>')

# ---- 404
page("404.html", "Page introuvable — SMS Football", "", '<div class="wrap"><header class="ph"><h1>Page introuvable</h1><p><a href="index.html">Retour à l\'accueil</a></p></header></div>')
print("OK")
