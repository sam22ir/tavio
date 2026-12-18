# Revora — Brand Kit développeur

Tout ce qu'il faut pour intégrer l'identité Revora (site web, landing pages, plateforme, emails).

## Contenu

| Dossier | Fichiers | Usage |
|---|---|---|
| `logos/` | `revora-logo-blue.png` | Logo principal (fond blanc) |
| | `revora-logo-white.png` | Sur fond bleu / photo sombre |
| | `revora-logo-dark.png` | Version monochrome |
| | `revora-mark-blue.png`, `revora-mark-white.png` | Symbole R seul : favicon, avatar, petites tailles |
| | `revora-logo-original.png` | Fichier source haute résolution (4096 px) |
| `fonts/` | `GE_SS_Two_Light.otf` (300), `GE_SS_Two_Medium.otf` (500) | Police officielle de la marque |
| `tokens/` | `revora-tokens.css` | Variables CSS `--rv-*` + `@font-face` + classes typo `.rv-h1`, `.rv-body`… |
| | `tokens.json` | Source des tokens (couleurs clair/sombre, typo, espacements, rayons) |
| | `tailwind.revora.js` | Extension Tailwind (`bg-revora-royal`, `font-revora`, `rounded-rv-md`…) |
| `components/` | `revora-components.css`, `index.html` | Boutons, badges, cartes KPI, post social, carte de visite, signature email — ouvrir `index.html` pour voir les exemples |
| `guidelines/` | `brand-guidelines.md` | Charte complète (en arabe) : voix, logo, couleurs, typo, usages |

## Intégration rapide

```html
<link rel="stylesheet" href="tokens/revora-tokens.css">
<link rel="stylesheet" href="components/revora-components.css">

<button class="rv-btn">Demander un audit</button>
<h1 class="rv-h1">Acquire. Qualify. Convert.</h1>
```

Adapter les chemins `../fonts/` dans `revora-tokens.css` selon l'arborescence du projet. Conserver `.otf` ou convertir en `.woff2` pour le web.

## Couleurs

Couleurs principales : **Bleu royal `#0047A1`** et **Blanc royal `#FFFFFF`**. Toutes les autres sont des dérivés du bleu.

| Token | Clair | Sombre | Rôle |
|---|---|---|---|
| `--rv-royal` | `#0047A1` | `#6EA6FF` | Couleur de marque, boutons, liens |
| `--rv-royal-white` | `#FFFFFF` | `#FFFFFF` | Blanc royal |
| `--rv-royal-deep` | `#002B66` | `#0B1F45` | Fonds forts, footer, hover |
| `--rv-royal-bright` | `#2F6FD6` | `#9CC4FF` | Accent unique (CTA pub, KPI clé) |
| `--rv-royal-200` | `#B9CFF0` | `#2A4A80` | Éléments secondaires, graphiques |
| `--rv-royal-soft` | `#E8F0FB` | `#12264A` | Fonds de cartes, badges |
| `--rv-ink` / `--rv-ink-muted` | `#0B1530` / `#4B5872` | `#EEF3FB` / `#A3B0C6` | Texte principal / secondaire |
| `--rv-success` / `--rv-danger` | `#1F7A45` / `#C62828` | | États uniquement (dossier accepté / refusé) |

Proportions : 60 % blanc, 30 % bleu royal, 10 % dérivés max. Aucune couleur hors de la famille bleue.

## Typographie

- **GE SS Two** pour tout le texte : Medium (500) titres et chiffres, Light (300) texte courant.
- La police ne contient que l'arabe. Dans `revora-tokens.css` elle est limitée aux caractères arabes (`unicode-range`) : le texte FR/EN, les chiffres et la ponctuation s'affichent automatiquement en **Montserrat** (Google Fonts, 300/500), la police du logo.
- Arabe : `dir="rtl"` sur les blocs arabes.

## Règles clés

- Ne jamais déformer, recolorer, ombrer ou pivoter le logo. Zone de protection = hauteur du « E » de REVORA. Largeur mini : 120 px (logo complet), 24 px (symbole).
- Mode sombre : `<html data-theme="dark">`.
- Favicon : `revora-mark-blue.png` (ou blanc sur carré `#0047A1`).
- Licence : GE SS Two est une police commerciale, vérifier la licence web avant mise en ligne.
