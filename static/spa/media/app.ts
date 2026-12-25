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
      };
    },
    computed: {
      activeConcreteBackend() {
        return this.$store.state.selectedBackend !== 'all'
          ? this.$store.state.selectedBackend
          : this.$store.state.defaultBackend || 'local';
      },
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
              <option value="all">Tous les fournisseurs</option>
              <option v-for="p in $store.state.providers" :key="p.id" :value="p.id">
                [[ p.name || p.id ]] ([[ p.id ]])[[ p.is_default ? ' ★' : '' ]]
              </option>
            </select>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="$store.state.syncing" @click="$store.dispatch('syncProvider', {})" title="Indexer dans la Médiathèque tous les fichiers présents sur ce fournisseur">
              <img :src="icon('sync')" alt="" width="16" height="16">
              <span v-if="$store.state.syncing">Synchro...</span>
              <span v-else>Synchroniser ([[ activeConcreteBackend ]])</span>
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

        <!-- Barre d'outils : Section (Catalogue / Explorer) + Types + Modes d'affichage + Recherche -->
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
                Explorer le fournisseur ([[ activeConcreteBackend ]])
              </button>
            </div>

            <!-- Modes d'affichage (Grille / Liste / Compact) -->
            <div v-if="$store.state.activeSection === 'catalog'" class="d-flex align-items-center gap-1" role="group" aria-label="Mode d'affichage">
              <button
                type="button"
                class="ds-btn ds-btn-sm"
                :class="$store.state.viewMode === 'grid' ? 'ds-btn-primary' : 'ds-btn-outline'"
                @click="setViewMode('grid')"
                title="Vue Grille"
              >
                Grille
              </button>
              <button
                type="button"
                class="ds-btn ds-btn-sm"
                :class="$store.state.viewMode === 'list' ? 'ds-btn-primary' : 'ds-btn-outline'"
                @click="setViewMode('list')"
                title="Vue Liste détaillée"
              >
                Liste
              </button>
              <button
                type="button"
                class="ds-btn ds-btn-sm"
                :class="$store.state.viewMode === 'compact' ? 'ds-btn-primary' : 'ds-btn-outline'"
                @click="setViewMode('compact')"
                title="Vue Compacte"
              >
                Compact
              </button>
            </div>
          </div>

          <!-- Filtres Catalogue -->
          <div v-if="$store.state.activeSection === 'catalog'">
            <div class="med-tabs-scroll mb-3">
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'all' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('all')">[[ labels.tabAll ]]</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'image' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('image')">[[ labels.tabImage ]]</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'video' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('video')">Vidéos</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'audio' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('audio')">Audio</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'document' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('document')">[[ labels.tabDocument ]]</button>
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'other' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('other')">[[ labels.tabOther ]]</button>
            </div>
            <div class="row g-2">
              <div class="col-12 col-md-7">
                <input type="search" class="ds-input w-100" :value="$store.state.search" :placeholder="labels.searchPlaceholder" @input="onSearch($event.target.value)" />
              </div>
              <div class="col-12 col-md-5">
                <input type="text" class="ds-input w-100" :value="$store.state.sourceModuleFilter" :placeholder="labels.filterSourcePlaceholder" @input="onSourceFilter($event.target.value)" />
              </div>
            </div>
          </div>

          <!-- Filtres Explorer -->
          <div v-else class="row g-2 align-items-center">
            <div class="col-12 col-md-9">
              <input
                type="text"
                class="ds-input w-100"
                :value="$store.state.explorerPrefix"
                placeholder="Préfixe / sous-dossier dans le fournisseur (ex: media/, temp_widget_tests/)..."
                @input="$store.commit('SET_EXPLORER_PREFIX', $event.target.value)"
                @keydown.enter="$store.dispatch('fetchExplorer', { append: false })"
              />
            </div>
            <div class="col-12 col-md-3">
              <button type="button" class="ds-btn ds-btn-primary ds-btn-sm w-100" @click="$store.dispatch('fetchExplorer', { append: false })">
                Explorer [[ activeConcreteBackend ]]
              </button>
            </div>
          </div>
        </div>

        <!-- SECTION CATALOGUE -->
        <div v-if="$store.state.activeSection === 'catalog'">
          <div v-if="$store.state.loading" class="ds-card p-3">
            <div class="ds-skeleton-line mb-2" style="height: 44px;"></div>
            <div class="ds-skeleton-line" style="height: 44px;"></div>
          </div>

          <div v-else-if="$store.state.items.length === 0" class="ds-card p-4 text-center">
            <h2 class="h6 fw-bold mb-1">[[ labels.emptyTitle ]]</h2>
            <p class="text-muted small mb-0">[[ labels.emptyDesc ]]</p>
          </div>

          <!-- MODE GRILLE -->
          <div v-else-if="$store.state.viewMode === 'grid'" class="row g-3">
            <div v-for="m in $store.state.items" :key="m.id" class="col-12 col-sm-6 col-lg-4 col-xl-3">
              <div class="ds-card p-3 h-100 d-flex flex-column justify-content-between border rounded-3">
                <div>
                  <div class="position-relative mb-2 rounded-2 overflow-hidden d-flex align-items-center justify-content-center" style="height: 130px; background: var(--ds-color-bg-subtle, #f1f5f9);">
                    <img v-if="m.media_type === 'image'" :src="previewUrl(m)" alt="" style="width: 100%; height: 100%; object-fit: cover;" />
                    <img v-else :src="icon(typeIcon(m), '#4f46e5')" alt="" width="40" height="40" />
                    <span class="ds-badge ds-badge-neutral position-absolute top-0 start-0 m-2">[[ m.storage_backend || 'local' ]]</span>
                    <span class="ds-badge ds-badge-info position-absolute top-0 end-0 m-2" title="Module d'origine">[[ m.source_module || 'melodi_media' ]]</span>
                  </div>
                  <div class="fw-semibold small text-truncate" :title="m.title || m.original_filename">[[ m.title || m.original_filename ]]</div>
                  <div class="text-muted mb-2" style="font-size: 0.76rem;">
                    [[ fmtSize(m.size_bytes) ]] · [[ m.folder ]]
                    <span v-if="m.source_reference"> · [[ m.source_reference ]]</span>
                  </div>
                </div>
                <div class="d-flex justify-content-between align-items-center pt-2 border-top">
                  <code class="small text-muted">[[ m.id ]]</code>
                  <div class="d-flex gap-1">
                    <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="Télécharger (stream)">
                      <img :src="icon('file_download')" alt="" width="16" height="16">
                    </a>
                    <a :href="previewUrl(m)" target="_blank" rel="noopener" class="ds-btn ds-btn-ghost ds-btn-sm" title="Ouvrir">
                      <img :src="icon('open_in_new')" alt="" width="16" height="16">
                    </a>
                    <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer (vérifié par hook before_delete)" @click="onDelete(m)">
                      <img :src="icon('delete', '#dc2626')" alt="" width="16" height="16">
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- MODE COMPACT -->
          <div v-else-if="$store.state.viewMode === 'compact'" class="ds-card p-2">
            <div class="d-flex flex-column gap-1">
              <div v-for="m in $store.state.items" :key="m.id" class="d-flex align-items-center justify-content-between gap-2 px-2 py-1 rounded-2 border-bottom">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <img :src="icon(typeIcon(m), '#4f46e5')" alt="" width="16" height="16" class="flex-shrink-0" />
                  <span class="small fw-semibold text-truncate" :title="m.title || m.original_filename">[[ m.title || m.original_filename ]]</span>
                  <span class="ds-badge ds-badge-info" style="font-size: 0.7rem;">[[ m.source_module || 'melodi_media' ]]</span>
                  <span class="ds-badge ds-badge-neutral" style="font-size: 0.7rem;">[[ m.storage_backend || 'local' ]]</span>
                  <span class="small text-muted d-none d-sm-inline">[[ fmtSize(m.size_bytes) ]]</span>
                </div>
                <div class="d-flex align-items-center gap-1 flex-shrink-0">
                  <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="Télécharger">
                    <img :src="icon('file_download')" alt="" width="15" height="15">
                  </a>
                  <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer" @click="onDelete(m)">
                    <img :src="icon('delete', '#dc2626')" alt="" width="15" height="15">
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- MODE LISTE DÉTAILLÉE -->
          <div v-else class="ds-card p-0 overflow-hidden">
            <div class="table-responsive">
              <table class="ds-table w-100 mb-0">
                <thead>
                  <tr>
                    <th>[[ labels.colFile ]]</th>
                    <th>[[ labels.colSource ]]</th>
                    <th>Provider</th>
                    <th class="d-none d-sm-table-cell">[[ labels.colSize ]]</th>
                    <th class="d-none d-lg-table-cell">[[ labels.colFolder ]]</th>
                    <th class="text-end">[[ labels.colActions ]]</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="m in $store.state.items" :key="m.id">
                    <td>
                      <div class="d-flex align-items-center gap-2">
                        <img v-if="m.media_type === 'image'" :src="previewUrl(m)" alt="" class="med-thumb" />
                        <div v-else class="med-thumb d-flex align-items-center justify-content-center">
                          <img :src="icon(typeIcon(m), '#4f46e5')" alt="" width="20" height="20">
                        </div>
                        <div class="min-w-0">
                          <div class="fw-semibold text-truncate" style="max-width: 280px;">[[ m.title || m.original_filename ]]</div>
                          <div class="small text-muted">
                            [[ m.mime_type ]] · <code>[[ m.id ]]</code>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div class="d-flex flex-column align-items-start gap-1">
                        <span class="ds-badge ds-badge-info ds-badge-pill">[[ m.source_module || 'melodi_media' ]]</span>
                        <a v-if="m.source_url" :href="m.source_url" class="small text-decoration-none">[[ m.source_reference || m.source_entity_id || 'Voir source' ]]</a>
                        <span v-else-if="m.source_reference" class="small text-muted">[[ m.source_reference ]]</span>
                      </div>
                    </td>
                    <td>
                      <span class="ds-badge ds-badge-neutral">[[ m.storage_backend || 'local' ]]</span>
                    </td>
                    <td class="d-none d-sm-table-cell small text-nowrap">[[ fmtSize(m.size_bytes) ]]</td>
                    <td class="d-none d-lg-table-cell"><span class="ds-badge ds-badge-neutral">[[ m.folder ]]</span></td>
                    <td class="text-end text-nowrap">
                      <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="Télécharger">
                        <img :src="icon('file_download')" alt="" width="16" height="16">
                      </a>
                      <a :href="previewUrl(m)" target="_blank" rel="noopener" class="ds-btn ds-btn-ghost ds-btn-sm" title="Ouvrir">
                        <img :src="icon('open_in_new')" alt="" width="16" height="16">
                      </a>
                      <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer" @click="onDelete(m)">
                        <img :src="icon('delete', '#dc2626')" alt="" width="16" height="16">
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- SECTION EXPLORER LE FOURNISSEUR -->
        <div v-else class="ds-card p-3">
          <div v-if="!$store.state.explorerSupported" class="ds-alert ds-alert-warning small mb-0">
            Le fournisseur <code>[[ activeConcreteBackend ]]</code> ne supporte pas encore <code>list_objects()</code>.
          </div>
          <div v-else-if="$store.state.explorerLoading && !$store.state.explorerItems.length">
            <div class="ds-skeleton-line mb-2" style="height: 44px;"></div>
            <div class="ds-skeleton-line" style="height: 44px;"></div>
          </div>
          <div v-else-if="!$store.state.explorerItems.length" class="text-center py-4 text-muted small">
            Aucun objet physique trouvé sur <code>[[ activeConcreteBackend ]]</code>.
          </div>
          <div v-else class="d-flex flex-column gap-2">
            <div v-for="obj in $store.state.explorerItems" :key="obj.relative_path" class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 p-2 border rounded-3">
              <div class="d-flex align-items-center gap-2 min-w-0">
                <img :src="icon(typeIcon(obj), '#4f46e5')" alt="" width="18" height="18" class="flex-shrink-0" />
                <div class="min-w-0">
                  <div class="small fw-semibold text-truncate">[[ obj.filename ]]</div>
                  <div class="text-muted" style="font-size: 0.76rem;">
                    <code>[[ obj.path_dir || '/' ]]</code> · [[ fmtSize(obj.file_size) ]] · <span class="ds-badge ds-badge-neutral">[[ obj.storage_backend ]]</span>
                  </div>
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <span v-if="obj.already_in_media" class="ds-badge ds-badge-success">Catalogué ([[ obj.media_id ]])</span>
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

        <!-- MODALE UPLOAD (branchée sur MelodiUploadWidget : gros fichiers Go + pause/reprise + choix provider) -->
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
      openUpload() {
        this.uploadFolder = 'general';
        this.uploadBackend = this.activeConcreteBackend;
        this.uploadModalOpen = true;
        setTimeout(() => this.remountUploadWidget(), 30);
      },
      closeUpload() {
        this.uploadModalOpen = false;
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
          pathDir: `media/${this.uploadFolder || 'general'}`,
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
      async onDelete(m: any) {
        const source = m?.source_module || 'melodi_media';
        const ref = m?.source_reference ? ` (${m.source_reference})` : '';
        const backend = m?.storage_backend || 'local';
        const msg =
          `Supprimer définitivement « ${m?.title || m?.original_filename} » ?\n` +
          `Module d'origine : ${source}${ref}\n` +
          `Fournisseur : ${backend}\n\n` +
          `Note : un contrôle d'intégrité (hook media.before_delete) vérifiera qu'aucun module ne verrouille cette ressource.`;
        if (!window.confirm(msg)) return;
        await this.$store.dispatch('deleteMedia', { id: m.id, successMessage: this.labels.deletedSuccess });
      },
    },
    async mounted() {
      const hash = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0];
      if (['all', 'image', 'video', 'audio', 'document', 'other'].includes(hash)) {
        this.$store.commit('SET_TAB', hash);
      }
      await this.$store.dispatch('fetchProviders');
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
