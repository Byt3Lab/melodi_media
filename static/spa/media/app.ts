// @ts-nocheck
import { createApp } from '/static/base/melodiJS/index.js';
import { store } from './store.js';
import { router } from './router.js';

function loadLabels(): Record<string, string> {
  const el = document.getElementById('melodi-media-i18n');
  if (!el) return {};
  try {
    return JSON.parse(el.textContent || '{}');
  } catch (_err) {
    return {};
  }
}

function iconUrl(name: string, fill?: string): string {
  const fn = (window as any)._url;
  if (typeof fn === 'function') return fn('icons', fill ? { name, fill } : { name });
  const q = new URLSearchParams({ name });
  if (fill) q.set('fill', fill);
  return `/static_base_icons?${q.toString()}`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 o';
  const units = ['o', 'Ko', 'Mo', 'Go', 'To'];
  let v = bytes;
  let idx = 0;
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024;
    idx += 1;
  }
  return `${v.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function mediaTypeIcon(item: any): string {
  if (item?.is_dir) return 'folder_open';
  const t = String(item?.media_type || item?.mime_type || '').toLowerCase();
  if (t === 'video' || t.startsWith('video/')) return 'video_file';
  if (t === 'audio' || t.startsWith('audio/')) return 'audio_file';
  if (t === 'image' || t.startsWith('image/')) return 'image';
  return 'description';
}

function mountMediaSpa() {
  const host = document.getElementById('melodi-media-app');
  if (!host) return;

  const labels = loadLabels();
  let searchTimer: any = null;

  const app = createApp({
    store,
    router,
    data() {
      return {
        labels,
        uploadModalOpen: false,
        uploadFolder: 'general',
        uploadBackend: 'local',
        transferModalOpen: false,
        transferSourceBackend: 'local',
        transferTargetBackend: '',
        transferMode: 'copy',
        transferScope: 'all',
        transferPrefix: '',
        transferConflict: 'skip',
        transferFiles: [] as any[],
        detailModalOpen: false,
        detailMedia: null as any,
        detailMetadataEntries: [] as { key: string; value: string }[],
        detailCopiedKey: '' as string,
        detailVisibilityBusy: false,
        detailShareTtl: 3600,
        detailShareUrl: '' as string,
        detailShareBusy: false,
        auditModalOpen: false,
        bulkBusy: false,
      };
    },
    template: `
      <div>
        <!-- En-tête -->
        <div class="d-flex flex-column flex-md-row justify-content-between align-items-stretch align-items-md-center gap-3 mb-3">
          <div>
            <h1 class="h4 fw-bold mb-1">[[ labels.title ]]</h1>
            <p class="text-muted small mb-0">[[ labels.subtitle ]]</p>
          </div>
          <div class="d-flex flex-wrap gap-2">
            <select
              class="ds-input ds-input-sm"
              style="width: auto; min-width: 190px;"
              :value="$store.state.selectedBackend"
              @change="onBackendChange($event.target.value)"
              aria-label="Fournisseur de stockage"
              data-testid="media-provider-select"
            >
              <option value="all" :selected="$store.state.selectedBackend === 'all'">Tous les fournisseurs</option>
              <option v-for="p in $store.state.providers" :key="p.id" :value="p.id" :selected="p.id === $store.state.selectedBackend">
                [[ p.name || p.id ]] ([[ p.id ]])[[ p.is_default ? ' ★' : '' ]]
              </option>
            </select>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="openAuditModal" title="Répartition d'espace par fournisseur/module et audit d'intégrité">
              <img :src="icon('analytics')" alt="" width="16" height="16">
              <span>Audit & Quotas</span>
            </button>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="openTransferModal(null)" title="Copier ou déplacer des fichiers entre deux fournisseurs de stockage">
              <img :src="icon('drive_file_move')" alt="" width="16" height="16">
              <span>Transférer</span>
            </button>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="$store.state.syncing" @click="$store.dispatch('syncProvider', {})" title="Indexer dans la Médiathèque tous les fichiers présents sur ce fournisseur">
              <img :src="icon('sync')" alt="" width="16" height="16">
              <span v-if="$store.state.syncing">Synchro...</span>
              <span v-else>Synchroniser ([[ $store.state.activeBackend ]])</span>
            </button>
            <button type="button" class="ds-btn ds-btn-secondary ds-btn-sm" :disabled="$store.state.loading || $store.state.explorerLoading" @click="refreshActive">
              <img :src="icon('refresh')" alt="" width="16" height="16">
              <span>[[ labels.refresh ]]</span>
            </button>
            <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" @click="openUpload">
              <img :src="icon('upload', 'white')" alt="" width="16" height="16">
              <span>[[ labels.upload ]]</span>
            </button>
          </div>
        </div>

        <div v-if="$store.state.error" class="ds-alert ds-alert-danger mb-3 d-flex justify-content-between align-items-center">
          <span>[[ $store.state.error ]]</span>
          <button type="button" class="ds-close-btn" @click="$store.commit('SET_ERROR', null)">✕</button>
        </div>

        <div v-if="$store.state.syncSummary" class="ds-alert ds-alert-success mb-3 d-flex justify-content-between align-items-center">
          <span>[[ $store.state.syncSummary ]]</span>
          <button type="button" class="ds-close-btn" @click="$store.commit('SET_SYNC_SUMMARY', null)">✕</button>
        </div>

        <!-- KPIs -->
        <div class="row g-2 g-md-3 mb-3">
          <div class="col-6 col-md-3">
            <div class="med-kpi-card">
              <div class="med-kpi-icon"><img :src="icon('perm_media', '#4f46e5')" alt="" width="20" height="20"></div>
              <div>
                <div class="med-kpi-value">[[ $store.state.stats.total ]]</div>
                <div class="med-kpi-label">[[ labels.kpiTotal ]]</div>
              </div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="med-kpi-card">
              <div class="med-kpi-icon"><img :src="icon('image', '#10b981')" alt="" width="20" height="20"></div>
              <div>
                <div class="med-kpi-value">[[ $store.state.stats.images ]]</div>
                <div class="med-kpi-label">[[ labels.kpiImages ]]</div>
              </div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="med-kpi-card">
              <div class="med-kpi-icon"><img :src="icon('description', '#4f46e5')" alt="" width="20" height="20"></div>
              <div>
                <div class="med-kpi-value">[[ $store.state.stats.documents ]]</div>
                <div class="med-kpi-label">[[ labels.kpiDocuments ]]</div>
              </div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="med-kpi-card">
              <div class="med-kpi-icon"><img :src="icon('storage', '#4f46e5')" alt="" width="20" height="20"></div>
              <div>
                <div class="med-kpi-value">[[ fmtSize($store.state.stats.total_size_bytes) ]]</div>
                <div class="med-kpi-label">[[ labels.kpiSize ]]</div>
              </div>
            </div>
          </div>
        </div>

        <!-- Barre d'outils : Section + Modes d'affichage + Filtres -->
        <div class="ds-card p-3 mb-3">
          <div class="d-flex flex-column flex-lg-row justify-content-between align-items-stretch align-items-lg-center gap-2 mb-3">
            <div class="d-flex flex-wrap align-items-center gap-2">
              <button
                type="button"
                class="ds-btn ds-btn-sm"
                :class="$store.state.activeSection === 'catalog' ? 'ds-btn-primary' : 'ds-btn-outline'"
                @click="setSection('catalog')"
              >
                Catalogue Médiathèque
              </button>
              <button
                type="button"
                class="ds-btn ds-btn-sm"
                :class="$store.state.activeSection === 'explorer' ? 'ds-btn-primary' : 'ds-btn-outline'"
                @click="setSection('explorer')"
              >
                Explorer le fournisseur ([[ $store.state.activeBackend ]])
              </button>
              <button
                type="button"
                class="ds-btn ds-btn-sm"
                :class="$store.state.activeSection === 'trash' ? 'ds-btn-danger' : 'ds-btn-outline'"
                @click="setSection('trash')"
              >
                Corbeille ([[ $store.state.stats.trash_count || 0 ]])
              </button>
              <button
                v-if="$store.state.activeSection === 'catalog'"
                type="button"
                class="ds-btn ds-btn-outline ds-btn-sm d-lg-none"
                @click="$store.commit('TOGGLE_MOBILE_TREE')"
              >
                Dossiers ([[ $store.state.flatTreeNodes.length ]])
              </button>
            </div>

            <div v-if="$store.state.activeSection === 'catalog'" class="d-flex flex-wrap align-items-center gap-2">
              <label class="d-inline-flex align-items-center gap-1 small text-muted mb-0 me-2" style="cursor: pointer;">
                <input
                  type="checkbox"
                  :checked="$store.state.includeSubfolders"
                  @change="onToggleSubfolders($event.target.checked)"
                />
                <span>Inclure les sous-dossiers</span>
              </label>
              <div class="d-flex align-items-center gap-1" role="group" aria-label="Mode d'affichage">
                <button type="button" class="ds-btn ds-btn-sm" :class="$store.state.viewMode === 'grid' ? 'ds-btn-primary' : 'ds-btn-outline'" @click="setViewMode('grid')">Grille</button>
                <button type="button" class="ds-btn ds-btn-sm" :class="$store.state.viewMode === 'list' ? 'ds-btn-primary' : 'ds-btn-outline'" @click="setViewMode('list')">Liste</button>
                <button type="button" class="ds-btn ds-btn-sm" :class="$store.state.viewMode === 'compact' ? 'ds-btn-primary' : 'ds-btn-outline'" @click="setViewMode('compact')">Compact</button>
              </div>
            </div>
          </div>

          <!-- Filtres Catalogue / Corbeille -->
          <div v-if="$store.state.activeSection === 'catalog' || $store.state.activeSection === 'trash'">
            <div class="med-tabs-scroll mb-3">
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'all' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('all')">[[ labels.tabAll ]]</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'image' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('image')">[[ labels.tabImage ]]</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'video' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('video')">Vidéos</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'audio' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('audio')">Audio</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'document' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('document')">[[ labels.tabDocument ]]</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'other' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('other')">[[ labels.tabOther ]]</button>
            </div>
            <div class="row g-2">
              <div class="col-12 col-md-5">
                <input type="search" class="ds-input w-100" :value="$store.state.search" :placeholder="labels.searchPlaceholder" @input="onSearch($event.target.value)" />
              </div>
              <div class="col-12 col-sm-7 col-md-4">
                <input type="text" class="ds-input w-100" :value="$store.state.sourceModuleFilter" :placeholder="labels.filterSourcePlaceholder" @input="onSourceFilter($event.target.value)" />
              </div>
              <div class="col-12 col-sm-5 col-md-3">
                <select
                  class="ds-input w-100"
                  :value="$store.state.visibilityFilter"
                  @change="onVisibilityFilter($event.target.value)"
                  aria-label="Filtrer par visibilité"
                  data-testid="media-visibility-filter"
                >
                  <option value="all">Visibilité : Tous</option>
                  <option value="public">Public uniquement</option>
                  <option value="private">Privé uniquement</option>
                </select>
              </div>
            </div>
          </div>

          <!-- Filtres Explorer -->
          <div v-else class="row g-2 align-items-center">
            <div class="col-12 col-md-7">
              <input
                type="text"
                class="ds-input w-100"
                :value="$store.state.explorerPrefix"
                placeholder="Préfixe / sous-dossier (ex: media, hub_packages/tools)..."
                @input="$store.commit('SET_EXPLORER_PREFIX', $event.target.value)"
                @keydown.enter="$store.dispatch('fetchExplorer', { append: false })"
              />
            </div>
            <div class="col-6 col-md-2">
              <button type="button" class="ds-btn ds-btn-outline ds-btn-sm w-100" @click="onCreateFolder">
                + Dossier
              </button>
            </div>
            <div class="col-6 col-md-3">
              <button type="button" class="ds-btn ds-btn-primary ds-btn-sm w-100" @click="$store.dispatch('fetchExplorer', { append: false })">
                Explorer [[ $store.state.activeBackend ]]
              </button>
            </div>
          </div>
        </div>

        <!-- SECTION CATALOGUE & CORBEILLE -->
        <div v-if="$store.state.activeSection === 'catalog' || $store.state.activeSection === 'trash'" class="row g-3">
          <!-- Bandeau Corbeille -->
          <div v-if="$store.state.activeSection === 'trash'" class="col-12">
            <div class="ds-alert ds-alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2 mb-0 small">
              <span>Les fichiers dans la corbeille sont conservés 30 jours avant purge automatique. Vous pouvez les restaurer ou les supprimer définitivement.</span>
              <button v-if="$store.state.items.length > 0" type="button" class="ds-btn ds-btn-danger ds-btn-sm" @click="onPurgeTrash">
                Vider la corbeille
              </button>
            </div>
          </div>

          <!-- Barre d'actions en lot (Multi-sélection) -->
          <div v-if="$store.state.selectedIds.length > 0" class="col-12">
            <div class="ds-card p-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2 border" style="background: var(--ds-color-bg-subtle, #f8fafc);">
              <div class="d-flex align-items-center gap-2 small">
                <strong>[[ $store.state.selectedIds.length ]] fichier(s) sélectionné(s)</strong>
                <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" @click="$store.commit('CLEAR_SELECTION')">Désélectionner</button>
              </div>
              <div v-if="$store.state.activeSection === 'trash'" class="d-flex flex-wrap gap-1">
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="runBulk('restore')">Restaurer</button>
                <button type="button" class="ds-btn ds-btn-danger ds-btn-sm" :disabled="bulkBusy" @click="runBulk('purge')">Supprimer définitivement</button>
              </div>
              <div v-else class="d-flex flex-wrap gap-1">
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="runBulk('set_visibility', { visibility: 'public' })">Rendre Public</button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="runBulk('set_visibility', { visibility: 'private' })">Rendre Privé</button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="onBulkMoveFolder">Déplacer dossier</button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="openBulkTransferModal">Transférer</button>
                <button type="button" class="ds-btn ds-btn-danger ds-btn-sm" :disabled="bulkBusy" @click="runBulk('trash')">Mettre en corbeille</button>
              </div>
            </div>
          </div>

          <!-- Panneau Arborescence des dossiers -->
          <div v-if="$store.state.activeSection === 'catalog'" class="col-12 col-lg-3" :class="$store.state.mobileTreeOpen ? '' : 'd-none d-lg-block'">
            <div class="ds-card p-3 h-100">
              <div class="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
                <strong class="small">Arborescence</strong>
                <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Nouveau dossier" @click="onCreateFolder">
                  + Dossier
                </button>
              </div>

              <div class="d-flex flex-column gap-1" style="max-height: 520px; overflow-y: auto;">
                <!-- Racine -->
                <button
                  type="button"
                  class="btn btn-sm text-start d-flex justify-content-between align-items-center px-2 py-1 rounded-2 border-0"
                  :style="$store.state.currentPath === '' ? 'background: rgba(79,70,229,0.12); color: var(--ds-color-primary, #4f46e5); font-weight: 600;' : 'background: transparent;'"
                  @click="selectFolder('')"
                >
                  <span class="d-flex align-items-center gap-2 text-truncate">
                    <img :src="icon('folder_open', '#4f46e5')" alt="" width="15" height="15">
                    <span>Tous les fichiers</span>
                  </span>
                  <span class="ds-badge ds-badge-neutral" style="font-size: 0.7rem;">[[ $store.state.treeTotalFiles ]]</span>
                </button>

                <!-- Nœuds de l'arbre -->
                <div
                  v-for="node in $store.state.flatTreeNodes"
                  :key="node.path"
                  class="d-flex align-items-center gap-1 rounded-2 px-1 py-1"
                  :style="{ paddingLeft: (node.depth * 14 + 6) + 'px', background: $store.state.currentPath === node.path ? 'rgba(79,70,229,0.12)' : 'transparent' }"
                >
                  <button
                    v-if="node.hasChildren"
                    type="button"
                    class="btn btn-sm p-0 border-0 text-muted"
                    style="width: 16px; line-height: 1; background: transparent;"
                    @click.stop="$store.commit('TOGGLE_EXPAND_PATH', node.path)"
                  >
                    [[ node.expanded ? '▾' : '▸' ]]
                  </button>
                  <span v-else style="width: 16px; display: inline-block;"></span>

                  <button
                    type="button"
                    class="btn btn-sm text-start flex-grow-1 d-flex justify-content-between align-items-center p-0 border-0 min-w-0"
                    :style="$store.state.currentPath === node.path ? 'color: var(--ds-color-primary, #4f46e5); font-weight: 600; background: transparent;' : 'background: transparent;'"
                    @click="selectFolder(node.path)"
                  >
                    <span class="d-flex align-items-center gap-1 text-truncate small" :title="node.path">
                      <img :src="icon('folder_open', '#64748b')" alt="" width="14" height="14">
                      <span class="text-truncate">[[ node.name ]]</span>
                    </span>
                    <span class="ds-badge ds-badge-neutral ms-1" style="font-size: 0.68rem;">[[ node.file_count ]]</span>
                  </button>
                </div>

                <div v-if="!$store.state.treeLoading && !$store.state.flatTreeNodes.length" class="small text-muted px-2 py-2">
                  Aucun sous-dossier.
                </div>
              </div>
            </div>
          </div>

          <!-- Zone principale : Breadcrumb + Sous-dossiers + Fichiers + Pagination -->
          <div class="col-12 col-lg-9">
            <!-- Fil d'Ariane -->
            <div class="ds-card px-3 py-2 mb-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div class="d-flex flex-wrap align-items-center gap-1 small">
                <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none fw-semibold" @click="selectFolder('')">
                  Racine
                </button>
                <span v-for="bc in $store.state.breadcrumbs" :key="bc.path" class="d-inline-flex align-items-center gap-1">
                  <span class="text-muted">/</span>
                  <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" @click="selectFolder(bc.path)">
                    [[ bc.name ]]
                  </button>
                </span>
              </div>
              <button
                v-if="$store.state.currentPath"
                type="button"
                class="ds-btn ds-btn-outline ds-btn-sm"
                @click="goParentFolder"
              >
                ↑ Dossier parent
              </button>
            </div>

            <!-- Sous-dossiers immédiats cliquables (quand on est dans un dossier en mode explorateur) -->
            <div v-if="$store.state.currentPath && !$store.state.includeSubfolders && $store.state.currentSubfolders.length" class="row g-2 mb-3">
              <div v-for="sf in $store.state.currentSubfolders" :key="sf.path" class="col-6 col-sm-4 col-md-3">
                <button
                  type="button"
                  class="ds-card p-2 w-100 text-start border rounded-3 d-flex align-items-center gap-2"
                  style="cursor: pointer;"
                  @click="selectFolder(sf.path)"
                >
                  <img :src="icon('folder_open', '#4f46e5')" alt="" width="20" height="20" class="flex-shrink-0">
                  <div class="min-w-0">
                    <div class="small fw-semibold text-truncate">[[ sf.name ]]</div>
                    <div class="text-muted" style="font-size: 0.72rem;">[[ sf.file_count ]] fichier(s)</div>
                  </div>
                </button>
              </div>
            </div>

            <div v-if="$store.state.loading" class="ds-card p-3">
              <div class="ds-skeleton-line mb-2" style="height: 44px;"></div>
              <div class="ds-skeleton-line" style="height: 44px;"></div>
            </div>

            <div v-else-if="$store.state.items.length === 0 && (!$store.state.currentSubfolders.length || $store.state.includeSubfolders)" class="ds-card p-4 text-center">
              <h2 class="h6 fw-bold mb-1">[[ labels.emptyTitle ]]</h2>
              <p class="text-muted small mb-0">[[ labels.emptyDesc ]]</p>
            </div>

            <!-- MODE GRILLE -->
            <div v-else-if="$store.state.items.length > 0 && $store.state.viewMode === 'grid'" class="row g-3">
              <div v-for="m in $store.state.items" :key="m.id" class="col-12 col-sm-6 col-xl-4">
                <div class="ds-card p-3 h-100 d-flex flex-column justify-content-between border rounded-3">
                  <div style="cursor: pointer;" @click="openDetailModal(m)">
                    <div class="position-relative mb-2 rounded-2 overflow-hidden d-flex align-items-center justify-content-center" style="height: 124px; background: var(--ds-color-bg-subtle, #f1f5f9);">
                      <img v-if="m.media_type === 'image'" :src="previewUrl(m)" alt="" style="width: 100%; height: 100%; object-fit: cover;" />
                      <img v-else :src="icon(typeIcon(m), '#4f46e5')" alt="" width="38" height="38" />
                      <span class="ds-badge ds-badge-neutral position-absolute top-0 start-0 m-2">[[ m.storage_backend || 'local' ]]</span>
                      <span class="ds-badge ds-badge-info position-absolute top-0 end-0 m-2" title="Module d'origine">[[ m.source_module || 'melodi_media' ]]</span>
                    </div>
                    <div class="fw-semibold small text-truncate" :title="m.title || m.original_filename">[[ m.title || m.original_filename ]]</div>
                    <div class="text-muted mb-2 text-truncate" style="font-size: 0.76rem;" :title="m.relative_path">
                      [[ fmtSize(m.size_bytes) ]] · [[ m.relative_path ]]
                    </div>
                  </div>
                    <div class="d-flex justify-content-between align-items-center pt-2 border-top">
                      <div class="d-flex align-items-center gap-2">
                        <input
                          type="checkbox"
                          :checked="$store.state.selectedIds.includes(m.id)"
                          @change="$store.commit('TOGGLE_SELECT_ID', m.id)"
                          aria-label="Sélectionner"
                        />
                        <span class="ds-badge" :class="m.is_public ? 'ds-badge-success' : 'ds-badge-secondary'" style="font-size: 0.68rem;">
                          [[ m.is_public ? 'Public' : 'Privé' ]]
                        </span>
                      </div>
                      <div v-if="$store.state.activeSection === 'trash'" class="d-flex gap-1">
                        <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="$store.dispatch('restoreMedia', m.id)">Restaurer</button>
                        <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer définitivement" @click="onDelete(m, true)">
                          <img :src="icon('delete', '#dc2626')" alt="" width="16" height="16">
                        </button>
                      </div>
                      <div v-else class="d-flex gap-1">
                      <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="Télécharger (stream)">
                        <img :src="icon('file_download')" alt="" width="16" height="16">
                      </a>
                      <a :href="previewUrl(m)" target="_blank" rel="noopener" class="ds-btn ds-btn-ghost ds-btn-sm" title="Ouvrir">
                        <img :src="icon('open_in_new')" alt="" width="16" height="16">
                      </a>
                      <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Transférer vers un autre provider" @click="openTransferModal(m)">
                        <img :src="icon('drive_file_move')" alt="" width="16" height="16">
                      </button>
                      <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer (vérifié par hook before_delete)" @click="onDelete(m)">
                        <img :src="icon('delete', '#dc2626')" alt="" width="16" height="16">
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- MODE COMPACT -->
            <div v-else-if="$store.state.items.length > 0 && $store.state.viewMode === 'compact'" class="ds-card p-2">
              <div class="d-flex flex-column gap-1">
                <div v-for="m in $store.state.items" :key="m.id" class="d-flex align-items-center justify-content-between gap-2 px-2 py-1 rounded-2 border-bottom">
                  <div class="d-flex align-items-center gap-2 min-w-0 flex-grow-1" style="cursor: pointer;" @click="openDetailModal(m)">
                    <img :src="icon(typeIcon(m), '#4f46e5')" alt="" width="16" height="16" class="flex-shrink-0" />
                    <span class="small fw-semibold text-truncate" :title="m.relative_path">[[ m.title || m.original_filename ]]</span>
                    <span class="ds-badge ds-badge-info" style="font-size: 0.7rem;">[[ m.source_module || 'melodi_media' ]]</span>
                    <span class="ds-badge ds-badge-neutral" style="font-size: 0.7rem;">[[ m.storage_backend || 'local' ]]</span>
                    <span class="small text-muted d-none d-sm-inline">[[ fmtSize(m.size_bytes) ]]</span>
                  </div>
                  <div class="d-flex align-items-center gap-1 flex-shrink-0">
                    <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="Télécharger">
                      <img :src="icon('file_download')" alt="" width="15" height="15">
                    </a>
                    <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Transférer" @click="openTransferModal(m)">
                      <img :src="icon('drive_file_move')" alt="" width="15" height="15">
                    </button>
                    <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer" @click="onDelete(m)">
                      <img :src="icon('delete', '#dc2626')" alt="" width="15" height="15">
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- MODE LISTE DÉTAILLÉE -->
            <div v-else-if="$store.state.items.length > 0" class="ds-card p-0 overflow-hidden">
              <div class="table-responsive">
                <table class="ds-table w-100 mb-0">
                  <thead>
                    <tr>
                      <th style="width: 34px;">
                        <input
                          type="checkbox"
                          :checked="$store.state.items.length > 0 && $store.state.selectedIds.length === $store.state.items.length"
                          @change="$store.commit('SELECT_ALL_CURRENT')"
                          aria-label="Tout sélectionner"
                        />
                      </th>
                      <th>[[ labels.colFile ]]</th>
                      <th>[[ labels.colSource ]]</th>
                      <th>Provider</th>
                      <th class="d-none d-sm-table-cell">[[ labels.colSize ]]</th>
                      <th class="text-end">[[ labels.colActions ]]</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="m in $store.state.items" :key="m.id">
                      <td>
                        <input
                          type="checkbox"
                          :checked="$store.state.selectedIds.includes(m.id)"
                          @change="$store.commit('TOGGLE_SELECT_ID', m.id)"
                          aria-label="Sélectionner"
                        />
                      </td>
                      <td style="cursor: pointer;" @click="openDetailModal(m)">
                        <div class="d-flex align-items-center gap-2">
                          <img v-if="m.media_type === 'image'" :src="previewUrl(m)" alt="" class="med-thumb" />
                          <div v-else class="med-thumb d-flex align-items-center justify-content-center">
                            <img :src="icon(typeIcon(m), '#4f46e5')" alt="" width="20" height="20">
                          </div>
                          <div class="min-w-0">
                            <div class="fw-semibold text-truncate" style="max-width: 260px;">[[ m.title || m.original_filename ]]</div>
                            <div class="small text-muted text-truncate" style="max-width: 260px;" :title="m.relative_path">
                              <code>[[ m.relative_path ]]</code>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span class="ds-badge ds-badge-info ds-badge-pill">[[ m.source_module || 'melodi_media' ]]</span>
                      </td>
                      <td>
                        <span class="ds-badge ds-badge-neutral">[[ m.storage_backend || 'local' ]]</span>
                      </td>
                      <td class="d-none d-sm-table-cell small text-nowrap">[[ fmtSize(m.size_bytes) ]]</td>
                      <td class="text-end text-nowrap">
                        <template v-if="$store.state.activeSection === 'trash'">
                          <button type="button" class="ds-btn ds-btn-outline ds-btn-sm me-1" @click="$store.dispatch('restoreMedia', m.id)">Restaurer</button>
                          <button type="button" class="ds-btn ds-btn-danger ds-btn-sm" @click="onDelete(m, true)">Purger</button>
                        </template>
                        <template v-else>
                          <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="Télécharger">
                            <img :src="icon('file_download')" alt="" width="16" height="16">
                          </a>
                          <a :href="previewUrl(m)" target="_blank" rel="noopener" class="ds-btn ds-btn-ghost ds-btn-sm" title="Ouvrir">
                            <img :src="icon('open_in_new')" alt="" width="16" height="16">
                          </a>
                          <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Transférer vers un autre provider" @click="openTransferModal(m)">
                            <img :src="icon('drive_file_move')" alt="" width="16" height="16">
                          </button>
                          <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Mettre en corbeille" @click="onDelete(m, false)">
                            <img :src="icon('delete', '#dc2626')" alt="" width="16" height="16">
                          </button>
                        </template>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <!-- BARRE DE PAGINATION -->
            <div v-if="$store.state.total > 0" class="ds-card px-3 py-2 mt-3 d-flex flex-column flex-md-row justify-content-between align-items-center gap-2">
              <div class="d-flex align-items-center gap-2 small text-muted">
                <span>Affichage [[ $store.state.pageStart ]]–[[ $store.state.pageEnd ]] sur [[ $store.state.total ]]</span>
                <select class="ds-input ds-input-sm" style="width: auto;" :value="$store.state.perPage" @change="onPerPageChange($event.target.value)" aria-label="Éléments par page">
                  <option value="12">12 / page</option>
                  <option value="24">24 / page</option>
                  <option value="48">48 / page</option>
                  <option value="100">100 / page</option>
                </select>
              </div>
              <div class="d-flex flex-wrap align-items-center gap-1">
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="$store.state.page <= 1" @click="goToPage($store.state.page - 1)">
                  « Précédent
                </button>
                <button
                  v-for="(p, idx) in $store.state.pageNumbers"
                  :key="'pg-' + idx + '-' + p"
                  type="button"
                  class="ds-btn ds-btn-sm"
                  :class="p === $store.state.page ? 'ds-btn-primary' : 'ds-btn-outline'"
                  :disabled="p === '…'"
                  @click="p !== '…' && goToPage(p)"
                >
                  [[ p ]]
                </button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="$store.state.page >= $store.state.totalPages" @click="goToPage($store.state.page + 1)">
                  Suivant »
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- SECTION EXPLORER LE FOURNISSEUR (Hiérarchique avec dossiers cliquables) -->
        <div v-else class="ds-card p-3">
          <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
            <div class="small">
              Chemin courant sur <code>[[ $store.state.activeBackend ]]</code> : <strong>/[[ $store.state.explorerPrefix ]]</strong>
            </div>
            <button v-if="$store.state.explorerPrefix" type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="goParentExplorer">
              ↑ Dossier parent
            </button>
          </div>

          <div v-if="!$store.state.explorerSupported" class="ds-alert ds-alert-warning small mb-0">
            Le fournisseur <code>[[ $store.state.activeBackend ]]</code> ne supporte pas encore <code>list_objects()</code>.
          </div>
          <div v-else-if="$store.state.explorerLoading && !$store.state.explorerItems.length">
            <div class="ds-skeleton-line mb-2" style="height: 44px;"></div>
            <div class="ds-skeleton-line" style="height: 44px;"></div>
          </div>
          <div v-else-if="!$store.state.explorerItems.length" class="text-center py-4 text-muted small">
            Aucun dossier ou fichier dans <code>/[[ $store.state.explorerPrefix ]]</code> sur <code>[[ $store.state.activeBackend ]]</code>.
          </div>
          <div v-else class="d-flex flex-column gap-2">
            <div v-for="obj in $store.state.explorerItems" :key="obj.relative_path" class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 p-2 border rounded-3">
              <div class="d-flex align-items-center gap-2 min-w-0">
                <img :src="icon(typeIcon(obj), obj.is_dir ? '#4f46e5' : '#64748b')" alt="" width="18" height="18" class="flex-shrink-0" />
                <div class="min-w-0">
                  <div v-if="obj.is_dir" class="small fw-semibold">
                    <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none fw-semibold" @click="enterExplorerDir(obj.relative_path)">
                      [[ obj.filename ]]/
                    </button>
                  </div>
                  <div v-else class="small fw-semibold text-truncate">[[ obj.filename ]]</div>
                  <div class="text-muted" style="font-size: 0.76rem;">
                    <code>[[ obj.path_dir || '/' ]]</code>
                    <span v-if="!obj.is_dir"> · [[ fmtSize(obj.file_size) ]]</span>
                    · <span class="ds-badge ds-badge-neutral">[[ obj.storage_backend ]]</span>
                  </div>
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <button v-if="obj.is_dir" type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="enterExplorerDir(obj.relative_path)">
                  Ouvrir
                </button>
                <span v-else-if="obj.already_in_media" class="ds-badge ds-badge-success">Catalogué ([[ obj.media_id ]])</span>
                <button v-else type="button" class="ds-btn ds-btn-primary ds-btn-sm" @click="$store.dispatch('importProviderObject', obj)">
                  Importer dans la Médiathèque
                </button>
              </div>
            </div>
            <div v-if="$store.state.explorerNextCursor" class="text-center pt-2">
              <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="$store.state.explorerLoading" @click="$store.dispatch('fetchExplorer', { append: true })">
                Charger plus
              </button>
            </div>
          </div>
        </div>

        <!-- MODALE UPLOAD -->
        <div v-if="uploadModalOpen" class="med-modal-backdrop" @click.self="closeUpload">
          <div class="med-modal-dialog" style="max-width: 640px;">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h5 fw-bold mb-0">[[ labels.upload ]]</h2>
              <button type="button" class="ds-close-btn" @click="closeUpload">✕</button>
            </div>
            <div class="row g-2 mb-3">
              <div class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Fournisseur cible</label>
                <select class="ds-input w-100" v-model="uploadBackend" @change="remountUploadWidget">
                  <option v-for="p in $store.state.providers" :key="p.id" :value="p.id">
                    [[ p.name || p.id ]] ([[ p.id ]])
                  </option>
                </select>
              </div>
              <div class="col-12 col-sm-6">
                <label class="ds-label small mb-1">[[ labels.fieldFolder ]]</label>
                <input type="text" class="ds-input w-100" v-model="uploadFolder" @change="remountUploadWidget" />
              </div>
            </div>
            <div id="melodi-media-upload-widget-slot"></div>
            <div class="d-flex justify-content-end mt-3">
              <button type="button" class="ds-btn ds-btn-secondary ds-btn-sm" @click="closeUpload">Fermer</button>
            </div>
          </div>
        </div>

        <!-- MODALE TRANSFERT / MIGRATION INTER-PROVIDERS -->
        <div v-if="transferModalOpen" class="med-modal-backdrop" @click.self="closeTransferModal">
          <div class="med-modal-dialog" style="max-width: 640px;">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h5 fw-bold mb-0">Transférer / Migrer entre fournisseurs</h2>
              <button type="button" class="ds-close-btn" @click="closeTransferModal">✕</button>
            </div>

            <div class="row g-3 mb-3">
              <div class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Fournisseur source</label>
                <select class="ds-input w-100" v-model="transferSourceBackend" :disabled="transferScope === 'files'">
                  <option v-for="p in $store.state.providers" :key="p.id" :value="p.id">[[ p.name || p.id ]] ([[ p.id ]])</option>
                </select>
              </div>
              <div class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Fournisseur destination</label>
                <select class="ds-input w-100" v-model="transferTargetBackend">
                  <option value="" disabled>Choisir une destination...</option>
                  <option v-for="p in $store.state.providers" :key="p.id" :value="p.id">[[ p.name || p.id ]] ([[ p.id ]])</option>
                </select>
              </div>

              <div class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Mode</label>
                <select class="ds-input w-100" v-model="transferMode">
                  <option value="copy">Copier (conserver la source)</option>
                  <option value="move">Déplacer / Migrer (vérif. SHA-256 puis supprimer source)</option>
                </select>
              </div>
              <div class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Conflit si déjà présent</label>
                <select class="ds-input w-100" v-model="transferConflict">
                  <option value="skip">Ignorer (skip)</option>
                  <option value="overwrite">Écraser (overwrite)</option>
                  <option value="rename">Renommer (rename)</option>
                </select>
              </div>

              <div v-if="transferScope === 'files'" class="col-12">
                <div class="p-2 rounded-3 border small" style="background: var(--ds-color-bg-subtle, #f8fafc);">
                  Fichier ciblé : <strong>[[ transferFiles[0]?.filename ]]</strong> (<code>[[ transferFiles[0]?.path_dir || '/' ]]</code>)
                </div>
              </div>
              <div v-else class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Portée</label>
                <select class="ds-input w-100" v-model="transferScope">
                  <option value="all">Tout le fournisseur source</option>
                  <option value="prefix">Un préfixe / dossier précis</option>
                </select>
              </div>
              <div v-if="transferScope === 'prefix'" class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Préfixe / dossier source</label>
                <input type="text" class="ds-input w-100" v-model="transferPrefix" placeholder="ex: media/courses" />
              </div>
            </div>

            <div v-if="$store.state.activeMigrationJob" class="p-3 rounded-3 border mb-3" style="background: var(--ds-color-bg-subtle, #f8fafc);">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="ds-badge ds-badge-info">[[ $store.state.activeMigrationJob.status ]]</span>
                <strong>[[ $store.state.activeMigrationJob.percent ]] %</strong>
              </div>
              <div class="progress mb-2" style="height: 10px;">
                <div class="progress-bar" :style="{ width: $store.state.activeMigrationJob.percent + '%' }"></div>
              </div>
              <div class="small text-muted d-flex flex-wrap justify-content-between gap-2">
                <span>Fichiers : [[ $store.state.activeMigrationJob.processed_files ]]/[[ $store.state.activeMigrationJob.total_files ]] (OK: [[ $store.state.activeMigrationJob.succeeded_files ]], Ignorés: [[ $store.state.activeMigrationJob.skipped_files ]], Erreurs: [[ $store.state.activeMigrationJob.failed_files ]])</span>
                <span>[[ fmtSize($store.state.activeMigrationJob.transferred_bytes) ]] / [[ fmtSize($store.state.activeMigrationJob.total_bytes) ]]</span>
              </div>
              <div class="d-flex flex-wrap gap-2 mt-2">
                <button v-if="['queued','running'].includes($store.state.activeMigrationJob.status)" type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="controlTransfer('pause')">Pause</button>
                <button v-if="['paused','failed'].includes($store.state.activeMigrationJob.status)" type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="controlTransfer('resume')">Reprendre</button>
                <button v-if="['queued','running','paused'].includes($store.state.activeMigrationJob.status)" type="button" class="ds-btn ds-btn-danger ds-btn-sm" @click="controlTransfer('cancel')">Annuler</button>
              </div>
            </div>

            <div class="d-flex justify-content-end gap-2">
              <button type="button" class="ds-btn ds-btn-secondary ds-btn-sm" @click="closeTransferModal">Fermer</button>
              <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" :disabled="$store.state.migrationSubmitting || !transferTargetBackend" @click="startTransfer">
                <span v-if="$store.state.migrationSubmitting">Démarrage...</span>
                <span v-else>Lancer le transfert</span>
              </button>
            </div>
          </div>
        </div>

        <!-- MODALE DÉTAILS & MÉTADONNÉES DU FICHIER -->
        <div v-if="detailModalOpen && detailMedia" class="med-modal-backdrop" @click.self="closeDetailModal">
          <div class="med-modal-dialog" style="max-width: 760px; max-height: 90vh; overflow-y: auto;">
            <div class="d-flex justify-content-between align-items-start gap-2 mb-3 pb-2 border-bottom">
              <div class="min-w-0">
                <h2 class="h5 fw-bold mb-1 text-truncate" :title="detailMedia.title || detailMedia.original_filename">
                  [[ detailMedia.title || detailMedia.original_filename ]]
                </h2>
                <div class="d-flex flex-wrap align-items-center gap-2 small">
                  <code>[[ detailMedia.id ]]</code>
                  <span class="ds-badge ds-badge-neutral">[[ detailMedia.storage_backend || 'local' ]]</span>
                  <span class="ds-badge ds-badge-info">[[ detailMedia.source_module || 'melodi_media' ]]</span>
                  <span class="ds-badge" :class="detailMedia.is_public ? 'ds-badge-success' : 'ds-badge-secondary'">
                    [[ detailMedia.is_public ? 'Public' : 'Privé' ]]
                  </span>
                </div>
              </div>
              <button type="button" class="ds-close-btn flex-shrink-0" @click="closeDetailModal">✕</button>
            </div>

            <!-- Aperçu média -->
            <div class="mb-3 rounded-3 overflow-hidden border d-flex align-items-center justify-content-center p-2" style="background: var(--ds-color-bg-subtle, #f8fafc); min-height: 120px;">
              <img v-if="detailMedia.media_type === 'image'" :src="previewUrl(detailMedia)" alt="" class="img-fluid rounded-2" style="max-height: 280px; object-fit: contain;" />
              <video v-else-if="detailMedia.media_type === 'video'" controls preload="metadata" class="w-100 rounded-2 bg-dark" style="max-height: 300px;" :src="previewUrl(detailMedia)"></video>
              <audio v-else-if="detailMedia.media_type === 'audio'" controls preload="metadata" class="w-100" :src="previewUrl(detailMedia)"></audio>
              <div v-else class="text-center py-3">
                <img :src="icon(typeIcon(detailMedia), '#4f46e5')" alt="" width="44" height="44" class="mb-2" />
                <div class="small text-muted">[[ detailMedia.mime_type ]]</div>
              </div>
            </div>

            <!-- Informations principales -->
            <div class="row g-2 mb-3 small">
              <div class="col-12 col-sm-6">
                <div class="p-2 rounded-2 border h-100">
                  <div class="text-muted" style="font-size: 0.72rem;">Nom original</div>
                  <div class="fw-semibold text-break">[[ detailMedia.original_filename || detailMedia.filename ]]</div>
                </div>
              </div>
              <div class="col-6 col-sm-3">
                <div class="p-2 rounded-2 border h-100">
                  <div class="text-muted" style="font-size: 0.72rem;">Taille</div>
                  <div class="fw-semibold">[[ fmtSize(detailMedia.size_bytes) ]]</div>
                  <div class="text-muted" style="font-size: 0.7rem;">[[ detailMedia.size_bytes ]] o</div>
                </div>
              </div>
              <div class="col-6 col-sm-3">
                <div class="p-2 rounded-2 border h-100">
                  <div class="text-muted" style="font-size: 0.72rem;">Type MIME</div>
                  <div class="fw-semibold text-break">[[ detailMedia.mime_type ]]</div>
                </div>
              </div>
              <div class="col-12 col-sm-6">
                <div class="p-2 rounded-2 border h-100">
                  <div class="text-muted" style="font-size: 0.72rem;">Chemin relatif</div>
                  <code class="text-break">[[ detailMedia.relative_path ]]</code>
                </div>
              </div>
              <div class="col-6 col-sm-3">
                <div class="p-2 rounded-2 border h-100">
                  <div class="text-muted" style="font-size: 0.72rem;">Dossier</div>
                  <div class="fw-semibold">[[ detailMedia.folder || '/' ]]</div>
                </div>
              </div>
              <div class="col-6 col-sm-3">
                <div class="p-2 rounded-2 border h-100">
                  <div class="text-muted" style="font-size: 0.72rem;">Créé le</div>
                  <div class="fw-semibold">[[ fmtDate(detailMedia.created_at) ]]</div>
                </div>
              </div>
              <div v-if="detailMedia.sha256" class="col-12">
                <div class="p-2 rounded-2 border d-flex justify-content-between align-items-center gap-2">
                  <div class="min-w-0">
                    <div class="text-muted" style="font-size: 0.72rem;">Empreinte SHA-256</div>
                    <code class="text-break">[[ detailMedia.sha256 ]]</code>
                  </div>
                  <button type="button" class="ds-btn ds-btn-outline ds-btn-sm flex-shrink-0" @click="copyDetailText('sha256', detailMedia.sha256)">
                    [[ detailCopiedKey === 'sha256' ? 'Copié !' : 'Copier' ]]
                  </button>
                </div>
              </div>
            </div>

            <!-- Traçabilité inter-modules -->
            <div class="mb-3">
              <div class="small fw-bold mb-1">Traçabilité & Origine</div>
              <div class="p-2 rounded-2 border small" style="background: var(--ds-color-bg-subtle, #f8fafc);">
                <div class="row g-2">
                  <div class="col-6 col-sm-4">
                    <span class="text-muted">Module :</span> <strong>[[ detailMedia.source_module || 'melodi_media' ]]</strong>
                  </div>
                  <div class="col-6 col-sm-4">
                    <span class="text-muted">Entité :</span> <strong>[[ detailMedia.source_entity_type || '—' ]]</strong>
                  </div>
                  <div class="col-6 col-sm-4">
                    <span class="text-muted">ID entité :</span> <code>[[ detailMedia.source_entity_id || '—' ]]</code>
                  </div>
                  <div v-if="detailMedia.source_reference" class="col-6 col-sm-6">
                    <span class="text-muted">Référence :</span> <strong>[[ detailMedia.source_reference ]]</strong>
                  </div>
                  <div v-if="detailMedia.uploaded_by" class="col-6 col-sm-6">
                    <span class="text-muted">Uploadé par :</span> <code>[[ detailMedia.uploaded_by ]]</code>
                  </div>
                  <div v-if="detailMedia.source_url" class="col-12">
                    <span class="text-muted">Lien source :</span>
                    <a :href="detailMedia.source_url" class="text-decoration-none">[[ detailMedia.source_url ]]</a>
                  </div>
                </div>
              </div>
            </div>

            <!-- Métadonnées techniques / personnalisées -->
            <div class="mb-3">
              <div class="small fw-bold mb-1">Métadonnées détaillées</div>
              <div v-if="!detailMetadataEntries.length" class="small text-muted p-2 border rounded-2">
                Aucune métadonnée supplémentaire.
              </div>
              <div v-else class="table-responsive border rounded-2">
                <table class="ds-table w-100 mb-0 small">
                  <thead>
                    <tr>
                      <th style="width: 35%;">Clé</th>
                      <th>Valeur</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="entry in detailMetadataEntries" :key="entry.key">
                      <td><code>[[ entry.key ]]</code></td>
                      <td class="text-break"><code>[[ entry.value ]]</code></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <!-- Lien de partage temporaire -->
            <div class="mb-3 p-2 rounded-2 border" style="background: var(--ds-color-bg-subtle, #f8fafc);">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
                <div class="small fw-bold">Lien de partage temporaire (URL signée)</div>
                <div class="d-flex align-items-center gap-1">
                  <select class="ds-input ds-input-sm" style="width: auto;" :value="detailShareTtl" @change="detailShareTtl = Number($event.target.value)">
                    <option :value="3600">1 heure</option>
                    <option :value="86400">24 heures</option>
                    <option :value="604800">7 jours</option>
                  </select>
                  <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="detailShareBusy" @click="onGenerateShareLink">
                    [[ detailShareBusy ? 'Génération...' : 'Générer' ]]
                  </button>
                </div>
              </div>
              <div v-if="detailShareUrl" class="d-flex align-items-center gap-2 mt-2">
                <input type="text" class="ds-input ds-input-sm flex-grow-1 font-monospace" :value="detailShareUrl" readonly />
                <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" @click="copyDetailText('share', detailShareUrl)">
                  [[ detailCopiedKey === 'share' ? 'Copié !' : 'Copier' ]]
                </button>
              </div>
            </div>

            <!-- Actions pied de modale -->
            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top">
              <button type="button" class="ds-btn ds-btn-danger ds-btn-sm" @click="onDeleteFromDetail">
                Supprimer
              </button>
              <div class="d-flex flex-wrap gap-2">
                <button
                  type="button"
                  class="ds-btn ds-btn-outline ds-btn-sm"
                  :disabled="detailVisibilityBusy"
                  @click="toggleDetailVisibility"
                >
                  <span v-if="detailVisibilityBusy">...</span>
                  <span v-else>[[ detailMedia.is_public ? 'Rendre privé' : 'Rendre public' ]]</span>
                </button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="copyDetailText('url', absoluteUrl(detailMedia.public_url))">
                  [[ detailCopiedKey === 'url' ? 'Lien copié !' : 'Copier le lien' ]]
                </button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="openTransferFromDetail">
                  Transférer
                </button>
                <a :href="downloadUrl(detailMedia)" class="ds-btn ds-btn-primary ds-btn-sm">
                  Télécharger
                </a>
                <button type="button" class="ds-btn ds-btn-secondary ds-btn-sm" @click="closeDetailModal">
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
        <!-- Modale Audit d'intégrité & Répartition d'espace -->
        <div v-if="auditModalOpen" class="med-modal-backdrop" @click.self="auditModalOpen = false">
          <div class="ds-card p-3 p-md-4 med-modal-panel" style="max-width: 780px; max-height: 90vh; overflow-y: auto;">
            <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
              <h2 class="h6 fw-bold mb-0">Audit d'intégrité & Répartition de l'espace</h2>
              <button type="button" class="ds-close-btn" @click="auditModalOpen = false">✕</button>
            </div>

            <div v-if="$store.state.breakdown" class="row g-3 mb-3">
              <div class="col-12 col-md-6">
                <div class="p-3 rounded-2 border h-100">
                  <div class="small fw-bold mb-2">Par fournisseur de stockage</div>
                  <div v-for="row in $store.state.breakdown.by_provider" :key="row.storage_backend" class="d-flex justify-content-between small py-1 border-bottom">
                    <code>[[ row.storage_backend ]]</code>
                    <span>[[ row.file_count ]] fichier(s) · <strong>[[ fmtSize(row.total_size_bytes) ]]</strong></span>
                  </div>
                  <div class="d-flex justify-content-between small pt-2 text-muted">
                    <span>Corbeille</span>
                    <span>[[ $store.state.breakdown.trash.file_count ]] fichier(s) · [[ fmtSize($store.state.breakdown.trash.total_size_bytes) ]]</span>
                  </div>
                </div>
              </div>
              <div class="col-12 col-md-6">
                <div class="p-3 rounded-2 border h-100">
                  <div class="small fw-bold mb-2">Par module d'origine</div>
                  <div v-for="row in $store.state.breakdown.by_module" :key="row.source_module" class="d-flex justify-content-between small py-1 border-bottom">
                    <span class="ds-badge ds-badge-info">[[ row.source_module ]]</span>
                    <span>[[ row.file_count ]] fichier(s) · <strong>[[ fmtSize(row.total_size_bytes) ]]</strong></span>
                  </div>
                </div>
              </div>
            </div>

            <div class="p-3 rounded-2 border mb-3">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div>
                  <div class="small fw-bold">Audit d'intégrité ([[ $store.state.activeBackend ]])</div>
                  <div class="text-muted" style="font-size: 0.75rem;">Compare la base Médiathèque aux objets réels présents sur le fournisseur.</div>
                </div>
                <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" :disabled="$store.state.auditLoading" @click="$store.dispatch('runAudit')">
                  [[ $store.state.auditLoading ? 'Analyse en cours...' : 'Lancer l’audit' ]]
                </button>
              </div>
              <div v-if="$store.state.auditResult" class="small mt-2">
                <div class="ds-alert mb-2" :class="$store.state.auditResult.healthy ? 'ds-alert-success' : 'ds-alert-warning'">
                  <span v-if="$store.state.auditResult.healthy">Fournisseur sain : aucune incohérence détectée ([[ $store.state.auditResult.db_records_count ]] fichiers vérifiés).</span>
                  <span v-else>
                    Incohérences détectées : <strong>[[ $store.state.auditResult.missing_on_provider_count ]]</strong> fiche(s) orpheline(s) en base,
                    <strong>[[ $store.state.auditResult.untracked_on_provider_count ]]</strong> objet(s) non référencé(s) sur le provider.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `,
    methods: {
      icon(name: string, fill?: string) {
        return iconUrl(name, fill);
      },
      typeIcon(item: any) {
        return mediaTypeIcon(item);
      },
      fmtSize(b: number) {
        return formatBytes(b);
      },
      fmtDate(iso: string) {
        if (!iso) return '—';
        try {
          return new Date(iso).toLocaleString();
        } catch {
          return iso;
        }
      },
      absoluteUrl(rel: string) {
        if (!rel) return '';
        try {
          return new URL(rel, window.location.origin).toString();
        } catch {
          return rel;
        }
      },
      openDetailModal(m: any) {
        this.detailMedia = m;
        this.detailCopiedKey = '';
        const rawMeta = m && typeof m.metadata === 'object' && m.metadata ? m.metadata : {};
        this.detailMetadataEntries = Object.entries(rawMeta).map(([k, v]) => ({
          key: String(k),
          value: typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v),
        }));
        this.detailShareUrl = '';
        this.detailModalOpen = true;
      },
      closeDetailModal() {
        this.detailModalOpen = false;
        this.detailMedia = null;
        this.detailMetadataEntries = [];
        this.detailShareUrl = '';
      },
      async onGenerateShareLink() {
        if (!this.detailMedia || this.detailShareBusy) return;
        this.detailShareBusy = true;
        try {
          const data = await this.$store.dispatch('createShareLink', {
            id: this.detailMedia.id,
            expiresIn: this.detailShareTtl,
          });
          if (data?.url) {
            this.detailShareUrl = data.url.startsWith('http') ? data.url : `${window.location.origin}${data.url}`;
          }
        } finally {
          this.detailShareBusy = false;
        }
      },
      async openAuditModal() {
        this.auditModalOpen = true;
        await this.$store.dispatch('fetchBreakdown');
      },
      async runBulk(action: string, extra: Record<string, any> = {}) {
        if (this.bulkBusy) return;
        if (action === 'purge' && !window.confirm('Supprimer définitivement les fichiers sélectionnés ?')) return;
        this.bulkBusy = true;
        try {
          await this.$store.dispatch('executeBulkAction', { action, ...extra });
        } finally {
          this.bulkBusy = false;
        }
      },
      async onBulkMoveFolder() {
        const target = window.prompt('Nom du dossier de destination (ex: archives/2026) :');
        if (!target || !target.trim()) return;
        await this.runBulk('move_folder', { folder: target.trim() });
      },
      openBulkTransferModal() {
        const selected = (this.$store.state.items || []).filter((m: any) => this.$store.state.selectedIds.includes(m.id));
        if (!selected.length) return;
        const firstBackend = selected[0].storage_backend || this.$store.state.activeBackend || 'local';
        const others = (this.$store.state.providers || []).filter((p: any) => p.id !== firstBackend);
        this.transferSourceBackend = firstBackend;
        this.transferTargetBackend = others.length ? others[0].id : '';
        this.transferMode = 'copy';
        this.transferConflict = 'skip';
        this.transferScope = 'files';
        this.transferFiles = selected.map((m: any) => {
          const rel = (m.relative_path || '').replace(/^\/+/, '');
          const idx = rel.lastIndexOf('/');
          return { filename: idx >= 0 ? rel.slice(idx + 1) : rel, path_dir: idx >= 0 ? rel.slice(0, idx) : '' };
        });
        this.transferModalOpen = true;
      },
      async onPurgeTrash() {
        if (!window.confirm('Vider définitivement toute la corbeille ? Cette action est irréversible.')) return;
        await this.$store.dispatch('purgeTrash', {});
      },
      async copyDetailText(key: string, text: string) {
        if (!text) return;
        try {
          await navigator.clipboard.writeText(text);
          this.detailCopiedKey = key;
          setTimeout(() => {
            if (this.detailCopiedKey === key) this.detailCopiedKey = '';
          }, 1600);
        } catch {
          // ignore
        }
      },
      openTransferFromDetail() {
        const target = this.detailMedia;
        this.closeDetailModal();
        if (target) this.openTransferModal(target);
      },
      async onDeleteFromDetail() {
        const target = this.detailMedia;
        if (!target) return;
        const ok = await this.onDelete(target);
        if (ok) this.closeDetailModal();
      },
      previewUrl(m: any) {
        if (!m || !m.public_url) return '#';
        return m.public_url.includes('?') ? `${m.public_url}&inline=1` : m.public_url;
      },
      downloadUrl(m: any) {
        if (!m || !m.public_url) return '#';
        return m.public_url;
      },
      setSection(sec: string) {
        this.$store.commit('SET_SECTION', sec);
        if (sec === 'explorer') {
          this.$store.dispatch('fetchExplorer', { append: false });
        } else {
          this.$store.dispatch('fetchAll');
        }
      },
      setViewMode(mode: string) {
        this.$store.commit('SET_VIEW_MODE', mode);
      },
      onBackendChange(backend: string) {
        this.$store.commit('SET_SELECTED_BACKEND', backend);
        if (this.$store.state.activeSection === 'explorer') {
          this.$store.commit('SET_EXPLORER_PREFIX', '');
          this.$store.dispatch('fetchExplorer', { append: false });
        } else {
          this.$store.dispatch('fetchAll');
        }
      },
      refreshActive() {
        if (this.$store.state.activeSection === 'explorer') {
          this.$store.dispatch('fetchExplorer', { append: false });
        } else {
          this.$store.dispatch('fetchAll');
        }
      },
      setTab(tab: string) {
        this.$store.commit('SET_TAB', tab);
        this.$router.push('/' + tab);
        this.$store.dispatch('fetchAll');
      },
      selectFolder(path: string) {
        this.$store.commit('SET_CURRENT_PATH', path);
        this.$store.dispatch('fetchAll', { refreshTree: false });
      },
      goParentFolder() {
        const cur = this.$store.state.currentPath || '';
        const parts = cur.split('/').filter(Boolean);
        parts.pop();
        this.selectFolder(parts.join('/'));
      },
      onToggleSubfolders(checked: boolean) {
        this.$store.commit('SET_INCLUDE_SUBFOLDERS', checked);
        this.$store.dispatch('fetchAll', { refreshTree: false });
      },
      goToPage(p: number) {
        this.$store.commit('SET_PAGE', p);
        this.$store.dispatch('fetchAll', { refreshTree: false });
      },
      onPerPageChange(val: string) {
        this.$store.commit('SET_PER_PAGE', Number(val));
        this.$store.dispatch('fetchAll', { refreshTree: false });
      },
      enterExplorerDir(relPath: string) {
        this.$store.commit('SET_EXPLORER_PREFIX', relPath);
        this.$store.dispatch('fetchExplorer', { append: false });
      },
      goParentExplorer() {
        const cur = this.$store.state.explorerPrefix || '';
        const parts = cur.split('/').filter(Boolean);
        parts.pop();
        this.enterExplorerDir(parts.join('/'));
      },
      async onCreateFolder() {
        const name = window.prompt('Nom du nouveau dossier (ex: contrats_2026) :');
        if (!name || !name.trim()) return;
        await this.$store.dispatch('createFolder', name.trim());
      },
      onSearch(val: string) {
        this.$store.commit('SET_SEARCH', val);
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(() => this.$store.dispatch('fetchAll'), 250);
      },
      onSourceFilter(val: string) {
        this.$store.commit('SET_SOURCE_FILTER', val);
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(() => this.$store.dispatch('fetchAll'), 250);
      },
      onVisibilityFilter(val: string) {
        this.$store.commit('SET_VISIBILITY_FILTER', val);
        this.$store.dispatch('fetchAll');
      },
      async toggleDetailVisibility() {
        if (!this.detailMedia || this.detailVisibilityBusy) return;
        this.detailVisibilityBusy = true;
        try {
          const updated = await this.$store.dispatch('toggleVisibility', {
            id: this.detailMedia.id,
            isPublic: !this.detailMedia.is_public,
          });
          if (updated) {
            this.openDetailModal(updated);
          }
        } finally {
          this.detailVisibilityBusy = false;
        }
      },
      openUpload() {
        this.uploadFolder = this.$store.state.currentPath || 'general';
        this.uploadBackend = this.$store.state.activeBackend || 'local';
        this.uploadModalOpen = true;
        setTimeout(() => this.remountUploadWidget(), 30);
      },
      closeUpload() {
        this.uploadModalOpen = false;
      },
      openTransferModal(mediaItem: any) {
        this.$store.commit('SET_ACTIVE_MIGRATION', null);
        const providers = this.$store.state.providers || [];
        if (mediaItem) {
          const meta = typeof mediaItem.metadata === 'object' && mediaItem.metadata ? mediaItem.metadata : {};
          const srcBackend = mediaItem.storage_backend || 'local';
          const fname = meta.storage_filename || mediaItem.filename;
          const pdir =
            meta.storage_path_dir !== undefined
              ? meta.storage_path_dir
              : (mediaItem.relative_path || '').includes('/')
              ? (mediaItem.relative_path || '').split('/').slice(0, -1).join('/')
              : '';
          this.transferSourceBackend = srcBackend;
          this.transferScope = 'files';
          this.transferFiles = [{ filename: fname, path_dir: pdir, file_size: mediaItem.size_bytes || 0 }];
        } else {
          this.transferSourceBackend = this.$store.state.activeBackend || 'local';
          this.transferScope = this.$store.state.currentPath ? 'prefix' : 'all';
          this.transferPrefix = this.$store.state.currentPath || '';
          this.transferFiles = [];
        }
        const other = providers.find((p: any) => p.id !== this.transferSourceBackend);
        this.transferTargetBackend = other ? other.id : '';
        this.transferMode = 'copy';
        this.transferConflict = 'skip';
        this.transferModalOpen = true;
      },
      closeTransferModal() {
        this.transferModalOpen = false;
        if (this._migrationPollTimer) {
          clearInterval(this._migrationPollTimer);
          this._migrationPollTimer = null;
        }
      },
      async startTransfer() {
        const job = await this.$store.dispatch('createMigrationJob', {
          source_backend: this.transferSourceBackend,
          target_backend: this.transferTargetBackend,
          mode: this.transferMode,
          scope: this.transferScope,
          files: this.transferScope === 'files' ? this.transferFiles : undefined,
          prefix: this.transferScope === 'prefix' ? this.transferPrefix : '',
          conflict_policy: this.transferConflict,
          async: true,
        });
        if (job && job.job_id) {
          this.pollMigrationJob(job.job_id);
        }
      },
      pollMigrationJob(jobId: string) {
        if (this._migrationPollTimer) clearInterval(this._migrationPollTimer);
        this._migrationPollTimer = setInterval(async () => {
          const st = await this.$store.dispatch('fetchMigrationJob', jobId);
          if (!st || ['completed', 'completed_with_errors', 'failed', 'cancelled', 'paused'].includes(st.status)) {
            clearInterval(this._migrationPollTimer);
            this._migrationPollTimer = null;
          }
        }, 1500);
      },
      async controlTransfer(action: 'pause' | 'resume' | 'cancel') {
        const job = this.$store.state.activeMigrationJob;
        if (!job?.job_id) return;
        const updated = await this.$store.dispatch('controlMigrationJob', { jobId: job.job_id, action });
        if (action === 'resume' && updated?.job_id) {
          this.pollMigrationJob(updated.job_id);
        }
      },
      remountUploadWidget() {
        const slot = document.getElementById('melodi-media-upload-widget-slot');
        const widgets = (window as any).melodi?.widgets;
        if (!slot || !widgets?.mountUpload) return;
        widgets.mountUpload(slot, {
          variant: 'dropzone',
          label: `Déposez vos fichiers (${this.uploadBackend})`,
          hint: 'Supporte les gros fichiers (Go) avec pause, reprise et annulation. Enregistrement automatique dans la Médiathèque.',
          multiple: true,
          pathDir: this.uploadFolder || 'general',
          folder: this.uploadFolder || 'general',
          backend: this.uploadBackend || 'local',
          moduleSlug: 'melodi_media',
          visibility: 'public',
          autoStart: true,
          registerInMedia: true,
          onUploaded: () => {
            this.$store.dispatch('fetchAll');
          },
        });
      },
      async onDelete(m: any, permanent: boolean | null = null) {
        const isPermanent = permanent === null ? this.$store.state.activeSection === 'trash' : Boolean(permanent);
        const source = m?.source_module || 'melodi_media';
        const ref = m?.source_reference ? ` (${m.source_reference})` : '';
        const backend = m?.storage_backend || 'local';
        const msg = isPermanent
          ? `Supprimer DÉFINITIVEMENT « ${m?.title || m?.original_filename} » ?\nModule : ${source}${ref} · Fournisseur : ${backend}\nCette action est irréversible.`
          : `Déplacer « ${m?.title || m?.original_filename} » dans la corbeille (rétention 30 jours) ?\nModule : ${source}${ref} · Fournisseur : ${backend}`;
        if (!window.confirm(msg)) return false;
        return await this.$store.dispatch('deleteMedia', { id: m.id, permanent: isPermanent });
      },
    },
    async mounted() {
      const hash = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0];
      if (['all', 'image', 'video', 'audio', 'document', 'other'].includes(hash)) {
        this.$store.commit('SET_TAB', hash);
      }
      await this.$store.dispatch('fetchProviders');
      const syncSelect = () => {
        const sel = document.querySelector<HTMLSelectElement>('[data-testid="media-provider-select"]');
        if (sel && this.$store.state.selectedBackend) {
          sel.value = this.$store.state.selectedBackend;
        }
      };
      syncSelect();
      requestAnimationFrame(syncSelect);
      await this.$store.dispatch('fetchAll');
    },
  });

  app.use(store);
  app.use(router);
  app.mount('#melodi-media-app');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountMediaSpa);
} else {
  mountMediaSpa();
}
