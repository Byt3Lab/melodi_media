// @ts-nocheck
import { MelodiStore } from '/static/base/melodiJS/index.js';

const API_BASE = '/api/melodi_media';

function unwrapData(res: any, fallback: any = []): any {
  if (!res) return fallback;
  if (typeof res === 'object' && 'data' in res && res.data !== undefined) return res.data;
  return res;
}

function extractError(err: any, fallback: string): string {
  return err?.data?.error?.message || err?.response?.error?.message || err?.message || fallback;
}

export const store = new MelodiStore({
  state: {
    activeTab: 'all', // all | image | document | other
    stats: { total: 0, images: 0, documents: 0, total_size_bytes: 0 },
    items: [] as any[],
    search: '',
    sourceModuleFilter: '',
    loading: false,
    uploading: false,
    error: null as string | null,
  },

  mutations: {
    SET_TAB(state, tab: string) {
      state.activeTab = ['all', 'image', 'document', 'other'].includes(tab) ? tab : 'all';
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
  },

  actions: {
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

    async uploadFile({ commit, dispatch }: any, { formData, successMessage }: any) {
      const api = (window as any).melodi?.api;
      if (!api) return false;
      commit('SET_UPLOADING', true);
      commit('SET_ERROR', null);
      try {
        await api.upload(`${API_BASE}/media/upload`, formData, { notifyOnSuccess: successMessage });
        await dispatch('fetchAll');
        return true;
      } catch (err: any) {
        commit('SET_ERROR', extractError(err, 'Téléversement impossible.'));
        return false;
      } finally {
        commit('SET_UPLOADING', false);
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
        commit('SET_ERROR', extractError(err, 'Suppression impossible.'));
        return false;
      }
    },
  },
});
