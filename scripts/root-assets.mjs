// Every file a built page loads gets a root-absolute address (docs/WORKER_QUOTA.md). A French page is its English file
// served at /fr/<same path> by the Worker, so a relative "../style.css" there asked for /fr/style.css: no such file,
// hence one Worker request per stylesheet, script, font and picture. At the root address the static assets answer, free.
const FILE_LINK = /\.(?:zip|exe|apk|pdf|png|jpe?g|webp|gif|svg|json)(?:[?#]|$)/i;
const ELSEWHERE = /^(?:[a-z][a-z0-9+.-]*:|\/|#|\?|$)/i;
const BASE = "https://site.invalid";

const absolute = (value, page) => {
  if (ELSEWHERE.test(value)) return value;
  const url = new URL(value, BASE + page);
  return url.pathname + url.search + url.hash;
};

/** @param {string} html @param {string} page the file's own address, e.g. "/guide/start/index.html" */
export function rootAssets(html, page) {
  return html.replace(/<(link|script|img|source|video|a)\b[^>]*>/gi, (tag, name) => {
    const element = name.toLowerCase();
    // Canonical and alternate links are addresses of pages, not files to load.
    if (element === "link" && /\brel="(?:canonical|alternate)"/i.test(tag)) return tag;
    return tag.replace(/(\s)(href|src|srcset|poster)="([^"]*)"/gi, (whole, space, attribute, value) => {
      const key = attribute.toLowerCase();
      if (element === "a" && (key !== "href" || !FILE_LINK.test(value))) return whole;
      const next = key === "srcset"
        ? value.split(",").map(part => { const [url, ...size] = part.trim().split(/\s+/); return [absolute(url, page), ...size].join(" "); }).join(", ")
        : absolute(value, page);
      return `${space}${attribute}="${next}"`;
    });
  });
}
