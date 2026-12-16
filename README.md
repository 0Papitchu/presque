# PRESQUE — Le catalogue de ce qui n’existe pas encore

48 idées d’apps, de sites et de business crédibles pour 2027—2028, chacune chiffrée à plus de
1 M$ de revenus mensuels (MRR). Un générateur au hasard, un catalogue filtrable, 48 fiches
statiques partageables, un kit X/Twitter.

- **En ligne (GitHub Pages)** : https://0papitchu.github.io/presque/
- **Miroir Harness** : https://gbpbot-vps.tailfa9d88.ts.net/presque/
- **Code** : https://github.com/0Papitchu/presque

> Exercice de prospective et de design. Les noms sont des noms de travail, les chiffres des
> ordres de grandeur pour tester une idée, pas des prévisions ni un conseil d’investissement.
> Aucune de ces sociétés n’existe — c’est le principe.

## Ce que fait le site

| Fonction | Détail |
| --- | --- |
| Générateur | Tire une idée au hasard (bouton ou touche **Espace**), filtres format (App / Site / Business) et année (2027 / 2028) |
| Fiche tirée | Accroche, pitch, équation `unités × tarif = MRR`, la brèche, score, mois jusqu’à 1 M$ |
| Fiche complète | 10 sections : pourquoi maintenant, pourquoi pas encore, client zéro, modèle, équation + trajectoire, protection, concurrence, MVP 30 jours, risques, brèche ; navigation ← → au clavier (Échap pour fermer) |
| Catalogue | 48 fiches, recherche insensible aux accents, filtres format / année, filtre « Enregistrées » |
| Collection | Enregistrement local des fiches (localStorage, avec repli en mémoire si le stockage est bloqué) |
| Partage | X (intent), copie de la fiche en texte, téléchargement d’une image PNG générée au canvas, page statique par fiche avec carte OG dédiée (`og.jpg`) |
| Pages statiques | `idee/<slug>/` pré-rendue à la compilation : titre, meta OG/Twitter, JSON-LD, fiche complète lisible sans JavaScript, pagination entre fiches |
| Méthode | Protocole en 6 points + colophon + avertissement |
| Accessibilité | `prefers-reduced-motion`, focus visible, lien d’évitement, `aria-live` sur le tirage, piège de focus dans le modal |

100 % statique, sans framework ni CDN : polices auto-hébergées, aucune requête vers un tiers.
Compatible sous-chemin (`/presque/` sur GitHub Pages comme sur le miroir Harness) grâce aux
chemins relatifs.

## Structure

```
.
├── index.html               # application (générateur + catalogue + méthode)
├── assets/
│   ├── styles.css           # design system éditorial complet
│   ├── app.js               # tirage, catalogue, modal, collection, canvas, clavier
│   ├── static.js            # pages statiques : copie du lien
│   ├── fonts/               # Archivo, Instrument Serif, DM Mono (woff2, OFL)
│   ├── favicon.svg, apple-touch-icon.png, og.jpg
├── data/
│   ├── src/*.json           # 6 fichiers sources (8 idées chacun)
│   ├── ideas.json           # sortie compilée (lisible)
│   └── ideas.js             # window.PRESQUE_IDEAS + window.PRESQUE_META
├── idee/<slug>/             # 48 pages statiques + og.jpg par fiche
├── launch/kit-x.md          # kit de lancement X/Twitter
├── tools/build.py           # validation, compilation, pages, sitemap, OG
├── sitemap.xml, robots.txt, 404.html, .nojekyll
└── README.md
```

## Données

Une idée = un objet JSON avec exactement ces clés :

`id`, `slug`, `name`, `type` (`App` | `Site` | `Business`), `format`, `sector`, `market`,
`year` (2027 | 2028), `tagline`, `pitch`, `whyNow` (3 puces), `whyNotYet`,
`customer { who, trigger }`, `model { lines (2–3), motion }`,
`math { units, unitsLabel, rate, rateLabel, share }`, `months`, `score`, `moat`,
`competition`, `mvp` (3 puces), `risks` (2 puces), `twist`.

Règle de chiffrage : `MRR = units × rate`, doit être ≥ 1 000 000 $. Quand `rate < 1`, il s’agit
d’une commission (`units` = volume mensuel en $, `rate` = taux). Répartition : 16 App, 16 Site,
16 Business ; 8 par format et par année (2027 et 2028).

Le build **refuse** de compiler si une clé manque, si un id/slug/name est en double, si une
liste n’a pas le bon nombre d’éléments ou si un MRR passe sous 1 M$.

## Construire et mettre à jour

```bash
python3 tools/build.py            # valide, compile, génère pages + sitemap + 49 images OG
python3 tools/build.py --no-og    # plus rapide : conserve les og.jpg existants
PRESQUE_BASE_URL=https://exemple.fr/presque/ python3 tools/build.py
```

La variable `PRESQUE_BASE_URL` (défaut `https://0papitchu.github.io/presque/`) alimente les
URLs canoniques, les images OG, le sitemap et les liens de partage. Les images OG nécessitent
Chromium headless et ImageMagick (`convert`).

Tester en local :

```bash
python3 -m http.server 8765
# http://127.0.0.1:8765/  ·  http://127.0.0.1:8765/idee/meridien/
```

## Déploiement

- **GitHub Pages** : dépôt public `0Papitchu/presque`, branche `main`, racine `/` — le site est
  publié à `https://0papitchu.github.io/presque/`. `.nojekyll` évite le traitement Jekyll.
- **Miroir Harness** : `maxxing infra site add presque --dir <dossier>` (chemin
  `/presque/`, sandbox CSP sans stockage — le site gère l’absence de localStorage).

Après un changement de contenu : `python3 tools/build.py`, puis commit et push.

## Design

- **Direction** : « preuve de vie / archive de presse » — papier cassé `#F3EFE6`, encre
  `#14130F`, cobalt `#2643FF` (App), orange `#FF5B2E` (Site), vert profond `#0E6B4F`
  (Business).
- **Typographie** : Archivo variable (titres et UI), Instrument Serif italique (accroches),
  DM Mono (labels et chiffres).
- **Détails** : grain de papier, tampon circulaire, numéros de fiche, filets d’archive, radar
  animé, ombres dures décalées, animations sobres respectant `prefers-reduced-motion`.
- **Polices** : Archivo, Instrument Serif, DM Mono — SIL Open Font License 1.1, auto-hébergées
  dans `assets/fonts/`.

## Kit X/Twitter

Voir [`launch/kit-x.md`](launch/kit-x.md) : thread de lancement prêt à poster, posts courts
de repli, visuels à joindre et suggestions de bio. Aucune publication automatique n’est faite
par le site.
