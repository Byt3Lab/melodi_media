// @ts-nocheck
import { MelodiStore } from '/static/base/melodiJS/index.js';

const API_BASE = '/api/melodi_media';
const VIEW_MODE_KEY = 'melodi:media:view_mode';

function unwrapData(res: any, fallback: any = []): any {
  if (!res) return fallback;
  if (typeof res === 'object' && 'data' in res && res.data !== undefined) return res.data;
  return res;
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

export const store = new MelodiStore({
  state: {
    activeSection: 'catalog', // catalog | explorer
    activeTab: 'all', // all | image | video | audio | document | other
    viewMode: loadSavedViewMode(), // grid | list | compact
    providers: [] as any[],
    defaultBackend: 'local',
    selectedBackend: 'all', // all | local | s3 | ...
    stats: { total: 0, images: 0, documents: 0, total_size_bytes: 0 },
    items: [] as any[],
    search: '',
    sourceModuleFilter: '',
    loading: false,
    uploading: false,
    error: null as string | null,
    // Explorer le fournisseur (disque / bucket)
    explorerItems: [] as any[],
    explorerPrefix: '',
    explorerNextCursor: null as string | null,
    explorerSupported: true,
    explorerLoading: false,
    syncing: false,
    syncSummary: null as string | null,
  },

  mutations: {
    SET_SECTION(state, section: string) {
      state.activeSection = section === 'explorer' ? 'explorer' : 'catalog';
    },
    SET_TAB(state, tab: string) {
      state.activeTab = ['all', 'image', 'video', 'audio', 'document', 'other'].includes(tab) ? tab : 'all';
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
    },
    SET_SELECTED_BACKEND(state, backend: string) {
      state.selectedBackend = backend || 'all';
    },
    SET_STATS(state, stats: any) {
      state.stats = {
        total: Number(stats?.total || 0),
        images: Number(stats?.images || 0),
        documents: Number(stats?.documents || 0),
        total_size_bytes: Number(stats?.total_size_bytes || 0),
      };
    },
    SET_ITEMS(state, items: any[]) {
      state.items = Array.isArray(items) ? items : [];
    },
    SET_SEARCH(state, val: string) {
      state.search = val || '';
    },
    SET_SOURCE_FILTER(state, val: string) {
      state.sourceModuleFilter = val || '';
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
      state.explorerPrefix = prefix || '';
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

    async fetchAll({ state, commit }: any) {
      const api = (window as any).melodi?.api;
      if (!api) return;
      commit('SET_LOADING', true);
      commit('SET_ERROR', null);
      try {
        const params = new URLSearchParams({ limit: '200' });
        if (state.activeTab !== 'all') params.set('media_type', state.activeTab);
        if (state.search.trim()) params.set('search', state.search.trim());
        if (state.sourceModuleFilter.trim()) params.set('source_module', state.sourceModuleFilter.trim());
        if (state.selectedBackend && state.selectedBackend !== 'all') {
          params.set('storage_backend', state.selectedBackend);
        }

        const [statsRes, listRes] = await Promise.all([
          api.get(`${API_BASE}/stats`, { notifyOnError: false }),
          api.get(`${API_BASE}/media?${params.toString()}`, { notifyOnError: false }),
        ]);
        commit('SET_STATS', unwrapData(statsRes, {}));
        commit('SET_ITEMS', unwrapData(listRes, []));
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
        const backend = state.selectedBackend !== 'all' ? state.selectedBackend : state.defaultBackend || 'local';
        const params = new URLSearchParams({ backend, limit: '50' });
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

    async importProviderObject({ state, commit, dispatch }: any, obj: any) {
      const api = (window as any).melodi?.api;
      if (!api || !obj) return false;
      commit('SET_ERROR', null);
      try {
        const backend = obj.storage_backend || (state.selectedBackend !== 'all' ? state.selectedBackend : state.defaultBackend);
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

    async deleteMedia({ commit, dispatch }: any, { id, successMessage }: any) {
      const api = (window as any).melodi?.api;
      if (!api) return false;
      commit('SET_ERROR', null);
      try {
        await api.delete(`${API_BASE}/media/${encodeURIComponent(id)}`, { notifyOnSuccess: successMessage });
        await dispatch('fetchAll');
        return true;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Suppression refusée ou impossible.'));
        return false;
      }
    },

    async syncProvider({ state, commit, dispatch }: any, { pruneMissing = false } = {}) {
      const api = (window as any).melodi?.api;
      if (!api) return false;
      commit('SET_SYNCING', true);
      commit('SET_ERROR', null);
      commit('SET_SYNC_SUMMARY', null);
      try {
        const backend = state.selectedBackend !== 'all' ? state.selectedBackend : state.defaultBackend || 'local';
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
  },
});
