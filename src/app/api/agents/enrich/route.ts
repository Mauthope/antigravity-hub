import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';
import {
  initDb,
  parseAgentDetails,
  resolveDatabaseEnv,
  updateAgentEnrichmentInDb,
  detectAgentCategory,
} from '@/lib/db';
import { localizeParsedAgent } from '@/lib/agent-descriptions';
import {
  researchAndEnrichAgent,
  isStubContent,
  isLowSignalOrGenericText,
} from '@/lib/agent-research';

export const dynamic = 'force-dynamic';

interface EnrichCandidate {
  id?: number;
  name: string;
  fileName: string;
  title?: string | null;
  content: string;
  category?: string | null;
  sourceUrl?: string | null;
  license?: string | null;
  author?: string | null;
  authorUrl?: string | null;
  summaryPt?: string | null;
  whenToUsePt?: string | null;
  database: string;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const requestedNames: string[] = Array.isArray(body?.names)
      ? body.names.map((n: unknown) => String(n).trim().toLowerCase()).filter(Boolean)
      : [];
    const force = Boolean(body?.force);

    const resolved = resolveDatabaseEnv();
    let candidates: EnrichCandidate[] = [];

    if (resolved) {
      await initDb();
      const sql = neon(resolved.connectionString);
      const rows = await sql`
        SELECT id, name, title, content, file_name, category, source_url, license,
               author, author_url, summary_pt, when_to_use_pt
        FROM agents
        ORDER BY id DESC;
      `;

      candidates = (rows || []).map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        fileName: String(r.file_name),
        title: r.title ? String(r.title) : null,
        content: String(r.content),
        category: r.category ? String(r.category) : null,
        sourceUrl: r.source_url ? String(r.source_url) : null,
        license: r.license ? String(r.license) : null,
        author: r.author ? String(r.author) : null,
        authorUrl: r.author_url ? String(r.author_url) : null,
        summaryPt: r.summary_pt ? String(r.summary_pt) : null,
        whenToUsePt: r.when_to_use_pt ? String(r.when_to_use_pt) : null,
        database: 'Neon PostgreSQL',
      }));
    } else if (Array.isArray(body?.agents)) {
      candidates = body.agents
        .filter((a: any) => a && a.name && a.content)
        .map((a: any) => ({
          name: String(a.name),
          fileName: String(a.fileName || `${a.name}.md`),
          title: a.title ? String(a.title) : null,
          content: String(a.content),
          category: a.category ? String(a.category) : null,
          sourceUrl: a.sourceUrl ? String(a.sourceUrl) : null,
          license: a.license ? String(a.license) : null,
          author: a.author ? String(a.author) : null,
          authorUrl: a.authorUrl ? String(a.authorUrl) : null,
          summaryPt: a.summaryPt ? String(a.summaryPt) : null,
          whenToUsePt: a.whenToUsePt ? String(a.whenToUsePt) : null,
          database: String(a.database || 'Cache Local'),
        }));
    }

    if (requestedNames.length > 0) {
      candidates = candidates.filter((c) => requestedNames.includes(c.name.toLowerCase()));
    } else if (!force) {
      candidates = candidates.filter(
        (c) =>
          !c.author ||
          isStubContent(c.content) ||
          isLowSignalOrGenericText(c.summaryPt) ||
          isLowSignalOrGenericText(c.whenToUsePt)
      );
    }

    // Limita a 15 por chamada para respeitar timeouts serverless com folga
    const batch = candidates.slice(0, 15);
    const updatedAgents: any[] = [];

    // Processa em blocos paralelos de 4
    for (let i = 0; i < batch.length; i += 4) {
      const chunk = batch.slice(i, i + 4);
      const enrichedChunk = await Promise.all(
        chunk.map(async (item) => {
          try {
            const enriched = await researchAndEnrichAgent({
              name: item.name,
              content: item.content,
              title: item.title,
              category: item.category,
              sourceUrl: item.sourceUrl,
              license: item.license,
              author: item.author,
              authorUrl: item.authorUrl,
              summaryPt: item.summaryPt,
              whenToUsePt: item.whenToUsePt,
            });

            const category =
              item.category && item.category !== 'general'
                ? item.category
                : detectAgentCategory(item.name, enriched.content, item.category || undefined);

            if (resolved) {
              await updateAgentEnrichmentInDb({
                name: item.name,
                title: enriched.title,
                author: enriched.author,
                authorUrl: enriched.authorUrl,
                sourceUrl: enriched.sourceUrl,
                license: enriched.license,
                summaryPt: enriched.whatItDoes,
                whenToUsePt: enriched.whenToUse,
                content: enriched.contentUpgraded ? enriched.content : null,
              });
            }

            const parsed = parseAgentDetails(enriched.content, item.name, category);
            const localized = localizeParsedAgent(item.name, parsed);

            return {
              id: item.id,
              name: item.name,
              fileName: item.fileName,
              title: enriched.title,
              category,
              whatItDoes: enriched.whatItDoes,
              whenToUse: enriched.whenToUse,
              author: enriched.author,
              authorUrl: enriched.authorUrl,
              summaryPt: enriched.whatItDoes,
              whenToUsePt: enriched.whenToUse,
              originalTitle: localized.originalTitle,
              originalWhatItDoes: localized.originalWhatItDoes,
              originalWhenToUse: localized.originalWhenToUse,
              needsTranslation: false,
              needsEnrichment: false,
              tags: localized.tags,
              content: enriched.content,
              chatCommand: `/${item.name}`,
              sourceUrl: enriched.sourceUrl,
              license: enriched.license,
              database: item.database,
              researchedFrom: enriched.researchedFrom,
            };
          } catch {
            return null;
          }
        })
      );

      for (const resItem of enrichedChunk) {
        if (resItem) updatedAgents.push(resItem);
      }
    }

    return NextResponse.json(
      {
        success: true,
        enrichedCount: updatedAgents.length,
        remainingCount: Math.max(0, candidates.length - batch.length),
        updatedAgents,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: `Erro ao pesquisar e enriquecer agentes: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      { status: 500 }
    );
  }
}
