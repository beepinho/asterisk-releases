import type { ReactNode } from "react";
import { Gamepad2, Globe, Landmark, LayoutGrid, Mail, ShoppingBag, Wifi, type LucideIcon } from "lucide-react";
import { tint } from "@/theme";
import { brandFor } from "@/brand-icons";
import { publishedIcon, type Platform } from "@/platforms";

// Neutral, generic symbols (NOT brand logos) for platforms whose real logo isn't in the
// open set. For actual official logos, a per-account custom image is the right route.
const GENERIC: Record<string, LucideIcon> = {
  Gamepad2, Globe, Landmark, LayoutGrid, Mail, ShoppingBag, Wifi,
};

function isLight(hex: string): boolean {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), bl = parseInt(h.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * bl) / 255 > 0.72;
}

function Badge({ color, size, children, image }: { color: string; size: number; children: ReactNode; image?: string }) {
  return (
    <span
      className="pf-badge"
      style={{
        width: size, height: size, borderRadius: size * 0.3,
        background: image ? `center / cover no-repeat url(${image})` : `linear-gradient(160deg, ${tint(color, 0.3)}, ${color})`,
        fontSize: size * 0.42,
      }}
    >
      {!image && children}
    </span>
  );
}

export function PlatformBadge({ color, badge, glyph, size = 44 }: { color: string; badge: string; glyph?: string; size?: number }) {
  const mark = glyph && (isLight(color) ? "rgba(0,0,0,.82)" : "#fff");
  return (
    <Badge color={color} size={size}>
      {glyph ? (
        <svg viewBox="0 0 24 24" width={Math.round(size * 0.52)} height={Math.round(size * 0.52)} style={{ width: Math.round(size * 0.52), height: Math.round(size * 0.52), minHeight: Math.round(size * 0.52) }} fill={mark} aria-hidden><path d={glyph} /></svg>
      ) : badge}
    </Badge>
  );
}

// Render the badge for a catalog platform:
//   the account's own image, if you set one  →  published icon  →  brand mark (open set)  →  generic symbol  →  letter
export function PlatformIcon({ platform, size = 44, image }: { platform: Platform; size?: number; image?: string }) {
  if (image) return <Badge color={platform.color} size={size} image={image}>{null}</Badge>;
  const published = publishedIcon(platform);
  if (published) return <Badge color={platform.color} size={size} image={published}>{null}</Badge>;
  const brand = brandFor(platform.id);
  if (brand) return <PlatformBadge color={brand.hex} badge={platform.badge} glyph={brand.path} size={size} />;
  const G = platform.generic ? GENERIC[platform.generic] : undefined;
  if (G) {
    return <Badge color={platform.color} size={size}><G size={size * 0.5} strokeWidth={2.2} color="#fff" /></Badge>;
  }
  return <PlatformBadge color={platform.color} badge={platform.badge} size={size} />;
}
