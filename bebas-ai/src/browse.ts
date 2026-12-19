import { isDisallowedHostname } from "./providers";

export interface BrowseResult {
  query: string;
  sources: { title: string; url: string; snippet: string }[];
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function extractPublicUrls(text: string): string[] {
  const matches = text.match(/https:\/\/[^\s<>"'`)\]]+/gi) ?? [];
  const valid: string[] = [];
  for (const raw of matches) {
    try {
      const u = new URL(raw);
      if (!isDisallowedHostname(u.hostname)) {
        valid.push(u.toString());
      }
    } catch {
      // Skip malformed URL
    }
    if (valid.length >= 2) break;
  }
  return valid;
}

async function fetchDirectUrlSummary(
  url: string,
): Promise<{ title: string; url: string; snippet: string } | null> {
  try {
    const resp = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; BebasAI-Browse/1.0)",
        Accept: "text/html,application/json,text/plain",
      },
    });
    if (!resp.ok) return null;
    const text = await resp.text();
    const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripHtmlToText(titleMatch[1]).slice(0, 120) : new URL(url).hostname;
    const clean = stripHtmlToText(text.slice(0, 120_000)).slice(0, 2800);
    if (!clean) return null;
    return { title, url, snippet: clean };
  } catch {
    return null;
  }
}

async function searchDuckDuckGoLite(
  query: string,
): Promise<{ title: string; url: string; snippet: string }[]> {
  try {
    const resp = await fetch(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const out: { title: string; url: string; snippet: string }[] = [];
    const linkRe =
      /<a[^>]+class=['"][^'"]*result-link[^'"]*['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    const snipRe = /<td[^>]+class=['"][^'"]*result-snippet[^'"]*['"][^>]*>([\s\S]*?)<\/td>/gi;

    const links = [...html.matchAll(linkRe)];
    const snippets = [...html.matchAll(snipRe)];
    for (let i = 0; i < Math.min(5, links.length); i += 1) {
      const rawHref = links[i][1] || "";
      let cleanUrl = rawHref;
      if (rawHref.includes("uddg=")) {
        try {
          const parsed = new URL(rawHref, "https://lite.duckduckgo.com");
          cleanUrl = parsed.searchParams.get("uddg") || rawHref;
        } catch {
          cleanUrl = rawHref;
        }
      }
      const title = stripHtmlToText(links[i][2] || cleanUrl);
      const snippet = snippets[i] ? stripHtmlToText(snippets[i][1] || "") : "";
      if (title && cleanUrl.startsWith("http")) {
        out.push({ title, url: cleanUrl, snippet: snippet.slice(0, 500) });
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function searchWikipedia(
  query: string,
  lang: "id" | "en",
): Promise<{ title: string; url: string; snippet: string }[]> {
  try {
    const resp = await fetch(
      `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=3`,
      { headers: { "User-Agent": "BebasAI-Browse/1.0" } },
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as {
      query?: { search?: { title: string; snippet: string }[] };
    };
    return (json.query?.search ?? []).map((item) => ({
      title: `${item.title} (Wikipedia ${lang.toUpperCase()})`,
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
      snippet: stripHtmlToText(item.snippet),
    }));
  } catch {
    return [];
  }
}

/**
 * Fetches live web content (direct URLs or search results) on Cloudflare Edge
 * so the Browsing module answers using current real-world context.
 */
export async function runLiveBrowse(userPrompt: string): Promise<BrowseResult> {
  const cleanedQuery = userPrompt
    .replace(/^(\/browse|\/search|\/web|cari info|browsing|cek web)\s*:?\s*/i, "")
    .trim();
  const urls = extractPublicUrls(userPrompt);
  if (urls.length > 0) {
    const fetched = await Promise.all(urls.map((u) => fetchDirectUrlSummary(u)));
    const valid = fetched.filter(
      (x): x is { title: string; url: string; snippet: string } => x !== null,
    );
    return { query: cleanedQuery || urls[0], sources: valid };
  }

  const q = cleanedQuery || userPrompt.trim();
  const [ddgRes, wikiIdRes] = await Promise.all([
    searchDuckDuckGoLite(q),
    searchWikipedia(q, "id"),
  ]);
  let combined = [...ddgRes, ...wikiIdRes];
  if (combined.length === 0) {
    combined = await searchWikipedia(q, "en");
  }
  return { query: q, sources: combined.slice(0, 6) };
}
