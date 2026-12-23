import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { LicenseVerifier } from '@/license/verifier';
import {
  parseAgentDetails,
  resolveDatabaseEnv,
  upsertAgentInDb,
} from '@/lib/db';
import { localizeParsedAgent } from '@/lib/agent-descriptions';
import {
  parseGitHubTarget,
  parseYamlFrontmatter,
  fetchBestGitHubDocs,
  fetchGitHubRepoIntel,
  isStubContent,
  researchAndEnrichAgent,
} from '@/lib/agent-research';

export const dynamic = 'force-dynamic';

function getAgentsDir(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'agents');
  }
  const localDir = path.join(process.cwd(), 'agents');
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    return localDir;
  } catch {
    return path.join(os.tmpdir(), 'agents');
  }
}

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'Antigravity-Hub/1.0',
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token && token.trim().length > 0) {
    headers['Authorization'] = `Bearer ${token.trim()}`;
  }
  return headers;
}

async function discoverFirstSkillInDir(
  owner: string,
  repo: string,
  dirPath: string,
  branch: string,
  headers: Record<string, string>
): Promise<{ path: string; content: string } | null> {
  try {
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${dirPath}?ref=${encodeURIComponent(
      branch
    )}`;
    const res = await fetch(apiUrl, {
      headers: { ...headers, Accept: 'application/vnd.github.v3+json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const entries = (await res.json()) as Array<{ name: string; type: string; path: string }>;
    if (!Array.isArray(entries)) return null;

    const dirs = entries.filter((e) => e.type === 'dir').slice(0, 5);
    for (const d of dirs) {
      const skillUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${d.path}/SKILL.md`;
      const sRes = await fetch(skillUrl, { headers, signal: AbortSignal.timeout(4000) });
      if (sRes.ok) {
        const text = await sRes.text();
        if (text && text.trim().length > 30 && !isStubContent(text)) {
          return { path: `${d.path}/SKILL.md`, content: text };
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const { url, category: reqCategory } = await request.json();

    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'URL do GitHub é obrigatória' }, { status: 400 });
    }

    const cleanUrl = url.trim();
    const target = parseGitHubTarget(cleanUrl);

    if (!target) {
      return NextResponse.json(
        {
          error:
            'URL do GitHub inválida. Aceita github.com/dono/repo, links /blob/ ou /tree/, raw.githubusercontent.com, Gists ou dono/repo.',
        },
        { status: 400 }
      );
    }

    const headers = getGitHubHeaders();

    // Suporte para GitHub Gists
    if (target.isGist && target.gistId) {
      const gistRes = await fetch(`https://api.github.com/gists/${target.gistId}`, {
        headers: { ...headers, Accept: 'application/vnd.github.v3+json' },
        signal: AbortSignal.timeout(6000),
      });
      if (!gistRes.ok) {
        return NextResponse.json(
          { valid: false, error: `Falha ao acessar Gist (${gistRes.status}).` },
          { status: 404 }
        );
      }
      const gistData = (await gistRes.json()) as {
        description?: string;
        owner?: { login?: string; html_url?: string };
        files?: Record<string, { filename: string; content: string }>;
      };

      const files = gistData.files || {};
      let foundContent = '';
      let licenseContent = '';
      for (const [fname, fileObj] of Object.entries(files)) {
        if (/^license/i.test(fname)) licenseContent = fileObj.content;
        if (!foundContent && (fname.toLowerCase() === 'skill.md' || fname.toLowerCase().endsWith('.md'))) {
          foundContent = fileObj.content;
        }
      }

      if (!foundContent) {
        return NextResponse.json(
          { valid: false, error: 'Nenhum arquivo markdown (.md ou SKILL.md) encontrado neste Gist.' },
          { status: 404 }
        );
      }

      const licResult = LicenseVerifier.verifyText(
        licenseContent || foundContent,
        `Gist ${target.gistId}`
      );
      if (!licResult.valid) {
        return NextResponse.json(
          { valid: false, error: licResult.error },
          { status: 400 }
        );
      }

      const { frontmatter } = parseYamlFrontmatter(foundContent);
      const rawSlug =
        (typeof frontmatter.name === 'string' && frontmatter.name.trim()) ||
        gistData.description?.slice(0, 40) ||
        `gist-${target.gistId.slice(0, 8)}`;
      const agentName =
        rawSlug
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '-')
          .replace(/^-|-$/g, '') || 'gist-skill';
      const fileName = `${agentName}.md`;
      const author = gistData.owner?.login ? `@${gistData.owner.login}` : 'GitHub Gist';
      const authorUrl = gistData.owner?.html_url || `https://gist.github.com/${target.owner}`;

      const enriched = await researchAndEnrichAgent({
        name: agentName,
        content: foundContent,
        category: reqCategory,
        sourceUrl: cleanUrl,
        license: licResult.spdxId || 'MIT',
        author,
        authorUrl,
      });

      const parsed = parseAgentDetails(enriched.content, agentName, reqCategory);
      const localized = localizeParsedAgent(agentName, parsed);
      const category = reqCategory || localized.category;

      const resolved = resolveDatabaseEnv();
      let savedInNeon = false;
      let dbRowId: number | undefined;
      if (resolved) {
        const { row } = await upsertAgentInDb({
          name: agentName,
          title: enriched.title,
          content: enriched.content,
          fileName,
          category,
          sourceUrl: cleanUrl,
          license: licResult.spdxId || 'MIT',
          author: enriched.author,
          authorUrl: enriched.authorUrl,
          summaryPt: enriched.whatItDoes,
          whenToUsePt: enriched.whenToUse,
        });
        savedInNeon = true;
        dbRowId = row.id;
      }

      return NextResponse.json({
        valid: true,
        savedInNeon,
        name: agentName,
        title: enriched.title,
        fileName,
        category,
        content: enriched.content,
        license: licResult.spdxId || 'MIT',
        spdxId: licResult.spdxId || 'MIT',
        sourceUrl: cleanUrl,
        agent: {
          id: dbRowId,
          name: agentName,
          fileName,
          title: enriched.title,
          category,
          whatItDoes: enriched.whatItDoes,
          whenToUse: enriched.whenToUse,
          author: enriched.author,
          authorUrl: enriched.authorUrl,
          summaryPt: enriched.whatItDoes,
          whenToUsePt: enriched.whenToUse,
          needsTranslation: false,
          tags: [...localized.tags, licResult.spdxId || 'MIT'],
          chatCommand: `/${agentName}`,
          content: enriched.content,
          sourceUrl: cleanUrl,
          license: licResult.spdxId || 'MIT',
          database: savedInNeon ? 'Neon PostgreSQL' : 'Cache Local',
        },
      });
    }

    const { owner, repo, branch: explicitBranch, subpath: explicitSubpath, skillQuery } = target;

    // 1. Strict License Verification (0% legal risk: MIT or Apache-2.0)
    const [licenseResult, repoIntel] = await Promise.all([
      LicenseVerifier.verifyRepo(owner, repo, explicitBranch || 'main'),
      fetchGitHubRepoIntel(owner, repo),
    ]);

    if (!licenseResult.valid) {
      return NextResponse.json(
        {
          valid: false,
          error:
            licenseResult.error ||
            'Repositório não possui licença MIT ou Apache-2.0 autorizada.',
        },
        { status: 400 }
      );
    }

    const defaultBranch = explicitBranch || repoIntel?.defaultBranch || 'HEAD';

    // 2. Fetch markdown content (prefers explicit path -> SKILL.md -> skills/<repo>/SKILL.md -> CLAUDE.md -> README.md, skipping stubs!)
    let foundContent = '';
    let matchedPath = '';

    if (target.isRaw && explicitSubpath) {
      try {
        const res = await fetch(cleanUrl, { headers, signal: AbortSignal.timeout(6000) });
        if (res.ok) {
          foundContent = await res.text();
          matchedPath = explicitSubpath;
        }
      } catch {
        // continue
      }
    }

    if (!foundContent) {
      const docs = await fetchBestGitHubDocs(owner, repo, {
        branch: defaultBranch,
        subpath: explicitSubpath,
        skillHint: skillQuery || repo,
        agentName: skillQuery || repo,
      });

      if (docs.skillContent) {
        foundContent = docs.skillContent;
        matchedPath = docs.matchedPath || 'SKILL.md';
      } else if (docs.claudeContent && !isStubContent(docs.claudeContent)) {
        foundContent = docs.claudeContent;
        matchedPath = 'CLAUDE.md';
      } else if (docs.readmeContent && !isStubContent(docs.readmeContent)) {
        foundContent = docs.readmeContent;
        matchedPath = 'README.md';
      }
    }

    // Check subdirectories under skills/ or .agents/skills/ when root didn't match
    if (!foundContent && !explicitSubpath) {
      for (const dirCandidate of ['skills', '.agents/skills', '.claude/skills']) {
        const discovered = await discoverFirstSkillInDir(
          owner,
          repo,
          dirCandidate,
          repoIntel?.defaultBranch || 'main',
          headers
        );
        if (discovered) {
          foundContent = discovered.content;
          matchedPath = discovered.path;
          break;
        }
      }
    }

    // Fallback to agent.md / AGENTS.md / prompt.md if still empty
    if (!foundContent) {
      const fallbackCandidates = ['agent.md', 'prompt.md', 'PROMPT.md', 'AGENTS.md', 'agents.md'];
      const targetCandidates = explicitSubpath
        ? fallbackCandidates.map((c) => `${explicitSubpath}/${c}`)
        : fallbackCandidates;

      const results = await Promise.all(
        targetCandidates.map(async (p) => {
          try {
            const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${p}`;
            const res = await fetch(rawUrl, { headers, signal: AbortSignal.timeout(4500) });
            if (res.ok) {
              const txt = await res.text();
              if (txt && txt.trim().length > 25) return { path: p, content: txt };
            }
          } catch {
            // ignore
          }
          return null;
        })
      );

      const nonStub = results.find((r) => r && !isStubContent(r.content));
      const anyFound = nonStub || results.find(Boolean);
      if (anyFound) {
        foundContent = anyFound.content;
        matchedPath = anyFound.path;
      }
    }

    if (!foundContent) {
      return NextResponse.json(
        {
          error: `Nenhum arquivo markdown de agente ou skill (SKILL.md, CLAUDE.md, README.md) encontrado em ${owner}/${repo}.`,
        },
        { status: 404 }
      );
    }

    // Determine meaningful slug name (never literally "skill" or "readme"!)
    const { frontmatter } = parseYamlFrontmatter(foundContent);
    const fmName = typeof frontmatter.name === 'string' ? frontmatter.name.trim() : '';

    let baseSlug = skillQuery || fmName || '';
    if (!baseSlug && explicitSubpath) {
      const fileBase = path.basename(explicitSubpath, '.md');
      if (/^(?:skill|readme|agents|claude|agent|prompt|index)$/i.test(fileBase)) {
        const parentDir = path.basename(path.dirname(explicitSubpath));
        baseSlug = parentDir && parentDir !== '.' ? parentDir : repo;
      } else {
        baseSlug = fileBase;
      }
    }
    if (!baseSlug && matchedPath) {
      const matchedBase = path.basename(matchedPath, '.md');
      if (/^(?:skill|readme|agents|claude|agent|prompt|index)$/i.test(matchedBase)) {
        const parentDir = path.basename(path.dirname(matchedPath));
        baseSlug = parentDir && parentDir !== '.' && parentDir !== 'skills' ? parentDir : repo;
      } else {
        baseSlug = matchedBase;
      }
    }
    if (!baseSlug) baseSlug = repo;

    const agentName =
      baseSlug
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/^-|-$/g, '') || 'github-agent';
    const fileName = `${agentName}.md`;
    const canonicalLicense = licenseResult.spdxId || licenseResult.license || 'MIT';

    // 3. Research & Enrich with creator + useful pt-BR summary & whenToUse
    const enriched = await researchAndEnrichAgent({
      name: agentName,
      content: foundContent,
      category: reqCategory,
      sourceUrl: cleanUrl,
      license: canonicalLicense,
      author: repoIntel?.authorDisplay,
      authorUrl: repoIntel?.authorUrl,
    });

    const parsed = parseAgentDetails(enriched.content, agentName, reqCategory);
    const details = localizeParsedAgent(agentName, parsed);
    const category = reqCategory || details.category;

    // 4. Atomic Persistence into Neon PostgreSQL right inside /api/import-github!
    const resolved = resolveDatabaseEnv();
    let savedInNeon = false;
    let dbRowId: number | undefined;

    if (resolved) {
      try {
        const { row } = await upsertAgentInDb({
          name: agentName,
          title: enriched.title,
          content: enriched.content,
          fileName,
          category,
          sourceUrl: enriched.sourceUrl || cleanUrl,
          license: canonicalLicense,
          author: enriched.author,
          authorUrl: enriched.authorUrl,
          summaryPt: enriched.whatItDoes,
          whenToUsePt: enriched.whenToUse,
        });
        savedInNeon = true;
        dbRowId = row.id;
      } catch (dbErr) {
        const msg = dbErr instanceof Error ? dbErr.message : String(dbErr);
        console.error('[POST /api/import-github] Falha ao salvar no Neon:', msg);
        return NextResponse.json(
          {
            valid: false,
            error: `Licença ${canonicalLicense} aprovada, porém falhou ao gravar na tabela 'agents' do Neon (${resolved.envVarName}): ${msg}`,
          },
          { status: 500 }
        );
      }
    }

    try {
      const dir = getAgentsDir();
      fs.writeFileSync(
        path.join(/*turbopackIgnore: true*/ dir, fileName),
        enriched.content,
        'utf-8'
      );
    } catch {
      // ignore
    }

    return NextResponse.json({
      valid: true,
      savedInNeon,
      name: agentName,
      title: enriched.title,
      fileName,
      category,
      content: enriched.content,
      license: canonicalLicense,
      spdxId: licenseResult.spdxId,
      sourceUrl: enriched.sourceUrl || cleanUrl,
      warning: !savedInNeon
        ? 'Licença aprovada, mas DATABASE_URL não está configurada na Vercel — salvo apenas localmente no navegador.'
        : undefined,
      agent: {
        id: dbRowId,
        name: agentName,
        fileName,
        title: enriched.title,
        category,
        whatItDoes: enriched.whatItDoes,
        whenToUse: enriched.whenToUse,
        author: enriched.author,
        authorUrl: enriched.authorUrl,
        summaryPt: enriched.whatItDoes,
        whenToUsePt: enriched.whenToUse,
        originalTitle: details.originalTitle,
        originalWhatItDoes: details.originalWhatItDoes,
        originalWhenToUse: details.originalWhenToUse,
        needsTranslation: false,
        needsEnrichment: false,
        tags: [...details.tags, canonicalLicense],
        chatCommand: `/${agentName}`,
        content: enriched.content,
        sourceUrl: enriched.sourceUrl || cleanUrl,
        license: canonicalLicense,
        database: savedInNeon ? 'Neon PostgreSQL' : 'Cache Local',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `Erro ao importar do GitHub: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 500 }
    );
  }
}
