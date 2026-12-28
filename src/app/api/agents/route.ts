import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { neon } from '@neondatabase/serverless';
import {
  initDb,
  parseAgentDetails,
  detectAgentCategory,
  resolveDatabaseEnv,
  upsertAgentInDb,
  loadBundledAgentsFromRepo,
  updateAgentCategoryInDb,
  updateAgentTitleInDb,
  updateAgentFavoriteInDb,
  updateLocalAgentFileCategory,
  updateMarkdownFrontmatterCategory,
} from '@/lib/db';
import { AGENT_CATEGORIES } from '@/types';
import {
  localizeParsedAgent,
  getCuratedAgentPt,
  isLikelyEnglish,
  shortenText,
} from '@/lib/agent-descriptions';
import {
  isStubContent,
  isLowSignalOrGenericText,
  translateTextToPtBr,
  parseGitHubTarget,
} from '@/lib/agent-research';

export const dynamic = 'force-dynamic';

export { parseAgentDetails, detectAgentCategory, AGENT_CATEGORIES };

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

function ensureAgentsDir(): string {
  const dir = getAgentsDir();
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch {
    // ignore
  }
  return dir;
}

function buildAgentResponse(params: {
  id?: number;
  name: string;
  fileName: string;
  rawTitle?: string | null;
  content: string;
  category?: string | null;
  sourceUrl?: string | null;
  license?: string | null;
  author?: string | null;
  authorUrl?: string | null;
  summaryPt?: string | null;
  whenToUsePt?: string | null;
  isFavorite?: boolean;
  database: string;
}) {
  const curated = getCuratedAgentPt(params.name);
  const parsed = parseAgentDetails(
    params.content,
    params.name,
    params.category || undefined
  );
  const details = localizeParsedAgent(params.name, parsed);
  const category = String(params.category || details.category || 'general');

  const ghFromSource = parseGitHubTarget(params.sourceUrl || parsed.discoveredSourceUrl);
  const resolvedAuthor =
    curated?.author ||
    params.author ||
    parsed.author ||
    (ghFromSource ? `@${ghFromSource.owner}` : null);
  const resolvedAuthorUrl =
    curated?.authorUrl ||
    params.authorUrl ||
    parsed.authorUrl ||
    (ghFromSource ? `https://github.com/${ghFromSource.owner}` : null);
  const resolvedSourceUrl =
    params.sourceUrl || curated?.sourceUrl || parsed.discoveredSourceUrl || null;
  const resolvedLicense = params.license || curated?.license || null;

  const hasSavedSummary = Boolean(params.summaryPt && !isLowSignalOrGenericText(params.summaryPt));
  const hasSavedWhen = Boolean(params.whenToUsePt && !isLowSignalOrGenericText(params.whenToUsePt));

  const savedTitle = params.rawTitle && params.rawTitle.trim() ? params.rawTitle.trim() : null;
  const title = savedTitle || curated?.title || details.title || params.name;
  const whatItDoes = curated?.whatItDoes || (hasSavedSummary ? String(params.summaryPt) : details.whatItDoes);
  const whenToUse = curated?.whenToUse || (hasSavedWhen ? String(params.whenToUsePt) : details.whenToUse);

  const needsEnrichment =
    !curated &&
    (!resolvedAuthor ||
      isStubContent(params.content) ||
      (!hasSavedSummary && isLowSignalOrGenericText(whatItDoes)) ||
      (!hasSavedWhen && isLowSignalOrGenericText(whenToUse)));

  return {
    id: params.id,
    name: params.name,
    fileName: params.fileName,
    title,
    category,
    whatItDoes,
    whenToUse,
    author: resolvedAuthor,
    authorUrl: resolvedAuthorUrl,
    summaryPt: hasSavedSummary ? params.summaryPt : curated?.whatItDoes || null,
    whenToUsePt: hasSavedWhen ? params.whenToUsePt : curated?.whenToUse || null,
    originalTitle: savedTitle || details.originalTitle || params.name,
    originalWhatItDoes: details.originalWhatItDoes,
    originalWhenToUse: details.originalWhenToUse,
    needsTranslation: curated ? false : !hasSavedSummary && details.needsTranslation,
    needsEnrichment,
    tags: details.tags,
    content: params.content,
    chatCommand: `/${params.name}`,
    sourceUrl: resolvedSourceUrl,
    license: resolvedLicense,
    isFavorite: Boolean(params.isFavorite),
    database: params.database,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const categoryFilter = searchParams.get('category');
  const searchQuery = searchParams.get('q')?.toLowerCase();

  const resolved = resolveDatabaseEnv();
  let dbError: string | undefined;

  // 1. Try Neon Database first when configured
  if (resolved) {
    try {
      await initDb();
      const sql = neon(resolved.connectionString);
      const rows = await sql`
        SELECT id, name, title, content, file_name, category, source_url, license,
               author, author_url, summary_pt, when_to_use_pt,
               COALESCE(is_favorite, FALSE) AS is_favorite,
               created_at, updated_at
        FROM agents
        ORDER BY COALESCE(is_favorite, FALSE) DESC, id DESC;
      `;

      const allAgents = (rows || []).map((r) =>
        buildAgentResponse({
          id: Number(r.id),
          name: String(r.name),
          fileName: String(r.file_name),
          rawTitle: r.title ? String(r.title) : null,
          content: String(r.content),
          category: r.category ? String(r.category) : null,
          sourceUrl: r.source_url ? String(r.source_url) : null,
          license: r.license ? String(r.license) : null,
          author: r.author ? String(r.author) : null,
          authorUrl: r.author_url ? String(r.author_url) : null,
          summaryPt: r.summary_pt ? String(r.summary_pt) : null,
          whenToUsePt: r.when_to_use_pt ? String(r.when_to_use_pt) : null,
          isFavorite: Boolean(r.is_favorite),
          database: 'Neon PostgreSQL',
        })
      );

      // Contagem por categoria antes do filtro
      const categoryCounts: Record<string, number> = { all: allAgents.length };
      for (const cat of AGENT_CATEGORIES) {
        categoryCounts[cat.id] = allAgents.filter((a) => a.category === cat.id).length;
      }

      let filtered = allAgents;
      if (categoryFilter && categoryFilter !== 'all') {
        filtered = filtered.filter((a) => a.category === categoryFilter);
      }
      if (searchQuery) {
        filtered = filtered.filter(
          (a) =>
            a.name.toLowerCase().includes(searchQuery) ||
            a.title.toLowerCase().includes(searchQuery) ||
            a.whatItDoes.toLowerCase().includes(searchQuery) ||
            (a.author && a.author.toLowerCase().includes(searchQuery)) ||
            a.category.toLowerCase().includes(searchQuery)
        );
      }

      return NextResponse.json(
        {
          agents: filtered,
          allCount: allAgents.length,
          categories: AGENT_CATEGORIES,
          categoryCounts,
          databaseConnected: true,
          databaseConfigured: true,
          dbMeta: {
            envVarName: resolved.envVarName,
            host: resolved.host,
            databaseName: resolved.databaseName,
          },
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    } catch (err) {
      dbError = err instanceof Error ? err.message : String(err);
      console.error('[GET /api/agents] Erro real ao consultar Neon DB:', dbError);
    }
  }

  // 2. Fallback to local files in agents/ (with databaseConnected strictly false!)
  try {
    const dir = ensureAgentsDir();
    let allAgents: ReturnType<typeof buildAgentResponse>[] = [];

    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
      allAgents = files
        .map((fileName) => {
          try {
            const filePath = path.join(/*turbopackIgnore: true*/ dir, fileName);
            const content = fs.readFileSync(/*turbopackIgnore: true*/ filePath, 'utf-8');
            const name = fileName.replace(/\.md$/, '');
            return buildAgentResponse({
              name,
              fileName,
              content,
              database: 'Cache Local',
            });
          } catch {
            return null;
          }
        })
        .filter((item): item is ReturnType<typeof buildAgentResponse> => Boolean(item));
    }

    // Garante que agentes oficiais do repositório (ex: start, designer-akiom) apareçam mesmo em /tmp na Vercel
    for (const bundled of loadBundledAgentsFromRepo()) {
      if (!allAgents.some((a) => a.name === bundled.name)) {
        allAgents.push(
          buildAgentResponse({
            name: bundled.name,
            fileName: bundled.fileName,
            rawTitle: bundled.title,
            content: bundled.content,
            category: bundled.category,
            sourceUrl: bundled.sourceUrl,
            license: bundled.license,
            author: bundled.author,
            authorUrl: bundled.authorUrl,
            database: 'Catálogo Oficial',
          })
        );
      }
    }

    const categoryCounts: Record<string, number> = { all: allAgents.length };
    for (const cat of AGENT_CATEGORIES) {
      categoryCounts[cat.id] = allAgents.filter((a) => a.category === cat.id).length;
    }

    let filtered = allAgents;
    if (categoryFilter && categoryFilter !== 'all') {
      filtered = filtered.filter((a) => a.category === categoryFilter);
    }
    if (searchQuery) {
      filtered = filtered.filter(
        (a) =>
          a.name.toLowerCase().includes(searchQuery) ||
          a.title.toLowerCase().includes(searchQuery) ||
          a.whatItDoes.toLowerCase().includes(searchQuery) ||
          (a.author && a.author.toLowerCase().includes(searchQuery)) ||
          a.category.toLowerCase().includes(searchQuery)
      );
    }

    return NextResponse.json(
      {
        agents: filtered,
        allCount: allAgents.length,
        categories: AGENT_CATEGORIES,
        categoryCounts,
        databaseConnected: false,
        databaseConfigured: Boolean(resolved),
        dbError,
        dbMeta: resolved
          ? {
              envVarName: resolved.envVarName,
              host: resolved.host,
              databaseName: resolved.databaseName,
            }
          : undefined,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch {
    return NextResponse.json(
      {
        agents: [],
        allCount: 0,
        categories: AGENT_CATEGORIES,
        categoryCounts: { all: 0 },
        databaseConnected: false,
        databaseConfigured: Boolean(resolved),
        dbError,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const resolved = resolveDatabaseEnv();

    // Suporte a sincronização em lote (ex: agentes que estavam apenas no localStorage do navegador)
    if (Array.isArray(body.agents)) {
      if (!resolved) {
        return NextResponse.json(
          {
            error:
              'Variável de conexão com o Neon (DATABASE_URL) ainda não está configurada neste ambiente.',
          },
          { status: 400 }
        );
      }

      const syncedAgents = [];
      for (const item of body.agents) {
        if (!item?.name || !item?.content) continue;
        const cleanName =
          String(item.name)
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '-')
            .replace(/^-|-$/g, '') || 'custom-agent';
        const fileName = `${cleanName}.md`;
        const parsed = parseAgentDetails(String(item.content), cleanName, item.category);
        const category = item.category || parsed.category;

        const { row } = await upsertAgentInDb({
          name: cleanName,
          title: item.title || parsed.title,
          content: String(item.content),
          fileName,
          category,
          sourceUrl: item.sourceUrl || parsed.discoveredSourceUrl || null,
          license: item.license || null,
          author: item.author || parsed.author || null,
          authorUrl: item.authorUrl || parsed.authorUrl || null,
          summaryPt: item.summaryPt || null,
          whenToUsePt: item.whenToUsePt || null,
        });

        syncedAgents.push(
          buildAgentResponse({
            id: row.id,
            name: row.name,
            fileName: row.file_name,
            rawTitle: row.title,
            content: row.content,
            category: row.category || category,
            sourceUrl: row.source_url,
            license: row.license,
            author: row.author,
            authorUrl: row.author_url,
            summaryPt: row.summary_pt,
            whenToUsePt: row.when_to_use_pt,
            database: 'Neon PostgreSQL',
          })
        );
      }

      return NextResponse.json({
        success: true,
        savedInNeon: true,
        syncedCount: syncedAgents.length,
        agents: syncedAgents,
      });
    }

    const {
      name,
      content,
      category: reqCategory,
      sourceUrl: reqSourceUrl,
      license,
      author: reqAuthor,
      authorUrl: reqAuthorUrl,
    } = body;

    if (!name || !content) {
      return NextResponse.json(
        { error: 'Nome e conteúdo (.md) são obrigatórios' },
        { status: 400 }
      );
    }

    const cleanName =
      String(name)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/^-|-$/g, '') || 'custom-agent';
    const fileName = `${cleanName}.md`;
    const parsed = parseAgentDetails(String(content), cleanName, reqCategory);
    const details = localizeParsedAgent(cleanName, parsed);
    const category = reqCategory || details.category;
    const curated = getCuratedAgentPt(cleanName);

    const sourceUrl = reqSourceUrl || curated?.sourceUrl || parsed.discoveredSourceUrl || null;
    const ghTarget = parseGitHubTarget(sourceUrl);
    const author =
      (reqAuthor && String(reqAuthor).trim()) ||
      curated?.author ||
      parsed.author ||
      (ghTarget ? `@${ghTarget.owner}` : 'Upload Local');
    const authorUrl =
      (reqAuthorUrl && String(reqAuthorUrl).trim()) ||
      curated?.authorUrl ||
      parsed.authorUrl ||
      (ghTarget ? `https://github.com/${ghTarget.owner}` : null);

    // Traduz resumo e quando usar para pt-BR imediatamente no salvamento quando estiver em inglês
    let summaryPt: string | null = curated?.whatItDoes || null;
    let whenToUsePt: string | null = curated?.whenToUse || null;
    let finalTitle = curated?.title || details.title;

    if (!curated) {
      if (details.originalWhatItDoes && !isLowSignalOrGenericText(details.originalWhatItDoes)) {
        if (isLikelyEnglish(details.originalWhatItDoes, 'body')) {
          const t = await translateTextToPtBr(details.originalWhatItDoes, 380);
          summaryPt = t ? shortenText(t, 240) : details.originalWhatItDoes;
        } else {
          summaryPt = shortenText(details.originalWhatItDoes, 240);
        }
      }
      if (details.originalWhenToUse && !isLowSignalOrGenericText(details.originalWhenToUse)) {
        if (isLikelyEnglish(details.originalWhenToUse, 'body')) {
          const t = await translateTextToPtBr(details.originalWhenToUse, 280);
          whenToUsePt = t ? shortenText(t, 180) : details.originalWhenToUse;
        } else {
          whenToUsePt = shortenText(details.originalWhenToUse, 180);
        }
      }
      if (finalTitle && isLikelyEnglish(finalTitle, 'title')) {
        const t = await translateTextToPtBr(finalTitle, 120);
        if (t) finalTitle = shortenText(t, 90);
      }
    }

    let savedInNeon = false;
    let dbRowId: number | undefined;

    // 1. Se houver variável do Neon configurada, grava obrigatoriamente e propaga qualquer erro real!
    if (resolved) {
      try {
        const { row } = await upsertAgentInDb({
          name: cleanName,
          title: finalTitle,
          content: String(content),
          fileName,
          category,
          sourceUrl,
          license: license || curated?.license || null,
          author,
          authorUrl,
          summaryPt,
          whenToUsePt,
        });
        savedInNeon = true;
        dbRowId = row.id;
      } catch (dbErr) {
        const msg = dbErr instanceof Error ? dbErr.message : String(dbErr);
        console.error('[POST /api/agents] Falha ao gravar no Neon PostgreSQL:', msg);
        return NextResponse.json(
          {
            error: `Falha ao gravar na tabela 'agents' do Neon (${resolved.envVarName} -> ${resolved.host}/${resolved.databaseName}): ${msg}`,
            dbConfigured: true,
            savedInNeon: false,
          },
          { status: 500 }
        );
      }
    }

    // 2. Também grava em arquivo local quando aplicável (desenvolvimento local)
    try {
      const dir = ensureAgentsDir();
      const filePath = path.join(/*turbopackIgnore: true*/ dir, fileName);
      fs.writeFileSync(/*turbopackIgnore: true*/ filePath, String(content), 'utf-8');
    } catch {
      // ignore em disco somente leitura
    }

    const agentResponse = buildAgentResponse({
      id: dbRowId,
      name: cleanName,
      fileName,
      rawTitle: finalTitle,
      content: String(content),
      category,
      sourceUrl,
      license: license || curated?.license || null,
      author,
      authorUrl,
      summaryPt,
      whenToUsePt,
      database: savedInNeon ? 'Neon PostgreSQL' : 'Cache Local',
    });

    return NextResponse.json(
      {
        success: true,
        savedInNeon,
        savedIn: savedInNeon ? 'Neon PostgreSQL' : 'Cache Local',
        warning: !savedInNeon
          ? 'DATABASE_URL não configurada no servidor. O agente foi salvo apenas localmente no navegador e a tabela no Neon permanecerá vazia até conectar a variável na Vercel e fazer Redeploy.'
          : undefined,
        agent: agentResponse,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: `Erro ao processar agente: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const deleteAll = searchParams.get('all') === 'true';
    const name = searchParams.get('name');

    const resolved = resolveDatabaseEnv();

    if (deleteAll) {
      if (resolved) {
        await initDb();
        const sql = neon(resolved.connectionString);
        await sql`DELETE FROM agents;`;
      }

      try {
        const dir = ensureAgentsDir();
        if (fs.existsSync(dir)) {
          const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
          for (const f of files) {
            fs.unlinkSync(path.join(/*turbopackIgnore: true*/ dir, f));
          }
        }
      } catch {
        // ignore
      }

      return NextResponse.json({
        success: true,
        message: 'Todos os agentes foram excluídos com sucesso',
      });
    }

    if (!name) {
      return NextResponse.json({ error: 'Nome é obrigatório' }, { status: 400 });
    }

    if (resolved) {
      await initDb();
      const sql = neon(resolved.connectionString);
      await sql`DELETE FROM agents WHERE name = ${name};`;
    }

    const fileName = `${name}.md`;
    try {
      const dir = ensureAgentsDir();
      const filePath = path.join(/*turbopackIgnore: true*/ dir, fileName);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // ignore
    }

    return NextResponse.json({ success: true, message: `Agente ${fileName} removido` });
  } catch (err) {
    return NextResponse.json(
      {
        error: `Erro ao remover agente: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const resolved = resolveDatabaseEnv();

    const rawCategory = body.category;
    const rawTitle = typeof body.title === 'string' ? body.title.trim() : undefined;
    const rawFavorite = typeof body.isFavorite === 'boolean' ? body.isFavorite : undefined;

    // Atualização de favorito individual: { name: string, isFavorite: boolean }
    if (rawFavorite !== undefined && !Array.isArray(body.names) && !rawCategory && rawTitle === undefined) {
      const { name } = body;
      if (!name) {
        return NextResponse.json(
          { error: 'Nome do agente é obrigatório.' },
          { status: 400 }
        );
      }

      const exactName = String(name).trim();
      const cleanName = exactName
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/^-|-$/g, '');

      let updatedAgent: any = null;
      let updatedInDb = false;

      if (resolved) {
        try {
          const { row } = await updateAgentFavoriteInDb(exactName, rawFavorite);
          updatedInDb = true;
          updatedAgent = buildAgentResponse({
            id: row.id,
            name: row.name,
            fileName: row.file_name,
            rawTitle: row.title,
            content: row.content,
            category: row.category,
            sourceUrl: row.source_url,
            license: row.license,
            author: row.author,
            authorUrl: row.author_url,
            summaryPt: row.summary_pt,
            whenToUsePt: row.when_to_use_pt,
            isFavorite: Boolean(row.is_favorite),
            database: 'Neon PostgreSQL',
          });
        } catch (dbErr) {
          console.error('[PATCH /api/agents] Erro ao atualizar favorito no Neon DB:', dbErr);
          const msg = dbErr instanceof Error ? dbErr.message : String(dbErr);
          const isNotFound = /não encontrado/i.test(msg);
          return NextResponse.json(
            {
              error: msg || 'Falha ao atualizar favorito no banco de dados Neon.',
              updatedInDb: false,
            },
            { status: isNotFound ? 404 : 500 }
          );
        }
      }

      return NextResponse.json({
        success: true,
        name: updatedAgent?.name || cleanName,
        isFavorite: rawFavorite,
        updatedInDb,
        agent: updatedAgent,
      });
    }

    // Atualização de título individual: { name: string, title: string }
    if (rawTitle !== undefined && !Array.isArray(body.names) && !rawCategory) {
      const { name } = body;
      if (!name) {
        return NextResponse.json(
          { error: 'Nome do agente é obrigatório.' },
          { status: 400 }
        );
      }
      if (!rawTitle) {
        return NextResponse.json(
          { error: 'O novo título não pode ficar vazio.' },
          { status: 400 }
        );
      }

      const exactName = String(name).trim();
      const cleanName = exactName
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/^-|-$/g, '');
      const safeTitle = rawTitle.slice(0, 250);

      let updatedAgent: any = null;
      let updatedInDb = false;

      if (resolved) {
        try {
          const { row } = await updateAgentTitleInDb(exactName, safeTitle);
          updatedInDb = true;
          updatedAgent = buildAgentResponse({
            id: row.id,
            name: row.name,
            fileName: row.file_name,
            rawTitle: row.title,
            content: row.content,
            category: row.category,
            sourceUrl: row.source_url,
            license: row.license,
            author: row.author,
            authorUrl: row.author_url,
            summaryPt: row.summary_pt,
            whenToUsePt: row.when_to_use_pt,
            isFavorite: Boolean(row.is_favorite),
            database: 'Neon PostgreSQL',
          });
        } catch (dbErr) {
          console.error('[PATCH /api/agents] Erro ao atualizar título no Neon DB:', dbErr);
          const msg = dbErr instanceof Error ? dbErr.message : String(dbErr);
          const isNotFound = /não encontrado/i.test(msg);
          return NextResponse.json(
            {
              error: msg || 'Falha ao atualizar título no banco de dados Neon.',
              updatedInDb: false,
            },
            { status: isNotFound ? 404 : 500 }
          );
        }
      }

      return NextResponse.json({
        success: true,
        name: updatedAgent?.name || cleanName,
        title: safeTitle,
        updatedInDb,
        agent: updatedAgent,
      });
    }

    if (!rawCategory) {
      return NextResponse.json(
        { error: 'A nova categoria é obrigatória.' },
        { status: 400 }
      );
    }

    const validCategory = detectAgentCategory('dummy', '', String(rawCategory));

    // Suporte a migração em lote: { names: string[], category: string }
    if (Array.isArray(body.names)) {
      const names: string[] = body.names.filter(Boolean);
      if (names.length === 0) {
        return NextResponse.json(
          { error: 'Nenhum nome de agente fornecido.' },
          { status: 400 }
        );
      }

      let updatedInDb = false;
      if (resolved) {
        try {
          await initDb();
          const sql = neon(resolved.connectionString);
          for (const n of names) {
            await sql`
              UPDATE agents
              SET category = ${validCategory}, updated_at = CURRENT_TIMESTAMP
              WHERE name = ${n};
            `;
          }
          updatedInDb = true;
        } catch (dbErr) {
          console.error('[PATCH /api/agents] Erro ao atualizar no Neon:', dbErr);
        }
      }

      // Atualiza arquivos locais (.md) se existirem
      const dir = ensureAgentsDir();
      for (const n of names) {
        updateLocalAgentFileCategory(n, validCategory);
        try {
          const filePath = path.join(/*turbopackIgnore: true*/ dir, `${n}.md`);
          if (fs.existsSync(filePath)) {
            const content = fs.readFileSync(/*turbopackIgnore: true*/ filePath, 'utf-8');
            fs.writeFileSync(
              /*turbopackIgnore: true*/ filePath,
              updateMarkdownFrontmatterCategory(content, validCategory),
              'utf-8'
            );
          }
        } catch {
          // ignore
        }
      }

      return NextResponse.json({
        success: true,
        updatedCount: names.length,
        category: validCategory,
        updatedInDb,
      });
    }

    // Suporte a agente individual: { name: string, category: string }
    const { name } = body;
    if (!name) {
      return NextResponse.json(
        { error: 'Nome do agente é obrigatório.' },
        { status: 400 }
      );
    }

    const cleanName = String(name)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/^-|-$/g, '');

    let updatedAgent: any = null;
    let updatedInDb = false;

    if (resolved) {
      try {
        const { row } = await updateAgentCategoryInDb(cleanName, validCategory);
        updatedInDb = true;
        updatedAgent = buildAgentResponse({
          id: row.id,
          name: row.name,
          fileName: row.file_name,
          rawTitle: row.title,
          content: row.content,
          category: row.category || validCategory,
          sourceUrl: row.source_url,
          license: row.license,
          author: row.author,
          authorUrl: row.author_url,
          summaryPt: row.summary_pt,
          whenToUsePt: row.when_to_use_pt,
          isFavorite: Boolean(row.is_favorite),
          database: 'Neon PostgreSQL',
        });
      } catch (dbErr) {
        console.error('[PATCH /api/agents] Erro no Neon DB:', dbErr);
      }
    }

    // Atualiza arquivo local se presente
    updateLocalAgentFileCategory(cleanName, validCategory);
    const dir = ensureAgentsDir();
    const filePath = path.join(/*turbopackIgnore: true*/ dir, `${cleanName}.md`);
    if (fs.existsSync(filePath)) {
      try {
        const content = fs.readFileSync(/*turbopackIgnore: true*/ filePath, 'utf-8');
        const newContent = updateMarkdownFrontmatterCategory(content, validCategory);
        fs.writeFileSync(/*turbopackIgnore: true*/ filePath, newContent, 'utf-8');
        if (!updatedAgent) {
          updatedAgent = buildAgentResponse({
            name: cleanName,
            fileName: `${cleanName}.md`,
            content: newContent,
            category: validCategory,
            database: 'Cache Local',
          });
        }
      } catch {
        // ignore
      }
    }

    return NextResponse.json({
      success: true,
      name: cleanName,
      category: validCategory,
      updatedInDb,
      agent: updatedAgent,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `Erro ao atualizar categoria: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 500 }
    );
  }
}

