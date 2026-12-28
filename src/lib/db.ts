import { neon } from '@neondatabase/serverless';

export interface DbAgent {
  id?: number;
  name: string;
  title: string;
  content: string;
  file_name: string;
  category?: string | null;
  source_url?: string | null;
  license?: string | null;
  author?: string | null;
  author_url?: string | null;
  summary_pt?: string | null;
  when_to_use_pt?: string | null;
  is_favorite?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ResolvedDbEnv {
  connectionString: string;
  envVarName: string;
  host: string;
  databaseName: string;
}

export interface DbStatusResult {
  connected: boolean;
  configured: boolean;
  envVarName?: string;
  host?: string;
  databaseName?: string;
  tableExists?: boolean;
  agentCount?: number;
  timestamp?: string;
  message: string;
  error?: string;
}

const PRIORITY_ENV_KEYS = [
  'DATABASE_URL',
  'POSTGRES_URL',
  'NEON_DATABASE_URL',
  'AGENTS_MPG_DATABASE_URL',
  'AGENTS_MPG_POSTGRES_URL',
  'AGENTS_MPG_DATABASE_URL_UNPOOLED',
  'AGENTS_MPG_POSTGRES_URL_NON_POOLING',
  'DATABASE_URL_UNPOOLED',
  'POSTGRES_URL_NON_POOLING',
  'POSTGRES_PRISMA_URL',
  'STORAGE_DATABASE_URL',
  'STORAGE_POSTGRES_URL',
];

/**
 * Sanitiza strings de conexão copiadas do console Neon (ex: remove prefixo `psql `,
 * aspas envolventes, quebras de linha ou espaços extras).
 */
export function sanitizeConnectionString(raw: string): string {
  let clean = raw.replace(/[\r\n]+/g, ' ').trim();

  if (/^psql\s+/i.test(clean)) {
    clean = clean.replace(/^psql\s+/i, '').trim();
  }

  // Remove aspas simples, duplas ou crases ao redor
  clean = clean.replace(/^['"`]+|['"`]+$/g, '').trim();

  // Caso ainda haja flags do psql (ex: -d 'postgresql://...'), extrai a URL postgres
  const urlMatch = clean.match(/(postgres(?:ql)?:\/\/[^\s'"`]+)/i);
  if (urlMatch) {
    clean = urlMatch[1];
  }

  return clean;
}

/**
 * Extrai host e nome do banco sem expor usuário ou senha.
 */
export function extractConnectionMeta(connectionString: string): {
  host: string;
  databaseName: string;
  validFormat: boolean;
} {
  try {
    const protocolMatch = connectionString.match(/^(postgres(?:ql)?):\/\//i);
    if (!protocolMatch) {
      return { host: 'formato-invalido', databaseName: 'desconhecido', validFormat: false };
    }
    const httpEquivalent = 'http://' + connectionString.slice(protocolMatch[0].length);
    const parsed = new URL(httpEquivalent);
    const host = parsed.hostname || 'desconhecido';
    const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, '')) || 'desconhecido';
    const validFormat = Boolean(parsed.username && host !== 'desconhecido' && databaseName !== 'desconhecido');
    return { host, databaseName, validFormat };
  } catch {
    return { host: 'formato-invalido', databaseName: 'desconhecido', validFormat: false };
  }
}

/**
 * Descobre automaticamente a variável de ambiente do Neon/Postgres (incluindo prefixos
 * criados pela integração Storage da Vercel, como AGENTS_MPG_DATABASE_URL).
 */
export function resolveDatabaseEnv(
  envObj: Record<string, string | undefined> = process.env
): ResolvedDbEnv | null {
  for (const key of PRIORITY_ENV_KEYS) {
    const raw = envObj[key];
    if (raw && raw.trim().length > 0) {
      const connectionString = sanitizeConnectionString(raw);
      const meta = extractConnectionMeta(connectionString);
      return {
        connectionString,
        envVarName: key,
        host: meta.host,
        databaseName: meta.databaseName,
      };
    }
  }

  // Busca dinâmica por qualquer variável customizada *_DATABASE_URL ou *_POSTGRES_URL
  for (const [key, raw] of Object.entries(envObj)) {
    if (!raw || raw.trim().length === 0) continue;
    if (/(DATABASE_URL|POSTGRES_URL|NEON_.*URL)$/i.test(key)) {
      const connectionString = sanitizeConnectionString(raw);
      const meta = extractConnectionMeta(connectionString);
      return {
        connectionString,
        envVarName: key,
        host: meta.host,
        databaseName: meta.databaseName,
      };
    }
  }

  return null;
}

let lastInitializedHostDb: string | null = null;

export function getDb() {
  const resolved = resolveDatabaseEnv();
  if (!resolved) {
    return null;
  }
  return neon(resolved.connectionString);
}

/**
 * Lê agentes oficiais incluídos no repositório (`agents/*.md`, como `start.md` e `designer-akiom.md`).
 */
export function loadBundledAgentsFromRepo(): Array<{
  name: string;
  title: string;
  content: string;
  fileName: string;
  category: string;
  license: string;
  author: string;
  authorUrl: string;
  sourceUrl: string;
}> {
  try {
    if (typeof process === 'undefined' || typeof (process as any).getBuiltinModule !== 'function') {
      return [];
    }
    const fs = (process as any).getBuiltinModule('node:fs') as typeof import('node:fs');
    const path = (process as any).getBuiltinModule('node:path') as typeof import('node:path');
    if (!fs || !path) return [];

    const repoAgentsDir = path.join(process.cwd(), 'agents');
    if (!fs.existsSync(repoAgentsDir)) {
      return [];
    }

    const files = fs
      .readdirSync(repoAgentsDir)
      .filter((f: string) => f.endsWith('.md'));

    const bundled: Array<{
      name: string;
      title: string;
      content: string;
      fileName: string;
      category: string;
      license: string;
      author: string;
      authorUrl: string;
      sourceUrl: string;
    }> = [];

    for (const fileName of files) {
      try {
        const fullPath = path.join(repoAgentsDir, fileName);
        const content = fs.readFileSync(fullPath, 'utf-8');
        const name = fileName.replace(/\.md$/, '');
        const details = parseAgentDetails(content, name);
        const licenseMatch = content.match(/^license:\s*(.+)$/im);
        const license = licenseMatch ? licenseMatch[1].trim() : 'MIT';

        bundled.push({
          name,
          title: details.title,
          content,
          fileName,
          category: details.category,
          license,
          author: 'Mauthope (Oficial)',
          authorUrl: 'https://github.com/Mauthope',
          sourceUrl: `https://github.com/Mauthope/antigravity-hub/blob/main/agents/${fileName}`,
        });
      } catch {
        // ignore invalid file
      }
    }

    return bundled;
  } catch {
    return [];
  }
}

/**
 * Cria a tabela `agents` se não existir e garante o registro automático dos
 * agentes base do repositório (`start`, `designer-akiom`, etc.).
 * Propaga erros reais caso a conexão ou permissão falhe.
 */
export async function initDb(): Promise<ResolvedDbEnv | null> {
  const resolved = resolveDatabaseEnv();
  if (!resolved) return null;

  const cacheKey = `${resolved.host}/${resolved.databaseName}`;
  const sql = neon(resolved.connectionString);

  if (lastInitializedHostDb !== cacheKey) {
    await sql`
      CREATE TABLE IF NOT EXISTS agents (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        title VARCHAR(255) NOT NULL,
        content TEXT NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        category VARCHAR(100) DEFAULT 'general',
        source_url VARCHAR(500),
        license VARCHAR(100),
        author VARCHAR(255),
        author_url VARCHAR(500),
        summary_pt TEXT,
        when_to_use_pt TEXT,
        is_favorite BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await sql`ALTER TABLE agents ADD COLUMN IF NOT EXISTS category VARCHAR(100) DEFAULT 'general';`;
    await sql`ALTER TABLE agents ADD COLUMN IF NOT EXISTS author VARCHAR(255);`;
    await sql`ALTER TABLE agents ADD COLUMN IF NOT EXISTS author_url VARCHAR(500);`;
    await sql`ALTER TABLE agents ADD COLUMN IF NOT EXISTS summary_pt TEXT;`;
    await sql`ALTER TABLE agents ADD COLUMN IF NOT EXISTS when_to_use_pt TEXT;`;
    await sql`ALTER TABLE agents ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN DEFAULT FALSE;`;

    // Sincroniza agentes nativos do repositório (sem sobrescrever edições já feitas no banco)
    const bundled = loadBundledAgentsFromRepo();
    for (const agent of bundled) {
      await sql`
        INSERT INTO agents (name, title, content, file_name, category, source_url, license, author, author_url, updated_at)
        VALUES (
          ${agent.name},
          ${agent.title.slice(0, 250)},
          ${agent.content},
          ${agent.fileName},
          ${agent.category},
          ${agent.sourceUrl},
          ${agent.license},
          ${agent.author},
          ${agent.authorUrl},
          CURRENT_TIMESTAMP
        )
        ON CONFLICT (name) DO UPDATE SET
          author = COALESCE(agents.author, EXCLUDED.author),
          author_url = COALESCE(agents.author_url, EXCLUDED.author_url),
          source_url = COALESCE(agents.source_url, EXCLUDED.source_url);
      `;
    }

    lastInitializedHostDb = cacheKey;
  }

  return resolved;
}

export function detectAgentCategory(
  name: string,
  content: string,
  explicitCategory?: string
): string {
  if (explicitCategory && explicitCategory.trim().length > 0) {
    const clean = explicitCategory.trim().toLowerCase();
    const valid = [
      'design',
      'development',
      'architecture',
      'security',
      'data',
      'orchestration',
      'general',
    ];
    if (valid.includes(clean)) return clean;
  }

  // Check frontmatter category / categoria
  const fmCatMatch = content.match(/^(?:category|categoria):\s*([a-zA-Z0-9_-]+)/im);
  if (fmCatMatch) {
    const rawCat = fmCatMatch[1].trim().toLowerCase();
    const map: Record<string, string> = {
      design: 'design',
      ui: 'design',
      ux: 'design',
      frontend: 'design',
      development: 'development',
      dev: 'development',
      codigo: 'development',
      architecture: 'architecture',
      cloud: 'architecture',
      infra: 'architecture',
      security: 'security',
      seguranca: 'security',
      review: 'security',
      data: 'data',
      dados: 'data',
      ai: 'data',
      ml: 'data',
      orchestration: 'orchestration',
      orquestracao: 'orchestration',
      mcp: 'orchestration',
      general: 'general',
      geral: 'general',
    };
    if (map[rawCat]) return map[rawCat];
  }

  const textToScan = `${name} ${content.slice(0, 1500)}`.toLowerCase();

  // 1. Design & UI/UX
  if (
    /(designer|akiom|ui\/ux|design-system|design system|tailwind|css|prototip|interface|responsiv|estil|paleta|figma|glassmorphism)/i.test(
      textToScan
    )
  ) {
    return 'design';
  }

  // 2. Security & Review
  if (
    /(security|seguranc|review|reviewer|owasp|auditor|pentest|compliance|vulnerabilidade|juridic|licenca|cve)/i.test(
      textToScan
    )
  ) {
    return 'security';
  }

  // 3. Architecture & Cloud
  if (
    /(architect|arquitet|cloud|neon|postgres|database|banco de dados|infra|devops|docker|kubernetes|aws|vercel|storage|microsservi)/i.test(
      textToScan
    )
  ) {
    return 'architecture';
  }

  // 4. Data & AI/ML
  if (
    /(timesfm|forecast|machine learning|deep learning|data science|dados|pandas|numpy|analytics|dataset|inteligencia artificial|redes neurais)/i.test(
      textToScan
    )
  ) {
    return 'data';
  }

  // 5. Orchestration & MCP
  if (
    /(orchestrat|orquestra|mcp|subagent|teamwork|sentinel|workflow|pipeline|maestro|coordenador)/i.test(
      textToScan
    )
  ) {
    return 'orchestration';
  }

  // 6. Development
  if (
    /(dev|developer|desenvolvedor|fullstack|backend|frontend|api|typescript|nextjs|react|javascript|python|codigo|software|engenhari)/i.test(
      textToScan
    )
  ) {
    return 'development';
  }

  return 'general';
}

function parseSimpleFrontmatter(rawYaml: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = rawYaml.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    const val = m[2].trim();
    if (val === '>' || val === '>-' || val === '|' || val === '|-') {
      const blockLines: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const sub = lines[j];
        if (/^[a-zA-Z0-9_-]+:\s*/.test(sub) && !/^\s+/.test(sub)) break;
        blockLines.push(sub.trim());
        i = j;
      }
      result[key] = blockLines.filter(Boolean).join(' ').trim();
    } else {
      result[key] = val.replace(/^["']|["']$/g, '').trim();
    }
  }
  return result;
}

function isStubLineOrText(text: string): boolean {
  const clean = text.trim();
  if (clean.length < 18) return true;
  return (
    /instructions?\s+for\s+this\s+repo(?:sitory)?\s+live\s+in\s+(?:claude|agents|readme)\.md/i.test(clean) ||
    /this\s+(?:file|one)\s+is\s+a\s+pointer/i.test(clean) ||
    /apply\s+to\s+every\s+agent\s+working\s+here/i.test(clean)
  );
}

function extractCleanBodyProse(bodyContent: string): string {
  const stripped = bodyContent
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '\n');
  const lines = stripped.split(/\r?\n/);
  const parts: string[] = [];
  let len = 0;

  for (const raw of lines) {
    let line = raw.trim();
    if (!line) {
      if (parts.length > 0 && len >= 60) break;
      continue;
    }
    if (line.startsWith('>')) line = line.replace(/^>+\s*/, '').trim();
    if (
      /^#{1,6}\s/.test(line) ||
      /^<\/?[a-z][^>]*>/i.test(line) ||
      /^!?\[!\[/.test(line) ||
      /^!\[.*\]\(.*\)$/.test(line) ||
      /^[-*_]{3,}$/.test(line) ||
      /^\|.*\|$/.test(line) ||
      /^(?:npm|npx|yarn|pnpm|pip|uvx|curl|git|cd|docker)\s+/i.test(line) ||
      /^https?:\/\/\S+$/i.test(line)
    ) {
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      if (parts.length === 0) continue;
      line = line.replace(/^[-*+]\s+/, '').replace(/\.$/, '') + '.';
    }
    const clean = line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`>#~]+/g, '').trim();
    if (isStubLineOrText(clean)) continue;
    parts.push(clean);
    len += clean.length;
    if (len >= 240) break;
  }

  return parts.join(' ').trim();
}

export function parseAgentDetails(
  content: string,
  name: string,
  explicitCategory?: string
) {
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const fm = fmMatch ? parseSimpleFrontmatter(fmMatch[1]) : {};
  const bodyContent = fmMatch ? fmMatch[2] : content;

  const titleMatch = bodyContent.match(/^#+\s*(.+)$/m);
  const rawTitle =
    fm.title ||
    fm.display_name ||
    (titleMatch ? titleMatch[1].replace(/\(`.*`\)/, '').replace(/`/g, '').trim() : name);

  const whatMatch = bodyContent.match(
    /##\s*(?:O Que Este Agente Faz|Para Que Serve|What (?:It|This Agent|This Skill) Does|Overview|Summary|About)\s*([\s\S]*?)(?=\n##|$)/i
  );

  let rawWhatItDoes = '';
  if (fm.description && !isStubLineOrText(fm.description)) {
    rawWhatItDoes = fm.description;
  } else if (whatMatch && !isStubLineOrText(whatMatch[1])) {
    rawWhatItDoes = extractCleanBodyProse(whatMatch[1]) || whatMatch[1].trim();
  } else {
    rawWhatItDoes = extractCleanBodyProse(bodyContent);
  }

  const whenMatch = bodyContent.match(
    /##\s*(?:Quando Usar|When to Use|When to Use This Skill|Usage|Best For|Use Cases)\s*([\s\S]*?)(?=\n##|$)/i
  );
  const rawWhenToUse = whenMatch ? (extractCleanBodyProse(whenMatch[1]) || whenMatch[1].trim()) : '';

  const rawRepo = fm.repository || fm.homepage || fm.url || '';
  const ghMatch =
    rawRepo.match(/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)/i) ||
    bodyContent.match(/https?:\/\/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)/i);

  const ghOwner = ghMatch && !/your-username|usuario|owner/i.test(ghMatch[1]) ? ghMatch[1] : null;
  const ghRepo = ghOwner && ghMatch ? ghMatch[2].replace(/\.git$/, '').replace(/[?#].*$/, '') : null;

  const author = fm.author || fm.creator || fm.created_by || (ghOwner ? `@${ghOwner}` : null);
  const authorUrl = ghOwner ? `https://github.com/${ghOwner}` : null;
  const discoveredSourceUrl =
    rawRepo || (ghOwner && ghRepo ? `https://github.com/${ghOwner}/${ghRepo}` : null);

  const category = detectAgentCategory(name, content, explicitCategory);
  const title = rawTitle || name;
  const whatItDoes = rawWhatItDoes || 'Agente especializado pronto para execução de tarefas no chat.';
  const whenToUse = rawWhenToUse || 'Invoque no chat quando precisar de auxílio especializado nesta área.';

  let tags: string[] = [];
  switch (category) {
    case 'design':
      tags = ['Design System', 'UI/UX', 'Akiom', 'Tailwind CSS'];
      break;
    case 'development':
      tags = ['Fullstack', 'TypeScript', 'Clean Code', 'Engenharia'];
      break;
    case 'architecture':
      tags = ['Arquitetura', 'Neon PostgreSQL', 'Cloud', 'Microsserviços'];
      break;
    case 'security':
      tags = ['Segurança', 'Code Review', 'OWASP', 'Conformidade'];
      break;
    case 'data':
      tags = ['Machine Learning', 'TimesFM', 'Análise Preditiva', 'Dados'];
      break;
    case 'orchestration':
      tags = ['MCP Server', 'Orquestrador', 'Multi-Agente', 'Automação'];
      break;
    default:
      tags = ['Agente Markdown', 'Produtividade', 'Especialista'];
      break;
  }

  return {
    title,
    whatItDoes,
    whenToUse,
    tags,
    category,
    author,
    authorUrl,
    discoveredSourceUrl,
    originalTitle: title,
    originalWhatItDoes: rawWhatItDoes,
    originalWhenToUse: rawWhenToUse,
    needsTranslation: false,
  };
}

export async function upsertAgentInDb(params: {
  name: string;
  title: string;
  content: string;
  fileName: string;
  category?: string | null;
  sourceUrl?: string | null;
  license?: string | null;
  author?: string | null;
  authorUrl?: string | null;
  summaryPt?: string | null;
  whenToUsePt?: string | null;
}): Promise<{ row: DbAgent; dbMeta: ResolvedDbEnv }> {
  const resolved = await initDb();
  if (!resolved) {
    throw new Error('Nenhuma variável de conexão com o Neon encontrada no ambiente.');
  }

  const category = params.category || detectAgentCategory(params.name, params.content);
  const safeName = params.name.slice(0, 250);
  const safeTitle = (params.title || params.name).slice(0, 250);
  const safeFileName = params.fileName.slice(0, 250);
  const safeSourceUrl = params.sourceUrl ? params.sourceUrl.slice(0, 495) : null;
  const safeLicense = params.license ? params.license.slice(0, 95) : null;
  const safeAuthor = params.author ? params.author.slice(0, 250) : null;
  const safeAuthorUrl = params.authorUrl ? params.authorUrl.slice(0, 495) : null;
  const safeSummaryPt = params.summaryPt ? params.summaryPt.trim() : null;
  const safeWhenPt = params.whenToUsePt ? params.whenToUsePt.trim() : null;

  const sql = neon(resolved.connectionString);
  const rows = await sql`
    INSERT INTO agents (
      name, title, content, file_name, category, source_url, license,
      author, author_url, summary_pt, when_to_use_pt, updated_at
    )
    VALUES (
      ${safeName},
      ${safeTitle},
      ${params.content},
      ${safeFileName},
      ${category},
      ${safeSourceUrl},
      ${safeLicense},
      ${safeAuthor},
      ${safeAuthorUrl},
      ${safeSummaryPt},
      ${safeWhenPt},
      CURRENT_TIMESTAMP
    )
    ON CONFLICT (name) DO UPDATE SET
      title = EXCLUDED.title,
      content = EXCLUDED.content,
      file_name = EXCLUDED.file_name,
      category = COALESCE(EXCLUDED.category, agents.category, 'general'),
      source_url = COALESCE(EXCLUDED.source_url, agents.source_url),
      license = COALESCE(EXCLUDED.license, agents.license),
      author = COALESCE(EXCLUDED.author, agents.author),
      author_url = COALESCE(EXCLUDED.author_url, agents.author_url),
      summary_pt = COALESCE(EXCLUDED.summary_pt, agents.summary_pt),
      when_to_use_pt = COALESCE(EXCLUDED.when_to_use_pt, agents.when_to_use_pt),
      updated_at = CURRENT_TIMESTAMP
    RETURNING id, name, title, content, file_name, category, source_url, license, author, author_url, summary_pt, when_to_use_pt, COALESCE(is_favorite, FALSE) AS is_favorite, created_at, updated_at;
  `;

  if (!rows || rows.length === 0) {
    throw new Error('INSERT executou no Neon, mas nenhuma linha foi confirmada pelo RETURNING.');
  }

  return {
    row: rows[0] as DbAgent,
    dbMeta: resolved,
  };
}

export async function updateAgentEnrichmentInDb(params: {
  name: string;
  title?: string | null;
  author?: string | null;
  authorUrl?: string | null;
  sourceUrl?: string | null;
  license?: string | null;
  summaryPt?: string | null;
  whenToUsePt?: string | null;
  content?: string | null;
}): Promise<{ row: DbAgent; dbMeta: ResolvedDbEnv } | null> {
  const resolved = await initDb();
  if (!resolved) return null;

  const sql = neon(resolved.connectionString);
  const safeTitle = params.title ? params.title.slice(0, 250) : null;
  const safeAuthor = params.author ? params.author.slice(0, 250) : null;
  const safeAuthorUrl = params.authorUrl ? params.authorUrl.slice(0, 495) : null;
  const safeSourceUrl = params.sourceUrl ? params.sourceUrl.slice(0, 495) : null;
  const safeLicense = params.license ? params.license.slice(0, 95) : null;

  const rows = await sql`
    UPDATE agents
    SET
      title = COALESCE(${safeTitle}, title),
      author = COALESCE(${safeAuthor}, author),
      author_url = COALESCE(${safeAuthorUrl}, author_url),
      source_url = COALESCE(${safeSourceUrl}, source_url),
      license = COALESCE(${safeLicense}, license),
      summary_pt = COALESCE(${params.summaryPt || null}, summary_pt),
      when_to_use_pt = COALESCE(${params.whenToUsePt || null}, when_to_use_pt),
      content = COALESCE(${params.content || null}, content),
      updated_at = CURRENT_TIMESTAMP
    WHERE name = ${params.name}
    RETURNING id, name, title, content, file_name, category, source_url, license, author, author_url, summary_pt, when_to_use_pt, COALESCE(is_favorite, FALSE) AS is_favorite, created_at, updated_at;
  `;

  if (!rows || rows.length === 0) return null;
  return { row: rows[0] as DbAgent, dbMeta: resolved };
}

/**
 * Atualiza o frontmatter YAML de um arquivo markdown substituindo ou adicionando `category: <newCategory>`.
 */
export function updateMarkdownFrontmatterCategory(content: string, newCategory: string): string {
  if (/^---\r?\n/m.test(content)) {
    if (/^category:\s*.*$/mi.test(content)) {
      return content.replace(/^category:\s*.*$/mi, `category: ${newCategory}`);
    } else {
      return content.replace(/^---\r?\n/, `---\ncategory: ${newCategory}\n`);
    }
  } else {
    return `---\ncategory: ${newCategory}\n---\n\n${content}`;
  }
}

/**
 * Atualiza a categoria de um agente no banco de dados Neon PostgreSQL.
 */
export async function updateAgentCategoryInDb(
  name: string,
  category: string
): Promise<{ row: DbAgent; dbMeta: ResolvedDbEnv }> {
  const resolved = await initDb();
  if (!resolved) {
    throw new Error('Nenhuma variável de conexão com o Neon encontrada no ambiente.');
  }

  const cleanName = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/^-|-$/g, '');
  const validCategory = detectAgentCategory(cleanName, '', category);

  const sql = neon(resolved.connectionString);
  const rows = await sql`
    UPDATE agents
    SET category = ${validCategory}, updated_at = CURRENT_TIMESTAMP
    WHERE name = ${cleanName}
    RETURNING id, name, title, content, file_name, category, source_url, license, author, author_url, summary_pt, when_to_use_pt, COALESCE(is_favorite, FALSE) AS is_favorite, created_at, updated_at;
  `;

  if (!rows || rows.length === 0) {
    throw new Error(`Agente '${cleanName}' não encontrado no banco de dados Neon.`);
  }

  return {
    row: rows[0] as DbAgent,
    dbMeta: resolved,
  };
}

/**
 * Atualiza o título de um agente no banco de dados Neon PostgreSQL.
 */
export async function updateAgentTitleInDb(
  name: string,
  title: string
): Promise<{ row: DbAgent; dbMeta: ResolvedDbEnv }> {
  const resolved = await initDb();
  if (!resolved) {
    throw new Error('Nenhuma variável de conexão com o Neon encontrada no ambiente.');
  }

  const rawName = name.trim();
  const cleanName = rawName
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/^-|-$/g, '');
  const cleanTitle = title.trim().slice(0, 250);

  const sql = neon(resolved.connectionString);
  const rows = await sql`
    UPDATE agents
    SET title = ${cleanTitle}, updated_at = CURRENT_TIMESTAMP
    WHERE name = ${rawName} OR name = ${cleanName}
    RETURNING id, name, title, content, file_name, category, source_url, license, author, author_url, summary_pt, when_to_use_pt, COALESCE(is_favorite, FALSE) AS is_favorite, created_at, updated_at;
  `;

  if (!rows || rows.length === 0) {
    throw new Error(`Agente '${cleanName || rawName}' não encontrado no banco de dados Neon.`);
  }

  return {
    row: rows[0] as DbAgent,
    dbMeta: resolved,
  };
}

/**
 * Atualiza o status de favorito de um agente no banco de dados Neon PostgreSQL.
 */
export async function updateAgentFavoriteInDb(
  name: string,
  isFavorite: boolean
): Promise<{ row: DbAgent; dbMeta: ResolvedDbEnv }> {
  const resolved = await initDb();
  if (!resolved) {
    throw new Error('Nenhuma variável de conexão com o Neon encontrada no ambiente.');
  }

  const rawName = name.trim();
  const cleanName = rawName
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/^-|-$/g, '');

  const sql = neon(resolved.connectionString);
  const rows = await sql`
    UPDATE agents
    SET is_favorite = ${Boolean(isFavorite)}, updated_at = CURRENT_TIMESTAMP
    WHERE name = ${rawName} OR name = ${cleanName}
    RETURNING id, name, title, content, file_name, category, source_url, license, author, author_url, summary_pt, when_to_use_pt, COALESCE(is_favorite, FALSE) AS is_favorite, created_at, updated_at;
  `;

  if (!rows || rows.length === 0) {
    throw new Error(`Agente '${cleanName || rawName}' não encontrado no banco de dados Neon.`);
  }

  return {
    row: rows[0] as DbAgent,
    dbMeta: resolved,
  };
}

/**
 * Atualiza o arquivo markdown local em `agents/` caso exista no ambiente Node.
 */
export function updateLocalAgentFileCategory(name: string, newCategory: string): boolean {
  try {
    if (typeof process === 'undefined' || typeof (process as any).getBuiltinModule !== 'function') {
      return false;
    }
    const fs = (process as any).getBuiltinModule('node:fs') as typeof import('node:fs');
    const path = (process as any).getBuiltinModule('node:path') as typeof import('node:path');
    if (!fs || !path) return false;

    const dirsToCheck = [
      path.join(process.cwd(), 'agents'),
      path.join(process.cwd(), '.agents', 'agents'),
    ];

    let updated = false;
    for (const dir of dirsToCheck) {
      const filePath = path.join(dir, `${name}.md`);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        const newContent = updateMarkdownFrontmatterCategory(content, newCategory);
        fs.writeFileSync(filePath, newContent, 'utf-8');
        updated = true;
      }
    }
    return updated;
  } catch {
    return false;
  }
}

export async function checkDbStatus(forceInitTable = true): Promise<DbStatusResult> {
  const resolved = resolveDatabaseEnv();

  if (!resolved) {
    return {
      connected: false,
      configured: false,
      message:
        'Nenhuma variável de banco (DATABASE_URL, POSTGRES_URL ou AGENTS_MPG_DATABASE_URL) foi encontrada nas variáveis de ambiente.',
    };
  }

  const metaCheck = extractConnectionMeta(resolved.connectionString);
  if (!metaCheck.validFormat) {
    return {
      connected: false,
      configured: true,
      envVarName: resolved.envVarName,
      host: resolved.host,
      databaseName: resolved.databaseName,
      error: `O valor da variável ${resolved.envVarName} não é uma URL PostgreSQL válida (esperado: postgresql://usuario:senha@host/banco?sslmode=require).`,
      message: 'Formato inválido na Connection String configurada.',
    };
  }

  try {
    const sql = neon(resolved.connectionString);
    if (forceInitTable) {
      lastInitializedHostDb = null;
      await initDb();
    }

    const tableCheck = await sql`
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'agents'
      ) AS table_exists;
    `;
    const tableExists = Boolean(tableCheck[0]?.table_exists);

    let agentCount = 0;
    let timestamp = '';
    if (tableExists) {
      const countRes = await sql`SELECT NOW()::text as now, count(*)::int as count FROM agents;`;
      timestamp = String(countRes[0]?.now || '');
      agentCount = Number(countRes[0]?.count ?? 0);
    }

    return {
      connected: true,
      configured: true,
      envVarName: resolved.envVarName,
      host: resolved.host,
      databaseName: resolved.databaseName,
      tableExists,
      agentCount,
      timestamp,
      message: `Conectado ao Neon (${resolved.databaseName} em ${resolved.host}) via ${resolved.envVarName}.`,
    };
  } catch (err) {
    return {
      connected: false,
      configured: true,
      envVarName: resolved.envVarName,
      host: resolved.host,
      databaseName: resolved.databaseName,
      error: err instanceof Error ? err.message : String(err),
      message: `Falha ao conectar ou criar tabela no Neon via ${resolved.envVarName}.`,
    };
  }
}
