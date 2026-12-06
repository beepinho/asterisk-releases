// Brand glyphs for the catalog, from Simple Icons (open-source, bundled so it stays
// offline). Shown as a simple monochrome mark on Asterisk's own badge — for identifying
// your accounts, like every password manager does. Brands not in the open set fall back
// to a clean letter badge, which respects the ones that asked not to be redistributed.
import {
  siApple, siPlaystation, siGoogle, siSteam, siEpicgames, siDiscord, siRiotgames,
  siInstagram, siFacebook, siTiktok, siX, siSnapchat, siTwitch, siReddit,
  siNetflix, siSpotify, siGithub, siProtonmail, siPaypal,
} from "simple-icons";

type Brand = { path: string; hex: string };
const b = (i: { path: string; hex: string }): Brand => ({ path: i.path, hex: "#" + i.hex });

// platform id -> brand glyph
export const BRAND: Record<string, Brand> = {
  apple: b(siApple),
  psn: b(siPlaystation),
  google: b(siGoogle),
  steam: b(siSteam),
  epic: b(siEpicgames),
  discord: b(siDiscord),
  riot: b(siRiotgames),
  instagram: b(siInstagram),
  facebook: b(siFacebook),
  tiktok: b(siTiktok),
  x: b(siX),
  snapchat: b(siSnapchat),
  twitch: b(siTwitch),
  reddit: b(siReddit),
  netflix: b(siNetflix),
  spotify: b(siSpotify),
  github: b(siGithub),
  proton: b(siProtonmail),
  paypal: b(siPaypal),
};

export const brandFor = (platformId: string): Brand | undefined => BRAND[platformId];
