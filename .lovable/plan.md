# Supprimer les relais publics bloqués par les antivirus

## Constat
Bitdefender considère api.codetabs.com comme suspect. Les relais publics gratuits sont donc risqués pour les visiteurs, en plus d'être instables (allorigins hors service, corsproxy.io payant).

## Ce qui change
1. Retirer complètement les relais publics (codetabs, allorigins, corsproxy) : l'app ne contacte plus aucun service tiers pour lire un flux.
2. Les flux RSS restent lus en direct. Si un hébergeur bloque la lecture (ex. Acast/FloodCast), afficher un message clair : « Ce podcast bloque la lecture depuis un navigateur. Ouvrez-le dans l'application Podcast Sphere (Google Play). » avec le badge Google Play.
3. Supprimer l'interrupteur « Relais de secours pour les flux bloqués » dans Réglages > À propos, et ses traductions dans les 13 langues.
4. Mettre à jour les tests : vérifier qu'aucun relais n'est jamais appelé, et que le message s'affiche en cas de blocage.
5. Mettre à jour la mémoire du projet et les règles techniques : plus aucun relais public.

## Pour plus tard (optionnel)
Un petit relais à vous sur votre hébergement Infomaniak (si vous en avez un) permettrait de lire FloodCast sur le site web, sans service tiers.

## Détails techniques
- `PodcastService.ts` : supprimer la liste de relais et le repli ; erreur typée `FeedBlockedError` sur échec CORS.
- Fiche podcast : afficher l'état d'erreur avec lien Google Play.
- `SettingsPage.tsx`, `translations.ts`, `PodcastService.test.ts`, `AGENTS.md`, mémoire `features/podcast-api.md` + index Core.
