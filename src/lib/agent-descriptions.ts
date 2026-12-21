/**
 * Normalização de categorias e geração de descrições simples em pt-BR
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
  development: 'development',
  desenvolvimento: 'development',
  dev: 'development',
  codigo: 'development',
  código: 'development',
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
  segurança: 'security',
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
  orquestração: 'orchestration',
  'orquestração & mcp': 'orchestration',
  mcp: 'orchestration',
  workflow: 'orchestration',
  automation: 'orchestration',
  automação: 'orchestration',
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
 * Heurística leve para detectar se um texto está predominantemente em inglês.
 */
export function isLikelyEnglish(text: string): boolean {
  if (!text || text.trim().length < 12) return false;
  const lower = ` ${text.toLowerCase().replace(/[^a-zà-ú0-9]+/g, ' ')} `;
  const enMarkers = [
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
    ' that ',
    ' this ',
    ' your ',
    ' you ',
    ' when ',
    ' use ',
    ' turn ',
    ' turns ',
    ' build ',
    ' builds ',
    ' built ',
    ' create ',
    ' creates ',
    ' generate ',
    ' generates ',
    ' generation ',
    ' helps ',
    ' agent ',
    ' agents ',
    ' specialized ',
    ' expert ',
    ' senior ',
    ' write ',
    ' writes ',
    ' review ',
    ' reviews ',
    ' manage ',
    ' provides ',
    ' designed ',
    ' focused ',
    ' across ',
    ' into ',
    ' from ',
    ' workflows ',
    ' workflow ',
    ' codebase ',
    ' features ',
    ' issues ',
    ' image ',
    ' images ',
    ' object ',
    ' character ',
    ' characters ',
    ' reference ',
    ' quality ',
    ' animation ',
    ' ready ',
    ' model ',
    ' models ',
    ' code ',
    ' reconstruction ',
    ' accurate ',
    ' stylized ',
    ' specs ',
    ' staged ',
    ' tool ',
    ' tools ',
    ' guide ',
    ' guides ',
    ' debug ',
    ' analyze ',
    ' optimize ',
    ' deploy ',
    ' testing ',
    ' tests ',
  ];
  const ptMarkers = [
    ' você ',
    ' voce ',
    ' para ',
    ' com ',
    ' que ',
    ' este ',
    ' esta ',
    ' seu ',
    ' sua ',
    ' quando ',
    ' cria ',
    ' ajuda ',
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
    ' código ',
    ' codigo ',
    ' tela ',
    ' página ',
    ' pagina ',
    ' usuário ',
    ' usuario ',
    ' sistema ',
    ' dados ',
    ' arquivo ',
  ];

  let enScore = 0;
  let ptScore = 0;
  for (const m of enMarkers) {
    if (lower.includes(m)) enScore += 1;
  }
  for (const m of ptMarkers) {
    if (lower.includes(m)) ptScore += 1;
  }

  return enScore >= 2 && enScore >= ptScore;
}

const KNOWN_AGENT_PT_DESCRIPTIONS: Record<string, { whatItDoes: string; whenToUse: string }> = {
  'designer-akiom': {
    whatItDoes:
      'Cria e melhora telas com visual moderno (modo claro e escuro), fontes legíveis, botões e cards responsivos, usando apenas ícones limpos sem emojis.',
    whenToUse:
      'Use quando quiser criar uma nova interface, reorganizar um layout ou deixar uma página mais bonita e organizada.',
  },
  start: {
    whatItDoes:
      'Ajuda a começar um projeto do zero: define o escopo, pergunta qual agente de design usar, prepara a estrutura em Next.js com Tailwind e indica as variáveis para publicar na Vercel.',
    whenToUse:
      'Use sempre que for iniciar um novo site, sistema ou aplicativo do zero.',
  },
  img2threejs: {
    whatItDoes:
      'Transforma uma imagem de referência (de objeto ou personagem) em um modelo 3D animado em código Three.js, pronto para usar.',
    whenToUse:
      'Use quando quiser reconstruir um objeto ou personagem em 3D a partir de uma imagem.',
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
      'Use quando precisar montar uma tela nova, ajustar o layout ou melhorar a aparência da interface.',
  },
  development: {
    whatItDoes:
      'Ajuda a escrever, corrigir e melhorar código de aplicações, APIs e funcionalidades de ponta a ponta.',
    whenToUse:
      'Use quando precisar criar uma funcionalidade, corrigir um bug ou refatorar código.',
  },
  architecture: {
    whatItDoes:
      'Ajuda a planejar a estrutura do sistema, bancos de dados, integrações em nuvem e deploy.',
    whenToUse:
      'Use quando precisar estruturar o projeto, modelar o banco de dados ou configurar a infraestrutura.',
  },
  security: {
    whatItDoes:
      'Revisa o código e as dependências em busca de falhas de segurança, problemas de licença e riscos antes de publicar.',
    whenToUse:
      'Use quando quiser auditar código, checar segurança ou revisar licenças de bibliotecas.',
  },
  data: {
    whatItDoes:
      'Ajuda a analisar dados, montar consultas, criar previsões e trabalhar com recursos de inteligência artificial.',
    whenToUse:
      'Use quando precisar analisar informações, gerar métricas ou integrar modelos de IA.',
  },
  orchestration: {
    whatItDoes:
      'Coordena tarefas entre vários agentes, fluxos de trabalho e integrações MCP para automatizar o projeto.',
    whenToUse:
      'Use quando quiser organizar um fluxo completo ou combinar mais de um agente no trabalho.',
  },
  general: {
    whatItDoes:
      'Assistente especializado pronto para apoiar em tarefas do dia a dia e ajudar a resolver dúvidas do projeto.',
    whenToUse:
      'Use no chat sempre que precisar de ajuda rápida nesta especialidade.',
  },
};

/**
 * Traduz termos e frases comuns do inglês para uma descrição simples em pt-BR.
 */
function quickTranslateToPtBr(text: string): string {
  let out = text.trim();
  const replacements: Array<[RegExp, string]> = [
    [/\bYou are an?\b/gi, 'Atua como'],
    [/\bAn? (?:expert|senior|specialized|autonomous|AI) agent that\b/gi, 'Agente especializado que'],
    [/\bSpecialized agent (?:for|to|that)\b/gi, 'Agente especializado em'],
    [/\bExpert in\b/gi, 'Especialista em'],
    [/\bHelps (?:you |users |developers )?(?:to )?/gi, 'Ajuda a '],
    [/\bBuilds and maintains\b/gi, 'Cria e mantém'],
    [/\bBuilds\b/gi, 'Cria'],
    [/\bCreates\b/gi, 'Cria'],
    [/\bDesigns\b/gi, 'Projeta'],
    [/\bReviews\b/gi, 'Revisa'],
    [/\bAnalyzes\b/gi, 'Analisa'],
    [/\bManages\b/gi, 'Gerencia'],
    [/\bProvides\b/gi, 'Oferece'],
    [/\bAutomates\b/gi, 'Automatiza'],
    [/\bDebugs\b/gi, 'Investiga e corrige erros em'],
    [/\bUse (?:this agent )?when\b/gi, 'Use quando'],
    [/\bInvoke when\b/gi, 'Chame quando'],
    [/\bBest for\b/gi, 'Ideal para'],
    [/\bcode review\b/gi, 'revisão de código'],
    [/\bcodebase\b/gi, 'base de código'],
    [/\bperformance\b/gi, 'desempenho'],
    [/\btesting\b/gi, 'testes'],
    [/\btests\b/gi, 'testes'],
    [/\bsecurity\b/gi, 'segurança'],
    [/\bdatabase\b/gi, 'banco de dados'],
    [/\bdocumentation\b/gi, 'documentação'],
    [/\bworkflow(?:s)?\b/gi, 'fluxos de trabalho'],
    [/\bfeatures\b/gi, 'funcionalidades'],
    [/\bissues\b/gi, 'problemas'],
    [/\bwith\b/gi, 'com'],
    [/\band\b/gi, 'e'],
    [/\bfor\b/gi, 'para'],
  ];

  for (const [pattern, replacement] of replacements) {
    out = out.replace(pattern, replacement);
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function getSimplePtBrDescription(params: {
  name: string;
  category?: string | null;
  whatItDoes?: string | null;
  whenToUse?: string | null;
}): {
  whatItDoes: string;
  whenToUse: string;
  translatedFromEnglish: boolean;
} {
  const cleanName = params.name.trim().toLowerCase();
  const normalizedCat = normalizeCategory(params.category);

  const curated = KNOWN_AGENT_PT_DESCRIPTIONS[cleanName];
  if (curated) {
    return {
      whatItDoes: curated.whatItDoes,
      whenToUse: curated.whenToUse,
      translatedFromEnglish: false,
    };
  }

  const rawWhat = (params.whatItDoes || '').trim();
  const rawWhen = (params.whenToUse || '').trim();

  const whatIsEn = isLikelyEnglish(rawWhat);
  const whenIsEn = isLikelyEnglish(rawWhen);
  const fallback = SIMPLE_FALLBACK_BY_CATEGORY[normalizedCat];

  let whatItDoes = rawWhat || fallback.whatItDoes;
  let whenToUse = rawWhen || fallback.whenToUse;

  if (whatIsEn) {
    whatItDoes = fallback.whatItDoes;
  }

  if (whenIsEn) {
    whenToUse = fallback.whenToUse;
  }

  // Garante descrições curtas e fáceis de ler nos cards
  if (whatItDoes.length > 220) {
    whatItDoes = whatItDoes.slice(0, 217).trimEnd() + '...';
  }
  if (whenToUse.length > 180) {
    whenToUse = whenToUse.slice(0, 177).trimEnd() + '...';
  }

  return {
    whatItDoes,
    whenToUse,
    translatedFromEnglish: whatIsEn || whenIsEn,
  };
}
