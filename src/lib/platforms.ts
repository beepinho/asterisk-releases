// The catalog: search a platform and the right fields appear, ready to fill.
// Each platform has a colour, a short badge letter, and a template of fields.
// "secret" fields are hidden by dots and get a copy/reveal control.
// Templates stay short on purpose: the sign-in and the password. Anything else is added with "Add field".

export type FieldTemplate = { label: string; secret?: boolean };
export type Platform = {
  id: string;
  name: string;
  color: string; // brand-ish colour for the badge
  badge: string; // 1–2 letters shown on the badge
  keywords?: string[]; // extra search terms
  generic?: string; // a neutral lucide icon when there is no brand logo
  fields: FieldTemplate[];
};

const EMAIL_LOGIN: FieldTemplate[] = [{ label: "Email" }, { label: "Password", secret: true }];

export const PLATFORMS: Platform[] = [
  { id: "apple", name: "Apple ID", color: "#4b4f56", badge: "", keywords: ["icloud", "itunes", "mac", "iphone"],
    fields: [{ label: "Apple ID (email)" }, { label: "Password", secret: true }] },
  { id: "psn", name: "PlayStation", color: "#0070d1", badge: "PS", keywords: ["playstation", "ps5", "ps4", "sony", "psn"],
    fields: [{ label: "Sign-in ID (email)" }, { label: "Password", secret: true }] },
  { id: "xbox", name: "Xbox", color: "#107c10", badge: "", keywords: ["microsoft", "gamertag", "game pass"], generic: "Gamepad2",
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "microsoft", name: "Microsoft", color: "#0078d4", badge: "", keywords: ["outlook", "hotmail", "live", "office", "windows"], generic: "LayoutGrid",
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "hotmail", name: "Hotmail / Outlook", color: "#0072c6", badge: "", keywords: ["microsoft", "live", "email"], generic: "Mail",
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "google", name: "Google", color: "#ea4335", badge: "", keywords: ["gmail", "youtube", "android", "email"],
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "steam", name: "Steam", color: "#1b2838", badge: "", keywords: ["valve", "games"],
    fields: [{ label: "Account name" }, { label: "Password", secret: true }] },
  { id: "epic", name: "Epic Games", color: "#2a2a2a", badge: "", keywords: ["fortnite", "unreal", "epic"],
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "discord", name: "Discord", color: "#5865f2", badge: "", keywords: ["chat"],
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "nintendo", name: "Nintendo", color: "#e60012", badge: "", keywords: ["switch", "eshop"], generic: "Gamepad2",
    fields: EMAIL_LOGIN },
  { id: "riot", name: "Riot Games", color: "#d13639", badge: "", keywords: ["valorant", "league", "lol"],
    fields: [{ label: "Username" }, { label: "Password", secret: true }] },
  { id: "instagram", name: "Instagram", color: "#e1306c", badge: "", keywords: ["meta", "social"],
    fields: [{ label: "Username" }, { label: "Password", secret: true }] },
  { id: "facebook", name: "Facebook", color: "#1877f2", badge: "", keywords: ["meta", "social"],
    fields: [{ label: "Email or phone" }, { label: "Password", secret: true }] },
  { id: "tiktok", name: "TikTok", color: "#111111", badge: "", keywords: ["social"],
    fields: [{ label: "Username" }, { label: "Password", secret: true }] },
  { id: "x", name: "X / Twitter", color: "#111111", badge: "X", keywords: ["twitter", "social"],
    fields: [{ label: "Username" }, { label: "Password", secret: true }] },
  { id: "snapchat", name: "Snapchat", color: "#f7d000", badge: "", keywords: ["social"],
    fields: [{ label: "Username" }, { label: "Password", secret: true }] },
  { id: "twitch", name: "Twitch", color: "#9146ff", badge: "", keywords: ["stream"],
    fields: [{ label: "Username" }, { label: "Password", secret: true }] },
  { id: "reddit", name: "Reddit", color: "#ff4500", badge: "", keywords: ["social"],
    fields: [{ label: "Username" }, { label: "Password", secret: true }] },
  { id: "amazon", name: "Amazon", color: "#ff9900", badge: "", keywords: ["prime", "shopping"], generic: "ShoppingBag",
    fields: [{ label: "Email or phone" }, { label: "Password", secret: true }] },
  { id: "netflix", name: "Netflix", color: "#e50914", badge: "N", keywords: ["streaming"],
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "spotify", name: "Spotify", color: "#1db954", badge: "", keywords: ["music"],
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "github", name: "GitHub", color: "#24292f", badge: "", keywords: ["code", "git"],
    fields: [{ label: "Username" }, { label: "Password", secret: true }] },
  { id: "email", name: "Email account", color: "#5a7bd8", badge: "", keywords: ["mail", "imap"], generic: "Mail",
    fields: [{ label: "Email" }, { label: "Password", secret: true }] },
  { id: "bank", name: "Bank / Finance", color: "#2e9e6b", badge: "", keywords: ["banking", "paypal", "card"], generic: "Landmark",
    fields: [{ label: "Login / client number" }, { label: "Password", secret: true }] },
  { id: "wifi", name: "Wi-Fi", color: "#7a86a8", badge: "", keywords: ["router", "network"], generic: "Wifi",
    fields: [{ label: "Network name (SSID)" }, { label: "Password", secret: true }] },
  { id: "custom", name: "Something else", color: "#8a8f9c", badge: "+", keywords: ["other", "custom", "website"], generic: "Globe",
    fields: [{ label: "Website" }, { label: "Username" }, { label: "Password", secret: true }] },
];

// badge letters default to the first 1–2 letters of the name
for (const p of PLATFORMS) if (!p.badge) p.badge = p.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase();

// ---- icons published after install (see catalog.ts) ----
// A published icon belongs to a built-in platform when its id is the platform's id, the
// platform's name as a file name ("Apple ID" -> apple-id), or one of its search words.
// Published icons that match nothing become platforms of their own (Starbucks, say).
import { catalogIcon, catalogIcons, slug, type CatalogIcon } from "@/catalog";

// published platforms start with no fields: you add exactly the ones that app needs
const NEW_FIELDS: FieldTemplate[] = [];

// A published picture belongs to a built-in when its file name is the platform's id or name
// ("epicgames.png" and "Epic Games.png" both count: hyphens are ignored), or one of the few
// other names people use for it below. Search words are NOT used for this, so "microsoft.png"
// goes to Microsoft only, not to Xbox or Hotmail as well.
const OTHER_NAMES: Record<string, string[]> = {
  psn: ["playstation", "sony"],
  x: ["twitter", "x-twitter"],
  epic: ["epicgames", "epic-games"],
  hotmail: ["outlook", "hotmail-outlook"],
  apple: ["apple", "icloud"],
  bank: ["bank", "finance"],
  email: ["email", "mail"],
};
const same = (a: string, b: string) => a.replace(/-/g, "") === b.replace(/-/g, "");
function publishedFor(p: Platform): CatalogIcon | undefined {
  const wanted = [p.id, slug(p.name), ...(OTHER_NAMES[p.id] ?? [])];
  return catalogIcons().find((i) => wanted.some((w) => same(w, i.id)));
}
const claimed = (): Set<string> => new Set(PLATFORMS.map((p) => publishedFor(p)?.id).filter((x): x is string => !!x));

// The picture to show for a platform, if one was published
export function publishedIcon(p: Platform): string | undefined {
  return publishedFor(p)?.data;
}

function fromCatalog(i: CatalogIcon): Platform {
  return { id: i.id, name: i.name, color: "#6b7280", badge: i.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase() || "+", keywords: i.aliases, fields: NEW_FIELDS };
}

// built-in platforms, then the published ones that aren't a new look for a built-in
// Once icons have been published, they are the list: a brand's built-in entry stays only if
// a picture was published for it. The general ones (Email account, Bank / Finance, Wi-Fi,
// Something else) are always there. With nothing published yet, the built-in list is used
// as it is. (Accounts already created keep their platform.)
const ALWAYS = new Set(["email", "bank", "wifi", "custom"]);
export function allPlatforms(): Platform[] {
  if (!catalogIcons().length) return PLATFORMS;
  const taken = claimed();
  const kept = PLATFORMS.filter((p) => ALWAYS.has(p.id) || publishedFor(p));
  const extra = catalogIcons().filter((i) => !taken.has(i.id) && !PLATFORMS.some((p) => p.id === i.id)).map(fromCatalog);
  const custom = kept[kept.length - 1];
  return [...kept.slice(0, -1), ...extra.sort((a, b) => a.name.localeCompare(b.name)), custom];
}

// Looks through the built-ins too, so an account made before the list changed still shows right
// true for a platform that came from the published icons rather than the built-in list
export const isPublishedPlatform = (id: string): boolean => !PLATFORMS.some((p) => p.id === id) && !!catalogIcon(id);

export function findPlatform(id: string): Platform | undefined {
  return PLATFORMS.find((p) => p.id === id) ?? allPlatforms().find((p) => p.id === id);
}

export function searchPlatforms(q: string): Platform[] {
  const s = q.trim().toLowerCase();
  const all = allPlatforms();
  if (!s) return all;
  return all.filter((p) =>
    p.name.toLowerCase().includes(s) || p.keywords?.some((k) => k.includes(s)) || p.id.includes(s),
  );
}
