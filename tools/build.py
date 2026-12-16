#!/usr/bin/env python3
"""PRESQUE — validation, compilation des données et génération du site statique.

Usage :
    python3 tools/build.py            # données + pages + sitemap (+ OG si Chromium)
    python3 tools/build.py --no-og    # sans captures Chromium (plus rapide)
"""
from __future__ import annotations

import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "src"
DATA = ROOT / "data"
IDEE = ROOT / "idee"

BASE_URL = os.environ.get("PRESQUE_BASE_URL", "https://0papitchu.github.io/presque/")
if not BASE_URL.endswith("/"):
    BASE_URL += "/"
HOST = BASE_URL.replace("https://", "").replace("http://", "").rstrip("/")

CHROME = "/var/lib/claude-maxxing/tools/browsers/chromium-1248/chrome-linux64/chrome"

FILES = [
    "apps-2027.json",
    "apps-2028.json",
    "sites-2027.json",
    "sites-2028.json",
    "business-2027.json",
    "business-2028.json",
]

KEYS = [
    "id", "slug", "name", "type", "format", "sector", "market", "year", "tagline",
    "pitch", "whyNow", "whyNotYet", "customer", "model", "math", "months", "score",
    "moat", "competition", "mvp", "risks", "twist",
]

TYPE_COLOR = {"App": "#2643FF", "Site": "#FF5B2E", "Business": "#0E6B4F"}


# --------------------------------------------------------------------------- utils
def esc(s) -> str:
    return html.escape(str(s), quote=True)


def nfr(n) -> str:
    """Entier formaté à la française : espace fine insécable comme séparateur de milliers."""
    n = int(round(n))
    return f"{n:,}".replace(",", "\u202f")


def fmt_money(n: float) -> str:
    n = float(n)
    if n >= 1e6:
        v = f"{n / 1e6:.3f}".rstrip("0").rstrip(".")
        return v.replace(".", ",") + " M$"
    if n >= 1e4:
        return nfr(n) + " $"
    v = f"{n:.2f}".rstrip("0").rstrip(".")
    return v.replace(".", ",") + " $"


def fmt_rate(rate: float) -> str:
    if rate < 1:
        p = f"{rate * 100:.2f}".rstrip("0").rstrip(".")
        return p.replace(".", ",") + " %"
    return nfr(rate) + " $"


def mrr_of(idea: dict) -> int:
    return int(round(idea["math"]["units"] * idea["math"]["rate"]))


def rate_suffix(idea: dict) -> str:
    """Le rateLabel contient déjà l'unité ($/mois, $ par dossier, de commission…)."""
    lab = idea["math"]["rateLabel"].strip()
    return lab


def units_text(idea: dict) -> str:
    m = idea["math"]
    return f"{nfr(m['units'])} {m['unitsLabel']}"


def tariff_text(idea: dict) -> str:
    """Unité de tarif lisible : « 130 $/mois », « 18 % de commission », « 290 $ par dossier »."""
    m = idea["math"]
    rate = m["rate"]
    lab = m["rateLabel"].strip()
    if rate < 1:
        p = f"{rate * 100:.2f}".rstrip("0").rstrip(".")
        p = p.replace(".", ",")
        if lab.lower().startswith("de "):
            return f"{p} % {lab}"
        return f"{p} % {lab}"
    if lab.startswith("$"):
        return f"{nfr(rate)} {lab}"
    if lab.startswith("par ") or lab.startswith("/"):
        return f"{nfr(rate)} $ {lab}"
    return f"{nfr(rate)} $ {lab}"


def equation_text(idea: dict) -> str:
    m = idea["math"]
    return f"{units_text(idea)} × {tariff_text(idea)}"


def share_text(idea: dict) -> str:
    return (
        f"« {idea['name']} » — {idea['tagline']} "
        f"Une idée PRESQUE : {idea['type']} {idea['year']}, {fmt_money(mrr_of(idea))} de MRR visé."
    )


def share_url(idea: dict) -> str:
    return f"{BASE_URL}idee/{idea['slug']}/"


def x_intent(text: str, url: str) -> str:
    from urllib.parse import quote

    return f"https://twitter.com/intent/tweet?text={quote(text)}&url={quote(url)}"


# --------------------------------------------------------------------------- validation
def validate(ideas: list[dict]) -> None:
    errs: list[str] = []
    if len(ideas) != 48:
        errs.append(f"48 idées attendues, {len(ideas)} trouvées")
    ids, slugs = set(), set()
    extra_expected = set(KEYS)
    for i, it in enumerate(ideas):
        where = f"idée {it.get('id', i)} ({it.get('name', '?')})"
        keys = list(it.keys())
        if set(keys) != extra_expected:
            missing = extra_expected - set(keys)
            extra = set(keys) - extra_expected
            errs.append(f"{where} : clés manquantes {sorted(missing)} / en trop {sorted(extra)}")
            continue
        if it["id"] != f"{i + 1:02d}":
            errs.append(f"{where} : id {it['id']} hors séquence (attendu {i + 1:02d})")
        if it["id"] in ids:
            errs.append(f"{where} : id en double")
        if it["slug"] in slugs:
            errs.append(f"{where} : slug en double {it['slug']}")
        ids.add(it["id"])
        slugs.add(it["slug"])
        if not re.fullmatch(r"[a-z0-9-]+", it["slug"]):
            errs.append(f"{where} : slug invalide {it['slug']}")
        if it["type"] not in ("App", "Site", "Business"):
            errs.append(f"{where} : type invalide {it['type']}")
        if it["year"] not in (2027, 2028):
            errs.append(f"{where} : année invalide {it['year']}")
        if set(it["customer"].keys()) != {"who", "trigger"}:
            errs.append(f"{where} : customer doit avoir who/trigger")
        if set(it["model"].keys()) != {"lines", "motion"}:
            errs.append(f"{where} : model doit avoir lines/motion")
        if set(it["math"].keys()) != {"units", "unitsLabel", "rate", "rateLabel", "share"}:
            errs.append(f"{where} : math doit avoir units/unitsLabel/rate/rateLabel/share")
        if not isinstance(it["whyNow"], list) or len(it["whyNow"]) != 3:
            errs.append(f"{where} : whyNow doit avoir 3 puces")
        if not isinstance(it["mvp"], list) or len(it["mvp"]) != 3:
            errs.append(f"{where} : mvp doit avoir 3 puces")
        if not isinstance(it["risks"], list) or len(it["risks"]) != 2:
            errs.append(f"{where} : risks doit avoir 2 puces")
        if not isinstance(it["model"]["lines"], list) or not (2 <= len(it["model"]["lines"]) <= 3):
            errs.append(f"{where} : model.lines doit avoir 2 ou 3 lignes")
        m = it["math"]
        mrr = m["units"] * m["rate"]
        if mrr < 1_000_000 - 0.5:
            errs.append(f"{where} : MRR {mrr:,.0f} < 1 000 000")
        if not isinstance(it["months"], int) or not (12 <= it["months"] <= 48):
            errs.append(f"{where} : months invalide {it['months']}")
        if not isinstance(it["score"], int) or not (60 <= it["score"] <= 100):
            errs.append(f"{where} : score invalide {it['score']}")
        if not str(it["tagline"]).strip() or not str(it["pitch"]).strip() or not str(it["twist"]).strip():
            errs.append(f"{where} : champ texte vide")
        # doublons de noms
    names = [it["name"].lower() for it in ideas]
    if len(set(names)) != len(names):
        errs.append("Noms en double détectés")
    for t in ("App", "Site", "Business"):
        c = sum(1 for it in ideas if it["type"] == t)
        if c != 16:
            errs.append(f"{t} : {c} idées au lieu de 16")
    for y in (2027, 2028):
        c = sum(1 for it in ideas if it["year"] == y)
        if c != 24:
            errs.append(f"{y} : {c} idées au lieu de 24")
    if errs:
        print("VALIDATION ÉCHOUÉE :", file=sys.stderr)
        for e in errs:
            print(" -", e, file=sys.stderr)
        sys.exit(1)


# --------------------------------------------------------------------------- fragments HTML
def fiche_html(it: dict, *, page: bool = False) -> str:
    """Contenu détaillé d'une fiche (partagé par le modal JS via rendu client, ici pages statiques)."""
    t = it["type"]
    color = TYPE_COLOR[t]
    m = it["math"]

    def li(items):
        return "".join(f"<li>{esc(x)}</li>" for x in items)

    def tl(items):
        return "".join(f"<li>{esc(x)}</li>" for x in items)

    x_href = x_intent(share_text(it), share_url(it))
    idea_url = share_url(it)

    return f"""
<header class="f-head">
  <div class="f-meta">
    <span class="tag tag-type">{esc(t)}</span>
    <span class="tag">{esc(it['format'])}</span>
    <span class="tag tag-ghost">{it['year']}</span>
    <span class="tag tag-ghost">{esc(it['sector'])}</span>
    <span class="tag tag-ghost">{esc(it['market'])}</span>
  </div>
  <div class="f-title-row">
    <div>
      <h2 class="f-name" id="modal-title">{esc(it['name'])}</h2>
      <p class="f-tagline">{esc(it['tagline'])}</p>
    </div>
    <div class="f-score" aria-label="Score {it['score']} sur 100">
      <span class="f-score-num">{it['score']}</span><span class="f-score-den">/100</span>
      <span class="f-score-lbl">score</span>
    </div>
  </div>
</header>

<p class="f-pitch">{esc(it['pitch'])}</p>

<div class="f-grid">
  <section class="f-sec">
    <h3><span>01</span> Pourquoi maintenant</h3>
    <ol class="f-list">{li(it['whyNow'])}</ol>
  </section>
  <section class="f-sec">
    <h3><span>02</span> Pourquoi pas encore</h3>
    <p>{esc(it['whyNotYet'])}</p>
  </section>
  <section class="f-sec">
    <h3><span>03</span> Client zéro</h3>
    <dl class="f-dl">
      <dt>Qui</dt><dd>{esc(it['customer']['who'])}</dd>
      <dt>Déclencheur</dt><dd>{esc(it['customer']['trigger'])}</dd>
    </dl>
  </section>
  <section class="f-sec">
    <h3><span>04</span> Modèle</h3>
    <ul class="f-list f-list-lines">{tl(it['model']['lines'])}</ul>
    <p class="f-small"><span class="mono-lbl">ACQUISITION</span> {esc(it['model']['motion'])}</p>
  </section>

  <section class="f-sec f-wide f-math-sec">
    <h3><span>05</span> L’équation</h3>
    <div class="f-equation">
      <div class="f-eq-cell"><span class="mono-lbl">UNITÉS</span><b>{esc(units_text(it))}</b></div>
      <span class="f-eq-op">×</span>
      <div class="f-eq-cell"><span class="mono-lbl">TARIF</span><b>{esc(tariff_text(it))}</b></div>
      <span class="f-eq-op">=</span>
      <div class="f-eq-cell f-eq-mrr"><span class="mono-lbl">MRR CIBLE</span><b>{fmt_money(mrr_of(it))}</b><small>{nfr(mrr_of(it))} $ / mois</small></div>
    </div>
    <p class="f-share"><span class="mono-lbl">PART DE MARCHÉ</span> {esc(m['share'])}</p>
    <div class="f-timeline" aria-label="Trajectoire : MVP en 30 jours, 1 M$ de MRR en {it['months']} mois">
      <div class="f-tl-track"><div class="f-tl-fill"></div></div>
      <div class="f-tl-marks">
        <span><b>Jour 0</b>MVP 30 jours</span>
        <span><b>Mois {max(3, round(it['months']/6))}</b>Premiers payeurs</span>
        <span><b>Mois {it['months']}</b>1 M$ MRR</span>
      </div>
    </div>
  </section>

  <section class="f-sec">
    <h3><span>06</span> Ce qui protège</h3>
    <p>{esc(it['moat'])}</p>
  </section>
  <section class="f-sec">
    <h3><span>07</span> Ce qui existe déjà</h3>
    <p>{esc(it['competition'])}</p>
  </section>
  <section class="f-sec">
    <h3><span>08</span> MVP en 30 jours</h3>
    <ol class="f-list">{li(it['mvp'])}</ol>
  </section>
  <section class="f-sec">
    <h3><span>09</span> Risques</h3>
    <ul class="f-list f-list-risks">{li(it['risks'])}</ul>
  </section>

  <section class="f-sec f-wide f-breach">
    <h3><span>10</span> La brèche</h3>
    <p>{esc(it['twist'])}</p>
  </section>
</div>

<div class="f-actions">
  <a class="btn btn-primary" href="{esc(x_href)}" target="_blank" rel="noopener">Partager sur X ↗</a>
  <button class="btn btn-line" type="button" data-copy-url="{esc(idea_url)}">Copier le lien</button>
  {f'<a class="btn btn-line" href="og.jpg" download="presque-{esc(it["id"])}-{esc(it["slug"])}.jpg">Télécharger l’image ↓</a>' if page else f'<a class="btn btn-line" href="idee/{esc(it["slug"])}/">Ouvrir la page ↗</a>'}
</div>
"""


def static_page(it: dict, prev_it: dict, next_it: dict) -> str:
    slug = it["slug"]
    url = share_url(it)
    desc = f"{it['tagline']} — {it['pitch'][:150].rstrip()}…"
    ld = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": f"{it['name']} — {it['tagline']}",
        "description": it["tagline"],
        "inLanguage": "fr",
        "datePublished": "2026-12-16",
        "author": {"@type": "Organization", "name": "PRESQUE"},
        "publisher": {"@type": "Organization", "name": "PRESQUE"},
        "mainEntityOfPage": url,
        "image": f"{url}og.jpg",
    }
    return f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(it['name'])} — {esc(it['type'])} {it['year']} · PRESQUE</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{esc(url)}">
<meta name="theme-color" content="#F3EFE6">
<meta property="og:type" content="article">
<meta property="og:site_name" content="PRESQUE">
<meta property="og:locale" content="fr_FR">
<meta property="og:title" content="{esc(it['name'])} — une idée {esc(it['type'])} pour {it['year']} · PRESQUE">
<meta property="og:description" content="{esc(it['tagline'])}">
<meta property="og:url" content="{esc(url)}">
<meta property="og:image" content="{esc(url)}og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(it['name'])} — une idée {esc(it['type'])} pour {it['year']} · PRESQUE">
<meta name="twitter:description" content="{esc(it['tagline'])}">
<meta name="twitter:image" content="{esc(url)}og.jpg">
<link rel="icon" href="../../assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../../assets/apple-touch-icon.png">
<link rel="stylesheet" href="../../assets/styles.css">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
</head>
<body class="static-body">
<a class="skip" href="#fiche">Aller à la fiche</a>
<div class="grain" aria-hidden="true"></div>
<header class="masthead masthead-static">
  <a class="wordmark" href="../../">PRESQUE<span class="wordmark-star">*</span></a>
  <nav aria-label="Navigation principale">
    <a href="../../#generateur">Générateur</a>
    <a href="../../#catalogue">Catalogue</a>
    <a href="../../#methode">Méthode</a>
  </nav>
  <a class="btn btn-primary btn-sm" href="../../?idea={esc(slug)}">Tirer une autre idée →</a>
</header>

<main class="static-main">
  <div class="static-topline">
    <span>FICHE N° {it['id']} / 48</span><span class="sep">·</span><span>ÉDITION 2027—2028</span><span class="sep">·</span><span>PRESQUE</span>
  </div>
  <article class="sheet t-{esc(it['type'].lower())}" id="fiche" style="--c:{TYPE_COLOR[it['type']]}">
    {fiche_html(it, page=True)}
  </article>

  <nav class="static-pager" aria-label="Fiches voisines">
    <a href="../{esc(prev_it['slug'])}/"><span class="mono-lbl">← N° {prev_it['id']}</span><b>{esc(prev_it['name'])}</b></a>
    <a class="next" href="../{esc(next_it['slug'])}/"><span class="mono-lbl">N° {next_it['id']} →</span><b>{esc(next_it['name'])}</b></a>
  </nav>

  <div class="static-cta">
    <p><span class="serif-i">Et si vous en tiriez une autre ?</span></p>
    <a class="btn btn-primary btn-lg" href="../../">Retour au générateur →</a>
  </div>
</main>

<footer class="site-foot">
  <div class="foot-row">
    <span class="wordmark wordmark-sm">PRESQUE<span class="wordmark-star">*</span></span>
    <span>Le catalogue de ce qui n’existe pas encore.</span>
  </div>
  <p class="foot-note">Exercice de prospective. Noms de travail, chiffres d’intention, aucun conseil d’investissement. Aucune de ces sociétés n’existe — c’est le principe.</p>
</footer>
<script src="../../assets/static.js" defer></script>
</body>
</html>
"""


# --------------------------------------------------------------------------- OG images
def og_html(it: dict | None) -> str:
    """Carte de partage 1200×630 (générique si it est None)."""
    fonts = (ROOT / "assets" / "fonts").resolve().as_uri()
    font_css = f"""
@font-face{{font-family:"Archivo";src:url("{fonts}/archivo-var.woff2") format("woff2");font-weight:100 900;font-style:normal;}}
@font-face{{font-family:"Archivo";src:url("{fonts}/archivo-italic-var.woff2") format("woff2");font-weight:100 900;font-style:italic;}}
@font-face{{font-family:"Instrument Serif";src:url("{fonts}/instrument-serif-italic.woff2") format("woff2");font-weight:400;font-style:italic;}}
@font-face{{font-family:"DM Mono";src:url("{fonts}/dm-mono-400.woff2") format("woff2");font-weight:400;}}
"""
    if it is None:
        body = f"""
  <div class="top"><span>LE CATALOGUE DE CE QUI N’EXISTE PAS ENCORE</span><span>N° 001—048 · ÉDITION 2027—2028</span></div>
  <div class="mid">
    <div class="word">PRESQUE<span class="star">*</span></div>
    <div class="tag">48 idées d’apps, de sites et de business<br>crédibles pour 2027—2028, <em>chacune à 1 M$+ de MRR.</em></div>
  </div>
  <div class="bottom"><span>Le hasard choisit. Vous vérifiez.</span><span>{HOST}</span></div>
  <div class="postmark">PRESQUE<br>FR · 2026</div>"""
        return og_wrap(font_css, body, "#2643FF")
    t = it["type"]
    c = TYPE_COLOR[t]
    name_len = len(it["name"])
    name_size = 118 if name_len <= 9 else (104 if name_len <= 13 else 88)
    tag_len = len(it["tagline"])
    tag_size = 38 if tag_len <= 56 else 32
    body = f"""
  <div class="top"><span>PRESQUE — LE CATALOGUE DE CE QUI N’EXISTE PAS ENCORE</span><span>N° {it['id']} / 48</span></div>
  <div class="mid">
    <div class="meta"><span class="chip" style="background:{c}">{esc(t)}</span><span class="meta-txt">{it['year']} · {esc(it['format'])} · {esc(it['sector'])} · {esc(it['market'])}</span></div>
    <div class="name" style="font-size:{name_size}px">{esc(it['name'])}</div>
    <div class="tag" style="font-size:{tag_size}px">{esc(it['tagline'])}</div>
  </div>
  <div class="bottom">
    <span class="mrr"><b style="color:{c}">{esc(fmt_money(mrr_of(it)))}</b><span>MRR visé · {esc(units_text(it))} × {esc(tariff_text(it))}</span></span>
    <span class="url">{HOST}</span>
  </div>
  <div class="postmark" style="border-color:{c};color:{c}">PRESQUE<br>N° {it['id']}</div>"""
    return og_wrap(font_css, body, c)


def og_wrap(font_css: str, body: str, color: str) -> str:
    return f"""<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
{font_css}
*{{box-sizing:border-box;margin:0;padding:0}}
html,body{{width:1200px;height:630px;overflow:hidden}}
body{{background:#F3EFE6;color:#121210;font-family:"Archivo",sans-serif;position:relative}}
.frame{{position:absolute;inset:22px;border:2px solid #121210;display:flex;flex-direction:column;justify-content:space-between;padding:30px 44px 34px;background:
 radial-gradient(circle at 88% 10%, {color}14 0, transparent 42%), #F3EFE6;}}
.frame:before{{content:"";position:absolute;inset:0;background-image:repeating-linear-gradient(0deg, transparent 0 38px, rgba(18,18,16,.045) 38px 39px);pointer-events:none}}
.top{{position:relative;display:flex;justify-content:space-between;font-family:"DM Mono",monospace;font-size:16px;letter-spacing:.09em;text-transform:uppercase;border-bottom:1.5px solid #121210;padding-bottom:14px}}
.mid{{position:relative;flex:1;display:flex;flex-direction:column;justify-content:center;gap:14px;padding-right:150px}}
.meta{{display:flex;align-items:center;gap:14px}}
.chip{{font-family:"DM Mono",monospace;font-size:17px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:#F3EFE6;padding:5px 12px 4px}}
.meta-txt{{font-family:"DM Mono",monospace;font-size:17px;letter-spacing:.04em}}
.name{{font-weight:850;letter-spacing:-.045em;line-height:.92;text-transform:uppercase}}
.tag{{font-family:"Instrument Serif",Georgia,serif;font-style:italic;line-height:1.12;max-width:900px}}
.tag em{{font-style:italic;color:{color}}}
.bottom{{position:relative;display:flex;justify-content:space-between;align-items:flex-end;border-top:1.5px solid #121210;padding-top:16px;gap:30px}}
.mrr{{display:flex;align-items:baseline;gap:16px}}
.mrr b{{font-size:58px;font-weight:850;letter-spacing:-.04em;line-height:1}}
.mrr span{{font-family:"DM Mono",monospace;font-size:15px;letter-spacing:.02em;max-width:520px;line-height:1.35}}
.url{{font-family:"DM Mono",monospace;font-size:15px;letter-spacing:.02em;white-space:nowrap}}
.word{{font-size:210px;font-weight:900;letter-spacing:-.06em;line-height:.82;text-transform:uppercase}}
.star{{color:{color}}}
.bottom .tag{{font-family:"DM Mono",monospace;font-style:normal;font-size:16px;letter-spacing:.05em;text-transform:uppercase}}
.postmark{{position:absolute;right:48px;top:108px;width:190px;height:190px;border:3px double {color};border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:"DM Mono",monospace;font-size:17px;line-height:1.5;letter-spacing:.12em;transform:rotate(11deg);opacity:.85;text-align:center}}
</style></head><body><div class="frame">{body}</div></body></html>"""


def render_og(it: dict | None, out_jpg: Path, tmpdir: Path) -> bool:
    chrome = Path(CHROME)
    if not chrome.exists():
        return False
    name = "generic" if it is None else it["slug"]
    html_path = tmpdir / f"og-{name}.html"
    png_path = tmpdir / f"og-{name}.png"
    html_path.write_text(og_html(it), encoding="utf-8")
    cmd = [
        str(chrome), "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
        "--force-device-scale-factor=1", "--window-size=1200,630",
        "--allow-file-access-from-files", "--virtual-time-budget=2500",
        f"--screenshot={png_path}", html_path.as_uri(),
    ]
    r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if r.returncode != 0 or not png_path.exists():
        return False
    out_jpg.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["convert", str(png_path), "-quality", "86", str(out_jpg)], check=True)
    return True


# --------------------------------------------------------------------------- main
def main() -> None:
    no_og = "--no-og" in sys.argv
    ideas: list[dict] = []
    for f in FILES:
        p = SRC / f
        if not p.exists():
            print(f"Fichier source manquant : {p}", file=sys.stderr)
            sys.exit(1)
        part = json.loads(p.read_text(encoding="utf-8"))
        if not isinstance(part, list):
            print(f"{f} doit contenir un tableau", file=sys.stderr)
            sys.exit(1)
        ideas.extend(part)

    validate(ideas)
    ideas.sort(key=lambda x: x["id"])

    DATA.mkdir(exist_ok=True)
    (DATA / "ideas.json").write_text(json.dumps(ideas, ensure_ascii=False, indent=1), encoding="utf-8")
    meta = {
        "name": "PRESQUE",
        "tagline": "Le catalogue de ce qui n’existe pas encore.",
        "baseUrl": BASE_URL,
        "count": len(ideas),
        "types": {"App": 16, "Site": 16, "Business": 16},
        "edition": "2026-12-16",
    }
    js = (
        "/* Généré par tools/build.py — ne pas modifier à la main. */\n"
        f"window.PRESQUE_META = {json.dumps(meta, ensure_ascii=False)};\n"
        "window.PRESQUE_IDEAS = " + json.dumps(ideas, ensure_ascii=False, separators=(",", ":")) + ";\n"
    )
    (DATA / "ideas.js").write_text(js, encoding="utf-8")

    # pages statiques (on conserve les og.jpg déjà générés si --no-og)
    kept_og: dict[Path, bytes] = {}
    if IDEE.exists():
        for jpg in IDEE.glob("*/og.jpg"):
            kept_og[jpg] = jpg.read_bytes()
        shutil.rmtree(IDEE)
    IDEE.mkdir()
    n = len(ideas)
    for i, it in enumerate(ideas):
        prev_it = ideas[(i - 1) % n]
        next_it = ideas[(i + 1) % n]
        d = IDEE / it["slug"]
        d.mkdir(parents=True, exist_ok=True)
        (d / "index.html").write_text(static_page(it, prev_it, next_it), encoding="utf-8")
        old_jpg = kept_og.get(IDEE / it["slug"] / "og.jpg")
        if old_jpg:
            (d / "og.jpg").write_bytes(old_jpg)

    # sitemap, robots, 404, .nojekyll
    urls = [BASE_URL] + [share_url(it) for it in ideas]
    sitemap = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u in urls:
        sitemap.append(f"  <url><loc>{esc(u)}</loc></url>")
    sitemap.append("</urlset>")
    (ROOT / "sitemap.xml").write_text("\n".join(sitemap) + "\n", encoding="utf-8")
    (ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {BASE_URL}sitemap.xml\n", encoding="utf-8")
    (ROOT / ".nojekyll").write_text("", encoding="utf-8")

    if not (ROOT / "404.html").exists():
        (ROOT / "404.html").write_text(
            """<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fiche introuvable · PRESQUE</title><meta name="robots" content="noindex">
<link rel="stylesheet" href="/presque/assets/styles.css"></head>
<body class="static-body"><div class="grain" aria-hidden="true"></div>
<main class="static-main" style="text-align:center;padding-top:12vh">
<p class="mono-lbl">ERREUR 404</p>
<h1 class="notfound">Cette idée n’existe pas encore.<br><span class="serif-i">C’est presque le principe.</span></h1>
<p></p><a class="btn btn-primary btn-lg" href="/presque/">Retour au catalogue →</a>
</main></body></html>""",
            encoding="utf-8",
        )

    # OG images
    og_note = "non générées (--no-og)"
    if not no_og and Path(CHROME).exists():
        tmpdir = Path(tempfile.mkdtemp(prefix="presque-og-"))
        try:
            ok = 0
            if render_og(None, ROOT / "assets" / "og.jpg", tmpdir):
                ok += 1
            for it in ideas:
                if render_og(it, IDEE / it["slug"] / "og.jpg", tmpdir):
                    ok += 1
            og_note = f"{ok} images générées"
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)
    else:
        print("OG ignorées (--no-og ou Chromium absent).")

    # récap
    total = sum(mrr_of(it) for it in ideas)
    print(f"VALIDATION OK — {n} idées, 3 types × 16, 2 années × 24")
    print(f"MRR cible total : {fmt_money(total)} · min {fmt_money(min(mrr_of(x) for x in ideas))} · max {fmt_money(max(mrr_of(x) for x in ideas))}")
    print(f"Pages : {n} fiches dans idee/ · sitemap {len(urls)} URLs · OG : {og_note}")
    print(f"Base URL : {BASE_URL}")


if __name__ == "__main__":
    main()
