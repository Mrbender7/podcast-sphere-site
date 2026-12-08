# Secours automatique pour les flux RSS publics bloqués (Option 2)

## Ce qui change pour l'utilisateur
- Les podcasts comme FloodCast (Acast) se chargent sur podcast.radiosphere.be au lieu d'afficher l'erreur.
- L'app essaie toujours d'abord la lecture directe ; le relais n'est utilisé que si le navigateur bloque.
- Les flux privés ajoutés à la main ne passent jamais par le relais (comportement inchangé).
- Un interrupteur dans Réglages > Données : « Relais de secours pour les flux bloqués » (activé par défaut), avec une phrase expliquant qu'il s'agit d'un service tiers qui voit l'adresse du flux public.

## Étapes
1. Dans le service podcast, ajouter une fonction de secours : lecture directe → si échec réseau/CORS et flux public → relais public, avec un deuxième relais en réserve si le premier tombe (délai court).
2. Vérifier que la réponse est bien du XML RSS avant de la parser ; sinon afficher l'erreur actuelle en nommant la source.
3. Ne jamais appeler le relais pour un podcast privé ni pour une adresse contenant un jeton.
4. Ajouter l'interrupteur dans Réglages, mémorisé localement, traduit dans les 13 langues.
5. Tests : flux privé jamais relayé ; relais désactivé = pas d'appel ; secours appelé seulement après échec direct.
6. Vérifier FloodCast dans la preview.

## Détails techniques
- `PodcastService.fetchDirect` reste le premier essai ; nouveau `fetchPublicFeed(url)` avec relais `api.allorigins.win/raw?url=` puis `corsproxy.io/?url=`, `credentials: "omit"`, `no-referrer`.
- Garde : `!podcast.isPrivate`, URL sans paramètres de type token/key/auth.
- Réglage `podcastsphere_cors_relay` dans localStorage (protégé SSR).
- Mise à jour d'AGENTS.md et de la mémoire « Podcast API » : relais public autorisé uniquement en secours pour les flux publics, désactivable.
- Limite connue : ces relais gratuits peuvent être lents ou indisponibles ; une option Infomaniak pourra les remplacer plus tard.
