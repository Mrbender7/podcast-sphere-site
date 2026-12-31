/**
 * Only place where the app-shell service worker (/sw.js) is registered.
 * It must never run in development, iframes or Lovable previews, where a
 * cached copy would hide later changes.
 */
const SW_PATH = "/sw.js";

interface RegistrationContext {
  isProduction: boolean;
  inIframe: boolean;
  url: string;
}

export function canRegisterServiceWorker({ isProduction, inIframe, url }: RegistrationContext): boolean {
  if (!isProduction || inIframe) return false;

  const { hostname, searchParams } = new URL(url);
  const host = hostname.toLowerCase();
  const isUnder = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  const label = host.split(".")[0];

  if (searchParams.get("sw") === "off") return false;
  if (
    ["lovable.app", "gpt-eng.com", "gptengineer.run"].some(isUnder) &&
    (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label))
  ) {
    return false;
  }
  return !["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"].some(isUnder);
}

async function unregisterAppServiceWorker() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    registrations
      .filter((registration) => {
        const worker = registration.active || registration.waiting || registration.installing;
        return worker && new URL(worker.scriptURL).pathname === SW_PATH;
      })
      .map((registration) => registration.unregister()),
  );
}

export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  const allowed = canRegisterServiceWorker({
    isProduction: import.meta.env.PROD,
    inIframe: window.self !== window.top,
    url: window.location.href,
  });

  if (!allowed) {
    unregisterAppServiceWorker().catch(() => {});
    return;
  }

  const register = () => navigator.serviceWorker.register(SW_PATH).catch(() => {});
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
