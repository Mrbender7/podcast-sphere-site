import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Podcast } from "@/types/podcast";

const podcast = (id: number): Podcast => ({ id, title: "Saved podcast", author: "Author", image: "", description: "", url: "https://publisher.example/feed.xml", categories: [], lastEpisodeDate: 0, language: "" });
const rss = `<?xml version="1.0"?><rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>Real publisher</title><description>Publisher description</description><link>https://publisher.example/</link><language>fr-BE</language><itunes:author>Publisher</itunes:author><item><title>Newest</title><guid>new</guid><pubDate>Tue, 08 Dec 2026 07:00:00 GMT</pubDate><enclosure url="https://publisher.example/new.mp3" type="audio/mpeg"/><itunes:duration>01:02:03</itunes:duration></item><item><title>Older</title><guid>old</guid><pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate><enclosure url="https://publisher.example/old.mp3" type="audio/mpeg"/><itunes:duration>90</itunes:duration></item></channel></rss>`;

function answerJsonp(data: unknown) {
  const script = document.querySelector<HTMLScriptElement>('script[src^="https://itunes.apple.com"]');
  if (!script) throw new Error("Missing JSONP script");
  const url = new URL(script.src);
  const callback = url.searchParams.get("callback") || "";
  const fn = (window as unknown as Record<string, unknown>)[callback];
  if (typeof fn !== "function") throw new Error("Missing callback");
  fn(data);
  return { url, callback };
}

beforeEach(() => { vi.resetModules(); localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); document.querySelectorAll('script[src^="https://itunes.apple.com"]').forEach((script) => script.remove()); });

describe("public iTunes catalogue", () => {
  it("searches podcasts with strictly alphanumeric JSONP callbacks and no credentials", async () => {
    const service = await import("./PodcastService");
    const pending = service.searchPodcasts("Science & news", 20);
    const { url, callback } = answerJsonp({ results: [{ collectionId: 123, collectionName: "Science", feedUrl: "https://publisher.example/feed.xml", genres: ["Podcasts", "Science"] }] });
    expect(url.origin).toBe("https://itunes.apple.com");
    expect(url.pathname).toBe("/search");
    expect(url.searchParams.get("media")).toBe("podcast");
    expect(url.searchParams.get("entity")).toBe("podcast");
    expect(url.searchParams.get("term")).toBe("Science & news");
    expect(callback).toMatch(/^jsonpCallback[a-zA-Z0-9]+$/);
    expect((window as unknown as Record<string, unknown>)[callback]).toBeUndefined();
    expect((await pending)[0]).toMatchObject({ id: 123, feedUrl: "https://publisher.example/feed.xml", categories: ["Science"], language: "" });
  });
  it("resolves lookup through Apple JSONP", async () => {
    const service = await import("./PodcastService");
    const pending = service.getPodcastById(456);
    const { url } = answerJsonp({ results: [{ collectionId: 456, feedUrl: "https://publisher.example/feed.xml" }] });
    expect(url.pathname).toBe("/lookup");
    expect(url.searchParams.get("id")).toBe("456");
    expect((await pending)?.id).toBe(456);
  });
  it("requests the country-specific top feed and preserves its order after batched lookup", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ feed: { entry: [{ id: { attributes: { "im:id": "2" } } }, { id: { attributes: { "im:id": "1" } } }] } })));
    vi.stubGlobal("fetch", fetchMock);
    const service = await import("./PodcastService");
    const pending = service.getTrendingPodcasts(20, "fr");
    await vi.waitFor(() => expect(document.querySelector('script[src^="https://itunes.apple.com"]')).not.toBeNull());
    const { url } = answerJsonp({ results: [{ collectionId: 1 }, { collectionId: 2 }] });
    expect(fetchMock.mock.calls[0][0]).toBe("https://itunes.apple.com/fr/rss/toppodcasts/limit=20/json");
    expect(url.searchParams.get("id")).toBe("2,1");
    expect((await pending).map((item) => item.id)).toEqual([2, 1]);
  });
  it("loads RSS directly using a locally registered legacy feed and preserves metadata and pagination", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(rss));
    vi.stubGlobal("fetch", fetchMock);
    const service = await import("./PodcastService");
    service.registerPodcast(podcast(789));
    const first = await service.getEpisodesByFeedId(789, 1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://publisher.example/feed.xml");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: "omit" });
    expect(first.episodes[0]).toMatchObject({ title: "Newest", duration: 3723, feedId: 789, enclosureUrl: "https://publisher.example/new.mp3" });
    expect(first.podcast).toMatchObject({ link: "https://publisher.example/", language: "fr", description: "Publisher description" });
    expect(first.hasMore).toBe(true);
    const next = await service.getEpisodesByFeedId(789, 1, first.episodes[0].datePublished);
    expect(next.episodes[0].title).toBe("Older");
    expect(next.hasMore).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });
  it("reports the failed RSS source when the relay is off", async () => {
    localStorage.setItem("podcastsphere_cors_relay", "off");
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);
    const service = await import("./PodcastService");
    service.registerPodcast(podcast(987));
    await expect(service.getEpisodesByFeedId(987)).rejects.toMatchObject({ translationKey: "catalogue.rssUnavailable", source: "publisher.example" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://publisher.example/feed.xml");
  });
  it("never submits a private feed ID to Apple", async () => {
    const service = await import("./PodcastService");
    expect(await service.getPodcastById(-123)).toBeNull();
    expect(await service.getEpisodesByFeedId(-123)).toMatchObject({ episodes: [], hasMore: false });
    expect(document.querySelector('script[src^="https://itunes.apple.com"]')).toBeNull();
  });
  it("cleans up JSONP on timeout and reports Apple as the failed source", async () => {
    vi.useFakeTimers();
    const service = await import("./PodcastService");
    const pending = service.searchPodcasts("science");
    const assertion = expect(pending).rejects.toMatchObject({ translationKey: "catalogue.unavailable", source: "iTunes" });
    await vi.advanceTimersByTimeAsync(20000);
    await assertion;
    expect(document.querySelector('script[src^="https://itunes.apple.com"]')).toBeNull();
  });
});

describe("public feed CORS relay", () => {
  const ok = (body: string) => new Response(body, { status: 200 });
  const rssBody = "<?xml version=\"1.0\"?><rss><channel></channel></rss>";
  beforeEach(() => localStorage.removeItem("podcastsphere_cors_relay"));

  it("uses the relay only after the direct fetch fails", async () => {
    const { fetchPublicFeedXml } = await import("@/services/PodcastService");
    const calls: string[] = [];
    const fetcher = async (u: string) => { calls.push(u); if (calls.length === 1) throw new TypeError("CORS"); return ok(rssBody); };
    await expect(fetchPublicFeedXml("https://feeds.acast.com/x", false, fetcher)).resolves.toBe(rssBody);
    expect(calls[0]).toBe("https://feeds.acast.com/x");
    expect(calls[1]).toContain("allorigins");
  });

  it("never relays a private feed", async () => {
    const { fetchPublicFeedXml } = await import("@/services/PodcastService");
    const calls: string[] = [];
    const fetcher = async (u: string) => { calls.push(u); throw new TypeError("CORS"); };
    await expect(fetchPublicFeedXml("https://host/feed", true, fetcher)).rejects.toThrow();
    expect(calls).toEqual(["https://host/feed"]);
  });

  it("never relays a URL carrying a token", async () => {
    const { canUseRelay } = await import("@/services/PodcastService");
    expect(canUseRelay("https://host/feed?token=abc", false)).toBe(false);
  });

  it("does not relay when the setting is off", async () => {
    const { fetchPublicFeedXml, setCorsRelayEnabled } = await import("@/services/PodcastService");
    setCorsRelayEnabled(false);
    const calls: string[] = [];
    const fetcher = async (u: string) => { calls.push(u); throw new TypeError("CORS"); };
    await expect(fetchPublicFeedXml("https://feeds.acast.com/x", false, fetcher)).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });
});
