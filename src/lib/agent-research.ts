import yaml from 'yaml';
import {
  cleanMarkdownText,
  shortenText,
  isLikelyEnglish,
  splitWhatAndWhen,
  getCuratedAgentPt,
} from './agent-descriptions';

export interface ParsedGitHubTarget {
  owner: string;
  repo: string;
  branch?: string;
  subpath: string;
  skillQuery?: string;
  isRaw?: boolean;
  isGist?: boolean;
  gistId?: string;
  canonicalRepoUrl: string;
}

export interface ResearchEnrichInput {
  name: string;
  content: string;
  title?: string | null;
  category?: string | null;
  sourceUrl?: string | null;
  license?: string | null;
  author?: string | null;
  authorUrl?: string | null;
  summaryPt?: string | null;
  whenToUsePt?: string | null;
}

export interface ResearchEnrichResult {
  author: string;
  authorUrl: string | null;
  sourceUrl: string | null;
  license: string | null;
  title: string;
  whatItDoes: string;
  whenToUse: string;
  content: string;
  contentUpgraded: boolean;
  researchedFrom: 'curated' | 'github' | 'markdown' | 'fallback';
}

const STUB_PATTERNS = [
  /instructions?\s+for\s+this\s+repo(?:sitory)?\s+live\s+in\s+(?:claude|agents|readme)\.md/i,
  /instru[cç][oõ]es\s+para\s+este\s+reposit[oó]rio\s+est[aã]o\s+em\s+(?:claude|agents|readme)\.md/i,
  /this\s+(?:file|one)\s+is\s+a\s+pointer/i,
  /apply\s+to\s+every\s+agent\s+working\s+here/i,
  /se\s+aplicam\s+a\s+todos\s+os\s+agentes/i,
  /^see\s+(?:claude|readme|agents)\.md/i,
  /^read\s+(?:claude|readme|that\s+file)/i,
];

const GENERIC_DESCRIPTION_PATTERNS = [
  /^invoque\s+no\s+chat\s+quando\s+precisar\s+de\s+aux[ií]lio\s+especializado/i,
  /^no\s+chat\s+sempre\s+que\s+precisar\s+de\s+ajuda\s+r[aá]pida/i,
  /^invoque\s+no\s+chat\s+para\s+executar\s+tarefas\s+desta\s+especialidade/i,
  /^agente\s+especializado\s+pronto\s+para\s+execu[cç][aã]o\s+de\s+tarefas/i,
  /^agente\s+importado\s+do\s+github\s+com\s+licen[cç]a\s+auditada/i,
  /^assistente\s+especializado\s+pronto\s+para\s+apoiar\s+em\s+tarefas\s+do\s+dia\s+a\s+dia/i,
  /^ajuda\s+a\s+escrever,\s+corrigir\s+e\s+melhorar\s+c[oó]digo/i,
  /^ajuda\s+a\s+criar,\s+melhorar\s+e\s+organizar\s+o\s+visual/i,
  /^ajuda\s+a\s+planejar\s+a\s+estrutura\s+do\s+sistema/i,
  /^ajuda\s+a\s+analisar\s+dados,\s+montar\s+consultas/i,
  /^revisa\s+o\s+c[oó]digo\s+e\s+as\s+depend[eê]ncias\s+em\s+busca/i,
  /^coordena\s+tarefas\s+entre\s+v[aá]rios\s+agentes/i,
  /^quando\s+precisar\s+criar\s+uma\s+funcionalidade,\s+corrigir\s+um\s+bug/i,
  /^quando\s+precisar\s+montar\s+uma\s+tela\s+nova/i,
  /^quando\s+precisar\s+estruturar\s+o\s+projeto/i,
  /^quando\s+quiser\s+auditar\s+c[oó]digo/i,
  /^quando\s+precisar\s+analisar\s+informa[cç][oõ]es/i,
  /^quando\s+quiser\s+organizar\s+um\s+fluxo\s+completo/i,
];

export function isStubContent(content?: string | null): boolean {
  if (!content) return true;
  const cleaned = cleanMarkdownText(content);
  if (cleaned.length < 40) return true;
  const hasPointer = STUB_PATTERNS.some((rx) => rx.test(cleaned));
  if (hasPointer && cleaned.length < 900) return true;
  return false;
}

export function isLowSignalOrGenericText(text?: string | null): boolean {
  if (!text) return true;
  const cleaned = cleanMarkdownText(text);
  if (cleaned.length < 18) return true;
  if (STUB_PATTERNS.some((rx) => rx.test(cleaned))) return true;
  if (GENERIC_DESCRIPTION_PATTERNS.some((rx) => rx.test(cleaned))) return true;
  return false;
}

export function parseYamlFrontmatter(content: string): {
  frontmatter: Record<string, unknown>;
  body: string;
} {
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!fmMatch) {
    return { frontmatter: {}, body: content };
  }

  const rawYaml = fmMatch[1];
  const body = fmMatch[2] || '';

  try {
    const parsed = yaml.parse(rawYaml);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { frontmatter: parsed as Record<string, unknown>, body };
    }
  } catch {
    // fallback regex line parser below
  }

  const fallback: Record<string, unknown> = {};
  for (const line of rawYaml.split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
    if (m) {
      const val = m[2].trim().replace(/^["']|["']$/g, '');
      if (val && val !== '>' && val !== '>-' && val !== '|' && val !== '|-') {
        fallback[m[1].trim().toLowerCase()] = val;
      }
    }
  }
  return { frontmatter: fallback, body };
}

export function parseGitHubTarget(rawUrl?: string | null): ParsedGitHubTarget | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let skillQuery: string | undefined;
  let cleanUrl = trimmed;

  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const u = new URL(trimmed);
      skillQuery = u.searchParams.get('skill') || undefined;
      cleanUrl = `${u.origin}${u.pathname}`.replace(/\/+$/, '');
    } else {
      cleanUrl = trimmed.split('#')[0].split('?')[0].replace(/\/+$/, '');
    }
  } catch {
    cleanUrl = trimmed.split('#')[0].split('?')[0].replace(/\/+$/, '');
  }

  // Gist URL
  const gistMatch = cleanUrl.match(/gist\.github\.com\/([^\/]+)\/([a-f0-9]+)/i);
  if (gistMatch) {
    return {
      owner: gistMatch[1],
      repo: gistMatch[2],
      subpath: '',
      isGist: true,
      gistId: gistMatch[2],
      canonicalRepoUrl: `https://gist.github.com/${gistMatch[1]}/${gistMatch[2]}`,
    };
  }

  // raw.githubusercontent.com/owner/repo/branch/path
  const rawMatch = cleanUrl.match(
    /raw\.githubusercontent\.com\/([^\/]+)\/([^\/]+)\/([^\/]+)\/(.+)/i
  );
  if (rawMatch) {
    const owner = rawMatch[1];
    const repo = rawMatch[2].replace(/\.git$/, '');
    return {
      owner,
      repo,
      branch: rawMatch[3],
      subpath: rawMatch[4],
      skillQuery,
      isRaw: true,
      canonicalRepoUrl: `https://github.com/${owner}/${repo}`,
    };
  }

  // github.com/owner/repo/(blob|tree)/branch/subpath
  const blobOrTreeMatch = cleanUrl.match(
    /github\.com\/([^\/]+)\/([^\/]+)\/(?:blob|tree)\/([^\/]+)(?:\/(.*))?$/i
  );
  if (blobOrTreeMatch) {
    const owner = blobOrTreeMatch[1];
    const repo = blobOrTreeMatch[2].replace(/\.git$/, '');
    return {
      owner,
      repo,
      branch: blobOrTreeMatch[3],
      subpath: (blobOrTreeMatch[4] || '').replace(/\/$/, ''),
      skillQuery,
      canonicalRepoUrl: `https://github.com/${owner}/${repo}`,
    };
  }

  // github.com/owner/repo
  const repoMatch =
    cleanUrl.match(/github\.com\/([^\/]+)\/([^\/?#]+)/i) ||
    cleanUrl.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)(?:\/(.*))?$/);
  if (repoMatch) {
    const owner = repoMatch[1];
    const repo = repoMatch[2].replace(/\.git$/, '');
    return {
      owner,
      repo,
      subpath: (repoMatch[3] || '').replace(/\/$/, ''),
      skillQuery,
      canonicalRepoUrl: `https://github.com/${owner}/${repo}`,
    };
  }

  return null;
}

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'Antigravity-Hub/1.0',
    Accept: 'application/vnd.github.v3+json',
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token && token.trim().length > 0) {
    headers['Authorization'] = `Bearer ${token.trim()}`;
  }
  return headers;
}

function isSkippableProseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^#{1,6}\s/.test(t)) return true;
  if (/^<!--[\s\S]*-->$/.test(t)) return true;
  if (/^<\/?[a-z][^>]*>/i.test(t)) return true;
  if (/^!\[.*\]\(.*\)$/.test(t)) return true;
  if (/^\[!\[.*\]\(.*\)\]\(.*\)$/.test(t)) return true;
  if (/^[-*_]{3,}$/.test(t)) return true;
  if (/^```/.test(t)) return true;
  if (/^\|.*\|$/.test(t)) return true;
  if (/^(?:npm|npx|yarn|pnpm|pip|uvx|brew|curl|git|cd|docker)\s+/i.test(t)) return true;
  if (/^https?:\/\/\S+$/i.test(t)) return true;
  if (/^(?:install|installation|quick start|license|table of contents|contents)\s*:?$/i.test(t)) {
    return true;
  }
  if (STUB_PATTERNS.some((rx) => rx.test(t))) return true;
  return false;
}

function extractFirstUsefulParagraphs(markdownBody: string, maxChars = 280): string {
  // Remove fenced code blocks and HTML blocks before scanning
  const stripped = markdownBody
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '\n');

  const lines = stripped.split(/\r?\n/);
  const collected: string[] = [];
  let charCount = 0;

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) {
      if (collected.length > 0 && charCount >= 70) break;
      continue;
    }

    // Strip blockquote marker
    if (line.startsWith('>')) {
      line = line.replace(/^>+\s*/, '').trim();
      if (/^\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i.test(line)) continue;
    }

    if (isSkippableProseLine(line)) continue;

    // Skip single-line link bars like "[Docs](...) | [Demo](...)"
    if (/^(?:\[[^\]]+\]\([^)]+\)\s*[|·•/]\s*){2,}/.test(line)) continue;

    // Convert bullet item to readable sentence fragment
    if (/^[-*+]\s+/.test(line)) {
      if (collected.length === 0) continue; // Prefer prose before bullets unless nothing else
      line = line.replace(/^[-*+]\s+/, '').replace(/\.$/, '') + '.';
    }

    const cleaned = cleanMarkdownText(line);
    if (cleaned.length < 18) continue;
    if (STUB_PATTERNS.some((rx) => rx.test(cleaned))) continue;

    collected.push(cleaned);
    charCount += cleaned.length;
    if (charCount >= maxChars) break;
  }

  return shortenText(collected.join(' '), maxChars);
}

function extractSection(body: string, headingRegex: RegExp): string {
  const lines = body.split(/\r?\n/);
  let capturing = false;
  let capturedLevel = 2;
  const buf: string[] = [];

  for (const line of lines) {
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const title = cleanMarkdownText(hMatch[2]);
      if (!capturing) {
        if (headingRegex.test(title)) {
          capturing = true;
          capturedLevel = level;
          continue;
        }
      } else if (level <= capturedLevel) {
        break;
      }
    }

    if (capturing) {
      buf.push(line);
    }
  }

  return buf.join('\n').trim();
}

function extractCapabilitiesHint(body: string): string {
  const lines = body.split(/\r?\n/);
  const headings: string[] = [];
  const skipHeadings =
    /^(?:license|licen[cç]a|installation|instala[cç][aã]o|setup|contributing|contributors|table of contents|faq|changelog|acknowledg|credits|quick start|getting started|requirements|prerequisites|issue and pr triage|updates?|news|releases?|what'?s new|key highlights|highlights|citation|disclaimer|roadmap|benchmarks?|status|notes?)$/i;

  for (const line of lines) {
    const m = line.match(/^#{2,3}\s+(.+)$/);
    if (!m) continue;
    const h = cleanMarkdownText(m[1])
      .replace(/^\d+[.)]\s*/, '')
      .replace(/[:—-]+$/, '')
      .trim();
    if (!h || h.length < 4 || h.length > 55) continue;
    if (skipHeadings.test(h)) continue;
    if (
      /^(?:update|news|release)\b/i.test(h) ||
      /\b20\d{2}\b/.test(h) ||
      /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/i.test(
        h
      )
    ) {
      continue;
    }
    if (!headings.includes(h)) headings.push(h);
    if (headings.length >= 3) break;
  }

  if (headings.length > 0) {
    return headings.join(', ');
  }
  return '';
}

export function extractCreatorFromMarkdown(
  frontmatter: Record<string, unknown>,
  body: string,
  sourceUrl?: string | null
): { author: string | null; authorUrl: string | null; discoveredSourceUrl: string | null } {
  const rawAuthor =
    (typeof frontmatter.author === 'string' && frontmatter.author.trim()) ||
    (typeof frontmatter.creator === 'string' && frontmatter.creator.trim()) ||
    (typeof frontmatter.created_by === 'string' && frontmatter.created_by.trim()) ||
    (typeof frontmatter.maintainer === 'string' && frontmatter.maintainer.trim()) ||
    (typeof frontmatter.owner === 'string' && frontmatter.owner.trim()) ||
    null;

  const rawRepo =
    sourceUrl ||
    (typeof frontmatter.repository === 'string' && frontmatter.repository.trim()) ||
    (typeof frontmatter.homepage === 'string' && frontmatter.homepage.trim()) ||
    (typeof frontmatter.url === 'string' && frontmatter.url.trim()) ||
    null;

  let gh = parseGitHubTarget(rawRepo);
  if (!gh) {
    // Check if body references a GitHub repo explicitly
    const ghLinkMatch = body.match(/https?:\/\/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)/i);
    if (ghLinkMatch && !/your-username|usuario|owner\/repo/i.test(ghLinkMatch[0])) {
      gh = parseGitHubTarget(ghLinkMatch[0]);
    }
  }

  // Also scan first 15 lines of body for "By HeyGen", "Created by ...", "Autor: ..."
  let bodyAuthor: string | null = null;
  const topLines = body.split(/\r?\n/).slice(0, 20).join('\n');
  const byMatch =
    topLines.match(/(?:^|\.\s+|\|\s*)(?:By|Created by|Built by|Criado por|Autor:?)\s+([A-ZÀ-Ú][a-zA-Z0-9À-ú ._-]{1,40})(?:\.|,|\n|$)/m);
  if (byMatch && byMatch[1]) {
    const candidate = byMatch[1].trim();
    if (!/^(?:the|a|an|you|this|default)\b/i.test(candidate)) {
      bodyAuthor = candidate;
    }
  }

  const author =
    rawAuthor ||
    (bodyAuthor && gh ? `${bodyAuthor} (@${gh.owner})` : bodyAuthor) ||
    (gh ? `@${gh.owner}` : null);
  const authorUrl = gh ? `https://github.com/${gh.owner}` : null;
  const discoveredSourceUrl = sourceUrl || (gh ? gh.canonicalRepoUrl : null);

  return { author, authorUrl, discoveredSourceUrl };
}

export function extractSmartAgentSummary(
  content: string,
  name: string
): {
  title: string;
  whatItDoes: string;
  whenToUse: string;
  author: string | null;
  authorUrl: string | null;
  discoveredSourceUrl: string | null;
  isStub: boolean;
} {
  const { frontmatter, body } = parseYamlFrontmatter(content);
  const isStub = isStubContent(content);

  const titleMatch = body.match(/^#+\s*(.+)$/m);
  const fmTitle =
    (typeof frontmatter.title === 'string' && frontmatter.title.trim()) ||
    (typeof frontmatter.display_name === 'string' && frontmatter.display_name.trim()) ||
    '';
  const rawTitle =
    fmTitle ||
    (titleMatch ? cleanMarkdownText(titleMatch[1].replace(/\(`.*`\)/, '')) : '') ||
    name;

  const fmDesc =
    typeof frontmatter.description === 'string'
      ? cleanMarkdownText(frontmatter.description)
      : '';

  const whatSection = extractSection(
    body,
    /^(?:o que este agente faz|para que serve|what (?:it|this agent|this skill) does|overview|about|summary|what is|purpose|introduction)$/i
  );
  const featuresSection = extractSection(
    body,
    /^(?:features|capabilities|principais funcionalidades|funcionalidades|what it can do)$/i
  );
  const whenSection = extractSection(
    body,
    /^(?:quando usar|when to use|when to use this skill|use cases|best for|usage|triggers)$/i
  );

  let rawWhat = '';
  if (fmDesc && !isStubContent(fmDesc)) {
    rawWhat = fmDesc;
  }
  if (!rawWhat && whatSection) {
    rawWhat = extractFirstUsefulParagraphs(whatSection, 260);
  }
  if (!rawWhat && !isStub) {
    rawWhat = extractFirstUsefulParagraphs(body, 260);
  }
  if (!rawWhat && featuresSection) {
    rawWhat = extractFirstUsefulParagraphs(featuresSection, 260);
  }

  let rawWhen = whenSection ? extractFirstUsefulParagraphs(whenSection, 200) : '';
  const split = splitWhatAndWhen(rawWhat, rawWhen);
  rawWhat = split.whatItDoes;
  rawWhen = split.whenToUse;

  if (!rawWhen || isLowSignalOrGenericText(rawWhen)) {
    const capHint = extractCapabilitiesHint(body);
    if (capHint) {
      rawWhen = `Use ao trabalhar com ${capHint}.`;
    }
  }

  const creator = extractCreatorFromMarkdown(frontmatter, body);

  return {
    title: rawTitle || name,
    whatItDoes: rawWhat,
    whenToUse: rawWhen,
    author: creator.author,
    authorUrl: creator.authorUrl,
    discoveredSourceUrl: creator.discoveredSourceUrl,
    isStub,
  };
}

// In-memory translation cache shared across requests in the same server instance
const translationMemCache = new Map<string, string>();

export async function translateTextToPtBr(
  raw?: string | null,
  maxLen = 420
): Promise<string | null> {
  const cleaned = cleanMarkdownText(raw).slice(0, maxLen);
  if (!cleaned) return null;

  const cached = translationMemCache.get(cleaned);
  if (cached) return cached;

  // 1. Google Translate GTX endpoint
  try {
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=pt-BR&dt=t&q=` +
      encodeURIComponent(cleaned);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AntigravityHub/1.0)' },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const translated = data[0]
          .map((seg: unknown) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
          .join('')
          .trim();
        if (translated) {
          if (translationMemCache.size >= 500) {
            const first = translationMemCache.keys().next().value;
            if (first) translationMemCache.delete(first);
          }
          translationMemCache.set(cleaned, translated);
          return translated;
        }
      }
    }
  } catch {
    // fallback below
  }

  // 2. MyMemory fallback
  try {
    const url =
      `https://api.mymemory.translated.net/get?q=` +
      encodeURIComponent(cleaned) +
      `&langpair=en|pt-BR`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const data = await res.json();
      const translated = String(data?.responseData?.translatedText || '').trim();
      if (translated && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated)) {
        translationMemCache.set(cleaned, translated);
        return translated;
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export interface GitHubRepoIntel {
  owner: string;
  repo: string;
  authorDisplay: string;
  authorUrl: string;
  repoUrl: string;
  description: string | null;
  topics: string[];
  homepage: string | null;
  license: string | null;
  defaultBranch: string;
  stars: number;
}

export async function fetchGitHubRepoIntel(
  owner: string,
  repo: string
): Promise<GitHubRepoIntel | null> {
  const headers = getGitHubHeaders();

  try {
    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      signal: AbortSignal.timeout(6000),
    });

    if (!repoRes.ok) {
      return null;
    }

    const repoData = (await repoRes.json()) as {
      name?: string;
      description?: string | null;
      topics?: string[];
      homepage?: string | null;
      default_branch?: string;
      stargazers_count?: number;
      license?: { spdx_id?: string; name?: string } | null;
      owner?: { login?: string; html_url?: string; type?: string };
    };

    const ownerLogin = repoData.owner?.login || owner;
    let ownerName = ownerLogin;

    try {
      const userRes = await fetch(`https://api.github.com/users/${ownerLogin}`, {
        headers,
        signal: AbortSignal.timeout(4000),
      });
      if (userRes.ok) {
        const userData = (await userRes.json()) as { name?: string | null };
        if (userData.name && userData.name.trim().toLowerCase() !== ownerLogin.toLowerCase()) {
          ownerName = `${userData.name.trim()} (@${ownerLogin})`;
        } else if (userData.name && userData.name.trim()) {
          ownerName = `${userData.name.trim()} (@${ownerLogin})`;
        } else {
          ownerName = `@${ownerLogin}`;
        }
      } else {
        ownerName = `@${ownerLogin}`;
      }
    } catch {
      ownerName = `@${ownerLogin}`;
    }

    return {
      owner: ownerLogin,
      repo: repoData.name || repo,
      authorDisplay: ownerName,
      authorUrl: repoData.owner?.html_url || `https://github.com/${ownerLogin}`,
      repoUrl: `https://github.com/${ownerLogin}/${repoData.name || repo}`,
      description: repoData.description?.trim() || null,
      topics: Array.isArray(repoData.topics) ? repoData.topics : [],
      homepage: repoData.homepage?.trim() || null,
      license: repoData.license?.spdx_id || repoData.license?.name || null,
      defaultBranch: repoData.default_branch || 'main',
      stars: repoData.stargazers_count || 0,
    };
  } catch {
    return null;
  }
}

export async function searchGitHubRepoByAgentName(
  name: string,
  content: string
): Promise<{ owner: string; repo: string } | null> {
  const cleanSlug = name.trim().toLowerCase();
  if (!cleanSlug || cleanSlug.length < 3) return null;
  if (['start', 'designer-akiom', 'custom-agent', 'skill', 'agent', 'test'].includes(cleanSlug)) {
    return null;
  }

  const headers = getGitHubHeaders();
  try {
    const query = encodeURIComponent(`${cleanSlug} in:name`);
    const res = await fetch(
      `https://api.github.com/search/repositories?q=${query}&sort=stars&order=desc&per_page=5`,
      { headers, signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{
        name: string;
        full_name: string;
        description?: string | null;
        topics?: string[];
        owner?: { login?: string };
      }>;
    };

    const items = Array.isArray(data.items) ? data.items : [];
    const lowerContent = content.toLowerCase();

    for (const item of items) {
      if (!item.owner?.login) continue;
      const itemSlug = item.name.toLowerCase();
      if (itemSlug !== cleanSlug) continue;

      // Exact repo name match: verify either it's a known agent/skill repo OR content mentions owner/repo/keywords
      const descWords = (item.description || '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4);
      const hasTopicSignal = (item.topics || []).some((t) =>
        /(agent|skill|mcp|claude|codex|cursor|gemini|antigravity|llm|ai)/i.test(t)
      );
      const hasContentOverlap =
        lowerContent.includes(item.owner.login.toLowerCase()) ||
        lowerContent.includes(itemSlug) ||
        descWords.some((w) => lowerContent.includes(w));

      if (hasTopicSignal || hasContentOverlap) {
        return { owner: item.owner.login, repo: item.name };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export async function fetchBestGitHubDocs(
  owner: string,
  repo: string,
  options: { branch?: string; subpath?: string; skillHint?: string; agentName?: string } = {}
): Promise<{
  skillContent: string | null;
  readmeContent: string | null;
  claudeContent: string | null;
  matchedPath: string | null;
}> {
  const headers: Record<string, string> = { 'User-Agent': 'Antigravity-Hub/1.0' };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token && token.trim().length > 0) {
    headers['Authorization'] = `Bearer ${token.trim()}`;
  }

  const branch = options.branch || 'HEAD';
  const branches = Array.from(new Set([branch, 'HEAD', 'main', 'master'])).filter(Boolean);
  const sub = options.subpath ? options.subpath.replace(/\/$/, '') : '';
  const hint = options.skillHint || options.agentName || repo;

  const tryFetchRaw = async (relPath: string): Promise<string | null> => {
    for (const b of branches.slice(0, 2)) {
      try {
        const url = `https://raw.githubusercontent.com/${owner}/${repo}/${b}/${relPath}`;
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(4500) });
        if (res.ok) {
          const text = await res.text();
          if (text && text.trim().length > 25) return text;
        }
      } catch {
        // continue
      }
    }
    return null;
  };

  // Build candidate SKILL paths
  const skillCandidates: string[] = [];
  if (sub && sub.toLowerCase().endsWith('.md')) {
    skillCandidates.push(sub);
  } else if (sub) {
    skillCandidates.push(`${sub}/SKILL.md`, `${sub}/skill.md`, `${sub}/agent.md`);
  }
  skillCandidates.push(
    `skills/${hint}/SKILL.md`,
    `skills/${repo}/SKILL.md`,
    `.agents/skills/${hint}/SKILL.md`,
    `.agents/skills/${repo}/SKILL.md`,
    `.claude/skills/${hint}/SKILL.md`,
    `SKILL.md`,
    `skill.md`
  );

  const uniqueSkillCandidates = Array.from(new Set(skillCandidates));

  const [readmeContent, claudeContent, ...skillResults] = await Promise.all([
    tryFetchRaw('README.md'),
    tryFetchRaw('CLAUDE.md'),
    ...uniqueSkillCandidates.map(async (p) => ({ path: p, content: await tryFetchRaw(p) })),
  ]);

  let skillContent: string | null = null;
  let matchedPath: string | null = null;

  for (const res of skillResults) {
    if (res.content && !isStubContent(res.content)) {
      skillContent = res.content;
      matchedPath = res.path;
      break;
    }
  }

  return { skillContent, readmeContent, claudeContent, matchedPath };
}

export async function researchAndEnrichAgent(
  input: ResearchEnrichInput
): Promise<ResearchEnrichResult> {
  const cleanName = input.name.trim().toLowerCase();
  const curated = getCuratedAgentPt(cleanName);

  // 1. Curated official agents (start, designer-akiom, img2threejs, hyperframes, etc.)
  if (curated) {
    return {
      author: input.author?.trim() || curated.author,
      authorUrl: input.authorUrl || curated.authorUrl || null,
      sourceUrl: input.sourceUrl || curated.sourceUrl || null,
      license: input.license || curated.license || null,
      title: curated.title,
      whatItDoes: curated.whatItDoes,
      whenToUse: curated.whenToUse,
      content: input.content,
      contentUpgraded: false,
      researchedFrom: 'curated',
    };
  }

  // 2. Parse local markdown first
  const localExtracted = extractSmartAgentSummary(input.content, input.name);
  let effectiveContent = input.content;
  let contentUpgraded = false;
  let researchedFrom: ResearchEnrichResult['researchedFrom'] = 'markdown';

  // 3. Resolve GitHub repo target (from sourceUrl, markdown content, or GitHub Search)
  let ghTarget =
    parseGitHubTarget(input.sourceUrl) ||
    parseGitHubTarget(localExtracted.discoveredSourceUrl);

  if (!ghTarget) {
    const searched = await searchGitHubRepoByAgentName(cleanName, input.content);
    if (searched) {
      ghTarget = {
        owner: searched.owner,
        repo: searched.repo,
        subpath: '',
        canonicalRepoUrl: `https://github.com/${searched.owner}/${searched.repo}`,
      };
    }
  }

  let repoIntel: GitHubRepoIntel | null = null;
  let ghDocs: Awaited<ReturnType<typeof fetchBestGitHubDocs>> | null = null;

  if (ghTarget) {
    researchedFrom = 'github';
    repoIntel = await fetchGitHubRepoIntel(ghTarget.owner, ghTarget.repo);

    const needsBetterDocs =
      localExtracted.isStub ||
      isLowSignalOrGenericText(localExtracted.whatItDoes) ||
      !localExtracted.whatItDoes;

    if (needsBetterDocs) {
      ghDocs = await fetchBestGitHubDocs(ghTarget.owner, ghTarget.repo, {
        branch: repoIntel?.defaultBranch || ghTarget.branch,
        subpath: ghTarget.subpath,
        skillHint: ghTarget.skillQuery || cleanName,
        agentName: cleanName,
      });

      const bestDoc =
        ghDocs.skillContent ||
        (ghDocs.claudeContent && !isStubContent(ghDocs.claudeContent) ? ghDocs.claudeContent : null) ||
        (ghDocs.readmeContent && !isStubContent(ghDocs.readmeContent) ? ghDocs.readmeContent : null);

      if (bestDoc && localExtracted.isStub) {
        effectiveContent = bestDoc;
        contentUpgraded = true;
      }
    }
  }

  const upgradedExtracted = contentUpgraded
    ? extractSmartAgentSummary(effectiveContent, input.name)
    : localExtracted;

  // Also extract from GitHub README if available and primary doc is weak
  const readmeExtracted = ghDocs?.readmeContent
    ? extractSmartAgentSummary(ghDocs.readmeContent, input.name)
    : null;

  // Determine Author ("Quem criou")
  const author =
    repoIntel?.authorDisplay ||
    (input.author && !/^(?:desconhecido|unknown)$/i.test(input.author) ? input.author : null) ||
    upgradedExtracted.author ||
    (ghTarget ? `@${ghTarget.owner}` : 'Autor local / Não informado');

  const authorUrl =
    repoIntel?.authorUrl ||
    input.authorUrl ||
    upgradedExtracted.authorUrl ||
    (ghTarget ? `https://github.com/${ghTarget.owner}` : null);

  const sourceUrl =
    input.sourceUrl ||
    repoIntel?.repoUrl ||
    upgradedExtracted.discoveredSourceUrl ||
    (ghTarget ? ghTarget.canonicalRepoUrl : null);

  const license = input.license || repoIntel?.license || null;

  // Determine concrete Title, WhatItDoes ("Para que serve") and WhenToUse ("Quando usar")
  let rawTitle = upgradedExtracted.title || input.title || input.name;
  if (rawTitle.toLowerCase() === 'agents' || rawTitle.toLowerCase() === 'claude') {
    rawTitle = repoIntel?.repo || input.name;
  }

  const candidateWhats = [
    repoIntel?.description || '',
    !isLowSignalOrGenericText(upgradedExtracted.whatItDoes) ? upgradedExtracted.whatItDoes : '',
    readmeExtracted && !isLowSignalOrGenericText(readmeExtracted.whatItDoes)
      ? readmeExtracted.whatItDoes
      : '',
  ].filter(Boolean);

  let rawWhat = '';
  if (candidateWhats.length >= 2 && candidateWhats[0] !== candidateWhats[1]) {
    // Combine crisp repo description with concrete detail if short enough
    const first = candidateWhats[0].replace(/\.$/, '');
    const second = candidateWhats[1];
    if (
      second.toLowerCase().includes(first.toLowerCase().slice(0, 24)) ||
      first.length > 140
    ) {
      rawWhat = first + '.';
    } else {
      rawWhat = `${first}. ${second}`;
    }
  } else {
    rawWhat = candidateWhats[0] || '';
  }

  if (!rawWhat && repoIntel?.topics?.length) {
    rawWhat = `Ferramenta e habilidade focada em ${repoIntel.topics.slice(0, 5).join(', ')}.`;
  }

  let rawWhen =
    (!isLowSignalOrGenericText(upgradedExtracted.whenToUse)
      ? upgradedExtracted.whenToUse
      : '') ||
    (readmeExtracted && !isLowSignalOrGenericText(readmeExtracted.whenToUse)
      ? readmeExtracted.whenToUse
      : '');

  if (!rawWhen && repoIntel?.topics?.length) {
    rawWhen = `Quando trabalhar com ${repoIntel.topics.slice(0, 4).join(', ')}.`;
  }

  if (!rawWhen && rawWhat) {
    rawWhen = `Quando precisar aplicar ${rawTitle} nesta tarefa no chat.`;
  }

  // Translate to pt-BR if English
  let finalTitle = cleanMarkdownText(rawTitle);
  let finalWhat = shortenText(rawWhat, 240);
  let finalWhen = shortenText(rawWhen, 180);

  if (finalTitle && isLikelyEnglish(finalTitle, 'title')) {
    const t = await translateTextToPtBr(finalTitle, 120);
    if (t) finalTitle = shortenText(t, 90);
  }

  if (finalWhat && isLikelyEnglish(finalWhat, 'body')) {
    const t = await translateTextToPtBr(finalWhat, 380);
    if (t) finalWhat = shortenText(t, 240);
  }

  if (finalWhen && isLikelyEnglish(finalWhen, 'body')) {
    const t = await translateTextToPtBr(finalWhen, 280);
    if (t) finalWhen = shortenText(t, 180);
  }

  if (!finalWhat) {
    researchedFrom = 'fallback';
    finalWhat = `Agente '${input.name}' sem descrição detalhada no arquivo markdown — clique no ícone de olho para ver as instruções completas.`;
  }

  if (!finalWhen) {
    finalWhen = `Invoque /${cleanName} no chat para executar as instruções deste agente.`;
  }

  return {
    author,
    authorUrl,
    sourceUrl,
    license,
    title: finalTitle || input.name,
    whatItDoes: finalWhat,
    whenToUse: finalWhen,
    content: effectiveContent,
    contentUpgraded,
    researchedFrom,
  };
}
