# PRESQUE — Le catalogue de ce qui n’existe pas encore

48 idées d’apps, de sites et de business crédibles pour 2027—2028, chacune chiffrée à plus de
1 M$ de revenus mensuels (MRR). Une page d’accueil en forme de registre imprimé : une seule
barre, on tape, on filtre, on clique — une fiche sort du catalogue. Plus 48 fiches complètes et
partageables.

- **En ligne (GitHub Pages)** : https://0papitchu.github.io/presque/
- **Code** : https://github.com/0Papitchu/presque

> Exercice de prospective et de design. Les noms sont des noms de travail, les chiffres des
> ordres de grandeur pour tester une idée, pas des prévisions ni un conseil d’investissement.
> Aucune de ces sociétés n’existe — c’est le principe.

## Ce que fait le site

| Fonction | Détail |
| --- | --- |
| Palette d’accueil | Registre éditorial papier/encre : cliquer dans la barre (ou sur « Tirer une fiche » / touche **Espace**) tire une idée ; **⌘K** ou **/** donnent le focus au champ. Le tirage feuillette le registre puis pose la fiche avec son tampon |
| Filtres | Format : Tous, App, App mobile, App web, Site, Site web, Business — Année : Toutes, 2027, 2028 — Enregistrées ; un filtre relance un tirage dans le périmètre |
| Recherche | Saisie libre (nom, secteur, pitch, mot-clé…), suggestions en direct (jusqu’à 6 fiches), flèches ↑ ↓ puis Entrée, ou clic pour ouvrir une fiche précise |
| Résultat | Fiche synthétique : nom, accroche, pitch, équation `unités × tarif = MRR`, brèche, score, mois jusqu’à 1 M$, actions (lire, copier, X, image, enregistrer, page dédiée) |
| URL dynamique | Chaque tirage met l’URL à jour (`?idea=<slug>`, plus `format`, `year`, `saved` si actifs) ; `&fiche=1` quand la fiche complète est ouverte, pour des liens partageables |
| Fiche complète | Modal 10 sections : pourquoi maintenant, pourquoi pas encore, client zéro, modèle, équation + trajectoire, protection, concurrence, MVP 30 jours, risques, brèche ; navigation ← → (Échap pour fermer) |
| Collection | Enregistrement local des fiches (localStorage, avec repli en mémoire si le stockage est bloqué) |
| Partage | X (intent), copie de la fiche en texte, téléchargement d’une image PNG générée au canvas, page statique par fiche avec carte OG dédiée (`og.jpg`) |
| Pages statiques | `idee/<slug>/` pré-rendue à la compilation : titre, meta OG/Twitter, JSON-LD, fiche complète lisible sans JavaScript, pagination entre fiches |
| Accessibilité | `prefers-reduced-motion`, focus visible, lien d’évitement, `aria-live` sur le résultat, piège de focus dans le modal, libellés ARIA sur les filtres |

100 % statique, sans framework ni CDN : polices auto-hébergées, aucune requête vers un tiers.
Compatible sous-chemin (`/presque/` sur GitHub Pages) grâce aux chemins relatifs.

## Structure

```
.
├── index.html               # palette d’accueil (recherche, filtres, résultat, modal)
├── assets/
│   ├── styles.css           # accueil « registre » papier/encre + design éditorial des fiches
│   ├── app.js               # tirage, filtres, recherche, URL, modal, collection, canvas, clavier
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

Les filtres fins de la palette s’appuient sur le champ `format` : `App` (16), `App mobile` (13,
dont les apps mobiles & web), `App web` (5), `Site` (16), `Site web` (12, dont « Plateforme
web »), `Business` (16).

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
- **Miroir Harness** : non activé (l’ajout d’un chemin exige un domaine servi par Caddy).

Après un changement de contenu : `python3 tools/build.py`, puis commit et push.

## Design

- **Accueil** : « le registre » — même langage que les fiches, en plein papier : papier cassé
  `#F3EFE6`, encre `#14130F`, filets, angles droits, ombres dures, tampon circulaire et
  accents par type (cobalt App, orange Site, vert Business). Aucun dégradé, aucun halo, aucun
  verre dépoli. Mouvement mécanique et bref : la fiche sort, le registre feuillette ses lignes
  (numéros et noms défilent, curseur encre, barre de progression), puis la fiche se pose,
  son nom se découpe, les compteurs MRR/score/mois défilent et le tampon s’abat.
- **Fiches & modal** : même direction « archive de presse » — papier, encre, chiffres
  monumentaux, tampons et filets d’archive, cohérente avec l’accueil.
- **Typographie** : Archivo variable (titres et UI), Instrument Serif italique (accroches),
  DM Mono (labels et chiffres).
- **Polices** : Archivo, Instrument Serif, DM Mono — SIL Open Font License 1.1, auto-hébergées
  dans `assets/fonts/`.

## Kit X/Twitter

Voir [`launch/kit-x.md`](launch/kit-x.md) : thread de lancement prêt à poster, posts courts
de repli, visuels à joindre et suggestions de bio. Aucune publication automatique n’est faite
par le site.
