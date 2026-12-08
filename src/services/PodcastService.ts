import { Podcast, Episode } from "@/types/podcast";
import { parseRssXml, getCachedPrivateFeed } from "@/services/PrivateFeedService";

const ITUNES_URL = "https://itunes.apple.com";
const FEED_RELAY_URL = "https://radiosphere-proxy.mrbender7.workers.dev/";
const REQUEST_TIMEOUT = 20000;
const CACHE_TTL = 5 * 60 * 1000;
const feedRegistry = new Map<number, Podcast>();
const episodeCache = new Map<number, { episodes: Episode[]; podcast: Podcast; fetchedAt: number }>();
const pendingFeeds = new Map<number, Promise<{ episodes: Episode[]; podcast: Podcast }>>();
let callbackSequence = 0;

export class PodcastSourceError extends Error {
  constructor(public readonly translationKey: string, public readonly source: string) {
    super(`${translationKey}: ${source}`);
    this.name = "PodcastSourceError";
  }
}

interface ITunesPodcast {
  collectionId?: number;
  trackId?: number;
  collectionName?: string;
  trackName?: string;
  artistName?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  genres?: string[];
  releaseDate?: string;
  language?: string;
}
interface ITunesResponse { results?: ITunesPodcast[] }
interface ChartEntry {
  id?: { attributes?: { "im:id"?: string } };
  "im:name"?: { label?: string };
  "im:artist"?: { label?: string };
  "im:image"?: { label?: string }[];
  summary?: { label?: string };
  category?: { attributes?: { label?: string } };
}

async function fetchDirect(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const response = await fetch(url, {
      signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer",
    });
    // Read the body while the timeout remains active, including on older WebViews.
    const body = await response.text();
    return new Response(body, { status: response.status, statusText: response.statusText });
  } finally { clearTimeout(timer); }
}

function canRelayFeed(url: string, isPrivate: boolean): boolean {
  if (isPrivate) return false;
  try {
    const parsed = new URL(url);
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) return false;
    const sensitiveParameter = /^(token|key|auth|secret|password|sig|signature|apikey|access_token)$/i;
    return ![...parsed.searchParams.keys()].some((key) => sensitiveParameter.test(key));
  } catch {
    return false;
  }
}

/** Try the publisher first, then RadioSphere's own relay for eligible public feeds. */
export async function fetchPublicFeedXml(url: string, isPrivate = false, fetcher = fetchDirect): Promise<string> {
  try {
    const response = await fetcher(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } catch (directError) {
    if (!canRelayFeed(url, isPrivate)) throw directError;
    const relayUrl = `${FEED_RELAY_URL}?${new URLSearchParams({ url })}`;
    const response = await fetcher(relayUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  }
}

function jsonp<T>(path: string, params: Record<string, string>): Promise<T> {
  if (typeof document === "undefined") return Promise.reject(new PodcastSourceError("catalogue.unavailable", "iTunes"));
  return new Promise((resolve, reject) => {
    const callback = `jsonpCallback${Date.now()}${++callbackSequence}`;
    const callbacks = window as unknown as Record<string, unknown>;
    const script = document.createElement("script");
    const cleanup = () => {
      clearTimeout(timeout);
      script.remove();
      delete callbacks[callback];
    };
    const timeout = setTimeout(() => {
      cleanup();
      reject(new PodcastSourceError("catalogue.unavailable", "iTunes"));
    }, REQUEST_TIMEOUT);
    callbacks[callback] = (data: T) => { cleanup(); resolve(data); };
    script.onerror = () => {
      cleanup();
      reject(new PodcastSourceError("catalogue.unavailable", "iTunes"));
    };
    script.src = `${ITUNES_URL}${path}?${new URLSearchParams({ ...params, callback })}`;
    script.async = true;
    script.referrerPolicy = "no-referrer";
    document.head.appendChild(script);
  });
}

function httpUrl(value?: string): string {
  if (!value) return "";
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? url.href : ""; } catch { return ""; }
}

// Keep feeds on the device, including saved subscriptions with legacy IDs.
export function registerPodcast(podcast: Podcast): void {
  if (podcast.id > 0 && !podcast.isPrivate && httpUrl(podcast.feedUrl || podcast.url)) {
    feedRegistry.set(podcast.id, podcast);
  }
}

function normalizePodcast(raw: ITunesPodcast): Podcast {
  const date = Date.parse(raw.releaseDate || "");
  const podcast: Podcast = {
    id: raw.collectionId || raw.trackId || 0,
    title: raw.collectionName || raw.trackName || "Untitled",
    author: raw.artistName || "",
    image: raw.artworkUrl600 || raw.artworkUrl100 || "",
    description: "",
    url: httpUrl(raw.feedUrl),
    feedUrl: httpUrl(raw.feedUrl),
    categories: (raw.genres || []).filter((genre) => genre !== "Podcasts"),
    lastEpisodeDate: Number.isNaN(date) ? 0 : Math.floor(date / 1000),
    // Apple does not provide a reliable language. Never equate storefront with language.
    language: (raw.language || "").split(/[-_]/)[0].toLowerCase(),
  };
  registerPodcast(podcast);
  return podcast;
}

function resultPodcasts(data: ITunesResponse): Podcast[] {
  return (data.results || []).filter((raw) => raw.collectionId || raw.trackId).map(normalizePodcast);
}

export async function searchPodcasts(term: string, max = 20): Promise<Podcast[]> {
  if (!term.trim()) return [];
  return resultPodcasts(await jsonp<ITunesResponse>("/search", {
    term: term.trim(), media: "podcast", entity: "podcast", limit: String(Math.min(200, Math.max(1, max))),
  }));
}

const COUNTRIES: Record<string, string> = {
  fr: "fr", en: "us", es: "es", de: "de", ja: "jp", it: "it", nl: "nl", pt: "pt",
  pl: "pl", zh: "cn", tr: "tr", ru: "ru", id: "id", ar: "sa",
};

export async function getTrendingPodcasts(max = 20, lang?: string): Promise<Podcast[]> {
  const country = COUNTRIES[(lang || "en").split(/[-_]/)[0]] || "us";
  const limit = Math.min(100, Math.max(1, max));
  let entries: ChartEntry[];
  try {
    const response = await fetchDirect(`${ITUNES_URL}/${country}/rss/toppodcasts/limit=${limit}/json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json() as { feed?: { entry?: ChartEntry[] } };
    entries = data.feed?.entry || [];
  } catch { throw new PodcastSourceError("catalogue.unavailable", "iTunes"); }
  const ids = entries.map((entry) => entry.id?.attributes?.["im:id"]).filter((id): id is string => Boolean(id));
  if (!ids.length) return [];
  // One batched lookup resolves feed URLs while preserving the chart's rank order.
  const podcasts = resultPodcasts(await jsonp<ITunesResponse>("/lookup", { id: ids.join(","), entity: "podcast", country }));
  const byId = new Map(podcasts.map((podcast) => [String(podcast.id), podcast]));
  return entries.flatMap((entry) => {
    const podcast = byId.get(entry.id?.attributes?.["im:id"] || "");
    if (!podcast) return [];
    podcast.description = entry.summary?.label || "";
    if (!podcast.categories.length && entry.category?.attributes?.label) podcast.categories = [entry.category.attributes.label];
    return [podcast];
  });
}

export async function getPodcastById(feedId: number): Promise<Podcast | null> {
  if (feedId < 0) return getCachedPrivateFeed(feedId)?.podcast || null;
  const registered = feedRegistry.get(feedId);
  if (registered) return registered;
  const data = await jsonp<ITunesResponse>("/lookup", { id: String(feedId), entity: "podcast" });
  return resultPodcasts(data).find((podcast) => podcast.id === feedId) || null;
}

export interface EpisodePage {
  episodes: Episode[];
  hasMore: boolean;
  podcast?: Podcast;
}

// Feed + enclosure keeps episode IDs stable even when the RSS item order changes.
function episodeId(feedId: number, enclosure: string, fallback: number): number {
  let hash = 2166136261;
  for (const char of `${feedId}:${enclosure || fallback}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

async function loadPublicFeed(feedId: number): Promise<{ episodes: Episode[]; podcast: Podcast }> {
  const podcast = await getPodcastById(feedId);
  const feedUrl = httpUrl(podcast?.feedUrl || podcast?.url);
  if (!podcast || !feedUrl) throw new PodcastSourceError("catalogue.feedMissing", "iTunes");
  let xml: string;
  try {
    xml = await fetchPublicFeedXml(feedUrl, podcast.isPrivate);
  } catch { throw new PodcastSourceError("catalogue.rssUnavailable", new URL(feedUrl).hostname); }
  let parsed: ReturnType<typeof parseRssXml>;
  try { parsed = parseRssXml(xml, feedUrl); }
  catch { throw new PodcastSourceError("catalogue.rssInvalid", new URL(feedUrl).hostname); }
  const enriched: Podcast = {
    ...podcast, description: parsed.podcast.description || podcast.description,
    link: httpUrl(parsed.podcast.link), language: parsed.podcast.language || podcast.language,
    lastEpisodeDate: parsed.podcast.lastEpisodeDate,
  };
  registerPodcast(enriched);
  const episodes = parsed.episodes.filter((episode) => httpUrl(episode.enclosureUrl)).map((episode) => ({
    ...episode, id: episodeId(feedId, episode.enclosureUrl, episode.id), feedId,
    feedTitle: parsed.podcast.title || podcast.title, feedAuthor: parsed.podcast.author || podcast.author,
    image: episode.image || podcast.image, feedImage: parsed.podcast.image || podcast.image,
  })).sort((a, b) => b.datePublished - a.datePublished);
  episodeCache.set(feedId, { episodes, podcast: enriched, fetchedAt: Date.now() });
  return { episodes, podcast: enriched };
}

export async function getEpisodesByFeedId(feedId: number, max = 1000, before?: number): Promise<EpisodePage> {
  if (feedId < 0) {
    const cached = getCachedPrivateFeed(feedId);
    const episodes = (cached?.episodes || []).filter((episode) => before === undefined || episode.datePublished < before);
    return { episodes: episodes.slice(0, max), hasMore: episodes.length > max, podcast: cached?.podcast };
  }
  let result = episodeCache.get(feedId);
  if (!result || Date.now() - result.fetchedAt > CACHE_TTL) {
    let pending = pendingFeeds.get(feedId);
    if (!pending) {
      pending = loadPublicFeed(feedId).finally(() => { pendingFeeds.delete(feedId); });
      pendingFeeds.set(feedId, pending);
    }
    const loaded = await pending;
    result = { ...loaded, fetchedAt: Date.now() };
  }
  const episodes = result.episodes.filter((episode) => before === undefined || episode.datePublished < before);
  return { episodes: episodes.slice(0, max), hasMore: episodes.length > max, podcast: result.podcast };
}

export async function searchPodcastsByCategory(category: string, max = 20): Promise<Podcast[]> {
  return searchPodcasts(category, max);
}
