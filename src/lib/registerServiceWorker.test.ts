import { describe, expect, it } from "vitest";
import { canRegisterServiceWorker } from "./registerServiceWorker";

const live = { isProduction: true, inIframe: false, url: "https://podcast.radiosphere.be/" };

describe("offline mode activation", () => {
  it("is enabled on the live site", () => {
    expect(canRegisterServiceWorker(live)).toBe(true);
  });

  it("is never enabled in development or in an iframe", () => {
    expect(canRegisterServiceWorker({ ...live, isProduction: false })).toBe(false);
    expect(canRegisterServiceWorker({ ...live, inIframe: true })).toBe(false);
  });

  it("is never enabled on preview addresses", () => {
    for (const url of [
      "https://id-preview--ddfa7334-6680-48ca-8100-127702ea6d54.lovable.app/",
      "https://ddfa7334-6680-48ca-8100-127702ea6d54.lovableproject.com/",
    ]) {
      expect(canRegisterServiceWorker({ ...live, url })).toBe(false);
    }
  });

  it("can be switched off with ?sw=off", () => {
    expect(canRegisterServiceWorker({ ...live, url: `${live.url}?sw=off` })).toBe(false);
  });
});
