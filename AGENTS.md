# Catalogue architecture
- Bundle the two transparent sidebar brand PNGs as Vite imports so GitHub Pages and its installed PWA serve them independently of Lovable's asset routes; retain CDN pointers as source references.
- Keep catalogue requests in PodcastService using browser-only JSONP for search/lookup and direct Apple chart fetches; static hosting needs no server or credentials.
- Public RSS is fetched directly first, then through RadioSphere's own Cloudflare Worker only when the direct request fails; never use third-party public CORS relays. Private feeds and URLs containing credentials are never relayed.
- Register saved podcasts before resolving their episodes and retain their existing IDs; local subscriptions must continue resolving by their RSS URL across catalogue changes.
- Reuse the existing RSS parser without saving public feeds in the private-feed cache; private URLs must never be sent to a catalogue service.
- Treat absent catalogue language as unknown, not as the storefront language; unknown metadata must not hide all search results.
- Resolve official website links from RSS channel metadata, not store listing URLs; the website button must open the publisher's site.
