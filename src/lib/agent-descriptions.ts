/**
 * Normalização de categorias, detecção de idioma e geração de resumos simples em pt-BR
 * para agentes cadastrados (inclusive agentes importados em inglês).
 */

export const VALID_CATEGORIES = [
  'design',
  'development',
  'architecture',
  'security',
  'data',
  'orchestration',
  'general',
] as const;

export type NormalizedCategory = (typeof VALID_CATEGORIES)[number];

const CATEGORY_ALIASES: Record<string, NormalizedCategory> = {
  design: 'design',
  'design & ui/ux': 'design',
  'design-ui-ux': 'design',
  ui: 'design',
  ux: 'design',
  'ui/ux': 'design',
  frontend: 'design',
  'front-end': 'design',
  css: 'design',
  tailwind: 'design',
  '3d': 'design',
  threejs: 'design',
  development: 'development',
  desenvolvimento: 'development',
  dev: 'development',
  codigo: 'development',
  'código': 'development',
  backend: 'development',
  'back-end': 'development',
  fullstack: 'development',
  'full-stack': 'development',
  engineering: 'development',
  engenharia: 'development',
  architecture: 'architecture',
  arquitetura: 'architecture',
  'arquitetura & cloud': 'architecture',
  cloud: 'architecture',
  infra: 'architecture',
  infraestrutura: 'architecture',
  devops: 'architecture',
  database: 'architecture',
  banco: 'architecture',
  security: 'security',
  seguranca: 'security',
  'segurança': 'security',
  'segurança & review': 'security',
  review: 'security',
  audit: 'security',
  auditoria: 'security',
  compliance: 'security',
  data: 'data',
  dados: 'data',
  'dados & ia': 'data',
  'dados & ia / ml': 'data',
  ai: 'data',
  ia: 'data',
  ml: 'data',
  analytics: 'data',
  orchestration: 'orchestration',
  orquestracao: 'orchestration',
  'orquestração': 'orchestration',
  'orquestração & mcp': 'orchestration',
  mcp: 'orchestration',
  workflow: 'orchestration',
  automation: 'orchestration',
  'automação': 'orchestration',
  general: 'general',
  geral: 'general',
  other: 'general',
  outros: 'general',
};

export function normalizeCategory(raw?: string | null): NormalizedCategory {
  if (!raw) return 'general';
  const clean = String(raw).trim().toLowerCase();
  if (CATEGORY_ALIASES[clean]) return CATEGORY_ALIASES[clean];
  if (clean.includes('design') || clean.includes('ui') || clean.includes('ux')) return 'design';
  if (clean.includes('dev') || clean.includes('desenvolv') || clean.includes('code')) return 'development';
  if (clean.includes('arch') || clean.includes('arquitet') || clean.includes('cloud')) return 'architecture';
  if (clean.includes('secur') || clean.includes('segur') || clean.includes('review')) return 'security';
  if (clean.includes('data') || clean.includes('dados') || clean.includes('ml') || clean.includes(' ia')) return 'data';
  if (clean.includes('orch') || clean.includes('orquestr') || clean.includes('mcp')) return 'orchestration';
  return 'general';
}

export const CATEGORY_LABELS_PT: Record<NormalizedCategory, string> = {
  design: 'Design & UI/UX',
  development: 'Desenvolvimento',
  architecture: 'Arquitetura & Cloud',
  security: 'Segurança & Review',
  data: 'Dados & IA',
  orchestration: 'Orquestração & MCP',
  general: 'Geral',
};

/**
 * Remove sintaxe Markdown e ruído para exibir texto limpo nos cards e enviar ao tradutor.
 */
export function cleanMarkdownText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`>#~]+/g, '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^["']|["']$/g, '')
    .trim();
}

/**
 * Encurta um texto respeitando o fim da frase sempre que possível.
 */
export function shortenText(text: string, maxLen = 190): string {
  const clean = cleanMarkdownText(text);
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastPeriod = Math.max(
    sliced.lastIndexOf('. '),
    sliced.lastIndexOf('! '),
    sliced.lastIndexOf('? ')
  );
  if (lastPeriod >= Math.floor(maxLen * 0.45)) {
    return sliced.slice(0, lastPeriod + 1).trim();
  }
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:—-]+$/, '').trim()}...`;
}

const EN_MARKERS = [
  ' the ',
  ' an ',
  ' and ',
  ' or ',
  ' of ',
  ' to ',
  ' in ',
  ' on ',
  ' for ',
  ' with ',
  ' without ',
  ' from ',
  ' into ',
  ' across ',
  ' that ',
  ' this ',
  ' these ',
  ' your ',
  ' you ',
  ' when ',
  ' where ',
  ' which ',
  ' while ',
  ' use ',
  ' uses ',
  ' using ',
  ' used ',
  ' turn ',
  ' turns ',
  ' build ',
  ' builds ',
  ' built ',
  ' building ',
  ' create ',
  ' creates ',
  ' creating ',
  ' generate ',
  ' generates ',
  ' generating ',
  ' generation ',
  ' help ',
  ' helps ',
  ' helping ',
  ' agent ',
  ' agents ',
  ' skill ',
  ' skills ',
  ' specialized ',
  ' expert ',
  ' senior ',
  ' assistant ',
  ' write ',
  ' writes ',
  ' writing ',
  ' review ',
  ' reviews ',
  ' reviewer ',
  ' manage ',
  ' manages ',
  ' provide ',
  ' provides ',
  ' designed ',
  ' focused ',
  ' workflow ',
  ' workflows ',
  ' codebase ',
  ' feature ',
  ' features ',
  ' issue ',
  ' issues ',
  ' image ',
  ' images ',
  ' object ',
  ' objects ',
  ' character ',
  ' characters ',
  ' reference ',
  ' quality ',
  ' animation ',
  ' ready ',
  ' model ',
  ' models ',
  ' code ',
  ' coding ',
  ' reconstruction ',
  ' rebuild ',
  ' rebuilds ',
  ' accurate ',
  ' stylized ',
  ' spec ',
  ' specs ',
  ' staged ',
  ' tool ',
  ' tools ',
  ' guide ',
  ' guides ',
  ' debug ',
  ' debugging ',
  ' analyze ',
  ' analyzes ',
  ' analysis ',
  ' optimize ',
  ' optimizes ',
  ' deploy ',
  ' deployment ',
  ' test ',
  ' tests ',
  ' testing ',
  ' automated ',
  ' automate ',
  ' automates ',
  ' security ',
  ' vulnerability ',
  ' performance ',
  ' scalable ',
  ' modern ',
  ' procedural ',
  ' frontend ',
  ' backend ',
  ' fullstack ',
  ' database ',
  ' queries ',
  ' migration ',
  ' refactor ',
  ' refactoring ',
  ' documentation ',
  ' component ',
  ' components ',
  ' layout ',
  ' responsive ',
  ' interface ',
  ' best ',
  ' practices ',
  ' patterns ',
  ' architecture ',
  ' framework ',
  ' plugin ',
  ' server ',
  ' client ',
  ' script ',
  ' scripts ',
  ' file ',
  ' files ',
  ' project ',
  ' projects ',
  ' task ',
  ' tasks ',
  ' step ',
  ' steps ',
  ' run ',
  ' runs ',
  ' running ',
  ' check ',
  ' checks ',
  ' checking ',
  ' fix ',
  ' fixes ',
  ' fixing ',
  ' plan ',
  ' plans ',
  ' planning ',
  ' explain ',
  ' explains ',
  ' summary ',
  ' prompt ',
  ' prompts ',
  ' engineer ',
  ' engineering ',
  ' developer ',
  ' developers ',
  ' development ',
  ' pipeline ',
  ' pipelines ',
  ' convert ',
  ' converts ',
  ' transform ',
  ' transforms ',
  ' extract ',
  ' extracts ',
  ' search ',
  ' searches ',
  ' monitor ',
  ' monitoring ',
];

const PT_MARKERS = [
  ' você ',
  ' voce ',
  ' para ',
  ' com ',
  ' sem ',
  ' que ',
  ' este ',
  ' esta ',
  ' esse ',
  ' essa ',
  ' seu ',
  ' sua ',
  ' seus ',
  ' suas ',
  ' quando ',
  ' onde ',
  ' como ',
  ' cria ',
  ' criar ',
  ' ajuda ',
  ' ajudar ',
  ' agente ',
  ' agentes ',
  ' não ',
  ' nao ',
  ' uma ',
  ' dos ',
  ' das ',
  ' pelo ',
  ' pela ',
  ' também ',
  ' tambem ',
  ' projeto ',
  ' projetos ',
  ' código ',
  ' codigo ',
  ' tela ',
  ' telas ',
  ' página ',
  ' pagina ',
  ' usuário ',
  ' usuario ',
  ' sistema ',
  ' dados ',
  ' arquivo ',
  ' arquivos ',
  ' transforma ',
  ' gera ',
  ' revisa ',
  ' analisa ',
  ' organiza ',
  ' melhora ',
  ' invoque ',
  ' chame ',
  ' use ',
  ' sempre ',
  ' precisar ',
  ' pronto ',
  ' pronta ',
  ' nesta ',
  ' neste ',
  ' área ',
  ' area ',
  ' auxílio ',
  ' auxilio ',
];

const PT_ACCENT_REGEX = /[ãõçéêáàâíóôú]/i;

/**
 * Heurística para detectar se um texto (descrição ou título) está em inglês.
 */
export function isLikelyEnglish(text?: string | null, mode: 'body' | 'title' = 'body'): boolean {
  if (!text) return false;
  const cleaned = cleanMarkdownText(text);
  if (cleaned.length < (mode === 'title' ? 5 : 10)) return false;

  // Se já tem acentuação típica de pt-BR e marcadores em português, assume pt-BR
  const lower = ` ${cleaned.toLowerCase().replace(/[^a-zà-ú0-9]+/g, ' ')} `;
  let enScore = 0;
  let ptScore = 0;

  for (const m of EN_MARKERS) {
    if (lower.includes(m)) enScore += 1;
  }
  for (const m of PT_MARKERS) {
    if (lower.includes(m)) ptScore += 1;
  }

  const hasPtAccents = PT_ACCENT_REGEX.test(cleaned);
  if (hasPtAccents && ptScore >= 1) {
    // Exige muito mais inglês para considerar um texto acentuado como inglês
    return enScore >= ptScore + 3;
  }

  if (mode === 'title') {
    return enScore >= 1 && ptScore === 0 && !hasPtAccents;
  }

  return enScore >= 2 && enScore >= ptScore;
}

const KNOWN_AGENT_PT: Record<string, { title: string; whatItDoes: string; whenToUse: string }> = {
  'designer-akiom': {
    title: 'Designer Akiom — Interfaces Modernas',
    whatItDoes:
      'Cria e melhora telas com visual moderno (modo claro e escuro), fontes legíveis, botões e cards responsivos, usando apenas ícones limpos sem emojis.',
    whenToUse:
      'Quando quiser criar uma nova interface, reorganizar um layout ou deixar uma página mais bonita e organizada.',
  },
  start: {
    title: 'Start — Começar Projeto do Zero',
    whatItDoes:
      'Define o escopo, pergunta qual agente de design usar, monta a estrutura em Next.js com Tailwind e lista as variáveis para publicar na Vercel.',
    whenToUse:
      'Sempre que for iniciar um novo site, sistema ou aplicativo do zero.',
  },
  img2threejs: {
    title: 'Imagem para Modelo 3D (Three.js)',
    whatItDoes:
      'Transforma uma imagem de referência (de objeto ou personagem) em um modelo 3D animado feito em código Three.js, pronto para usar.',
    whenToUse:
      'Quando quiser reconstruir um objeto ou personagem em 3D a partir de uma imagem.',
  },
};

const SIMPLE_FALLBACK_BY_CATEGORY: Record<
  NormalizedCategory,
  { whatItDoes: string; whenToUse: string }
> = {
  design: {
    whatItDoes:
      'Ajuda a criar, melhorar e organizar o visual de telas, cores, componentes e responsividade para celular e desktop.',
    whenToUse:
      'Quando precisar montar uma tela nova, ajustar o layout ou melhorar a aparência da interface.',
  },
  development: {
    whatItDoes:
      'Ajuda a escrever, corrigir e melhorar código de aplicações, APIs e funcionalidades de ponta a ponta.',
    whenToUse:
      'Quando precisar criar uma funcionalidade, corrigir um bug ou refatorar código.',
  },
  architecture: {
    whatItDoes:
      'Ajuda a planejar a estrutura do sistema, bancos de dados, integrações em nuvem e deploy.',
    whenToUse:
      'Quando precisar estruturar o projeto, modelar o banco de dados ou configurar a infraestrutura.',
  },
  security: {
    whatItDoes:
      'Revisa o código e as dependências em busca de falhas de segurança, problemas de licença e riscos antes de publicar.',
    whenToUse:
      'Quando quiser auditar código, checar segurança ou revisar licenças de bibliotecas.',
  },
  data: {
    whatItDoes:
      'Ajuda a analisar dados, montar consultas, criar previsões e trabalhar com recursos de inteligência artificial.',
    whenToUse:
      'Quando precisar analisar informações, gerar métricas ou integrar modelos de IA.',
  },
  orchestration: {
    whatItDoes:
      'Coordena tarefas entre vários agentes, fluxos de trabalho e integrações MCP para automatizar o projeto.',
    whenToUse:
      'Quando quiser organizar um fluxo completo ou combinar mais de um agente no trabalho.',
  },
  general: {
    whatItDoes:
      'Assistente especializado pronto para apoiar em tarefas do dia a dia e resolver dúvidas do projeto.',
    whenToUse:
      'No chat sempre que precisar de ajuda rápida nesta especialidade.',
  },
};

/**
 * Tenta extrair uma frase de "quando usar" caso esteja dentro do mesmo texto de "o que faz"
 * (muito comum em SKILL.md em inglês: "... Use for X, Y and Z.").
 */
export function splitWhatAndWhen(rawWhat?: string | null, rawWhen?: string | null): {
  whatItDoes: string;
  whenToUse: string;
} {
  const what = cleanMarkdownText(rawWhat);
  const when = cleanMarkdownText(rawWhen);
  const isGenericWhen =
    !when ||
    /^invoque no chat quando precisar de aux[ií]lio especializado/i.test(when);

  if (!isGenericWhen) {
    return { whatItDoes: what, whenToUse: when };
  }

  // Separa "Use for / Use when / Use this when / Ideal para / Quando usar:"
  const splitMatch = what.match(
    /^([\s\S]+?)\s+(?:Use (?:this (?:agent|skill) )?(?:for|when|to)\b|Best for\b|Ideal para\b|Quando usar\b|Use quando\b|Use para\b)\s*([\s\S]+)$/i
  );

  if (splitMatch && splitMatch[1].trim().length >= 20 && splitMatch[2].trim().length >= 10) {
    const first = splitMatch[1].trim().replace(/[.:;]+$/, '') + '.';
    const triggerPrefix = /use (?:for|to)|ideal para|use para/i.test(splitMatch[0].slice(splitMatch[1].length))
      ? 'Use para '
      : 'Use quando ';
    const second = `${triggerPrefix}${splitMatch[2].trim().replace(/^[:\s-]+/, '')}`;
    return { whatItDoes: first, whenToUse: second };
  }

  return { whatItDoes: what, whenToUse: isGenericWhen ? '' : when };
}

export function getSimplePtBrDescription(params: {
  name: string;
  title?: string | null;
  category?: string | null;
  whatItDoes?: string | null;
  whenToUse?: string | null;
  skipFallbackOnEnglish?: boolean;
}): {
  title: string;
  whatItDoes: string;
  whenToUse: string;
  needsTranslation: boolean;
} {
  const cleanName = params.name.trim().toLowerCase();
  const normalizedCat = normalizeCategory(params.category);
  const curated = KNOWN_AGENT_PT[cleanName];

  if (curated) {
    return {
      title: curated.title,
      whatItDoes: curated.whatItDoes,
      whenToUse: curated.whenToUse,
      needsTranslation: false,
    };
  }

  const fallback = SIMPLE_FALLBACK_BY_CATEGORY[normalizedCat];
  const rawTitle = cleanMarkdownText(params.title || params.name);
  const split = splitWhatAndWhen(params.whatItDoes, params.whenToUse);

  const titleIsEn = isLikelyEnglish(rawTitle, 'title');
  const whatIsEn = isLikelyEnglish(split.whatItDoes, 'body');
  const whenIsEn = isLikelyEnglish(split.whenToUse, 'body');

  const whatItDoes = !split.whatItDoes
    ? fallback.whatItDoes
    : whatIsEn && !params.skipFallbackOnEnglish
    ? fallback.whatItDoes
    : shortenText(split.whatItDoes, 190);

  const whenToUse = !split.whenToUse
    ? fallback.whenToUse
    : whenIsEn && !params.skipFallbackOnEnglish
    ? fallback.whenToUse
    : shortenText(split.whenToUse, 150);

  return {
    title: rawTitle || params.name,
    whatItDoes,
    whenToUse,
    needsTranslation: titleIsEn || whatIsEn || whenIsEn,
  };
}

export function localizeParsedAgent(
  name: string,
  details: {
    title: string;
    whatItDoes: string;
    whenToUse: string;
    tags: string[];
    category: string;
    originalTitle?: string;
    originalWhatItDoes?: string;
    originalWhenToUse?: string;
  }
) {
  const rawTitle = details.originalTitle || details.title || name;
  const rawWhat = details.originalWhatItDoes || details.whatItDoes || '';
  const rawWhen = details.originalWhenToUse || details.whenToUse || '';

  const localized = getSimplePtBrDescription({
    name,
    title: rawTitle,
    category: details.category,
    whatItDoes: rawWhat,
    whenToUse: rawWhen,
  });

  const rawClean = getSimplePtBrDescription({
    name,
    title: rawTitle,
    category: details.category,
    whatItDoes: rawWhat,
    whenToUse: rawWhen,
    skipFallbackOnEnglish: true,
  });

  return {
    ...details,
    title: localized.title,
    whatItDoes: localized.whatItDoes,
    whenToUse: localized.whenToUse,
    originalTitle: rawClean.title,
    originalWhatItDoes: rawClean.whatItDoes,
    originalWhenToUse: rawClean.whenToUse,
    needsTranslation: localized.needsTranslation,
  };
}
