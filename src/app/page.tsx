'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Layers,
  Bot,
  Sparkles,
  Database,
  ShieldCheck,
  Terminal,
  Copy,
  Check,
  Download,
  ExternalLink,
  FileText,
  UploadCloud,
  GitPullRequest,
  Trash2,
  Eye,
  Code2,
  Palette,
  Cloud,
  X,
  RefreshCw,
  CheckCircle2,
  Cpu,
  AlertTriangle,
  HardDrive,
  Search,
  Languages,
  Loader2,
  Lightbulb,
  UserCheck,
  Pencil,
  Menu,
  Globe,
  Star,
} from 'lucide-react';
import { GlassCapsuleButton } from '@/components/ui/glass-capsule-button';
import { MetricCard } from '@/components/ui/metric-card';
import { TactilePillTabs } from '@/components/ui/tactile-pill-tabs';
import { AGENT_CATEGORIES } from '@/types';
import { detectAgentCategory } from '@/lib/db';
import {
  normalizeCategory,
  getSimplePtBrDescription,
  getCuratedAgentPt,
  isLikelyEnglish,
  cleanMarkdownText,
} from '@/lib/agent-descriptions';

interface AgentMd {
  id?: number;
  name: string;
  fileName: string;
  title: string;
  category?: string;
  whatItDoes: string;
  whenToUse: string;
  author?: string | null;
  authorUrl?: string | null;
  summaryPt?: string | null;
  whenToUsePt?: string | null;
  needsEnrichment?: boolean;
  originalTitle?: string;
  originalWhatItDoes?: string;
  originalWhenToUse?: string;
  needsTranslation?: boolean;
  isTranslated?: boolean;
  tags?: string[];
  content: string;
  chatCommand: string;
  sourceUrl?: string | null;
  license?: string | null;
  isFavorite?: boolean;
  database?: string;
}

interface TranslationCacheEntry {
  sourceSig: string;
  title?: string;
  whatItDoes?: string;
  whenToUse?: string;
}

interface DbDetails {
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

const STORAGE_KEY = 'antigravity_hub_agents_v4';
const TRANSLATION_CACHE_KEY = 'antigravity_hub_pt_translations_v1';
const FAVORITES_STORAGE_KEY = 'antigravity_hub_favorites_v1';
const REMOTE_MCP_ENDPOINT = 'https://antigravity-hub-kohl.vercel.app/api/mcp';

export default function HomePage() {
  const [agents, setAgents] = useState<AgentMd[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'favorites' | 'all' | 'upload' | 'github'>('favorites');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [batchTargetCategory, setBatchTargetCategory] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [translationCache, setTranslationCache] = useState<Record<string, TranslationCacheEntry>>({});
  const [isTranslating, setIsTranslating] = useState(false);
  const [translatingCount, setTranslatingCount] = useState(0);
  const [isEnriching, setIsEnriching] = useState(false);
  const attemptedTranslationsRef = useRef<Set<string>>(new Set());
  const autoEnrichedRef = useRef<boolean>(false);

  // Upload/Manual State
  const [uploadName, setUploadName] = useState('');
  const [uploadContent, setUploadContent] = useState('');
  const [uploadCategory, setUploadCategory] = useState<string>('general');
  const [uploadAuthor, setUploadAuthor] = useState('');
  const [uploadSourceUrl, setUploadSourceUrl] = useState('');
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  // GitHub Import State
  const [githubUrl, setGithubUrl] = useState('');
  const [githubCategory, setGithubCategory] = useState<string>('auto');
  const [isImporting, setIsImporting] = useState(false);
  const [githubStatus, setGithubStatus] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  // Modals & Diagnostic States
  const [previewAgent, setPreviewAgent] = useState<AgentMd | null>(null);
  const [editingAgentName, setEditingAgentName] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const [showNeonModal, setShowNeonModal] = useState(false);
  const [showAntigravityGuide, setShowAntigravityGuide] = useState(false);
  const [showMcpModal, setShowMcpModal] = useState(false);
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);
  const [dbDetails, setDbDetails] = useState<DbDetails | null>(null);
  const [isCheckingDb, setIsCheckingDb] = useState(false);
  const [isSyncingDb, setIsSyncingDb] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4200);
  };

  // Close open modals with Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewAgent(null);
        setShowNeonModal(false);
        setShowMcpModal(false);
        setShowAntigravityGuide(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const readFromStorage = (): AgentMd[] => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const saveToStorage = (list: AgentMd[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      const favNames = list.filter((a) => a.isFavorite).map((a) => a.name);
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favNames));
    } catch {
      // ignore
    }
  };

  const readLocalFavoriteSet = (): Set<string> => {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
    } catch {
      return new Set();
    }
  };

  const checkNeonStatus = useCallback(async (forceInit = false) => {
    setIsCheckingDb(true);
    try {
      const res = await fetch('/api/db-status', {
        method: forceInit ? 'POST' : 'GET',
        cache: 'no-store',
      });
      const data: DbDetails = await res.json();
      setDbDetails(data);
      setDbConnected(!!data.connected);
      return data;
    } catch {
      return null;
    } finally {
      setIsCheckingDb(false);
    }
  }, []);

  const fetchAgents = useCallback(async () => {
    const cachedLocal = readFromStorage();

    try {
      const res = await fetch('/api/agents', { cache: 'no-store' });
      const data = await res.json();

      const connected = Boolean(data.databaseConnected);
      setDbConnected(connected);

      if (data.dbError || data.dbMeta) {
        setDbDetails((prev) => ({
          connected,
          configured: Boolean(data.databaseConfigured),
          envVarName: data.dbMeta?.envVarName ?? prev?.envVarName,
          host: data.dbMeta?.host ?? prev?.host,
          databaseName: data.dbMeta?.databaseName ?? prev?.databaseName,
          tableExists: prev?.tableExists,
          agentCount: connected ? (data.agents?.length ?? 0) : prev?.agentCount,
          message:
            prev?.message ||
            (connected
              ? `Conectado ao Neon (${data.dbMeta?.databaseName || 'neondb'}).`
              : data.dbError
              ? 'Falha ao consultar o Neon PostgreSQL.'
              : 'DATABASE_URL ainda não configurada neste ambiente.'),
          error: data.dbError ?? prev?.error,
        }));
      }

      let serverList: AgentMd[] = Array.isArray(data.agents) ? data.agents : [];

      if (connected) {
        const serverNames = new Set(serverList.map((a) => a.name));
        const unsyncedLocal = cachedLocal.filter(
          (localAg) =>
            localAg &&
            localAg.name &&
            localAg.content &&
            localAg.database !== 'Neon PostgreSQL' &&
            !serverNames.has(localAg.name)
        );

        if (unsyncedLocal.length > 0) {
          try {
            const syncRes = await fetch('/api/agents', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ agents: unsyncedLocal }),
            });
            if (syncRes.ok) {
              const syncData = await syncRes.json();
              if (Array.isArray(syncData.agents) && syncData.agents.length > 0) {
                serverList = [...syncData.agents, ...serverList];
                showToast(
                  `${syncData.agents.length} agente(s) locais sincronizados com a tabela 'agents' no Neon.`
                );
              }
            }
          } catch {
            // ignore auto-sync failure
          }
        }

        setAgents(serverList);
        saveToStorage(serverList);
      } else {
        const localFavs = readLocalFavoriteSet();
        const mergedMap = new Map<string, AgentMd>();
        for (const item of serverList) {
          mergedMap.set(item.name, {
            ...item,
            isFavorite: Boolean(item.isFavorite || localFavs.has(item.name)),
            database: 'Cache Local',
          });
        }
        for (const localItem of cachedLocal) {
          if (!mergedMap.has(localItem.name)) {
            mergedMap.set(localItem.name, {
              ...localItem,
              isFavorite: Boolean(localItem.isFavorite || localFavs.has(localItem.name)),
              database: 'Cache Local',
            });
          }
        }
        const mergedList = Array.from(mergedMap.values());
        setAgents(mergedList);
        saveToStorage(mergedList);
      }
    } catch {
      if (cachedLocal.length > 0) {
        setAgents(cachedLocal);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(TRANSLATION_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          setTranslationCache(parsed);
        }
      }
    } catch {
      // ignore
    }
    fetchAgents();
    checkNeonStatus(false);
  }, [fetchAgents, checkNeonStatus]);

  // Tradução automática de títulos/descrições em inglês para pt-BR com cache local
  useEffect(() => {
    if (agents.length === 0) return;

    let savedCache: Record<string, TranslationCacheEntry> = {};
    try {
      const raw = localStorage.getItem(TRANSLATION_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') savedCache = parsed;
      }
    } catch {
      // ignore
    }

    const toTranslate = agents
      .map((agent) => {
        const cleanName = agent.name.trim().toLowerCase();
        if (getCuratedAgentPt(cleanName)) return null;
        if (agent.summaryPt && !isLikelyEnglish(agent.summaryPt, 'body')) return null;

        const rawTitle = cleanMarkdownText(agent.title || agent.originalTitle || agent.name);
        const rawWhat = cleanMarkdownText(agent.originalWhatItDoes || agent.whatItDoes || '');
        const rawWhen = cleanMarkdownText(agent.originalWhenToUse || agent.whenToUse || '');
        const sourceSig = `${rawTitle}|${rawWhat.slice(0, 80)}|${rawWhen.slice(0, 60)}`;
        const attemptKey = `${agent.name}::${sourceSig}`;

        const cached = savedCache[agent.name];
        if (cached && cached.sourceSig === sourceSig) return null;
        if (attemptedTranslationsRef.current.has(attemptKey)) return null;

        const needs =
          Boolean(agent.needsTranslation) ||
          isLikelyEnglish(rawTitle, 'title') ||
          isLikelyEnglish(rawWhat, 'body') ||
          isLikelyEnglish(rawWhen, 'body');

        if (!needs) return null;

        return {
          key: agent.name,
          attemptKey,
          sourceSig,
          title: rawTitle,
          whatItDoes: rawWhat,
          whenToUse: rawWhen,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    if (toTranslate.length === 0) return;

    for (const item of toTranslate) {
      attemptedTranslationsRef.current.add(item.attemptKey);
    }

    let cancelled = false;
    setIsTranslating(true);
    setTranslatingCount(toTranslate.length);

    (async () => {
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: toTranslate.slice(0, 20).map(({ key, title, whatItDoes, whenToUse }) => ({
              key,
              title,
              whatItDoes,
              whenToUse,
            })),
          }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const serverTranslations = data?.translations || {};

        setTranslationCache((prev) => {
          const next = { ...savedCache, ...prev };
          let changed = false;
          for (const item of toTranslate) {
            const tr = serverTranslations[item.key];
            if (tr && tr.ok) {
              next[item.key] = {
                sourceSig: item.sourceSig,
                title: tr.title,
                whatItDoes: tr.whatItDoes,
                whenToUse: tr.whenToUse,
              };
              changed = true;
            }
          }
          if (changed) {
            try {
              localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          }
          return prev;
        });
      } catch {
        // Silencioso: mantém fallback pt-BR
      } finally {
        if (!cancelled) {
          setIsTranslating(false);
          setTranslatingCount(0);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [agents]);

  const handleEnrichAgents = useCallback(
    async (opts: { names?: string[]; force?: boolean; silent?: boolean } = {}) => {
      if (isEnriching) return;
      setIsEnriching(true);
      try {
        const res = await fetch('/api/agents/enrich', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            names: opts.names,
            force: Boolean(opts.force),
            agents: !dbConnected ? agents : undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data.updatedAgents) && data.updatedAgents.length > 0) {
          const map = new Map<string, AgentMd>();
          for (const u of data.updatedAgents) {
            if (u?.name) map.set(u.name, u);
          }
          setAgents((prev) => {
            const next = prev.map((a) => {
              const enriched = map.get(a.name);
              return enriched
                ? { ...enriched, isFavorite: enriched.isFavorite ?? a.isFavorite }
                : a;
            });
            saveToStorage(next);
            return next;
          });
          setPreviewAgent((prev) => {
            if (!prev) return prev;
            const enriched = map.get(prev.name);
            return enriched
              ? { ...enriched, isFavorite: enriched.isFavorite ?? prev.isFavorite }
              : prev;
          });
          if (!opts.silent) {
            showToast(
              `${data.updatedAgents.length} card(s) pesquisados e enriquecidos com autor e descrição útil.`
            );
          }
        } else if (!opts.silent) {
          showToast(
            data.error || 'Todos os cards visíveis já estão com criador e descrição atualizados.'
          );
        }
      } catch {
        if (!opts.silent) {
          showToast('Falha ao pesquisar metadados dos agentes.');
        }
      } finally {
        setIsEnriching(false);
      }
    },
    [agents, dbConnected, isEnriching]
  );

  // Enriquecimento automático em segundo plano para cards sem autor ou com texto genérico
  useEffect(() => {
    if (loading || agents.length === 0 || autoEnrichedRef.current) return;
    const needsAny = agents.some((a) => {
      const curated = getCuratedAgentPt(a.name);
      if (curated) return false;
      return (
        Boolean(a.needsEnrichment) ||
        !a.author ||
        /CLAUDE\.md|instructions for this repo|ajuda rápida nesta especialidade|auxílio especializado nesta área/i.test(
          `${a.whatItDoes} ${a.whenToUse}`
        )
      );
    });

    if (needsAny) {
      autoEnrichedRef.current = true;
      handleEnrichAgents({ silent: true });
    }
  }, [agents, loading, handleEnrichAgents]);

  const handleForceInitAndSync = async () => {
    setIsSyncingDb(true);
    try {
      const status = await checkNeonStatus(true);
      if (!status || !status.connected) {
        showToast(
          status?.error
            ? `Erro no Neon: ${status.error}`
            : 'Configure a variável DATABASE_URL na Vercel e faça Redeploy primeiro.'
        );
        return;
      }

      if (agents.length > 0) {
        const res = await fetch('/api/agents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ agents }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Falha ao sincronizar agentes com o Neon.');
          return;
        }
      }

      await fetchAgents();
      await checkNeonStatus(false);
      showToast('Tabela verificada e catálogo sincronizado com sucesso no Neon PostgreSQL.');
    } catch {
      showToast('Falha de rede ao sincronizar com o banco Neon.');
    } finally {
      setIsSyncingDb(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const rawBaseName = file.name
      .replace(/\.md$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');
    setUploadStatus(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = (event.target?.result as string) || '';
      setUploadContent(text);

      const fmNameMatch = text.match(/^---\r?\n[\s\S]*?^name:\s*["']?([a-zA-Z0-9_.-]+)["']?/im);
      const fmAuthorMatch = text.match(
        /^---\r?\n[\s\S]*?^(?:author|creator|created_by):\s*["']?(.+?)["']?\s*$/im
      );
      const fmRepoMatch = text.match(
        /^---\r?\n[\s\S]*?^(?:repository|homepage|url):\s*["']?(https?:\/\/\S+?)["']?\s*$/im
      );
      const h1Match = text.match(/^#\s+([^\n]+)/m);

      let resolvedSlug = rawBaseName;
      if (/^(?:skill|readme|agents|claude|agent|prompt|index)$/i.test(rawBaseName)) {
        if (fmNameMatch?.[1]) {
          resolvedSlug = fmNameMatch[1];
        } else if (h1Match?.[1]) {
          resolvedSlug = h1Match[1];
        }
      }
      const cleanSlug =
        resolvedSlug
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '') || rawBaseName;

      setUploadName(cleanSlug);
      if (fmAuthorMatch?.[1] && !uploadAuthor.trim()) {
        setUploadAuthor(fmAuthorMatch[1].trim());
      }
      if (fmRepoMatch?.[1] && !uploadSourceUrl.trim()) {
        setUploadSourceUrl(fmRepoMatch[1].trim());
      }

      const autoCat = detectAgentCategory(cleanSlug, text);
      setUploadCategory(autoCat);
      showToast(
        `Arquivo '${file.name}' carregado como '/${cleanSlug}' (Categoria: ${getCategoryMeta(autoCat).label}).`
      );
    };
    reader.readAsText(file);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadName.trim() || !uploadContent.trim()) {
      showToast('Preencha o identificador e o conteúdo Markdown do agente.');
      return;
    }

    const cleanName =
      uploadName
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/^-|-$/g, '') || 'custom-agent';

    setIsSavingManual(true);
    setUploadStatus(null);

    try {
      const res = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          content: uploadContent,
          category: uploadCategory,
          author: uploadAuthor.trim() || undefined,
          sourceUrl: uploadSourceUrl.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.agent) {
        const updated = [data.agent, ...agents.filter((a) => a.name !== cleanName)];
        setAgents(updated);
        saveToStorage(updated);
        setUploadName('');
        setUploadContent('');
        setUploadAuthor('');
        setUploadSourceUrl('');

        if (data.savedInNeon) {
          setDbConnected(true);
          setUploadStatus({
            type: 'success',
            message: `Agente '${cleanName}.md' gravado na tabela 'agents' do Neon PostgreSQL.`,
          });
          showToast(`Agente '${cleanName}.md' salvo no Neon PostgreSQL.`);
          checkNeonStatus(false);
        } else {
          setUploadStatus({
            type: 'warning',
            message:
              data.warning ||
              'Salvo em Cache Local: adicione DATABASE_URL na Vercel e faça Redeploy para gravar na tabela do Neon.',
          });
          showToast(
            `Agente '${cleanName}.md' salvo localmente (conecte o Neon para persistir na nuvem).`
          );
        }
      } else {
        const errorMsg = data.error || 'Falha ao registrar agente no servidor.';
        setUploadStatus({
          type: 'error',
          message: errorMsg,
        });
        showToast(errorMsg);
        checkNeonStatus(false);
      }
    } catch {
      setUploadStatus({
        type: 'error',
        message: 'Erro de conexão com o servidor ao salvar agente.',
      });
      showToast('Erro de conexão ao salvar.');
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleImportGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!githubUrl.trim()) return;

    setIsImporting(true);
    setGithubStatus(null);

    try {
      const res = await fetch('/api/import-github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: githubUrl,
          category: githubCategory === 'auto' ? undefined : githubCategory,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.valid) {
        const agentToAdd: AgentMd = data.agent || {
          name: data.name,
          fileName: `${data.name}.md`,
          title: data.title,
          category: data.category || (githubCategory === 'auto' ? undefined : githubCategory),
          whatItDoes: 'Agente importado do GitHub com licença auditada.',
          whenToUse: 'Invoque no chat para executar tarefas desta especialidade.',
          tags: ['GitHub', data.license],
          content: data.content,
          chatCommand: `/${data.name}`,
          sourceUrl: githubUrl,
          license: data.license,
          database: data.savedInNeon ? 'Neon PostgreSQL' : 'Cache Local',
        };

        const updated = [agentToAdd, ...agents.filter((a) => a.name !== data.name)];
        setAgents(updated);
        saveToStorage(updated);
        setGithubUrl('');

        if (data.savedInNeon) {
          setDbConnected(true);
          setGithubStatus({
            type: 'success',
            message: `Agente '${data.name}.md' auditado (${data.license} — 0% risco legal) e gravado na tabela 'agents' do Neon PostgreSQL.`,
          });
          showToast(`Agente '${data.name}.md' salvo no Neon PostgreSQL.`);
          checkNeonStatus(false);
        } else {
          setGithubStatus({
            type: 'warning',
            message:
              data.warning ||
              `Licença ${data.license} aprovada, mas salvo em Cache Local (configure DATABASE_URL na Vercel e faça Redeploy).`,
          });
          showToast(`Agente '${data.name}.md' salvo localmente.`);
        }
      } else {
        setGithubStatus({
          type: 'error',
          message: data.error || 'Falha ao auditar e importar repositório.',
        });
      }
    } catch {
      setGithubStatus({
        type: 'error',
        message: 'Falha na conexão com o serviço de importação.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleDelete = async (name: string) => {
    if (!confirm(`Remover permanentemente o agente ${name}.md?`)) return;

    const updated = agents.filter((a) => a.name !== name);
    setAgents(updated);
    saveToStorage(updated);
    showToast(`Agente '${name}.md' removido.`);

    try {
      const res = await fetch(`/api/agents?name=${encodeURIComponent(name)}`, {
        method: 'DELETE',
      });
      if (res.ok && dbConnected) {
        checkNeonStatus(false);
      }
    } catch {
      // ignore
    }
  };

  const handleUpdateCategory = async (name: string, newCategory: string) => {
    const catMeta = getCategoryMeta(newCategory);
    const prevAgents = [...agents];

    const updated = agents.map((a) =>
      a.name === name ? { ...a, category: newCategory } : a
    );
    setAgents(updated);
    saveToStorage(updated);
    showToast(`Agente '${name}' movido para '${catMeta.label}'.`);

    if (previewAgent && previewAgent.name === name) {
      setPreviewAgent({ ...previewAgent, category: newCategory });
    }

    try {
      const res = await fetch('/api/agents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, category: newCategory }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Falha ao salvar categoria no servidor.');
        setAgents(prevAgents);
        saveToStorage(prevAgents);
      } else if (dbConnected) {
        checkNeonStatus(false);
      }
    } catch {
      showToast('Erro de conexão ao salvar categoria.');
    }
  };

  const handleStartEditTitle = (agent: AgentMd) => {
    setEditingAgentName(agent.name);
    setEditingTitle(agent.title || agent.name);
  };

  const handleCancelEditTitle = () => {
    setEditingAgentName(null);
    setEditingTitle('');
  };

  const handleSaveTitle = async (name: string) => {
    const cleanTitle = editingTitle.trim().slice(0, 250);
    if (!cleanTitle) {
      showToast('O título não pode ficar vazio.');
      return;
    }

    const prevAgents = [...agents];
    const prevPreview = previewAgent;
    const prevCache = { ...translationCache };
    setIsSavingTitle(true);

    const updated = agents.map((a) =>
      a.name === name ? { ...a, title: cleanTitle, originalTitle: cleanTitle } : a
    );
    setAgents(updated);
    saveToStorage(updated);

    setTranslationCache((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      try {
        localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });

    if (previewAgent && previewAgent.name === name) {
      setPreviewAgent({ ...previewAgent, title: cleanTitle, originalTitle: cleanTitle });
    }

    try {
      const res = await fetch('/api/agents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, title: cleanTitle }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || (dbConnected && data.updatedInDb === false)) {
        showToast(data.error || 'Falha ao salvar título no servidor.');
        setAgents(prevAgents);
        saveToStorage(prevAgents);
        setPreviewAgent(prevPreview);
        setTranslationCache(prevCache);
        try {
          localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(prevCache));
        } catch {
          // ignore
        }
      } else {
        if (data.agent) {
          const syncedAgent: AgentMd = {
            ...data.agent,
            title: data.agent.title || cleanTitle,
            originalTitle: data.agent.title || cleanTitle,
          };
          setAgents((prev) => {
            const next = prev.map((a) => (a.name === name ? syncedAgent : a));
            saveToStorage(next);
            return next;
          });
          if (previewAgent && previewAgent.name === name) {
            setPreviewAgent(syncedAgent);
          }
        }
        showToast(`Título atualizado para '${cleanTitle}'.`);
        setEditingAgentName(null);
        setEditingTitle('');
        if (dbConnected) {
          checkNeonStatus(false);
        }
      }
    } catch {
      showToast('Erro de conexão ao salvar título.');
      setAgents(prevAgents);
      saveToStorage(prevAgents);
      setPreviewAgent(prevPreview);
      setTranslationCache(prevCache);
      try {
        localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(prevCache));
      } catch {
        // ignore
      }
    } finally {
      setIsSavingTitle(false);
    }
  };

  const handleToggleFavorite = async (agent: AgentMd) => {
    const nextFav = !agent.isFavorite;
    const prevAgents = [...agents];
    const prevPreview = previewAgent;

    const updated = agents.map((a) =>
      a.name === agent.name ? { ...a, isFavorite: nextFav } : a
    );
    setAgents(updated);
    saveToStorage(updated);

    if (previewAgent && previewAgent.name === agent.name) {
      setPreviewAgent({ ...previewAgent, isFavorite: nextFav });
    }

    showToast(
      nextFav
        ? `'${agent.title}' adicionado aos Favoritos.`
        : `'${agent.title}' removido dos Favoritos.`
    );

    try {
      const res = await fetch('/api/agents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: agent.name, isFavorite: nextFav }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || (dbConnected && data.updatedInDb === false)) {
        showToast(data.error || 'Falha ao salvar favorito no servidor.');
        setAgents(prevAgents);
        saveToStorage(prevAgents);
        setPreviewAgent(prevPreview);
      } else if (data.agent) {
        setAgents((prev) => {
          const next = prev.map((a) =>
            a.name === agent.name ? { ...a, isFavorite: Boolean(data.agent.isFavorite) } : a
          );
          saveToStorage(next);
          return next;
        });
      }
    } catch {
      if (dbConnected) {
        showToast('Erro de conexão ao salvar favorito.');
        setAgents(prevAgents);
        saveToStorage(prevAgents);
        setPreviewAgent(prevPreview);
      }
    }
  };

  const handleBatchMoveCategory = async (targetCategory: string) => {
    if (!targetCategory || targetCategory === 'all' || filteredAgents.length === 0) return;
    const catMeta = getCategoryMeta(targetCategory);
    const names = filteredAgents.map((a) => a.name);

    if (
      !confirm(
        `Deseja mover todos os ${names.length} agentes visíveis para a categoria '${catMeta.label}'?`
      )
    ) {
      return;
    }

    const prevAgents = [...agents];
    const updated = agents.map((a) =>
      names.includes(a.name) ? { ...a, category: targetCategory } : a
    );
    setAgents(updated);
    saveToStorage(updated);
    showToast(`${names.length} agentes movidos para '${catMeta.label}'.`);

    try {
      const res = await fetch('/api/agents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ names, category: targetCategory }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Falha ao atualizar categorias.');
        setAgents(prevAgents);
        saveToStorage(prevAgents);
      } else if (dbConnected) {
        checkNeonStatus(false);
      }
    } catch {
      showToast('Erro de conexão ao mover agentes.');
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast('Copiado para a área de transferência.');
    setTimeout(() => setCopiedId(null), 2500);
  };

  const downloadMd = (agent: AgentMd) => {
    const blob = new Blob([agent.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = agent.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Paleta Frosted Orbital Glass por Categoria (alta legibilidade no modo claro + distinção clara)
  const getCategoryMeta = (catId?: string) => {
    const clean = (catId || 'general').toLowerCase();
    switch (clean) {
      case 'design':
        return {
          id: 'design',
          label: 'Design & UI/UX',
          shortLabel: 'Design',
          accent: 'cyan' as const,
          badgeClass: 'bg-sky-500/14 text-[#0369A1] border-sky-400/50',
          borderTint: 'border-sky-300/80 hover:border-sky-400',
          auroraColor: 'rgba(0, 210, 255, 0.22)',
          topBarClass: 'bg-gradient-to-r from-[#0F2B7B] via-[#0284C7] to-[#00D2FF]',
          iconGrad: 'linear-gradient(135deg, #0369A1 0%, #0284C7 55%, #22D3EE 100%)',
          accentTextClass: 'text-[#0369A1]',
          icon: <Palette className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />,
          largeIcon: <Palette className="w-5 h-5 text-white shrink-0" strokeWidth={2.2} />,
        };
      case 'development':
        return {
          id: 'development',
          label: 'Desenvolvimento',
          shortLabel: 'Dev',
          accent: 'emerald' as const,
          badgeClass: 'bg-teal-500/14 text-[#0F766E] border-teal-400/50',
          borderTint: 'border-teal-300/80 hover:border-teal-400',
          auroraColor: 'rgba(45, 212, 191, 0.24)',
          topBarClass: 'bg-gradient-to-r from-[#064E3B] via-[#0F766E] to-[#2DD4BF]',
          iconGrad: 'linear-gradient(135deg, #0F766E 0%, #0D9488 55%, #2DD4BF 100%)',
          accentTextClass: 'text-[#0F766E]',
          icon: <Code2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />,
          largeIcon: <Code2 className="w-5 h-5 text-white shrink-0" strokeWidth={2.2} />,
        };
      case 'architecture':
        return {
          id: 'architecture',
          label: 'Arquitetura & Cloud',
          shortLabel: 'Cloud',
          accent: 'violet' as const,
          badgeClass: 'bg-violet-500/14 text-[#5B21B6] border-violet-400/50',
          borderTint: 'border-violet-300/80 hover:border-violet-400',
          auroraColor: 'rgba(129, 140, 248, 0.24)',
          topBarClass: 'bg-gradient-to-r from-[#3730A3] via-[#6D28D9] to-[#A855F7]',
          iconGrad: 'linear-gradient(135deg, #4C1D95 0%, #6D28D9 55%, #A855F7 100%)',
          accentTextClass: 'text-[#5B21B6]',
          icon: <Cloud className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />,
          largeIcon: <Cloud className="w-5 h-5 text-white shrink-0" strokeWidth={2.2} />,
        };
      case 'security':
        return {
          id: 'security',
          label: 'Segurança & Review',
          shortLabel: 'Segurança',
          accent: 'rose' as const,
          badgeClass: 'bg-rose-500/12 text-[#9F1239] border-rose-400/45',
          borderTint: 'border-rose-300/80 hover:border-rose-400',
          auroraColor: 'rgba(244, 63, 94, 0.20)',
          topBarClass: 'bg-gradient-to-r from-[#881337] via-[#E11D48] to-[#FB7185]',
          iconGrad: 'linear-gradient(135deg, #9F1239 0%, #E11D48 55%, #FB7185 100%)',
          accentTextClass: 'text-[#9F1239]',
          icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />,
          largeIcon: <ShieldCheck className="w-5 h-5 text-white shrink-0" strokeWidth={2.2} />,
        };
      case 'data':
        return {
          id: 'data',
          label: 'Dados & IA / ML',
          shortLabel: 'Dados & IA',
          accent: 'amber' as const,
          badgeClass: 'bg-amber-500/14 text-[#92400E] border-amber-400/50',
          borderTint: 'border-amber-300/80 hover:border-amber-400',
          auroraColor: 'rgba(245, 158, 11, 0.22)',
          topBarClass: 'bg-gradient-to-r from-[#78350F] via-[#D97706] to-[#F59E0B]',
          iconGrad: 'linear-gradient(135deg, #B45309 0%, #D97706 55%, #F59E0B 100%)',
          accentTextClass: 'text-[#B45309]',
          icon: <Sparkles className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />,
          largeIcon: <Sparkles className="w-5 h-5 text-white shrink-0" strokeWidth={2.2} />,
        };
      case 'orchestration':
        return {
          id: 'orchestration',
          label: 'Orquestração & MCP',
          shortLabel: 'MCP',
          accent: 'navy' as const,
          badgeClass: 'bg-blue-600/12 text-[#0A2463] border-blue-400/45',
          borderTint: 'border-blue-300/80 hover:border-blue-400',
          auroraColor: 'rgba(37, 99, 235, 0.22)',
          topBarClass: 'bg-gradient-to-r from-[#07163E] via-[#0F2B7B] to-[#2563EB]',
          iconGrad: 'linear-gradient(135deg, #07163E 0%, #0F2B7B 55%, #2563EB 100%)',
          accentTextClass: 'text-[#0A2463]',
          icon: <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />,
          largeIcon: <Layers className="w-5 h-5 text-white shrink-0" strokeWidth={2.2} />,
        };
      default:
        return {
          id: 'general',
          label: 'Geral',
          shortLabel: 'Geral',
          accent: 'slate' as const,
          badgeClass: 'bg-slate-500/12 text-[#334155] border-slate-400/45',
          borderTint: 'border-slate-300/80 hover:border-slate-400',
          auroraColor: 'rgba(100, 116, 139, 0.16)',
          topBarClass: 'bg-gradient-to-r from-[#1E293B] via-[#475569] to-[#64748B]',
          iconGrad: 'linear-gradient(135deg, #1E293B 0%, #475569 55%, #64748B 100%)',
          accentTextClass: 'text-[#4B5D82]',
          icon: <Bot className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />,
          largeIcon: <Bot className="w-5 h-5 text-white shrink-0" strokeWidth={2.2} />,
        };
    }
  };

  const getAgentOriginalFields = (agent: AgentMd) => {
    const rawTitle = cleanMarkdownText(agent.title || agent.originalTitle || agent.name);
    const rawWhat = cleanMarkdownText(agent.originalWhatItDoes || agent.whatItDoes || '');
    const rawWhen = cleanMarkdownText(agent.originalWhenToUse || agent.whenToUse || '');
    const sourceSig = `${rawTitle}|${rawWhat.slice(0, 80)}|${rawWhen.slice(0, 60)}`;
    return { rawTitle, rawWhat, rawWhen, sourceSig };
  };

  const normalizedAgents = agents.map((agent) => {
    const category = normalizeCategory(
      agent.category || detectAgentCategory(agent.name, agent.content || '')
    );
    const curated = getCuratedAgentPt(agent.name);
    const savedTitle = agent.title && agent.title.trim() ? agent.title.trim() : '';
    const { rawTitle, rawWhat, rawWhen, sourceSig } = getAgentOriginalFields(agent);
    const cached = translationCache[agent.name];
    const hasFreshCache = Boolean(cached && cached.sourceSig === sourceSig);

    const localized = getSimplePtBrDescription({
      name: agent.name,
      title: rawTitle,
      category,
      whatItDoes: rawWhat,
      whenToUse: rawWhen,
    });

    const hasServerSummary = Boolean(
      agent.summaryPt &&
        !isLikelyEnglish(agent.summaryPt, 'body') &&
        !/CLAUDE\.md|instructions for this repo/i.test(agent.summaryPt)
    );
    const hasServerWhen = Boolean(
      agent.whenToUsePt &&
        !isLikelyEnglish(agent.whenToUsePt, 'body') &&
        !/ajuda rápida nesta especialidade|auxílio especializado nesta área/i.test(agent.whenToUsePt)
    );

    const resolvedAuthor = curated?.author || agent.author || null;
    const resolvedAuthorUrl = curated?.authorUrl || agent.authorUrl || agent.sourceUrl || null;
    const resolvedSourceUrl = agent.sourceUrl || curated?.sourceUrl || null;
    const resolvedLicense = agent.license || curated?.license || null;

    return {
      ...agent,
      category,
      author: resolvedAuthor,
      authorUrl: resolvedAuthorUrl,
      sourceUrl: resolvedSourceUrl,
      license: resolvedLicense,
      title: curated
        ? savedTitle || curated.title
        : hasFreshCache && cached?.title
        ? cached.title
        : savedTitle || localized.title,
      whatItDoes: curated
        ? curated.whatItDoes
        : hasServerSummary
        ? String(agent.summaryPt)
        : hasFreshCache && cached?.whatItDoes
        ? cached.whatItDoes
        : localized.whatItDoes,
      whenToUse: curated
        ? curated.whenToUse
        : hasServerWhen
        ? String(agent.whenToUsePt)
        : hasFreshCache && cached?.whenToUse
        ? cached.whenToUse
        : localized.whenToUse,
      isTranslated:
        !curated &&
        (hasServerSummary ||
          Boolean(hasFreshCache && (cached?.title || cached?.whatItDoes || cached?.whenToUse))),
    };
  });

  const favoriteAgents = normalizedAgents.filter((a) => Boolean(a.isFavorite));
  const favoriteCount = favoriteAgents.length;
  const isCatalogTab = activeTab === 'favorites' || activeTab === 'all';
  const catalogBaseAgents = activeTab === 'favorites' ? favoriteAgents : normalizedAgents;

  const categoryCounts: Record<string, number> = {
    all: catalogBaseAgents.length,
    design: catalogBaseAgents.filter((a) => a.category === 'design').length,
    development: catalogBaseAgents.filter((a) => a.category === 'development').length,
    architecture: catalogBaseAgents.filter((a) => a.category === 'architecture').length,
    security: catalogBaseAgents.filter((a) => a.category === 'security').length,
    data: catalogBaseAgents.filter((a) => a.category === 'data').length,
    orchestration: catalogBaseAgents.filter((a) => a.category === 'orchestration').length,
    general: catalogBaseAgents.filter((a) => a.category === 'general').length,
  };

  const activeCategoriesCount = AGENT_CATEGORIES.filter((cat) =>
    normalizedAgents.some((a) => a.category === cat.id)
  ).length;

  const filteredAgents = catalogBaseAgents.filter((agent) => {
    const cat = agent.category;
    const matchesCat =
      selectedCategory === 'all' || cat === normalizeCategory(selectedCategory);
    if (!matchesCat) return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const catLabel = getCategoryMeta(cat).label.toLowerCase();
    return (
      agent.name.toLowerCase().includes(q) ||
      agent.title.toLowerCase().includes(q) ||
      agent.chatCommand.toLowerCase().includes(q) ||
      (agent.author && agent.author.toLowerCase().includes(q)) ||
      (agent.whatItDoes && agent.whatItDoes.toLowerCase().includes(q)) ||
      (agent.whenToUse && agent.whenToUse.toLowerCase().includes(q)) ||
      cat.includes(q) ||
      catLabel.includes(q) ||
      (agent.tags && agent.tags.some((t) => t.toLowerCase().includes(q)))
    );
  });

  const hasDbError = Boolean(dbDetails?.configured && !dbConnected);
  const localOnlyCount = agents.filter((a) => a.database !== 'Neon PostgreSQL').length;

  const neonStatusPillClass = dbConnected
    ? 'glossy-pill-emerald'
    : hasDbError
    ? 'glossy-pill-red'
    : 'glossy-pill-amber';

  const neonStatusLabel = dbConnected
    ? `Neon: ${dbDetails?.databaseName || 'neondb'}`
    : hasDbError
    ? 'Neon: Erro'
    : 'Configurar Neon';

  return (
    <div className="min-h-screen flex flex-col">
      {/* TOAST EXECUTIVO */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 right-4 sm:right-6 z-50 max-w-md glass-navy text-white px-4 py-3 rounded-2xl text-xs font-heading font-bold flex items-center gap-2.5"
        >
          <Sparkles className="w-4 h-4 text-[#00D2FF] shrink-0" strokeWidth={2.2} />
          <span className="leading-snug">{toast}</span>
        </div>
      )}

      {/* HEADER TRANSLÚCIDO FIXO (AppHeader DesignerOrbital) */}
      <header className="glass-panel sticky top-0 z-40">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          {/* Logotipo & Marca */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0F2B7B] via-[#2563EB] to-[#00D2FF] text-white shadow-[0_10px_22px_-6px_rgba(15,43,123,0.5)] ring-2 ring-white/80 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-heading font-extrabold text-sm sm:text-lg tracking-tight text-[#081940] whitespace-nowrap">
                  Antigravity <span className="text-[#2563EB]">Hub</span>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 backdrop-blur-md bg-blue-600/10 text-[#1D4ED8] border-blue-500/25 whitespace-nowrap">
                  Orbital MCP
                </span>
              </div>
              <p className="text-[11px] font-semibold text-[#52658B] truncate hidden sm:block">
                Orquestrador de Agentes Markdown & Neon PostgreSQL
              </p>
            </div>
          </div>

          {/* Ações Desktop (100% em 1 linha, altura uniforme h-10) */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowNeonModal(true)}
              className={`glossy-pill ${neonStatusPillClass} h-10 px-3.5 text-xs gap-1.5`}
              title="Status e diagnóstico em tempo real do Neon PostgreSQL"
            >
              <Database className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">{neonStatusLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMcpModal(true)}
              className="glossy-pill glossy-pill-violet h-10 px-3.5 text-xs gap-1.5"
              title="Conectar ao Antigravity via protocolo MCP"
            >
              <Cpu className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">Conectar MCP</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAntigravityGuide(true)}
              className="glossy-pill glossy-pill-white h-10 px-3.5 text-xs gap-1.5"
              title="Auditoria estrita: apenas licenças permissivas MIT e Apache-2.0"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">MIT &amp; Apache-2.0</span>
            </button>

            <a
              href="https://github.com/Mauthope/antigravity-hub"
              target="_blank"
              rel="noreferrer"
              className="glossy-pill glossy-pill-white h-10 px-3.5 text-xs gap-1.5"
              title="Ver repositório oficial no GitHub"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#2563EB] shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">GitHub</span>
            </a>
          </div>

          {/* Botão Menu Mobile (< lg) */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowMcpModal(true)}
              className="glossy-pill glossy-pill-violet min-h-[44px] px-3 text-xs gap-1.5"
              title="Conectar via MCP"
            >
              <Cpu className="w-4 h-4 shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">MCP</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Abrir menu de navegação"
              className="glossy-pill glossy-pill-white min-h-[44px] min-w-[44px] p-0"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5 text-[#081940] relative z-10" strokeWidth={2.2} />
              ) : (
                <Menu className="w-5 h-5 text-[#081940] relative z-10" strokeWidth={2.2} />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white/95 backdrop-blur-xl px-4 py-4 space-y-2.5 shadow-lg">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowNeonModal(true);
              }}
              className={`glossy-pill ${neonStatusPillClass} w-full min-h-[44px] px-4 text-xs gap-2`}
            >
              <Database className="w-4 h-4 shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">{neonStatusLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowMcpModal(true);
              }}
              className="glossy-pill glossy-pill-violet w-full min-h-[44px] px-4 text-xs gap-2"
            >
              <Cpu className="w-4 h-4 shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">Conectar via MCP</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowAntigravityGuide(true);
              }}
              className="glossy-pill glossy-pill-white w-full min-h-[44px] px-4 text-xs gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">0% Risco: MIT &amp; Apache-2.0</span>
            </button>

            <a
              href="https://github.com/Mauthope/antigravity-hub"
              target="_blank"
              rel="noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="glossy-pill glossy-pill-white w-full min-h-[44px] px-4 text-xs gap-2"
            >
              <ExternalLink className="w-4 h-4 text-[#2563EB] shrink-0 relative z-10" strokeWidth={2.2} />
              <span className="relative z-10 whitespace-nowrap">Repositório no GitHub</span>
            </a>
          </div>
        )}
      </header>

      {/* CONTEÚDO PRINCIPAL */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6">
        {/* ALERTAS DE DIAGNÓSTICO NEON */}
        {hasDbError && dbDetails?.error && (
          <div className="glass-panel p-4 border-rose-300 bg-rose-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-900">
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" strokeWidth={2.2} />
              <div className="space-y-0.5 min-w-0">
                <span className="font-heading font-extrabold text-sm block text-rose-950">
                  Falha na Conexão com o Neon ({dbDetails.envVarName || 'DATABASE_URL'})
                </span>
                <p className="font-mono text-[11px] break-all text-rose-800">{dbDetails.error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowNeonModal(true)}
              className="glossy-pill glossy-pill-red h-10 px-4 text-xs shrink-0"
            >
              Abrir Diagnóstico
            </button>
          </div>
        )}

        {dbConnected === false && !hasDbError && localOnlyCount > 0 && (
          <div className="glass-panel p-4 border-amber-300 bg-amber-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
            <div className="flex items-start gap-3 min-w-0">
              <HardDrive className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" strokeWidth={2.2} />
              <div className="space-y-0.5 min-w-0">
                <span className="font-heading font-extrabold text-sm block">
                  {localOnlyCount} agente(s) estão apenas em Cache Local neste navegador
                </span>
                <p className="text-amber-900 leading-snug">
                  Configure a variável <code className="font-mono font-bold">DATABASE_URL</code> na Vercel e faça Redeploy para sincronizar automaticamente na tabela <code className="font-mono font-bold">agents</code> do Neon.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowNeonModal(true)}
              className="glossy-pill glossy-pill-amber h-10 px-4 text-xs shrink-0"
            >
              Conectar Neon
            </button>
          </div>
        )}

        {/* HERO SIGNATURE DEEP NAVY GLASS */}
        <section className="glass-navy rounded-[26px] p-5 sm:p-6 lg:p-7 text-white relative overflow-hidden">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-[#00D2FF]/20 blur-[60px]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 left-1/3 h-44 w-64 rounded-full bg-[#2DD4BF]/15 blur-[64px]"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 min-w-0 max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/12 border border-sky-300/30 text-[11px] font-bold uppercase tracking-[0.11em] text-sky-200 whitespace-nowrap">
                <Globe className="w-3.5 h-3.5 text-[#00D2FF] shrink-0" strokeWidth={2.2} />
                <span>Endpoint MCP Remoto Ativo</span>
              </div>
              <h1 className="font-heading font-extrabold text-xl sm:text-2xl lg:text-3xl tracking-tight text-white leading-tight">
                Orquestrador de Agentes Markdown &amp; Servidor MCP
              </h1>
              <p className="text-xs sm:text-sm text-sky-100/85 leading-relaxed">
                Centralize seus agentes em Markdown, audite licenças permissivas MIT e Apache-2.0 e invoque cada especialista nativamente no Antigravity via Neon PostgreSQL.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('favorites')}
                className={`glossy-pill h-10 px-4 text-xs gap-1.5 ${
                  activeTab === 'favorites' ? 'glossy-pill-amber' : 'glossy-pill-white'
                }`}
              >
                <Star
                  className={`w-3.5 h-3.5 shrink-0 relative z-10 ${
                    activeTab === 'favorites' ? 'fill-white' : 'text-[#D97706]'
                  }`}
                  strokeWidth={2.2}
                />
                <span className="relative z-10 whitespace-nowrap">Favoritos</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`glossy-pill h-10 px-4 text-xs gap-1.5 ${
                  activeTab === 'all' ? 'glossy-pill-blue' : 'glossy-pill-white'
                }`}
              >
                <Bot className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                <span className="relative z-10 whitespace-nowrap">Todos</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className={`glossy-pill h-10 px-4 text-xs gap-1.5 ${
                  activeTab === 'upload' ? 'glossy-pill-violet' : 'glossy-pill-white'
                }`}
              >
                <UploadCloud className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                <span className="relative z-10 whitespace-nowrap">Subir .md</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('github')}
                className={`glossy-pill h-10 px-4 text-xs gap-1.5 ${
                  activeTab === 'github' ? 'glossy-pill-emerald' : 'glossy-pill-white'
                }`}
              >
                <GitPullRequest className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                <span className="relative z-10 whitespace-nowrap">Importar GitHub</span>
              </button>
            </div>
          </div>
        </section>

        {/* FAIXA DE 4 KPIS EXECUTIVOS (MetricCard DesignerOrbital) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
          <MetricCard
            title="Agentes Prontos"
            value={agents.length}
            unit="ativos"
            pillText={`${favoriteCount} favoritos`}
            sentiment="positive"
            subtitle="Ver favoritos"
            icon={Star}
            accent="cyan"
            onClick={() => {
              setActiveTab('favorites');
              setSelectedCategory('all');
            }}
          />
          <MetricCard
            title="Categorias Ativas"
            value={activeCategoriesCount}
            unit="de 7"
            pillText="Taxonomia"
            sentiment="neutral"
            subtitle="Especialidades"
            icon={Layers}
            accent="violet"
            onClick={() => setActiveTab('all')}
          />
          <MetricCard
            title="Banco Neon"
            value={dbConnected ? 'Conectado' : hasDbError ? 'Com Erro' : 'Cache Local'}
            pillText={dbConnected ? 'Online' : hasDbError ? 'Atenção' : 'Offline'}
            sentiment={dbConnected ? 'positive' : hasDbError ? 'negative' : 'neutral'}
            subtitle={
              dbConnected
                ? dbDetails?.databaseName || 'neondb'
                : 'Clique para inspecionar'
            }
            icon={Database}
            accent={dbConnected ? 'emerald' : hasDbError ? 'rose' : 'amber'}
            onClick={() => setShowNeonModal(true)}
          />
          <MetricCard
            title="Servidor MCP"
            value="Ativo"
            unit="JSON-RPC"
            pillText="0% Risco Legal"
            sentiment="positive"
            subtitle="MIT / Apache-2.0"
            icon={Cpu}
            accent="amber"
            onClick={() => setShowMcpModal(true)}
          />
        </section>

        {/* BARRA DE CONTROLE, BUSCA E CATEGORIAS (ZERO QUEBRA EM BOTÕES) */}
        <section className="glass-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <TactilePillTabs
              layout="scroll"
              tabs={[
                {
                  id: 'favorites',
                  label: 'Favoritos',
                  badge: favoriteCount,
                  accent: 'amber',
                  icon: (
                    <Star
                      className={`w-3.5 h-3.5 ${activeTab === 'favorites' ? 'fill-white' : ''}`}
                      strokeWidth={2.2}
                    />
                  ),
                },
                {
                  id: 'all',
                  label: 'Todos',
                  badge: agents.length,
                  accent: 'cyan',
                  icon: <Bot className="w-3.5 h-3.5" strokeWidth={2.2} />,
                },
                {
                  id: 'upload',
                  label: 'Subir .md',
                  accent: 'violet',
                  icon: <UploadCloud className="w-3.5 h-3.5" strokeWidth={2.2} />,
                },
                {
                  id: 'github',
                  label: 'Importar GitHub',
                  badge: 'MIT / Apache',
                  accent: 'emerald',
                  icon: <GitPullRequest className="w-3.5 h-3.5" strokeWidth={2.2} />,
                },
              ]}
              activeId={activeTab}
              onChange={(id) => setActiveTab(id as 'favorites' | 'all' | 'upload' | 'github')}
            />

            {isCatalogTab && (
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
                <div className="relative flex-1 sm:w-72 lg:w-80 min-w-0">
                  <Search
                    className="w-4 h-4 text-[#4B5D82] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={2.2}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar nome, criador ou comando..."
                    className="glass-input w-full h-10 min-h-[44px] sm:min-h-[40px] pl-9 pr-9 rounded-full text-base md:text-sm text-[#081940] placeholder:text-[#52658B]/75 font-medium"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpar busca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[#4B5D82] hover:text-[#081940] hover:bg-slate-200/70 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={2.2} />
                    </button>
                  )}
                </div>

                {(selectedCategory !== 'all' || searchQuery.trim().length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('all');
                      setSearchQuery('');
                    }}
                    className="glossy-pill glossy-pill-red h-10 px-3.5 text-xs gap-1.5"
                  >
                    <X className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                    <span className="relative z-10 whitespace-nowrap">Limpar Filtros</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {isCatalogTab && (
            <div className="pt-3 border-t border-[#0B1B3F]/[0.07]">
              <TactilePillTabs
                layout="scroll"
                tabs={[
                  {
                    id: 'all',
                    label: 'Todas',
                    badge: categoryCounts.all,
                    accent: 'navy',
                    icon: <Layers className="w-3.5 h-3.5" strokeWidth={2.2} />,
                  },
                  {
                    id: 'design',
                    label: 'Design & UI/UX',
                    badge: categoryCounts.design,
                    accent: 'cyan',
                    icon: <Palette className="w-3.5 h-3.5" strokeWidth={2.2} />,
                  },
                  {
                    id: 'development',
                    label: 'Desenvolvimento',
                    badge: categoryCounts.development,
                    accent: 'emerald',
                    icon: <Code2 className="w-3.5 h-3.5" strokeWidth={2.2} />,
                  },
                  {
                    id: 'architecture',
                    label: 'Arquitetura & Cloud',
                    badge: categoryCounts.architecture,
                    accent: 'violet',
                    icon: <Cloud className="w-3.5 h-3.5" strokeWidth={2.2} />,
                  },
                  {
                    id: 'security',
                    label: 'Segurança',
                    badge: categoryCounts.security,
                    accent: 'rose',
                    icon: <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2.2} />,
                  },
                  {
                    id: 'data',
                    label: 'Dados & IA',
                    badge: categoryCounts.data,
                    accent: 'amber',
                    icon: <Sparkles className="w-3.5 h-3.5" strokeWidth={2.2} />,
                  },
                  {
                    id: 'orchestration',
                    label: 'Orquestração',
                    badge: categoryCounts.orchestration,
                    accent: 'navy',
                    icon: <Cpu className="w-3.5 h-3.5" strokeWidth={2.2} />,
                  },
                  {
                    id: 'general',
                    label: 'Geral',
                    badge: categoryCounts.general,
                    accent: 'slate',
                    icon: <Bot className="w-3.5 h-3.5" strokeWidth={2.2} />,
                  },
                ]}
                activeId={selectedCategory}
                onChange={(id) =>
                  setSelectedCategory((prev) => (prev === id && id !== 'all' ? 'all' : id))
                }
              />
            </div>
          )}
        </section>

        {/* FORMULÁRIOS FOCADOS: SUBIR .MD OU IMPORTAR GITHUB */}
        {!isCatalogTab && (
          <section className="max-w-3xl mx-auto w-full">
            {activeTab === 'upload' && (
              <div className="glass-panel p-5 sm:p-6 lg:p-7 space-y-5">
                <div className="flex items-start gap-3 pb-4 border-b border-[#0B1B3F]/[0.08]">
                  <div
                    className="w-11 h-11 rounded-2xl shrink-0 text-white shadow-[0_10px_22px_-6px_rgba(15,43,123,0.4)] ring-2 ring-white/80 flex items-center justify-center"
                    style={{
                      background: 'linear-gradient(135deg, #4C1D95 0%, #6D28D9 55%, #A855F7 100%)',
                    }}
                  >
                    <UploadCloud className="w-5 h-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-heading font-extrabold text-lg sm:text-xl text-[#081940]">
                      Subir Agente (.md)
                    </h2>
                    <p className="text-xs sm:text-sm text-[#4B5D82] leading-relaxed">
                      Carregue um arquivo <code className="font-mono font-bold text-[#2563EB]">.md</code> do computador ou cole o prompt abaixo para registrar no Hub.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSaveManual} className="space-y-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82] mb-1.5">
                      Arquivo Markdown
                    </label>
                    <input
                      type="file"
                      accept=".md,.markdown"
                      onChange={handleFileUpload}
                      className="w-full text-xs text-[#4B5D82] file:mr-3 file:h-10 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-heading file:font-extrabold file:bg-[#2563EB] file:text-white hover:file:bg-[#1D4ED8] cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82] mb-1.5">
                      Identificador do Agente (sem espaços)
                    </label>
                    <input
                      type="text"
                      value={uploadName}
                      onChange={(e) => setUploadName(e.target.value)}
                      placeholder="ex: validador-arquitetural"
                      className="glass-input w-full min-h-[44px] px-4 rounded-xl text-[#081940] placeholder:text-[#52658B]/70 font-mono text-base md:text-sm"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82] mb-1.5">
                        Criador / Autor (opcional)
                      </label>
                      <input
                        type="text"
                        value={uploadAuthor}
                        onChange={(e) => setUploadAuthor(e.target.value)}
                        placeholder="ex: Vercel, Seu Nome"
                        className="glass-input w-full min-h-[44px] px-4 rounded-xl text-[#081940] placeholder:text-[#52658B]/70 text-base md:text-sm"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82] mb-1.5">
                        URL do GitHub / Origem (opcional)
                      </label>
                      <input
                        type="text"
                        value={uploadSourceUrl}
                        onChange={(e) => setUploadSourceUrl(e.target.value)}
                        placeholder="https://github.com/dono/repo"
                        className="glass-input w-full min-h-[44px] px-4 rounded-xl text-[#081940] placeholder:text-[#52658B]/70 text-base md:text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82]">
                        Categoria de Atuação
                      </label>
                      <span className="text-xs font-mono font-bold text-[#2563EB]">
                        {getCategoryMeta(uploadCategory).label}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {AGENT_CATEGORIES.map((cat) => {
                        const isSel = uploadCategory === cat.id;
                        const meta = getCategoryMeta(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setUploadCategory(cat.id)}
                            className={`glossy-pill h-10 px-3 text-xs gap-1.5 w-full ${
                              isSel ? 'glossy-pill-blue' : 'glossy-pill-white'
                            }`}
                            title={cat.label}
                          >
                            <span className="relative z-10 shrink-0">{meta.icon}</span>
                            <span className="relative z-10 whitespace-nowrap">
                              {meta.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82] mb-1.5">
                      Conteúdo Markdown do Agente
                    </label>
                    <textarea
                      value={uploadContent}
                      onChange={(e) => {
                        setUploadContent(e.target.value);
                        if (e.target.value.length > 30 && uploadCategory === 'general') {
                          const detected = detectAgentCategory(uploadName, e.target.value);
                          if (detected !== 'general') setUploadCategory(detected);
                        }
                      }}
                      rows={6}
                      placeholder="# Título do Agente&#10;&#10;## O Que Este Agente Faz&#10;Explique de forma clara o objetivo...&#10;&#10;## Quando Usar&#10;Indique o momento ideal para invocar no chat..."
                      className="glass-input w-full p-4 rounded-xl text-[#081940] placeholder:text-[#52658B]/70 font-mono text-base md:text-sm custom-scrollbar"
                      required
                    />
                  </div>

                  {uploadStatus && (
                    <div
                      className={`p-3.5 rounded-2xl border text-xs font-semibold leading-relaxed ${
                        uploadStatus.type === 'success'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : uploadStatus.type === 'warning'
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-rose-300 bg-rose-50 text-rose-900'
                      }`}
                    >
                      {uploadStatus.message}
                    </div>
                  )}

                  <div className="pt-1">
                    <GlassCapsuleButton
                      type="submit"
                      variant="blue"
                      size="lg"
                      isLoading={isSavingManual}
                      icon={<FileText className="w-4 h-4" strokeWidth={2.2} />}
                      className="w-full"
                    >
                      {isSavingManual ? 'Gravando Agente...' : 'Salvar Agente (.md)'}
                    </GlassCapsuleButton>
                  </div>
                </form>
              </div>
            )}

            {activeTab === 'github' && (
              <div className="glass-panel p-5 sm:p-6 lg:p-7 space-y-5">
                <div className="flex items-start gap-3 pb-4 border-b border-[#0B1B3F]/[0.08]">
                  <div
                    className="w-11 h-11 rounded-2xl shrink-0 text-white shadow-[0_10px_22px_-6px_rgba(13,148,136,0.45)] ring-2 ring-white/80 flex items-center justify-center"
                    style={{
                      background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 55%, #2DD4BF 100%)',
                    }}
                  >
                    <GitPullRequest className="w-5 h-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-heading font-extrabold text-lg sm:text-xl text-[#081940]">
                      Importar de Repositório GitHub
                    </h2>
                    <p className="text-xs sm:text-sm text-[#4B5D82] leading-relaxed">
                      Cole a URL de um repositório ou arquivo <code className="font-mono font-bold text-[#0F766E]">.md</code> no GitHub para auditar a licença e gravar no Neon.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleImportGithub} className="space-y-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82] mb-1.5">
                      URL do Repositório GitHub
                    </label>
                    <input
                      type="text"
                      value={githubUrl}
                      onChange={(e) => setGithubUrl(e.target.value)}
                      placeholder="https://github.com/usuario/meu-agente"
                      className="glass-input w-full min-h-[44px] px-4 rounded-xl text-[#081940] placeholder:text-[#52658B]/70 text-base md:text-sm"
                      required
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82]">
                        Categoria
                      </label>
                      <span className="text-xs font-mono font-bold text-[#0F766E]">
                        {githubCategory === 'auto'
                          ? 'Detecção Automática'
                          : getCategoryMeta(githubCategory).label}
                      </span>
                    </div>
                    <select
                      value={githubCategory}
                      onChange={(e) => setGithubCategory(e.target.value)}
                      className="glass-input w-full min-h-[44px] px-4 rounded-xl text-[#081940] text-base md:text-sm font-semibold cursor-pointer"
                    >
                      <option value="auto">Auto-detectar por palavras-chave e tópicos</option>
                      {AGENT_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label} — {cat.description}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Superfície Violeta de Auditoria Inteligente (.projection-surface) */}
                  <div className="projection-surface p-4 text-xs text-[#312E81] space-y-1.5">
                    <span className="font-heading font-extrabold text-[#4C1D95] uppercase tracking-[0.11em] text-[10px] block">
                      Auditoria Automatizada &amp; Governança
                    </span>
                    <p className="leading-relaxed">
                      <strong>0% Risco Jurídico:</strong> Apenas licenças permissivas{' '}
                      <strong>MIT</strong> e <strong>Apache-2.0</strong> são autorizadas.
                    </p>
                    <p className="leading-relaxed">
                      <strong>Gravação Atômica:</strong> Valida a licença via API/arquivo e grava diretamente na tabela{' '}
                      <code className="font-mono font-bold text-[#6D28D9]">agents</code> do Neon PostgreSQL.
                    </p>
                  </div>

                  {githubStatus && (
                    <div
                      className={`p-3.5 rounded-2xl border text-xs font-semibold leading-relaxed ${
                        githubStatus.type === 'success'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : githubStatus.type === 'warning'
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-rose-300 bg-rose-50 text-rose-900'
                      }`}
                    >
                      {githubStatus.message}
                    </div>
                  )}

                  <div className="pt-1">
                    <GlassCapsuleButton
                      type="submit"
                      variant="emerald"
                      size="lg"
                      isLoading={isImporting}
                      icon={<GitPullRequest className="w-4 h-4" strokeWidth={2.2} />}
                      className="w-full"
                    >
                      {isImporting ? 'Auditando e Salvando...' : 'Auditar e Importar Agente'}
                    </GlassCapsuleButton>
                  </div>
                </form>
              </div>
            )}
          </section>
        )}

        {/* CATÁLOGO DE AGENTES */}
        {isCatalogTab && (
        <section className="space-y-4 sm:space-y-5">
          {/* Cabeçalho da Seção + Barra de Ações em Lote */}
          <div className="glass-panel p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {activeTab === 'favorites' && (
                  <Star className="w-5 h-5 text-[#D97706] fill-[#F59E0B] shrink-0" strokeWidth={2.2} />
                )}
                <h2 className="font-heading font-extrabold text-lg sm:text-xl text-[#081940] tracking-tight">
                  {activeTab === 'favorites' ? 'Agentes Favoritos' : 'Todos os Agentes'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold tabular-nums lining-nums bg-blue-600/10 text-[#1D4ED8] border border-blue-400/35 whitespace-nowrap">
                  {filteredAgents.length}
                  {filteredAgents.length !== catalogBaseAgents.length
                    ? ` de ${catalogBaseAgents.length}`
                    : ''}
                </span>
                {selectedCategory !== 'all' && (
                  <span className="text-xs font-bold text-[#4B5D82] whitespace-nowrap">
                    em {getCategoryMeta(selectedCategory).label}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-[#52658B]">
                <span className="font-semibold">
                  Invocação no chat:{' '}
                  <code className="font-mono font-bold text-[#2563EB]">/nome</code> ou via MCP
                </span>
                {isEnriching && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-900 border border-violet-300 text-[11px] font-bold whitespace-nowrap">
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" strokeWidth={2.2} />
                    Enriquecendo metadados...
                  </span>
                )}
                {isTranslating && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-300 text-[11px] font-bold whitespace-nowrap">
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" strokeWidth={2.2} />
                    Traduzindo {translatingCount} para pt-BR...
                  </span>
                )}
              </div>
            </div>

            {!loading && agents.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {filteredAgents.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleEnrichAgents({ force: true })}
                      disabled={isEnriching}
                      className="glossy-pill glossy-pill-violet h-10 px-3.5 text-xs gap-1.5"
                      title="Pesquisar no GitHub e atualizar criador e resumo útil nos cards"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 relative z-10 ${isEnriching ? 'animate-spin' : ''}`}
                        strokeWidth={2.2}
                      />
                      <span className="relative z-10 whitespace-nowrap">
                        {isEnriching ? 'Pesquisando...' : 'Enriquecer'}
                      </span>
                    </button>

                    <select
                      value={batchTargetCategory}
                      aria-label="Mover agentes visíveis para categoria"
                      onChange={(e) => {
                        const val = e.target.value;
                        setBatchTargetCategory(val);
                        if (val) {
                          handleBatchMoveCategory(val);
                          setBatchTargetCategory('');
                        }
                      }}
                      className="glass-input h-10 px-3.5 rounded-full text-base md:text-xs font-bold text-[#081940] cursor-pointer"
                    >
                      <option value="">Mover visíveis...</option>
                      {AGENT_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    if (
                      confirm(
                        'Deseja excluir todos os agentes cadastrados e deixar o catálogo limpo?'
                      )
                    ) {
                      setAgents([]);
                      saveToStorage([]);
                      showToast('Todos os agentes foram removidos.');
                      try {
                        await fetch('/api/agents?all=true', { method: 'DELETE' });
                        if (dbConnected) checkNeonStatus(false);
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  className="glossy-pill glossy-pill-red h-10 px-3.5 text-xs gap-1.5"
                  title="Excluir todos os agentes cadastrados"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                  <span className="relative z-10 whitespace-nowrap">Limpar Tudo</span>
                </button>
              </div>
            )}
          </div>

          {/* ESTADOS: LOADING / VAZIO / GRADE DE CARDS */}
          {loading ? (
            <div className="glass-panel p-12 text-center space-y-3">
              <Loader2 className="w-7 h-7 text-[#2563EB] animate-spin mx-auto" strokeWidth={2.2} />
              <p className="text-xs font-heading font-bold text-[#4B5D82]">
                Carregando catálogo de agentes do Hub...
              </p>
            </div>
          ) : agents.length === 0 ? (
            <div className="glass-panel p-10 sm:p-12 text-center space-y-4">
              <div
                className="w-14 h-14 rounded-2xl text-white flex items-center justify-center mx-auto ring-2 ring-white/80 shadow-[0_12px_24px_-8px_rgba(37,99,235,0.45)]"
                style={{
                  background: 'linear-gradient(135deg, #0F2B7B 0%, #2563EB 55%, #00D2FF 100%)',
                }}
              >
                <Bot className="w-7 h-7" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-heading font-extrabold text-lg text-[#081940]">
                  Catálogo Limpo e Pronto
                </h3>
                <p className="text-xs sm:text-sm text-[#4B5D82] max-w-md mx-auto leading-relaxed">
                  Nenhum agente cadastrado ainda. Suba seus arquivos{' '}
                  <code className="font-mono font-bold text-[#2563EB]">.md</code> ou importe repositórios do GitHub para começar.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('upload')}
                  className="glossy-pill glossy-pill-blue h-10 px-4 text-xs gap-1.5"
                >
                  <UploadCloud className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                  <span className="relative z-10 whitespace-nowrap">Subir .md</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('github')}
                  className="glossy-pill glossy-pill-emerald h-10 px-4 text-xs gap-1.5"
                >
                  <GitPullRequest className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                  <span className="relative z-10 whitespace-nowrap">Importar GitHub</span>
                </button>
              </div>
            </div>
          ) : activeTab === 'favorites' && favoriteCount === 0 ? (
            <div className="glass-panel p-10 sm:p-12 text-center space-y-4">
              <div
                className="w-14 h-14 rounded-2xl text-white flex items-center justify-center mx-auto ring-2 ring-white/80 shadow-[0_12px_24px_-8px_rgba(217,119,6,0.45)]"
                style={{
                  background: 'linear-gradient(135deg, #B45309 0%, #D97706 55%, #F59E0B 100%)',
                }}
              >
                <Star className="w-7 h-7 fill-white" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-heading font-extrabold text-lg text-[#081940]">
                  Nenhum Agente Favorito Ainda
                </h3>
                <p className="text-xs sm:text-sm text-[#4B5D82] max-w-md mx-auto leading-relaxed">
                  Clique na estrela de qualquer agente no catálogo para fixá-lo aqui. Sempre que você abrir o Hub, esta guia será exibida primeiro.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('all');
                    setSelectedCategory('all');
                    setSearchQuery('');
                  }}
                  className="glossy-pill glossy-pill-blue h-10 px-5 text-xs gap-1.5"
                >
                  <Bot className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                  <span className="relative z-10 whitespace-nowrap">
                    Explorar Todos ({agents.length})
                  </span>
                </button>
              </div>
            </div>
          ) : filteredAgents.length === 0 ? (
            <div className="glass-panel p-10 sm:p-12 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 text-[#4B5D82] flex items-center justify-center mx-auto">
                <Search className="w-7 h-7" strokeWidth={2} />
              </div>
              <div className="space-y-1">
                <h3 className="font-heading font-extrabold text-lg text-[#081940]">
                  Nenhum Agente Encontrado
                </h3>
                <p className="text-xs sm:text-sm text-[#4B5D82] max-w-md mx-auto leading-relaxed">
                  Não há agentes correspondentes aos filtros aplicados (Categoria: &ldquo;
                  {selectedCategory !== 'all' ? getCategoryMeta(selectedCategory).label : 'Todas'}
                  &rdquo;{searchQuery ? `, Busca: "${searchQuery}"` : ''}).
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSearchQuery('');
                  }}
                  className="glossy-pill glossy-pill-blue h-10 px-4 text-xs"
                >
                  Limpar Filtros ({catalogBaseAgents.length})
                </button>
                {activeTab === 'favorites' && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('all');
                      setSelectedCategory('all');
                    }}
                    className="glossy-pill glossy-pill-white h-10 px-4 text-xs"
                  >
                    Ver Todos ({agents.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
              {filteredAgents.map((agent) => {
                const isNeonSaved = agent.database === 'Neon PostgreSQL';
                const catMeta = getCategoryMeta(agent.category);
                const creatorUrl = agent.authorUrl || agent.sourceUrl || null;

                return (
                  <article
                    key={agent.name}
                    className={`glass-panel glass-panel-hover p-4 sm:p-5 pt-6 flex flex-col justify-between gap-4 min-w-0 overflow-hidden group ${catMeta.borderTint}`}
                  >
                    {/* Barra cromática superior da categoria */}
                    <div
                      aria-hidden="true"
                      className={`absolute inset-x-0 top-0 h-1.5 ${catMeta.topBarClass}`}
                    />
                    {/* Aurora difusa suave da categoria */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full blur-[50px]"
                      style={{ background: catMeta.auroraColor }}
                    />

                    <div className="relative z-10 space-y-3.5 min-w-0">
                      {/* Cabeçalho do Card: Ícone + Título + Ações inline */}
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="w-11 h-11 rounded-2xl shrink-0 mt-0.5 flex items-center justify-center shadow-[0_10px_22px_-6px_rgba(15,43,123,0.38)] ring-2 ring-white/80"
                          style={{ background: catMeta.iconGrad }}
                        >
                          {catMeta.largeIcon}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            {editingAgentName === agent.name ? (
                              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                <input
                                  type="text"
                                  value={editingTitle}
                                  onChange={(e) => setEditingTitle(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveTitle(agent.name);
                                    } else if (e.key === 'Escape') {
                                      handleCancelEditTitle();
                                    }
                                  }}
                                  autoFocus
                                  disabled={isSavingTitle}
                                  placeholder="Título do card"
                                  className="glass-input w-full min-w-0 h-9 px-2.5 rounded-xl text-base md:text-xs font-heading font-bold text-[#081940]"
                                  aria-label={`Editar título de ${agent.name}`}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveTitle(agent.name)}
                                  disabled={isSavingTitle}
                                  className="glossy-pill glossy-pill-emerald h-9 w-9 p-0 shrink-0"
                                  title="Salvar título"
                                  aria-label={`Salvar título de ${agent.name}`}
                                >
                                  {isSavingTitle ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin relative z-10" strokeWidth={2.2} />
                                  ) : (
                                    <Check className="w-3.5 h-3.5 relative z-10" strokeWidth={2.5} />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCancelEditTitle}
                                  disabled={isSavingTitle}
                                  className="glossy-pill glossy-pill-white h-9 w-9 p-0 shrink-0"
                                  title="Cancelar edição"
                                  aria-label="Cancelar edição"
                                >
                                  <X className="w-3.5 h-3.5 relative z-10" strokeWidth={2.2} />
                                </button>
                              </div>
                            ) : (
                              <>
                                <h3 className="font-heading font-extrabold text-sm sm:text-[15px] text-[#081940] leading-snug line-clamp-2 min-w-0 flex-1">
                                  {agent.title}
                                </h3>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFavorite(agent)}
                                    aria-pressed={Boolean(agent.isFavorite)}
                                    className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                                      agent.isFavorite
                                        ? 'bg-amber-500/15 text-[#D97706] ring-1 ring-amber-400/50 hover:bg-amber-500/25'
                                        : 'text-[#4B5D82] hover:text-[#D97706] hover:bg-amber-500/12'
                                    }`}
                                    title={
                                      agent.isFavorite
                                        ? 'Remover dos favoritos'
                                        : 'Adicionar aos favoritos'
                                    }
                                    aria-label={
                                      agent.isFavorite
                                        ? `Remover ${agent.name} dos favoritos`
                                        : `Adicionar ${agent.name} aos favoritos`
                                    }
                                  >
                                    <Star
                                      className={`w-3.5 h-3.5 ${
                                        agent.isFavorite ? 'fill-[#F59E0B] text-[#D97706]' : ''
                                      }`}
                                      strokeWidth={2.2}
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditTitle(agent)}
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#4B5D82] hover:text-[#2563EB] hover:bg-blue-500/10 transition-colors cursor-pointer shrink-0"
                                    title="Editar título"
                                    aria-label={`Editar título de ${agent.name}`}
                                  >
                                    <Pencil className="w-3.5 h-3.5" strokeWidth={2.2} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(agent.name)}
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#4B5D82] hover:text-[#E11D48] hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                                    title="Remover agente"
                                    aria-label={`Remover ${agent.name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" strokeWidth={2.2} />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#0A2463]/[0.07] text-[#0A2463] whitespace-nowrap">
                              {agent.chatCommand}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedCategory(
                                  selectedCategory === (agent.category || 'general')
                                    ? 'all'
                                    : agent.category || 'general'
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-heading font-extrabold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${catMeta.badgeClass}`}
                              title={`Filtrar por ${catMeta.label}`}
                            >
                              {catMeta.icon}
                              <span>{catMeta.label}</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Barra de Autoria e Licença (.glass-cell) */}
                      <div className="glass-cell flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[11px] min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <UserCheck className="w-3.5 h-3.5 text-[#2563EB] shrink-0" strokeWidth={2.2} />
                          <span className="text-[#52658B] font-semibold shrink-0">Criador:</span>
                          {creatorUrl ? (
                            <a
                              href={creatorUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="font-heading font-bold text-[#0A2463] hover:text-[#2563EB] hover:underline truncate inline-flex items-center gap-1 min-w-0"
                              title={`Abrir origem: ${creatorUrl}`}
                            >
                              <span className="truncate">{agent.author || 'Ver repositório'}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                            </a>
                          ) : (
                            <span className="font-heading font-bold text-[#081940] truncate">
                              {agent.author || 'Autor local'}
                            </span>
                          )}
                        </div>
                        {agent.license && (
                          <span className="px-2 py-0.5 rounded-full bg-teal-500/12 text-teal-900 border border-teal-400/45 text-[10px] font-mono font-bold whitespace-nowrap shrink-0">
                            {agent.license}
                          </span>
                        )}
                      </div>

                      {/* Para que serve */}
                      <div className="space-y-1 min-w-0">
                        <span
                          className={`block text-[10px] font-heading font-extrabold uppercase tracking-[0.11em] ${catMeta.accentTextClass}`}
                        >
                          Para que serve
                        </span>
                        <p className="text-[13px] text-[#0B1B3F] leading-relaxed line-clamp-3 font-medium">
                          {agent.whatItDoes}
                        </p>
                      </div>

                      {/* Quando usar */}
                      <div className="flex items-start gap-2 pt-2.5 border-t border-[#0B1B3F]/[0.07] min-w-0">
                        <Lightbulb
                          className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5"
                          strokeWidth={2.2}
                        />
                        <p className="text-xs text-[#4B5D82] leading-snug line-clamp-2 min-w-0">
                          <strong className="font-heading font-bold text-[#081940]">
                            Quando usar:{' '}
                          </strong>
                          {agent.whenToUse}
                        </p>
                      </div>

                      {/* Status discreto (Neon / Local + pt-BR) */}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#52658B]">
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isNeonSaved
                                ? 'bg-teal-500 shadow-[0_0_8px_rgba(20,184,166,0.75)]'
                                : 'bg-amber-500'
                            }`}
                          />
                          {isNeonSaved ? 'Salvo no Neon' : 'Cache Local'}
                        </span>
                        {agent.isTranslated && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/12 text-[#5B21B6] border border-violet-300/60 text-[10px] font-bold whitespace-nowrap">
                            <Languages className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                            pt-BR
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Rodapé do Card: Altura uniforme h-9 em 1 linha, zero quebra */}
                    <div className="relative z-10 pt-3 border-t border-[#0B1B3F]/[0.08] flex items-center justify-between gap-2 min-w-0">
                      <select
                        value={agent.category || 'general'}
                        onChange={(e) => handleUpdateCategory(agent.name, e.target.value)}
                        aria-label={`Categoria de ${agent.name}`}
                        title="Alterar categoria"
                        className="glass-input h-9 min-h-[36px] max-w-[148px] px-2.5 rounded-full text-base md:text-[11px] font-heading font-bold text-[#081940] cursor-pointer truncate min-w-0"
                      >
                        {AGENT_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewAgent(agent)}
                          className="glossy-pill glossy-pill-white h-9 w-9 p-0"
                          title="Ver detalhes e Markdown completo"
                          aria-label={`Ver detalhes de ${agent.name}`}
                        >
                          <Eye className="w-4 h-4 text-[#081940] relative z-10" strokeWidth={2.2} />
                        </button>

                        <button
                          type="button"
                          onClick={() => downloadMd(agent)}
                          className="glossy-pill glossy-pill-white h-9 w-9 p-0"
                          title="Baixar arquivo .md"
                          aria-label={`Baixar ${agent.fileName}`}
                        >
                          <Download className="w-4 h-4 text-[#081940] relative z-10" strokeWidth={2.2} />
                        </button>

                        <GlassCapsuleButton
                          variant={copiedId === agent.name ? 'emerald' : 'blue'}
                          size="sm"
                          onClick={() => copyToClipboard(agent.chatCommand, agent.name)}
                          icon={
                            copiedId === agent.name ? (
                              <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                            ) : (
                              <Copy className="w-3.5 h-3.5" strokeWidth={2.2} />
                            )
                          }
                        >
                          {copiedId === agent.name ? 'Copiado' : 'Copiar'}
                        </GlassCapsuleButton>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
        )}
      </main>

      {/* RODAPÉ EXECUTIVO (AppFooter DesignerOrbital) */}
      <footer className="border-t border-white/75 bg-white/45 backdrop-blur-md py-5 text-xs text-[#52658B] mt-8">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
          <span className="font-heading font-bold text-[#081940]">
            Antigravity Hub &middot; Icy Daylight Executive &amp; Frosted Orbital Glass
          </span>
          <div className="flex flex-wrap items-center justify-center gap-3 font-semibold">
            <button
              type="button"
              onClick={() => setShowMcpModal(true)}
              className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
            >
              Endpoint MCP
            </button>
            <span aria-hidden="true">&middot;</span>
            <button
              type="button"
              onClick={() => setShowNeonModal(true)}
              className="hover:text-[#2563EB] transition-colors cursor-pointer whitespace-nowrap"
            >
              Diagnóstico Neon
            </button>
            <span aria-hidden="true">&middot;</span>
            <a
              href="https://github.com/Mauthope/antigravity-hub"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#2563EB] transition-colors whitespace-nowrap"
            >
              GitHub (MIT)
            </a>
          </div>
        </div>
      </footer>

      {/* MODAL: PREVIEW DE MARKDOWN (Bottom-Sheet Mobile + Chrome Card Desktop) */}
      {previewAgent && (
        <div
          className="fixed inset-0 z-50 bg-[#061438]/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPreviewAgent(null)}
        >
          <div
            className="chrome-card w-full sm:max-w-3xl rounded-t-2xl sm:rounded-[26px] p-5 sm:p-6 bg-white/95 max-h-[92vh] flex flex-col gap-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#0B1B3F]/10">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-[#081940] leading-snug">
                    {previewAgent.title}
                  </h3>
                  <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-600/10 text-[#1D4ED8] border border-blue-400/35 whitespace-nowrap">
                    {previewAgent.chatCommand}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(() => {
                    const meta = getCategoryMeta(previewAgent.category);
                    return (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-heading font-extrabold border whitespace-nowrap ${meta.badgeClass}`}
                      >
                        {meta.icon}
                        <span>{meta.label}</span>
                      </span>
                    );
                  })()}
                  <select
                    value={previewAgent.category || 'general'}
                    onChange={(e) => handleUpdateCategory(previewAgent.name, e.target.value)}
                    aria-label="Alterar categoria"
                    className="glass-input h-8 px-2.5 rounded-full text-xs font-heading font-bold text-[#081940] cursor-pointer"
                  >
                    {AGENT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] font-mono text-[#52658B]">
                    {previewAgent.fileName}
                  </span>
                  {previewAgent.license && (
                    <span className="px-2 py-0.5 rounded-full bg-teal-500/12 text-teal-900 border border-teal-400/45 text-[10px] font-mono font-bold whitespace-nowrap">
                      {previewAgent.license}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#4B5D82]">
                  <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#2563EB] shrink-0" strokeWidth={2.2} />
                    <span>Criado por:</span>
                    {previewAgent.authorUrl || previewAgent.sourceUrl ? (
                      <a
                        href={previewAgent.authorUrl || previewAgent.sourceUrl || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="font-heading font-bold text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                      >
                        {previewAgent.author || 'Ver criador'}
                        <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                      </a>
                    ) : (
                      <strong className="font-heading text-[#081940]">
                        {previewAgent.author || 'Autor local'}
                      </strong>
                    )}
                  </span>
                  {previewAgent.sourceUrl && (
                    <a
                      href={previewAgent.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#0284C7] hover:underline font-heading font-bold"
                    >
                      Repositório Original
                      <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                    </a>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPreviewAgent(null)}
                className="glossy-pill glossy-pill-white min-h-[44px] min-w-[44px] p-0 shrink-0"
                aria-label="Fechar pré-visualização"
              >
                <X className="w-5 h-5 text-[#081940] relative z-10" strokeWidth={2.2} />
              </button>
            </div>

            <div className="glass-cell p-4 rounded-2xl space-y-2 text-xs sm:text-sm">
              <p className="text-[#0B1B3F] leading-relaxed">
                <strong className="font-heading font-extrabold text-[#0369A1]">
                  Para que serve:{' '}
                </strong>
                {previewAgent.whatItDoes}
              </p>
              <p className="text-[#4B5D82] leading-relaxed">
                <strong className="font-heading font-extrabold text-[#B45309]">
                  Quando usar:{' '}
                </strong>
                {previewAgent.whenToUse}
              </p>
            </div>

            <div className="flex-1 min-h-[180px] overflow-y-auto overscroll-contain p-4 rounded-2xl bg-[#F6F9FE] border border-[#C4D5F2]/80 font-mono text-xs text-[#0B1B3F] whitespace-pre-wrap leading-relaxed custom-scrollbar">
              {previewAgent.content}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-3 border-t border-[#0B1B3F]/10">
              <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(previewAgent)}
                  className={`glossy-pill min-h-[44px] px-4 text-xs gap-1.5 w-full sm:w-auto ${
                    previewAgent.isFavorite ? 'glossy-pill-amber' : 'glossy-pill-white'
                  }`}
                >
                  <Star
                    className={`w-3.5 h-3.5 shrink-0 relative z-10 ${
                      previewAgent.isFavorite ? 'fill-white' : 'text-[#D97706]'
                    }`}
                    strokeWidth={2.2}
                  />
                  <span className="relative z-10 whitespace-nowrap">
                    {previewAgent.isFavorite ? 'Favorito' : 'Favoritar'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleEnrichAgents({ names: [previewAgent.name], force: true })}
                  disabled={isEnriching}
                  className="glossy-pill glossy-pill-violet min-h-[44px] px-4 text-xs gap-1.5 w-full sm:w-auto"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 shrink-0 relative z-10 ${isEnriching ? 'animate-spin' : ''}`}
                    strokeWidth={2.2}
                  />
                  <span className="relative z-10 whitespace-nowrap">
                    {isEnriching ? 'Pesquisando...' : 'Atualizar Info'}
                  </span>
                </button>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadMd(previewAgent)}
                  className="glossy-pill glossy-pill-white min-h-[44px] px-4 text-xs gap-1.5 w-full sm:w-auto"
                >
                  <Download className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                  <span className="relative z-10 whitespace-nowrap">Baixar .md</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    copyToClipboard(previewAgent.content, 'modal');
                    setPreviewAgent(null);
                  }}
                  className="glossy-pill glossy-pill-blue min-h-[44px] px-5 text-xs gap-1.5 w-full sm:w-auto"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
                  <span className="relative z-10 whitespace-nowrap">Copiar Markdown</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DIAGNÓSTICO NEON POSTGRESQL */}
      {showNeonModal && (
        <div
          className="fixed inset-0 z-50 bg-[#061438]/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowNeonModal(false)}
        >
          <div
            className="chrome-card w-full sm:max-w-2xl rounded-t-2xl sm:rounded-[26px] p-5 sm:p-6 bg-white/95 max-h-[92vh] overflow-y-auto overscroll-contain custom-scrollbar space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#0B1B3F]/10">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-2xl shrink-0 text-white ring-2 ring-white/80 flex items-center justify-center shadow-[0_10px_22px_-6px_rgba(13,148,136,0.45)]"
                  style={{
                    background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 55%, #2DD4BF 100%)',
                  }}
                >
                  <Database className="w-5 h-5" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-[#081940] truncate">
                    Diagnóstico Neon PostgreSQL
                  </h3>
                  <span className="text-xs font-semibold text-[#52658B] block truncate">
                    Inspeção em tempo real da conexão, tabela e registros
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNeonModal(false)}
                className="glossy-pill glossy-pill-white min-h-[44px] min-w-[44px] p-0 shrink-0"
                aria-label="Fechar diagnóstico Neon"
              >
                <X className="w-5 h-5 text-[#081940] relative z-10" strokeWidth={2.2} />
              </button>
            </div>

            <div
              className={`p-4 rounded-2xl border text-xs space-y-3 ${
                dbConnected
                  ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                  : hasDbError
                  ? 'bg-rose-50/90 border-rose-200 text-rose-950'
                  : 'bg-amber-50/90 border-amber-200 text-amber-950'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-heading font-extrabold text-sm">
                  {dbConnected ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={2.2} />
                      <span>Conectado ao Neon PostgreSQL</span>
                    </>
                  ) : hasDbError ? (
                    <>
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={2.2} />
                      <span>Falha na Conexão SQL</span>
                    </>
                  ) : (
                    <>
                      <Database className="w-4 h-4 text-amber-600 shrink-0" strokeWidth={2.2} />
                      <span>DATABASE_URL Não Detectada</span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => checkNeonStatus(false)}
                    disabled={isCheckingDb || isSyncingDb}
                    className="glossy-pill glossy-pill-white h-9 px-3 text-xs gap-1.5"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 shrink-0 relative z-10 ${isCheckingDb ? 'animate-spin' : ''}`}
                      strokeWidth={2.2}
                    />
                    <span className="relative z-10 whitespace-nowrap">
                      {isCheckingDb ? 'Testando...' : 'Testar'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleForceInitAndSync}
                    disabled={isSyncingDb || isCheckingDb}
                    className="glossy-pill glossy-pill-emerald h-9 px-3 text-xs gap-1.5"
                  >
                    <Database
                      className={`w-3.5 h-3.5 shrink-0 relative z-10 ${isSyncingDb ? 'animate-pulse' : ''}`}
                      strokeWidth={2.2}
                    />
                    <span className="relative z-10 whitespace-nowrap">
                      {isSyncingDb ? 'Sincronizando...' : 'Sincronizar'}
                    </span>
                  </button>
                </div>
              </div>

              {dbDetails?.message && <p className="text-xs font-medium">{dbDetails.message}</p>}

              {dbDetails?.error && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 font-mono text-[11px] text-rose-900 break-all">
                  <strong>Detalhe Técnico:</strong> {dbDetails.error}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                <div className="glass-cell p-2.5 rounded-xl min-w-0">
                  <span className="block text-[10px] uppercase font-sans font-extrabold text-[#52658B]">
                    Variável
                  </span>
                  <span className="font-bold text-[#081940] truncate block">
                    {dbDetails?.envVarName || 'Nenhuma'}
                  </span>
                </div>
                <div className="glass-cell p-2.5 rounded-xl min-w-0">
                  <span className="block text-[10px] uppercase font-sans font-extrabold text-[#52658B]">
                    Database
                  </span>
                  <span className="font-bold text-[#081940] truncate block">
                    {dbDetails?.databaseName || '—'}
                  </span>
                </div>
                <div className="glass-cell p-2.5 rounded-xl min-w-0">
                  <span className="block text-[10px] uppercase font-sans font-extrabold text-[#52658B]">
                    Tabela agents
                  </span>
                  <span className="font-bold text-[#081940] truncate block">
                    {dbDetails?.tableExists ? 'Criada (OK)' : 'Pendente'}
                  </span>
                </div>
                <div className="glass-cell p-2.5 rounded-xl min-w-0">
                  <span className="block text-[10px] uppercase font-sans font-extrabold text-[#52658B]">
                    Registros
                  </span>
                  <span className="font-bold text-[#081940] tabular-nums lining-nums">
                    {dbDetails?.agentCount ?? 0}
                  </span>
                </div>
              </div>

              {dbDetails?.host && (
                <p className="text-[11px] font-mono text-[#4B5D82] truncate">
                  Host: {dbDetails.host}
                </p>
              )}
            </div>

            <div className="projection-surface p-3.5 text-xs text-[#312E81] space-y-1">
              <span className="font-heading font-extrabold text-[#4C1D95] block">
                Dica ao conferir a tabela no painel da Neon
              </span>
              <p className="leading-relaxed">
                No Neon, o projeto pode se chamar <code className="font-mono font-bold">agents_mpg</code>, enquanto o database padrão é{' '}
                <code className="font-mono font-bold">neondb</code>. Selecione exatamente o Database indicado acima na aba{' '}
                <strong>Tables</strong>.
              </p>
            </div>

            <div className="space-y-2.5 text-xs text-[#4B5D82]">
              <h4 className="font-heading font-extrabold text-sm text-[#081940]">
                Configuração na Vercel em 3 Passos
              </h4>
              <div className="glass-cell p-3.5 rounded-xl space-y-1">
                <span className="font-heading font-extrabold text-[#0369A1] block">
                  1. Copie a Connection String no Neon
                </span>
                <p>
                  Abra o projeto no Neon, clique em <strong>Connect</strong> e copie a URL{' '}
                  <code className="font-mono font-bold text-[#2563EB]">postgresql://...</code>.
                </p>
              </div>
              <div className="glass-cell p-3.5 rounded-xl space-y-1">
                <span className="font-heading font-extrabold text-[#0369A1] block">
                  2. Salve em Environment Variables na Vercel
                </span>
                <p>
                  Em <strong>Settings &gt; Environment Variables</strong>, adicione{' '}
                  <code className="font-mono font-bold text-[#0F766E]">DATABASE_URL</code>.
                </p>
              </div>
              <div className="glass-cell p-3.5 rounded-xl space-y-1">
                <span className="font-heading font-extrabold text-[#0369A1] block">
                  3. Faça Redeploy e clique em Sincronizar
                </span>
                <p>
                  Após concluir o Redeploy na Vercel, clique em <strong>Sincronizar</strong> acima para validar a tabela <code className="font-mono font-bold">agents</code>.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-[#0B1B3F]/10">
              <button
                type="button"
                onClick={() => setShowNeonModal(false)}
                className="glossy-pill glossy-pill-blue min-h-[44px] px-5 text-xs w-full sm:w-auto"
              >
                Fechar Diagnóstico
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GUIA DE GOVERNANÇA & CHAT */}
      {showAntigravityGuide && (
        <div
          className="fixed inset-0 z-50 bg-[#061438]/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowAntigravityGuide(false)}
        >
          <div
            className="chrome-card w-full sm:max-w-xl rounded-t-2xl sm:rounded-[26px] p-5 sm:p-6 bg-white/95 max-h-[92vh] overflow-y-auto overscroll-contain custom-scrollbar space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#0B1B3F]/10">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-2xl shrink-0 text-white ring-2 ring-white/80 flex items-center justify-center shadow-[0_10px_22px_-6px_rgba(15,43,123,0.45)]"
                  style={{
                    background: 'linear-gradient(135deg, #0F2B7B 0%, #2563EB 55%, #00D2FF 100%)',
                  }}
                >
                  <Terminal className="w-5 h-5" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-[#081940] truncate">
                    Governança &amp; Uso no Antigravity
                  </h3>
                  <span className="text-xs font-semibold text-[#52658B]">
                    Política 0% Risco Legal e invocação via MCP
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAntigravityGuide(false)}
                className="glossy-pill glossy-pill-white min-h-[44px] min-w-[44px] p-0 shrink-0"
                aria-label="Fechar guia"
              >
                <X className="w-5 h-5 text-[#081940] relative z-10" strokeWidth={2.2} />
              </button>
            </div>

            <div className="space-y-3 text-xs text-[#4B5D82]">
              <div className="glass-cell p-4 rounded-2xl space-y-1.5">
                <h4 className="font-heading font-extrabold text-sm text-[#081940]">
                  Auditoria de Licenças (MIT &amp; Apache-2.0)
                </h4>
                <p className="leading-relaxed">
                  Todo agente importado do GitHub passa por verificação automática da licença do repositório. Somente projetos sob <strong>MIT</strong> ou <strong>Apache-2.0</strong> são aceitos, eliminando risco jurídico no uso comercial.
                </p>
              </div>
              <div className="glass-cell p-4 rounded-2xl space-y-1.5">
                <h4 className="font-heading font-extrabold text-sm text-[#081940]">
                  Invocação no Chat via MCP
                </h4>
                <p className="leading-relaxed">
                  Com o plugin <code className="font-mono font-bold text-[#2563EB]">antigravity-hub</code> conectado, basta citar o agente (ex.: <code className="font-mono font-bold text-[#2563EB]">/designer-orbital</code>) que o Antigravity chama <code className="font-mono font-bold">get_agent</code> e aplica as diretrizes imediatamente.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-[#0B1B3F]/10">
              <button
                type="button"
                onClick={() => {
                  setShowAntigravityGuide(false);
                  setShowMcpModal(true);
                }}
                className="glossy-pill glossy-pill-violet min-h-[44px] px-4 text-xs w-full sm:w-auto"
              >
                Ver Config MCP
              </button>
              <button
                type="button"
                onClick={() => setShowAntigravityGuide(false)}
                className="glossy-pill glossy-pill-blue min-h-[44px] px-5 text-xs w-full sm:w-auto"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONEXÃO VIA SERVIDOR MCP */}
      {showMcpModal && (
        <div
          className="fixed inset-0 z-50 bg-[#061438]/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowMcpModal(false)}
        >
          <div
            className="chrome-card w-full sm:max-w-2xl rounded-t-2xl sm:rounded-[26px] p-5 sm:p-6 bg-white/95 max-h-[92vh] overflow-y-auto overscroll-contain custom-scrollbar space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#0B1B3F]/10">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-10 h-10 rounded-2xl shrink-0 text-white ring-2 ring-white/80 flex items-center justify-center shadow-[0_10px_22px_-6px_rgba(109,40,217,0.45)]"
                  style={{
                    background: 'linear-gradient(135deg, #4C1D95 0%, #6D28D9 55%, #A855F7 100%)',
                  }}
                >
                  <Cpu className="w-5 h-5" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-[#081940] truncate">
                    Conectar ao Antigravity via MCP
                  </h3>
                  <span className="text-xs font-semibold text-[#52658B]">
                    Model Context Protocol oficial (HTTP Remoto &amp; Local)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMcpModal(false)}
                className="glossy-pill glossy-pill-white min-h-[44px] min-w-[44px] p-0 shrink-0"
                aria-label="Fechar modal MCP"
              >
                <X className="w-5 h-5 text-[#081940] relative z-10" strokeWidth={2.2} />
              </button>
            </div>

            <div className="space-y-4 text-xs text-[#4B5D82]">
              <p className="leading-relaxed">
                Conecte o Hub como servidor MCP para que o Antigravity liste seus agentes, leia instruções{' '}
                <code className="font-mono font-bold text-[#2563EB]">.md</code>, salve novos agentes no Neon e importe do GitHub com auditoria de licença.
              </p>

              {/* Endpoint Remoto Vercel */}
              <div className="projection-surface p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-heading font-extrabold text-[#4C1D95] text-xs">
                    Endpoint HTTP Remoto (Recomendado)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(REMOTE_MCP_ENDPOINT, 'mcp-url')}
                    className="glossy-pill glossy-pill-violet h-8 px-3 text-[11px] gap-1"
                  >
                    <Copy className="w-3 h-3 shrink-0 relative z-10" strokeWidth={2.2} />
                    <span className="relative z-10 whitespace-nowrap">
                      {copiedId === 'mcp-url' ? 'Copiado' : 'Copiar URL'}
                    </span>
                  </button>
                </div>
                <code className="block p-2.5 rounded-xl bg-[#07163E] text-[#7DD3FC] font-mono text-[11px] break-all">
                  {REMOTE_MCP_ENDPOINT}
                </code>
              </div>

              {/* Config JSON */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-heading font-extrabold text-[#081940] flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#2563EB] shrink-0" strokeWidth={2.2} />
                    <span>Configuração em mcp_config.json</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const snippet = JSON.stringify(
                        {
                          mcpServers: {
                            'antigravity-hub': {
                              url: REMOTE_MCP_ENDPOINT,
                            },
                          },
                        },
                        null,
                        2
                      );
                      copyToClipboard(snippet, 'mcp-json');
                    }}
                    className="glossy-pill glossy-pill-white h-8 px-3 text-[11px] gap-1"
                  >
                    <Copy className="w-3 h-3 shrink-0 relative z-10" strokeWidth={2.2} />
                    <span className="relative z-10 whitespace-nowrap">
                      {copiedId === 'mcp-json' ? 'Copiado' : 'Copiar JSON'}
                    </span>
                  </button>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#07163E] text-sky-100 font-mono text-[11px] leading-relaxed overflow-x-auto border border-sky-400/20">
                  <pre>{`{
  "mcpServers": {
    "antigravity-hub": {
      "url": "${REMOTE_MCP_ENDPOINT}"
    }
  }
}`}</pre>
                </div>
              </div>

              {/* Instalação CLI */}
              <div className="glass-cell p-4 rounded-2xl space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-heading font-extrabold text-[#081940]">
                    Instalação Local via CLI (Opcional)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard('node dist/cli/index.js mcp install --global', 'cli-cmd')
                    }
                    className="glossy-pill glossy-pill-white h-8 px-3 text-[11px] gap-1"
                  >
                    <Copy className="w-3 h-3 shrink-0 relative z-10" strokeWidth={2.2} />
                    <span className="relative z-10 whitespace-nowrap">
                      {copiedId === 'cli-cmd' ? 'Copiado' : 'Copiar Comando'}
                    </span>
                  </button>
                </div>
                <div className="p-2.5 rounded-xl bg-[#07163E] text-[#7DD3FC] font-mono text-[11px] overflow-x-auto">
                  node dist/cli/index.js mcp install --global
                </div>
              </div>

              {/* Ferramentas MCP */}
              <div className="space-y-2">
                <span className="font-heading font-extrabold text-[#081940] block">
                  Ferramentas Disponíveis no Protocolo MCP
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="glass-cell p-3 rounded-xl">
                    <span className="font-mono font-bold text-[#2563EB] block">list_agents</span>
                    <span className="text-[#4B5D82]">
                      Lista todos os agentes salvos no Hub com resumo.
                    </span>
                  </div>
                  <div className="glass-cell p-3 rounded-xl">
                    <span className="font-mono font-bold text-[#2563EB] block">get_agent</span>
                    <span className="text-[#4B5D82]">
                      Obtém as instruções .md completas do agente.
                    </span>
                  </div>
                  <div className="glass-cell p-3 rounded-xl">
                    <span className="font-mono font-bold text-[#2563EB] block">save_agent</span>
                    <span className="text-[#4B5D82]">
                      Salva ou atualiza agentes no Neon direto pelo chat.
                    </span>
                  </div>
                  <div className="glass-cell p-3 rounded-xl">
                    <span className="font-mono font-bold text-[#2563EB] block">
                      import_agent_github
                    </span>
                    <span className="text-[#4B5D82]">
                      Audita (MIT/Apache-2.0) e importa do GitHub.
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-[#0B1B3F]/10">
              <button
                type="button"
                onClick={() => setShowMcpModal(false)}
                className="glossy-pill glossy-pill-blue min-h-[44px] px-5 text-xs w-full sm:w-auto"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
