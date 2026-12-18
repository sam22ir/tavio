# Revora Facilité — Maquette du site (brief développeur)

Site e-commerce de **vente à tempérament** (financement islamique Mourabaha via banques partenaires) : électroménager, meubles & cuisines, high-tech.
Ce dossier est une **maquette fonctionnelle** : elle fixe le design, les contenus et le parcours client. Le back-end reste à développer.

## 1. Contenu du dossier

| Dossier | Contenu |
|---|---|
| `demo/revora-facilite.html` | La maquette complète en un seul fichier (images et polices intégrées). S'ouvre dans n'importe quel navigateur, sans serveur. |
| `screenshots/` | Captures desktop (AR et FR), mobile (AR) et panier de financement. |
| `assets/banner/` | Bannière principale (original JPG + version WebP optimisée). |
| `assets/products/` | Photos des produits réels (le lave-vaisselle a 2 photos : fermé / ouvert, affichée au survol). |
| `assets/categories/` | Visuels PNG transparents des 3 catégories. |
| `assets/logos/` | Logo Revora (blanc, bleu) et symbole R. |
| `assets/fonts/` | Police de marque GE SS Two (Light 300, Medium 500). |
| `data/products.json` | Catalogue de démo : catégories, produits (AR/FR), prix comptant, images, réglages du simulateur. |
| `data/design-tokens.css` | Couleurs, polices, rayons et ombres à reprendre tels quels. |

## 2. Identité visuelle

- **Couleurs** : bleu royal `#0047A1` + blanc royal `#FFFFFF` (principales), dérivés du bleu, et un neutre chaud ivoire `#F6F1E9` pour les sections alternées. Pas d'autres couleurs (vert/rouge uniquement pour les états du dossier).
- **Typographie** : GE SS Two pour l'arabe. Elle ne contient pas de caractères latins : elle est limitée à l'arabe via `unicode-range`, le texte FR/EN et **tous les chiffres** s'affichent en Montserrat (Google Fonts). Ne pas retirer ce réglage, sinon les chiffres apparaissent en indo-arabes (٧,٢).
- **Icônes « verre »** : orbe bleu + panneau translucide `backdrop-filter`. Voir la classe `.gicon` dans la maquette.
- **Bilingue** : arabe par défaut (`dir="rtl"`), bouton FR. Toute la mise en page s'inverse via les propriétés logiques CSS (`inset-inline-*`, `margin-inline-*`).
- **Licence** : GE SS Two est une police commerciale — vérifier la licence web avant la mise en ligne.

## 3. Sections de la page (dans l'ordre)

1. Barre d'info + header sticky (logo, menu, langue, bouton panier avec compteur).
2. **Bannière** : photo pleine largeur, texte à droite (zone ivoire), boutons + 3 chiffres clés (zone bleue). Sous 1100 px : image en haut, texte dessous sur fond bleu.
3. Ruban défilant (avantages).
4. **Simulateur** : choix du produit (vignettes), durée 12–60 mois, mensualité animée, ajout au panier.
5. Catégories (3 tuiles cliquables → filtrent le catalogue).
6. Offres du moment (3 cartes).
7. **Catalogue** : filtres par catégorie, prix comptant + « à partir de X DA/mois » (calculé sur 60 mois).
8. Comment ça marche (4 étapes) + pièces à fournir.
9. Avantages, FAQ (accordéon), bandeau d'appel à l'action, contact, footer.
10. **Panier de financement** (tiroir latéral) + barre fixe en bas sur mobile.

## 4. Règles métier du simulateur (valeurs de démo, à confirmer avec la banque)

- Montant total = prix comptant × (1 + marge annuelle × durée en mois / 12) ; mensualité = total / durée.
- Marge annuelle de démo : **8 %** (`settings.margin_annual_demo`) — à remplacer par le barème réel de la banque.
- Durées : 12, 24, 36, 48, 60 mois.
- Financement minimum : **40 000 DA** (plusieurs produits peuvent être combinés dans un seul dossier).
- Éligibilité indicative : mensualité ≤ **30 % du salaire net** saisi par le client.

## 5. Ce qui est simulé et doit être développé

| Élément | Dans la maquette | À faire |
|---|---|---|
| Catalogue | Données en dur dans le JS | Back-office produits (prix, stock, photos, catégories, badges, AR/FR) |
| Prix | **Estimés**, à remplacer | Prix réels + mise à jour par l'équipe |
| Produits sans photo | Illustrations provisoires | Remplacer par des photos réelles fond blanc |
| Panier | `localStorage` du navigateur | Panier serveur ou session |
| Formulaire de demande | N'envoie rien | Enregistrement de la demande + envoi au **CRM**, notification à l'équipe (appel de confirmation) |
| Pièces du dossier | Liste informative | Upload des documents (CNI, fiches de paie, relevé CCP…) en option |
| Coordonnées | Téléphone et email fictifs | Coordonnées réelles, WhatsApp |
| Offres | Exemples | Gestion des offres depuis le back-office |

Champs du formulaire : nom complet, téléphone, situation (public / privé / retraité / allocation), salaire versé sur (CCP / banque), wilaya, salaire net, produits + durée choisie.

## 6. Exigences techniques

- Responsive (testé 390 px → 1440 px), aucune barre de défilement horizontale.
- Mode sombre automatique déjà prévu dans les tokens de la maquette.
- Respect de `prefers-reduced-motion` (toutes les animations se coupent).
- Images en WebP, chargement différé (`loading="lazy"`) dans le catalogue.
- SEO : balises title/description en AR et FR, URLs par produit et par catégorie.
