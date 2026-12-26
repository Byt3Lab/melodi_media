// @ts-nocheck
import { MelodiStore } from '/static/base/melodiJS/index.js';

const API_BASE = '/api/melodi_media';
const VIEW_MODE_KEY = 'melodi:media:view_mode';

function unwrapData(res: any, fallback: any = []): any {
  if (!res) return fallback;
  if (typeof res === 'object' && 'data' in res && res.data !== undefined) return res.data;
  return res;
}

function unwrapMeta(res: any): any {
  if (res && typeof res === 'object' && res.meta && typeof res.meta === 'object') return res.meta;
  return null;
}

function extractError(err: any, fallback: string): string {
  return err?.data?.error?.message || err?.response?.error?.message || err?.message || fallback;
}

function loadSavedViewMode(): string {
  try {
    const v = window.localStorage.getItem(VIEW_MODE_KEY);
    if (v && ['list', 'grid', 'compact'].includes(v)) return v;
  } catch {
    // ignore
  }
  return 'grid';
}

function flattenTree(nodes: any[], expandedMap: Record<string, boolean>, depth = 0, out: any[] = []): any[] {
  for (const n of nodes || []) {
    const hasChildren = Array.isArray(n.children) && n.children.length > 0;
    const isExpanded = Boolean(expandedMap[n.path]);
    out.push({
      name: n.name,
      path: n.path,
      depth,
      file_count: Number(n.file_count || 0),
      direct_file_count: Number(n.direct_file_count || 0),
      total_size_bytes: Number(n.total_size_bytes || 0),
      hasChildren,
      expanded: isExpanded,
    });
    if (hasChildren && isExpanded) {
      flattenTree(n.children, expandedMap, depth + 1, out);
    }
  }
  return out;
}

function findImmediateSubfolders(tree: any[], currentPath: string): any[] {
  const clean = (currentPath || '').replace(/^\/+|\/+$/g, '');
  if (!clean) return tree || [];
  const segs = clean.split('/');
  let cur = tree || [];
  for (const seg of segs) {
    const found = cur.find((n: any) => n.name === seg);
    if (!found) return [];
    cur = found.children || [];
  }
  return cur;
}

function buildBreadcrumbs(currentPath: string): { name: string; path: string }[] {
  const clean = (currentPath || '').replace(/^\/+|\/+$/g, '');
  if (!clean) return [];
  const segs = clean.split('/');
  const out: { name: string; path: string }[] = [];
  let acc = '';
  for (const s of segs) {
    acc = acc ? `${acc}/${s}` : s;
    out.push({ name: s, path: acc });
  }
  return out;
}

function buildPageNumbers(page: number, totalPages: number): (number | string)[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: (number | string)[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  if (start > 2) pages.push('…');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push('…');
  pages.push(totalPages);
  return pages;
}

export const store = new MelodiStore({
  state: {
    activeSection: 'catalog', // catalog | explorer | trash
    activeTab: 'all', // all | image | video | audio | document | other
    viewMode: loadSavedViewMode(), // grid | list | compact
    providers: [] as any[],
    defaultBackend: 'local',
    selectedBackend: '', // initialisé sur defaultBackend dès fetchProviders()
    backendInitialized: false,
    activeBackend: 'local', // nom concret pour synchro/explorer/upload
    stats: { total: 0, images: 0, documents: 0, total_size_bytes: 0, trash_count: 0 },
    items: [] as any[],
    selectedIds: [] as string[],
    breakdown: null as any,
    auditResult: null as any,
    auditLoading: false,
    search: '',
    sourceModuleFilter: '',
    visibilityFilter: 'all', // all | public | private
    loading: false,
    uploading: false,
    error: null as string | null,
    // Pagination catalogue
    page: 1,
    perPage: 24,
    total: 0,
    totalPages: 1,
    pageStart: 0,
    pageEnd: 0,
    pageNumbers: [1] as (number | string)[],
    // Arborescence des dossiers
    folderTree: [] as any[],
    flatTreeNodes: [] as any[],
    expandedPaths: {} as Record<string, boolean>,
    currentPath: '', // '' = racine (tous dossiers)
    breadcrumbs: [] as { name: string; path: string }[],
    currentSubfolders: [] as any[],
    includeSubfolders: false, // false = mode explorateur (fichiers directs + cartes sous-dossiers)
    treeTotalFiles: 0,
    treeLoading: false,
    mobileTreeOpen: false,
    // Explorer le fournisseur (disque / bucket)
    explorerItems: [] as any[],
    explorerPrefix: '',
    explorerNextCursor: null as string | null,
    explorerSupported: true,
    explorerLoading: false,
    syncing: false,
    syncSummary: null as string | null,
    activeMigrationJob: null as any,
    migrationJobs: [] as any[],
    migrationSubmitting: false,
  },

  mutations: {
    SET_SECTION(state, section: string) {
      state.activeSection = ['catalog', 'explorer', 'trash'].includes(section) ? section : 'catalog';
      state.selectedIds = [];
      state.page = 1;
    },
    TOGGLE_SELECT_ID(state, id: string) {
      const idx = state.selectedIds.indexOf(id);
      if (idx >= 0) {
        state.selectedIds = state.selectedIds.filter((x: string) => x !== id);
      } else {
        state.selectedIds = [...state.selectedIds, id];
      }
    },
    SELECT_ALL_CURRENT(state) {
      const allIds = (state.items || []).map((m: any) => String(m.id)).filter(Boolean);
      const allSelected = allIds.length > 0 && allIds.every((id: string) => state.selectedIds.includes(id));
      state.selectedIds = allSelected ? [] : allIds;
    },
    CLEAR_SELECTION(state) {
      state.selectedIds = [];
    },
    SET_BREAKDOWN(state, data: any) {
      state.breakdown = data || null;
    },
    SET_AUDIT_RESULT(state, data: any) {
      state.auditResult = data || null;
    },
    SET_AUDIT_LOADING(state, flag: boolean) {
      state.auditLoading = Boolean(flag);
    },
    SET_TAB(state, tab: string) {
      state.activeTab = ['all', 'image', 'video', 'audio', 'document', 'other'].includes(tab) ? tab : 'all';
      state.page = 1;
    },
    SET_VIEW_MODE(state, mode: string) {
      if (['grid', 'list', 'compact'].includes(mode)) {
        state.viewMode = mode;
        try {
          window.localStorage.setItem(VIEW_MODE_KEY, mode);
        } catch {
          // ignore
        }
      }
    },
    SET_PROVIDERS(state, payload: any) {
      const list = Array.isArray(payload?.providers) ? payload.providers : [];
      state.providers = list.length ? list : [{ id: 'local', name: 'Stockage Local', is_default: true }];
      state.defaultBackend = payload?.default_id || 'local';
      if (!state.backendInitialized || !state.selectedBackend) {
        state.selectedBackend = state.defaultBackend;
        state.backendInitialized = true;
      }
      state.activeBackend = state.selectedBackend !== 'all' ? state.selectedBackend : state.defaultBackend;
    },
    SET_SELECTED_BACKEND(state, backend: string) {
      state.selectedBackend = backend || state.defaultBackend || 'local';
      state.backendInitialized = true;
      state.activeBackend = state.selectedBackend !== 'all' ? state.selectedBackend : state.defaultBackend || 'local';
      state.page = 1;
      state.currentPath = '';
      state.breadcrumbs = [];
    },
    SET_STATS(state, stats: any) {
      state.stats = {
        total: Number(stats?.total || 0),
        images: Number(stats?.images || 0),
        documents: Number(stats?.documents || 0),
        total_size_bytes: Number(stats?.total_size_bytes || 0),
        trash_count: Number(stats?.trash_count || 0),
      };
    },
    SET_ITEMS(state, { items, meta }: any) {
      state.items = Array.isArray(items) ? items : [];
      const total = Number(meta?.total ?? state.items.length);
      const limit = Number(meta?.limit ?? state.perPage);
      const page = Number(meta?.page ?? state.page);
      const totalPages = Math.max(1, Number(meta?.total_pages ?? Math.ceil(total / Math.max(1, limit))));
      state.total = total;
      state.page = Math.min(page, totalPages);
      state.totalPages = totalPages;
      state.pageStart = total === 0 ? 0 : (state.page - 1) * limit + 1;
      state.pageEnd = Math.min(total, state.page * limit);
      state.pageNumbers = buildPageNumbers(state.page, totalPages);
    },
    SET_PAGE(state, page: number) {
      const next = Math.max(1, Math.min(Number(page || 1), state.totalPages || 1));
      state.page = next;
    },
    SET_PER_PAGE(state, perPage: number) {
      const val = [12, 24, 48, 100].includes(Number(perPage)) ? Number(perPage) : 24;
      state.perPage = val;
      state.page = 1;
    },
    SET_FOLDER_TREE(state, data: any) {
      state.folderTree = Array.isArray(data?.tree) ? data.tree : [];
      state.treeTotalFiles = Number(data?.total_files || 0);
      state.flatTreeNodes = flattenTree(state.folderTree, state.expandedPaths);
      state.currentSubfolders = findImmediateSubfolders(state.folderTree, state.currentPath);
    },
    SET_TREE_LOADING(state, flag: boolean) {
      state.treeLoading = Boolean(flag);
    },
    TOGGLE_EXPAND_PATH(state, path: string) {
      const next = { ...state.expandedPaths };
      next[path] = !next[path];
      state.expandedPaths = next;
      state.flatTreeNodes = flattenTree(state.folderTree, state.expandedPaths);
    },
    SET_CURRENT_PATH(state, path: string) {
      const clean = (path || '').replace(/^\/+|\/+$/g, '');
      state.currentPath = clean;
      state.page = 1;
      state.breadcrumbs = buildBreadcrumbs(clean);
      // Déplier automatiquement les ancêtres dans l'arbre
      if (clean) {
        const nextExpanded = { ...state.expandedPaths };
        const segs = clean.split('/');
        let acc = '';
        for (const s of segs) {
          acc = acc ? `${acc}/${s}` : s;
          nextExpanded[acc] = true;
        }
        state.expandedPaths = nextExpanded;
        state.flatTreeNodes = flattenTree(state.folderTree, state.expandedPaths);
      }
      state.currentSubfolders = findImmediateSubfolders(state.folderTree, clean);
    },
    SET_INCLUDE_SUBFOLDERS(state, flag: boolean) {
      state.includeSubfolders = Boolean(flag);
      state.page = 1;
    },
    TOGGLE_MOBILE_TREE(state) {
      state.mobileTreeOpen = !state.mobileTreeOpen;
    },
    SET_SEARCH(state, val: string) {
      state.search = val || '';
      state.page = 1;
    },
    SET_SOURCE_FILTER(state, val: string) {
      state.sourceModuleFilter = val || '';
      state.page = 1;
    },
    SET_VISIBILITY_FILTER(state, val: string) {
      state.visibilityFilter = ['all', 'public', 'private'].includes(val) ? val : 'all';
      state.page = 1;
    },
    SET_LOADING(state, flag: boolean) {
      state.loading = Boolean(flag);
    },
    SET_UPLOADING(state, flag: boolean) {
      state.uploading = Boolean(flag);
    },
    SET_ERROR(state, err: string | null) {
      state.error = err;
    },
    SET_EXPLORER_LOADING(state, flag: boolean) {
      state.explorerLoading = Boolean(flag);
    },
    SET_EXPLORER_PREFIX(state, prefix: string) {
      state.explorerPrefix = (prefix || '').replace(/^\/+|\/+$/g, '');
    },
    SET_EXPLORER_DATA(state, { items, nextCursor, supported, append }: any) {
      state.explorerSupported = supported !== false;
      const arr = Array.isArray(items) ? items : [];
      state.explorerItems = append ? [...state.explorerItems, ...arr] : arr;
      state.explorerNextCursor = nextCursor || null;
    },
    SET_SYNCING(state, flag: boolean) {
      state.syncing = Boolean(flag);
    },
    SET_SYNC_SUMMARY(state, msg: string | null) {
      state.syncSummary = msg;
    },
    SET_ACTIVE_MIGRATION(state, job: any) {
      state.activeMigrationJob = job || null;
    },
    SET_MIGRATION_JOBS(state, jobs: any[]) {
      state.migrationJobs = Array.isArray(jobs) ? jobs : [];
    },
    SET_MIGRATION_SUBMITTING(state, flag: boolean) {
      state.migrationSubmitting = Boolean(flag);
    },
  },

  actions: {
    async fetchProviders({ commit }: any) {
      const api = (window as any).melodi?.api;
      if (!api) return;
      try {
        const res = await api.get(`${API_BASE}/storage/providers`, { notifyOnError: false });
        commit('SET_PROVIDERS', unwrapData(res, {}));
      } catch {
        commit('SET_PROVIDERS', {});
      }
    },

    async fetchFolderTree({ state, commit }: any) {
      const api = (window as any).melodi?.api;
      if (!api) return;
      commit('SET_TREE_LOADING', true);
      try {
        const params = new URLSearchParams();
        if (state.activeTab !== 'all') params.set('media_type', state.activeTab);
        if (state.search.trim()) params.set('search', state.search.trim());
        if (state.sourceModuleFilter.trim()) params.set('source_module', state.sourceModuleFilter.trim());
        if (state.selectedBackend && state.selectedBackend !== 'all') {
          params.set('storage_backend', state.selectedBackend);
        }
        if (state.visibilityFilter && state.visibilityFilter !== 'all') {
          params.set('visibility', state.visibilityFilter);
        }
        const res = await api.get(`${API_BASE}/folders/tree?${params.toString()}`, { notifyOnError: false });
        commit('SET_FOLDER_TREE', unwrapData(res, {}));
      } catch {
        commit('SET_FOLDER_TREE', { tree: [], total_files: 0 });
      } finally {
        commit('SET_TREE_LOADING', false);
      }
    },

    async fetchAll({ state, commit, dispatch }: any, { refreshTree = true } = {}) {
      const api = (window as any).melodi?.api;
      if (!api) return;
      commit('SET_LOADING', true);
      commit('SET_ERROR', null);
      try {
        const params = new URLSearchParams({
          limit: String(state.perPage || 24),
          page: String(state.page || 1),
        });
        if (state.activeTab !== 'all') params.set('media_type', state.activeTab);
        if (state.search.trim()) params.set('search', state.search.trim());
        if (state.sourceModuleFilter.trim()) params.set('source_module', state.sourceModuleFilter.trim());
        if (state.selectedBackend && state.selectedBackend !== 'all') {
          params.set('storage_backend', state.selectedBackend);
        }
        if (state.visibilityFilter && state.visibilityFilter !== 'all') {
          params.set('visibility', state.visibilityFilter);
        }
        if (state.activeSection === 'trash') {
          params.set('only_deleted', '1');
        }
        if (state.currentPath && state.activeSection !== 'trash') {
          params.set('path_prefix', state.currentPath);
          if (!state.includeSubfolders && !state.search.trim()) {
            params.set('direct_only', '1');
          }
        } else if (!state.includeSubfolders && !state.search.trim() && state.folderTree.length > 0) {
          // À la racine en mode explorateur, si l'utilisateur veut uniquement les fichiers racine :
          // on laisse récursif à la racine (Tous les fichiers) pour que la vue initiale ne soit jamais vide
        }

        const statsParams = new URLSearchParams();
        if (state.selectedBackend && state.selectedBackend !== 'all') {
          statsParams.set('storage_backend', state.selectedBackend);
        }
        const statsUrl = statsParams.toString() ? `${API_BASE}/stats?${statsParams.toString()}` : `${API_BASE}/stats`;
        const tasks: Promise<any>[] = [
          api.get(statsUrl, { notifyOnError: false }),
          api.get(`${API_BASE}/media?${params.toString()}`, { notifyOnError: false }),
        ];
        if (refreshTree) {
          tasks.push(dispatch('fetchFolderTree'));
        }
        const [statsRes, listRes] = await Promise.all(tasks);
        commit('SET_STATS', unwrapData(statsRes, {}));
        commit('SET_ITEMS', { items: unwrapData(listRes, []), meta: unwrapMeta(listRes) });
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Erreur lors du chargement de la médiathèque.'));
      } finally {
        commit('SET_LOADING', false);
      }
    },

    async fetchExplorer({ state, commit }: any, { append = false } = {}) {
      const api = (window as any).melodi?.api;
      if (!api) return;
      commit('SET_EXPLORER_LOADING', true);
      commit('SET_ERROR', null);
      try {
        const backend = state.activeBackend || 'local';
        const params = new URLSearchParams({ backend, limit: '50', delimiter: '/' });
        if (state.explorerPrefix.trim()) params.set('prefix', state.explorerPrefix.trim());
        if (append && state.explorerNextCursor) params.set('cursor', state.explorerNextCursor);

        const res = await api.get(`${API_BASE}/storage/objects?${params.toString()}`, { notifyOnError: false });
        const data = unwrapData(res, {});
        commit('SET_EXPLORER_DATA', {
          items: data.items || [],
          nextCursor: data.next_cursor || null,
          supported: data.supports_list_objects !== false,
          append,
        });
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Impossible d’explorer le fournisseur de stockage.'));
      } finally {
        commit('SET_EXPLORER_LOADING', false);
      }
    },

    async createFolder({ state, commit, dispatch }: any, folderName: string) {
      const api = (window as any).melodi?.api;
      if (!api || !folderName.trim()) return false;
      commit('SET_ERROR', null);
      try {
        const basePrefix = state.activeSection === 'explorer' ? state.explorerPrefix : state.currentPath;
        const fullPath = basePrefix ? `${basePrefix}/${folderName.trim()}` : folderName.trim();
        await api.post(
          `${API_BASE}/storage/folders`,
          { path_dir: fullPath, backend: state.activeBackend || 'local' },
          { notifyOnSuccess: `Dossier « ${fullPath} » créé.` }
        );
        if (state.activeSection === 'explorer') {
          await dispatch('fetchExplorer', { append: false });
        } else {
          await dispatch('fetchFolderTree');
        }
        return true;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Impossible de créer le dossier.'));
        return false;
      }
    },

    async importProviderObject({ state, commit, dispatch }: any, obj: any) {
      const api = (window as any).melodi?.api;
      if (!api || !obj) return false;
      commit('SET_ERROR', null);
      try {
        const backend = obj.storage_backend || state.activeBackend || 'local';
        await api.post(
          `${API_BASE}/storage/import-object`,
          {
            backend,
            filename: obj.filename,
            path_dir: obj.path_dir || '',
            folder: obj.path_dir || 'imported',
            source_module: 'melodi_media',
          },
          { notifyOnSuccess: `« ${obj.filename} » importé dans la Médiathèque.` }
        );
        await Promise.all([dispatch('fetchAll'), dispatch('fetchExplorer', { append: false })]);
        return true;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Import impossible.'));
        return false;
      }
    },

    async deleteMedia({ commit, dispatch }: any, { id, permanent = false, successMessage }: any) {
      const api = (window as any).melodi?.api;
      if (!api) return false;
      commit('SET_ERROR', null);
      try {
        const permFlag = permanent ? '1' : '0';
        await api.delete(`${API_BASE}/media/${encodeURIComponent(id)}?permanent=${permFlag}`, {
          notifyOnSuccess: successMessage || (permanent ? 'Fichier supprimé définitivement.' : 'Fichier déplacé dans la corbeille.'),
        });
        commit('CLEAR_SELECTION');
        await dispatch('fetchAll');
        return true;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Suppression refusée ou impossible.'));
        return false;
      }
    },

    async restoreMedia({ commit, dispatch }: any, id: string) {
      const api = (window as any).melodi?.api;
      if (!api || !id) return false;
      commit('SET_ERROR', null);
      try {
        await api.post(`${API_BASE}/media/${encodeURIComponent(id)}/restore`, {}, { notifyOnSuccess: 'Fichier restauré.' });
        await dispatch('fetchAll');
        return true;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Restauration impossible.'));
        return false;
      }
    },

    async purgeTrash({ state, commit, dispatch }: any, { olderThanDays = null } = {}) {
      const api = (window as any).melodi?.api;
      if (!api) return false;
      commit('SET_ERROR', null);
      try {
        const body: Record<string, any> = {};
        if (olderThanDays !== null) body.older_than_days = olderThanDays;
        if (state.selectedBackend && state.selectedBackend !== 'all') body.storage_backend = state.selectedBackend;
        await api.post(`${API_BASE}/trash/purge`, body, { notifyOnSuccess: 'Corbeille vidée.' });
        commit('CLEAR_SELECTION');
        await dispatch('fetchAll');
        return true;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Impossible de vider la corbeille.'));
        return false;
      }
    },

    async executeBulkAction({ state, commit, dispatch }: any, payload: { action: string; visibility?: string; folder?: string }) {
      const api = (window as any).melodi?.api;
      if (!api || !state.selectedIds.length) return null;
      commit('SET_ERROR', null);
      try {
        const res = await api.post(
          `${API_BASE}/media/bulk`,
          { ...payload, media_ids: state.selectedIds },
          { notifyOnSuccess: 'Action en lot exécutée.' }
        );
        commit('CLEAR_SELECTION');
        await dispatch('fetchAll');
        return unwrapData(res, null);
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Action en lot impossible.'));
        return null;
      }
    },

    async createShareLink(_ctx: any, { id, expiresIn = 3600 }: { id: string; expiresIn?: number }) {
      const api = (window as any).melodi?.api;
      if (!api || !id) return null;
      const res = await api.post(`${API_BASE}/media/${encodeURIComponent(id)}/share`, { expires_in: expiresIn }, { notifyOnError: false });
      return unwrapData(res, null);
    },

    async fetchBreakdown({ commit }: any) {
      const api = (window as any).melodi?.api;
      if (!api) return null;
      try {
        const res = await api.get(`${API_BASE}/storage/breakdown`, { notifyOnError: false });
        const data = unwrapData(res, null);
        commit('SET_BREAKDOWN', data);
        return data;
      } catch {
        return null;
      }
    },

    async runAudit({ state, commit }: any) {
      const api = (window as any).melodi?.api;
      if (!api) return null;
      commit('SET_AUDIT_LOADING', true);
      try {
        const backend = state.activeBackend || state.defaultBackend || 'local';
        const res = await api.get(`${API_BASE}/storage/audit?backend=${encodeURIComponent(backend)}`, { notifyOnError: false });
        const data = unwrapData(res, null);
        commit('SET_AUDIT_RESULT', data);
        return data;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Audit d’intégrité impossible.'));
        return null;
      } finally {
        commit('SET_AUDIT_LOADING', false);
      }
    },

    async toggleVisibility({ commit, dispatch }: any, { id, isPublic }: { id: string; isPublic: boolean }) {
      const api = (window as any).melodi?.api;
      if (!api || !id) return null;
      commit('SET_ERROR', null);
      try {
        const res = await api.post(
          `${API_BASE}/media/${encodeURIComponent(id)}/visibility`,
          { is_public: Boolean(isPublic), visibility: isPublic ? 'public' : 'private' },
          { notifyOnSuccess: isPublic ? 'Fichier passé en statut Public.' : 'Fichier passé en statut Privé.' }
        );
        const updated = unwrapData(res, null);
        await dispatch('fetchAll');
        return updated;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Impossible de modifier la visibilité.'));
        return null;
      }
    },

    async syncProvider({ state, commit, dispatch }: any, { pruneMissing = false } = {}) {
      const api = (window as any).melodi?.api;
      if (!api) return false;
      commit('SET_SYNCING', true);
      commit('SET_ERROR', null);
      commit('SET_SYNC_SUMMARY', null);
      try {
        const backend = state.activeBackend || 'local';
        const res = await api.post(
          `${API_BASE}/storage/sync`,
          {
            backend,
            prefix: state.explorerPrefix || '',
            prune_missing: Boolean(pruneMissing),
            background: false,
          },
          { notifyOnError: false }
        );
        const data = unwrapData(res, {});
        if (data.async) {
          commit('SET_SYNC_SUMMARY', `Synchronisation lancée en arrière-plan (tâche ${data.task_id}).`);
        } else {
          commit(
            'SET_SYNC_SUMMARY',
            `Synchro « ${data.backend || backend} » terminée : ${data.scanned || 0} scanné(s), ${data.imported || 0} nouvellement suivi(s), ${data.already_tracked || 0} déjà suivi(s).`
          );
        }
        await dispatch('fetchAll');
        if (state.activeSection === 'explorer') {
          await dispatch('fetchExplorer', { append: false });
        }
        return true;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Synchronisation du fournisseur impossible.'));
        return false;
      } finally {
        commit('SET_SYNCING', false);
      }
    },

    async createMigrationJob({ commit }: any, payload: any) {
      const api = (window as any).melodi?.api;
      if (!api) return null;
      commit('SET_MIGRATION_SUBMITTING', true);
      commit('SET_ERROR', null);
      try {
        const res = await api.post('/api/base/storage/migrations', payload, { notifyOnError: false });
        const job = unwrapData(res, null);
        commit('SET_ACTIVE_MIGRATION', job);
        return job;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Impossible de démarrer le transfert inter-providers.'));
        return null;
      } finally {
        commit('SET_MIGRATION_SUBMITTING', false);
      }
    },

    async fetchMigrationJob({ commit, dispatch }: any, jobId: string) {
      const api = (window as any).melodi?.api;
      if (!api || !jobId) return null;
      try {
        const res = await api.get(`/api/base/storage/migrations/${encodeURIComponent(jobId)}`, { notifyOnError: false });
        const job = unwrapData(res, null);
        commit('SET_ACTIVE_MIGRATION', job);
        if (job && ['completed', 'completed_with_errors'].includes(job.status)) {
          await dispatch('fetchAll');
        }
        return job;
      } catch {
        return null;
      }
    },

    async controlMigrationJob({ commit }: any, { jobId, action }: { jobId: string; action: 'pause' | 'resume' | 'cancel' }) {
      const api = (window as any).melodi?.api;
      if (!api || !jobId) return null;
      try {
        const res = await api.post(`/api/base/storage/migrations/${encodeURIComponent(jobId)}/${action}`, {}, { notifyOnError: false });
        const job = unwrapData(res, null);
        commit('SET_ACTIVE_MIGRATION', job);
        return job;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, `Action ${action} impossible.`));
        return null;
      }
    },
  },
});
