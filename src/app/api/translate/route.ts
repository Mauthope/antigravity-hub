import { NextResponse } from 'next/server';
import { cleanMarkdownText, isLikelyEnglish, shortenText } from '@/lib/agent-descriptions';

export const dynamic = 'force-dynamic';

interface TranslateItemInput {
  key: string;
  title?: string;
  whatItDoes?: string;
  whenToUse?: string;
}

interface TranslateItemOutput {
  title?: string;
  whatItDoes?: string;
  whenToUse?: string;
  ok: boolean;
}

// Cache simples em memória para evitar chamadas repetidas no mesmo processo
const memoryCache = new Map<string, string>();
const MAX_CACHE_SIZE = 500;

function setCache(key: string, value: string) {
  if (memoryCache.size >= MAX_CACHE_SIZE) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, value);
}

async function translateViaGoogleGtx(text: string): Promise<string | null> {
  try {
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=pt-BR&dt=t&q=` +
      encodeURIComponent(text);
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AntigravityHub/1.0)',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const translated = data[0]
      .map((segment: unknown) => (Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : ''))
      .join('')
      .trim();
    return translated.length > 0 ? translated : null;
  } catch {
    return null;
  }
}

async function translateViaMyMemory(text: string): Promise<string | null> {
  try {
    const url =
      `https://api.mymemory.translated.net/get?q=` +
      encodeURIComponent(text) +
      `&langpair=en|pt-BR`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const translated = String(data?.responseData?.translatedText || '').trim();
    if (!translated || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated)) {
      return null;
    }
    return translated;
  } catch {
    return null;
  }
}

async function translateText(raw?: string, maxLen = 400): Promise<string | null> {
  const cleaned = cleanMarkdownText(raw).slice(0, maxLen);
  if (!cleaned) return null;

  const cacheKey = cleaned;
  const cached = memoryCache.get(cacheKey);
  if (cached) return cached;

  const viaGoogle = await translateViaGoogleGtx(cleaned);
  if (viaGoogle) {
    setCache(cacheKey, viaGoogle);
    return viaGoogle;
  }

  const viaMemory = await translateViaMyMemory(cleaned);
  if (viaMemory) {
    setCache(cacheKey, viaMemory);
    return viaMemory;
  }

  return null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const items: TranslateItemInput[] = Array.isArray(body?.items)
      ? body.items.slice(0, 20)
      : [];

    if (items.length === 0) {
      return NextResponse.json({ translations: {}, translatedCount: 0 });
    }

    const translations: Record<string, TranslateItemOutput> = {};
    let translatedCount = 0;

    await Promise.all(
      items.map(async (item) => {
        if (!item?.key) return;

        const out: TranslateItemOutput = { ok: false };
        let anyTranslated = false;

        if (item.title && isLikelyEnglish(item.title, 'title')) {
          const t = await translateText(item.title, 120);
          if (t) {
            out.title = shortenText(t, 90);
            anyTranslated = true;
          }
        }

        if (item.whatItDoes && isLikelyEnglish(item.whatItDoes, 'body')) {
          const t = await translateText(item.whatItDoes, 500);
          if (t) {
            out.whatItDoes = shortenText(t, 190);
            anyTranslated = true;
          }
        }

        if (item.whenToUse && isLikelyEnglish(item.whenToUse, 'body')) {
          const t = await translateText(item.whenToUse, 350);
          if (t) {
            out.whenToUse = shortenText(t, 150);
            anyTranslated = true;
          }
        }

        out.ok = anyTranslated;
        if (anyTranslated) translatedCount += 1;
        translations[item.key] = out;
      })
    );

    return NextResponse.json(
      { translations, translatedCount },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch {
    return NextResponse.json(
      { translations: {}, translatedCount: 0 },
      { status: 200 }
    );
  }
}
