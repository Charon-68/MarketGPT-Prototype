/**
 * Edge refraction for floating glass (DESIGN.md).
 *
 * Technique (credit: bilalgursen/liquid-glass, MIT, and kube.io's write-up): the signed
 * distance to a rounded rectangle is baked into a displacement image whose R/G channels
 * hold an x/y offset around 0.5, strongest at the rim and fading inwards. An SVG filter
 * (blur → saturate → feDisplacementMap) then bends the live page behind the element via
 * `backdrop-filter: url(#id)`. Only Chromium renders SVG backdrop filters, so everywhere
 * else the element keeps its frosted `--glass-frost` look. This is our own small
 * implementation, not the kit's engine.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

let supported: boolean | null = null;

/** Chromium is the only engine that renders `backdrop-filter: url(#svg)`. */
export function refractionSupported(): boolean {
  if (supported !== null) return supported;
  if (typeof window === "undefined") return false;
  // navigator.userAgentData exists only in Chromium; CSS.supports rules out very old builds.
  supported = "userAgentData" in navigator && CSS.supports("backdrop-filter", "url(#a)");
  return supported;
}

export type LensSpec = {
  width: number;
  height: number;
  radius: number;
  /** Width of the bending rim, px. */
  bevel?: number;
  /** Largest sample offset at the very edge, px. */
  strength?: number;
  /** Frost blur inside the filter, px. */
  blur?: number;
};

let host: SVGSVGElement | null = null;
const cache = new Map<string, { id: string; refs: number }>();
let seq = 0;

function svgHost(): SVGSVGElement {
  if (host?.isConnected) return host;
  host = document.createElementNS(SVG_NS, "svg");
  host.setAttribute("aria-hidden", "true");
  host.setAttribute("width", "0");
  host.setAttribute("height", "0");
  // Not display:none: a filter inside a non-rendered <svg> may not apply.
  host.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
  host.dataset.glassFilters = "";
  document.body.appendChild(host);
  return host;
}

/** Bake the displacement image for a rounded rect: PNG data URL, offsets in [-1, 1]. */
function displacementMap(w: number, h: number, r: number, bevel: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const hx = w / 2;
  const hy = h / 2;
  const rr = Math.min(r, hx, hy);
  const bx = hx - rr;
  const by = hy - rr;
  for (let y = 0; y < h; y++) {
    const py = y + 0.5 - hy;
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hx;
      const i = (y * w + x) * 4;
      // Signed distance to the rounded rect (negative inside) and its outward normal.
      const qx = Math.abs(px) - bx;
      const qy = Math.abs(py) - by;
      let nx: number;
      let ny: number;
      let sd: number;
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy);
        sd = len - rr;
        nx = (qx / len) * Math.sign(px);
        ny = (qy / len) * Math.sign(py);
      } else if (qx > qy) {
        sd = qx - rr;
        nx = Math.sign(px);
        ny = 0;
      } else {
        sd = qy - rr;
        nx = 0;
        ny = Math.sign(py);
      }
      const inside = -sd; // 0 at the rim, growing inwards
      let k = 0;
      if (inside >= 0 && inside < bevel) {
        const t = 1 - inside / bevel;
        k = t * t * t * t * t * t; // ratio^6: a thin, sharp lip
      }
      // Sample from further inside: the backdrop near the rim is pulled in and stretched.
      data[i] = Math.round(128 - nx * k * 127);
      data[i + 1] = Math.round(128 - ny * k * 127);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * Return a `url(#id)` for a lens of this size, creating the filter on first use. Sizes are
 * rounded to 2px so a resize by a pixel doesn't rebuild the map. Call `release` when done.
 */
export function acquireLens(spec: LensSpec): { value: string; key: string } | null {
  if (!refractionSupported()) return null;
  const w = Math.max(8, Math.round(spec.width / 2) * 2);
  const h = Math.max(8, Math.round(spec.height / 2) * 2);
  // Very large surfaces cost too much to bake and gain little: keep them frosted.
  if (w * h > 1_200_000) return null;
  const radius = Math.round(spec.radius);
  const bevel = spec.bevel ?? Math.min(26, Math.round(Math.min(w, h) * 0.3));
  const strength = spec.strength ?? 14;
  const blur = spec.blur ?? 7;
  const key = `${w}x${h}r${radius}b${bevel}s${strength}f${blur}`;
  const hit = cache.get(key);
  if (hit) {
    hit.refs++;
    return { value: `url(#${hit.id})`, key };
  }
  const id = `glass-lens-${++seq}`;
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("x", "0");
  filter.setAttribute("y", "0");
  filter.setAttribute("width", String(w));
  filter.setAttribute("height", String(h));
  filter.setAttribute("filterUnits", "userSpaceOnUse");
  filter.setAttribute("color-interpolation-filters", "sRGB");

  const image = document.createElementNS(SVG_NS, "feImage");
  image.setAttribute("href", displacementMap(w, h, radius, bevel));
  image.setAttribute("x", "0");
  image.setAttribute("y", "0");
  image.setAttribute("width", String(w));
  image.setAttribute("height", String(h));
  image.setAttribute("preserveAspectRatio", "none");
  image.setAttribute("result", "map");

  const frost = document.createElementNS(SVG_NS, "feGaussianBlur");
  frost.setAttribute("in", "SourceGraphic");
  frost.setAttribute("stdDeviation", String(blur));
  frost.setAttribute("result", "frost");

  const sat = document.createElementNS(SVG_NS, "feColorMatrix");
  sat.setAttribute("in", "frost");
  sat.setAttribute("type", "saturate");
  sat.setAttribute("values", "1.5");
  sat.setAttribute("result", "lit");

  const bend = document.createElementNS(SVG_NS, "feDisplacementMap");
  bend.setAttribute("in", "lit");
  bend.setAttribute("in2", "map");
  bend.setAttribute("scale", String(strength * 2));
  bend.setAttribute("xChannelSelector", "R");
  bend.setAttribute("yChannelSelector", "G");

  filter.append(image, frost, sat, bend);
  svgHost().appendChild(filter);
  cache.set(key, { id, refs: 1 });
  return { value: `url(#${id})`, key };
}

export function releaseLens(key: string) {
  const hit = cache.get(key);
  if (!hit) return;
  hit.refs--;
  if (hit.refs <= 0) {
    document.getElementById(hit.id)?.remove();
    cache.delete(key);
  }
}
