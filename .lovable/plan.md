# Préparer Podcast Sphere pour PWABuilder et le Microsoft Store

## Où on en est
Le minimum est **déjà atteint** : PWABuilder affiche 0 erreur et indique que le paquet peut être généré. Il reste les 5 avertissements de ta capture. Je propose de les traiter tous les cinq, sans viser 46/46 : la plupart des champs facultatifs ne concernent pas une application de podcasts.

| Avertissement | Ce que je fais |
| --- | --- |
| Description | J'ajoute une courte présentation en anglais |
| Captures d'écran | Je réalise de vraies captures de l'application |
| Orientation | Portrait et paysage autorisés |
| Identifiant | J'ajoute un identifiant fixe, sans créer de doublon chez ceux qui l'ont déjà installée |
| Service worker | L'application s'ouvrira même sans connexion |

## Étapes
1. **Fiche de l'application** : description proposée : « Discover and listen to podcasts from around the world. No account needed. » J'ajoute aussi la langue principale (anglais) et les catégories (divertissement, musique).
2. **Captures d'écran**, interface en anglais :
   - 4 en format ordinateur (1920 × 1080) : accueil, recherche, fiche d'un podcast, lecteur ;
   - 3 en format téléphone (1080 × 1920) : accueil, fiche d'un podcast, lecteur.
   Des pochettes de podcasts réels y apparaîtront. Vérifie qu'elles te conviennent avant de les mettre dans le Store.
3. **Ouverture sans connexion** : l'interface de l'application est gardée sur l'appareil. La recherche, les nouveautés et l'écoute en ligne demandent toujours internet. La version en ligne reste prioritaire, pour que les mises à jour arrivent normalement.

La lecture audio, les abonnements, les textes et l'apparence ne changent pas.

## Vérifications
- Sur une version identique à celle mise en ligne : la fiche et les captures sont bien servies, et l'application se rouvre sans connexion.
- Dans l'aperçu Lovable, le mode hors connexion reste volontairement désactivé.
- Après la mise en ligne sur GitHub Pages, tu relances l'analyse PWABuilder. Le score réel ne peut être confirmé qu'à ce moment-là.

## Ce qui te reste à faire
1. Ton compte et le nom « Podcast Sphere » sont déjà prêts dans Partner Center.
2. Après la mise en ligne, dans PWABuilder : « Package For Stores », choisir **Windows** et recopier ces valeurs (tirées de ta fiche « Identité du produit ») :

   | Champ PWABuilder | Valeur |
   | --- | --- |
   | Package ID | `FHMStudio.PodcastSphere` |
   | Publisher ID | `CN=A0F41526-E5B9-4C78-8C9F-990D4311CCDA` |
   | Publisher display name | `FHM Studio` |

   Pas besoin du paquet Android : ton application est déjà sur Google Play.
3. Remplir la fiche : [au minimum une description et une capture](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/pwa/add-and-edit-store-listing-info), dans au moins une langue.
4. Choisir la catégorie, le prix, les pays et répondre au questionnaire d'âge.
5. Indiquer la [politique de confidentialité](https://radiosphere.be/privacy-policy-podcastsphere.html). Elle est bien en ligne, mais sa présentation parle de l'application **mobile**. Je te conseille d'y mentionner aussi le site web et la version Windows (à faire dans le projet RadioSphere.be).

## Détails techniques
- `public/site.webmanifest` : `id: "/"` (identique au `start_url` actuel), `scope`, `description`, `lang: "en"`, `dir: "ltr"`, `categories`, `orientation: "any"`, `screenshots` avec `form_factor` et `label`.
- Captures dans `public/screenshots/` (vrais fichiers, car les liens Lovable Assets ne fonctionnent pas sur GitHub Pages). Même format pour chaque `form_factor`.
- `vite-plugin-pwa` en `generateSW`, `manifest: false`, `injectRegister: null`, fichier `/sw.js`, navigation en `NetworkFirst`, fichiers compilés en `CacheFirst`. Flux RSS, catalogue Apple et audio non mis en cache par le service worker.
- Enregistrement depuis un seul module protégé : jamais en développement, en iframe ou sur les adresses d'aperçu ; `?sw=off` pour le désactiver.
- La génération doit avoir lieu après le pré-rendu de `vite-react-ssg`, pour que la page mise en cache soit la bonne. À contrôler sur le résultat de `npm run build`, celui qu'utilise GitHub Actions.
- Règle ajoutée dans `AGENTS.md`.

## Idées facultatives
- Raccourcis « Recherche » et « Bibliothèque » au clic droit sur l'icône Windows.
