import{createApp as m}from"/static/base/melodiJS/index.js";import{store as u}from"./store.js";import{router as b}from"./router.js";function v(){const l=document.getElementById("melodi-media-i18n");if(!l)return{};try{return JSON.parse(l.textContent||"{}")}catch{return{}}}function f(l,i){const o=window._url;if(typeof o=="function")return o("icons",i?{name:l,fill:i}:{name:l});const d=new URLSearchParams({name:l});return i&&d.set("fill",i),`/static_base_icons?${d.toString()}`}function h(l){if(!l||l<=0)return"0 o";const i=["o","Ko","Mo","Go","To"];let o=l,d=0;for(;o>=1024&&d<i.length-1;)o/=1024,d+=1;return`${o.toFixed(d===0?0:1)} ${i[d]}`}function g(l){if(l?.is_dir)return"folder_open";const i=String(l?.media_type||l?.mime_type||"").toLowerCase();return i==="video"||i.startsWith("video/")?"video_file":i==="audio"||i.startsWith("audio/")?"audio_file":i==="image"||i.startsWith("image/")?"image":"description"}function p(){if(!document.getElementById("melodi-media-app"))return;const i=v();let o=null;const d=m({store:u,router:b,data(){return{labels:i,uploadModalOpen:!1,uploadFolder:"general",uploadBackend:"local",transferModalOpen:!1,transferSourceBackend:"local",transferTargetBackend:"",transferMode:"copy",transferScope:"all",transferPrefix:"",transferConflict:"skip",transferFiles:[],detailModalOpen:!1,detailMedia:null,detailMetadataEntries:[],detailCopiedKey:"",detailVisibilityBusy:!1,detailShareTtl:3600,detailShareUrl:"",detailShareBusy:!1,auditModalOpen:!1,bulkBusy:!1}},template:`
      <div>
        <!-- En-t\xEAte -->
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
                [[ p.name || p.id ]] ([[ p.id ]])[[ p.is_default ? ' \u2605' : '' ]]
              </option>
            </select>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="openAuditModal" title="R\xE9partition d'espace par fournisseur/module et audit d'int\xE9grit\xE9">
              <img :src="icon('analytics')" alt="" width="16" height="16">
              <span>Audit & Quotas</span>
            </button>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="openTransferModal(null)" title="Copier ou d\xE9placer des fichiers entre deux fournisseurs de stockage">
              <img :src="icon('drive_file_move')" alt="" width="16" height="16">
              <span>Transf\xE9rer</span>
            </button>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="$store.state.syncing" @click="$store.dispatch('syncProvider', {})" title="Indexer dans la M\xE9diath\xE8que tous les fichiers pr\xE9sents sur ce fournisseur">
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
          <button type="button" class="ds-close-btn" @click="$store.commit('SET_ERROR', null)">\u2715</button>
        </div>

        <div v-if="$store.state.syncSummary" class="ds-alert ds-alert-success mb-3 d-flex justify-content-between align-items-center">
          <span>[[ $store.state.syncSummary ]]</span>
          <button type="button" class="ds-close-btn" @click="$store.commit('SET_SYNC_SUMMARY', null)">\u2715</button>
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
                Catalogue M\xE9diath\xE8que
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
              <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'video' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('video')">Vid\xE9os</button>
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
                  aria-label="Filtrer par visibilit\xE9"
                  data-testid="media-visibility-filter"
                >
                  <option value="all">Visibilit\xE9 : Tous</option>
                  <option value="public">Public uniquement</option>
                  <option value="private">Priv\xE9 uniquement</option>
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
                placeholder="Pr\xE9fixe / sous-dossier (ex: media, hub_packages/tools)..."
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
              <span>Les fichiers dans la corbeille sont conserv\xE9s 30 jours avant purge automatique. Vous pouvez les restaurer ou les supprimer d\xE9finitivement.</span>
              <button v-if="$store.state.items.length > 0" type="button" class="ds-btn ds-btn-danger ds-btn-sm" @click="onPurgeTrash">
                Vider la corbeille
              </button>
            </div>
          </div>

          <!-- Barre d'actions en lot (Multi-s\xE9lection) -->
          <div v-if="$store.state.selectedIds.length > 0" class="col-12">
            <div class="ds-card p-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2 border" style="background: var(--ds-color-bg-subtle, #f8fafc);">
              <div class="d-flex align-items-center gap-2 small">
                <strong>[[ $store.state.selectedIds.length ]] fichier(s) s\xE9lectionn\xE9(s)</strong>
                <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" @click="$store.commit('CLEAR_SELECTION')">D\xE9s\xE9lectionner</button>
              </div>
              <div v-if="$store.state.activeSection === 'trash'" class="d-flex flex-wrap gap-1">
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="runBulk('restore')">Restaurer</button>
                <button type="button" class="ds-btn ds-btn-danger ds-btn-sm" :disabled="bulkBusy" @click="runBulk('purge')">Supprimer d\xE9finitivement</button>
              </div>
              <div v-else class="d-flex flex-wrap gap-1">
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="runBulk('set_visibility', { visibility: 'public' })">Rendre Public</button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="runBulk('set_visibility', { visibility: 'private' })">Rendre Priv\xE9</button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="onBulkMoveFolder">D\xE9placer dossier</button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="bulkBusy" @click="openBulkTransferModal">Transf\xE9rer</button>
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

                <!-- N\u0153uds de l'arbre -->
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
                    [[ node.expanded ? '\u25BE' : '\u25B8' ]]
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
                \u2191 Dossier parent
              </button>
            </div>

            <!-- Sous-dossiers imm\xE9diats cliquables (quand on est dans un dossier en mode explorateur) -->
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
                      [[ fmtSize(m.size_bytes) ]] \xB7 [[ m.relative_path ]]
                    </div>
                  </div>
                    <div class="d-flex justify-content-between align-items-center pt-2 border-top">
                      <div class="d-flex align-items-center gap-2">
                        <input
                          type="checkbox"
                          :checked="$store.state.selectedIds.includes(m.id)"
                          @change="$store.commit('TOGGLE_SELECT_ID', m.id)"
                          aria-label="S\xE9lectionner"
                        />
                        <span class="ds-badge" :class="m.is_public ? 'ds-badge-success' : 'ds-badge-secondary'" style="font-size: 0.68rem;">
                          [[ m.is_public ? 'Public' : 'Priv\xE9' ]]
                        </span>
                      </div>
                      <div v-if="$store.state.activeSection === 'trash'" class="d-flex gap-1">
                        <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="$store.dispatch('restoreMedia', m.id)">Restaurer</button>
                        <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer d\xE9finitivement" @click="onDelete(m, true)">
                          <img :src="icon('delete', '#dc2626')" alt="" width="16" height="16">
                        </button>
                      </div>
                      <div v-else class="d-flex gap-1">
                      <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="T\xE9l\xE9charger (stream)">
                        <img :src="icon('file_download')" alt="" width="16" height="16">
                      </a>
                      <a :href="previewUrl(m)" target="_blank" rel="noopener" class="ds-btn ds-btn-ghost ds-btn-sm" title="Ouvrir">
                        <img :src="icon('open_in_new')" alt="" width="16" height="16">
                      </a>
                      <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Transf\xE9rer vers un autre provider" @click="openTransferModal(m)">
                        <img :src="icon('drive_file_move')" alt="" width="16" height="16">
                      </button>
                      <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer (v\xE9rifi\xE9 par hook before_delete)" @click="onDelete(m)">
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
                    <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="T\xE9l\xE9charger">
                      <img :src="icon('file_download')" alt="" width="15" height="15">
                    </a>
                    <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Transf\xE9rer" @click="openTransferModal(m)">
                      <img :src="icon('drive_file_move')" alt="" width="15" height="15">
                    </button>
                    <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Supprimer" @click="onDelete(m)">
                      <img :src="icon('delete', '#dc2626')" alt="" width="15" height="15">
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- MODE LISTE D\xC9TAILL\xC9E -->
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
                          aria-label="Tout s\xE9lectionner"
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
                          aria-label="S\xE9lectionner"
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
                          <a :href="downloadUrl(m)" class="ds-btn ds-btn-ghost ds-btn-sm" title="T\xE9l\xE9charger">
                            <img :src="icon('file_download')" alt="" width="16" height="16">
                          </a>
                          <a :href="previewUrl(m)" target="_blank" rel="noopener" class="ds-btn ds-btn-ghost ds-btn-sm" title="Ouvrir">
                            <img :src="icon('open_in_new')" alt="" width="16" height="16">
                          </a>
                          <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" title="Transf\xE9rer vers un autre provider" @click="openTransferModal(m)">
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
                <span>Affichage [[ $store.state.pageStart ]]\u2013[[ $store.state.pageEnd ]] sur [[ $store.state.total ]]</span>
                <select class="ds-input ds-input-sm" style="width: auto;" :value="$store.state.perPage" @change="onPerPageChange($event.target.value)" aria-label="\xC9l\xE9ments par page">
                  <option value="12">12 / page</option>
                  <option value="24">24 / page</option>
                  <option value="48">48 / page</option>
                  <option value="100">100 / page</option>
                </select>
              </div>
              <div class="d-flex flex-wrap align-items-center gap-1">
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="$store.state.page <= 1" @click="goToPage($store.state.page - 1)">
                  \xAB Pr\xE9c\xE9dent
                </button>
                <button
                  v-for="(p, idx) in $store.state.pageNumbers"
                  :key="'pg-' + idx + '-' + p"
                  type="button"
                  class="ds-btn ds-btn-sm"
                  :class="p === $store.state.page ? 'ds-btn-primary' : 'ds-btn-outline'"
                  :disabled="p === '\u2026'"
                  @click="p !== '\u2026' && goToPage(p)"
                >
                  [[ p ]]
                </button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="$store.state.page >= $store.state.totalPages" @click="goToPage($store.state.page + 1)">
                  Suivant \xBB
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- SECTION EXPLORER LE FOURNISSEUR (Hi\xE9rarchique avec dossiers cliquables) -->
        <div v-else class="ds-card p-3">
          <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
            <div class="small">
              Chemin courant sur <code>[[ $store.state.activeBackend ]]</code> : <strong>/[[ $store.state.explorerPrefix ]]</strong>
            </div>
            <button v-if="$store.state.explorerPrefix" type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="goParentExplorer">
              \u2191 Dossier parent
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
                    <span v-if="!obj.is_dir"> \xB7 [[ fmtSize(obj.file_size) ]]</span>
                    \xB7 <span class="ds-badge ds-badge-neutral">[[ obj.storage_backend ]]</span>
                  </div>
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                <button v-if="obj.is_dir" type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="enterExplorerDir(obj.relative_path)">
                  Ouvrir
                </button>
                <span v-else-if="obj.already_in_media" class="ds-badge ds-badge-success">Catalogu\xE9 ([[ obj.media_id ]])</span>
                <button v-else type="button" class="ds-btn ds-btn-primary ds-btn-sm" @click="$store.dispatch('importProviderObject', obj)">
                  Importer dans la M\xE9diath\xE8que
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
              <button type="button" class="ds-close-btn" @click="closeUpload">\u2715</button>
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
              <h2 class="h5 fw-bold mb-0">Transf\xE9rer / Migrer entre fournisseurs</h2>
              <button type="button" class="ds-close-btn" @click="closeTransferModal">\u2715</button>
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
                  <option value="move">D\xE9placer / Migrer (v\xE9rif. SHA-256 puis supprimer source)</option>
                </select>
              </div>
              <div class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Conflit si d\xE9j\xE0 pr\xE9sent</label>
                <select class="ds-input w-100" v-model="transferConflict">
                  <option value="skip">Ignorer (skip)</option>
                  <option value="overwrite">\xC9craser (overwrite)</option>
                  <option value="rename">Renommer (rename)</option>
                </select>
              </div>

              <div v-if="transferScope === 'files'" class="col-12">
                <div class="p-2 rounded-3 border small" style="background: var(--ds-color-bg-subtle, #f8fafc);">
                  Fichier cibl\xE9 : <strong>[[ transferFiles[0]?.filename ]]</strong> (<code>[[ transferFiles[0]?.path_dir || '/' ]]</code>)
                </div>
              </div>
              <div v-else class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Port\xE9e</label>
                <select class="ds-input w-100" v-model="transferScope">
                  <option value="all">Tout le fournisseur source</option>
                  <option value="prefix">Un pr\xE9fixe / dossier pr\xE9cis</option>
                </select>
              </div>
              <div v-if="transferScope === 'prefix'" class="col-12 col-sm-6">
                <label class="ds-label small mb-1">Pr\xE9fixe / dossier source</label>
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
                <span>Fichiers : [[ $store.state.activeMigrationJob.processed_files ]]/[[ $store.state.activeMigrationJob.total_files ]] (OK: [[ $store.state.activeMigrationJob.succeeded_files ]], Ignor\xE9s: [[ $store.state.activeMigrationJob.skipped_files ]], Erreurs: [[ $store.state.activeMigrationJob.failed_files ]])</span>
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
                <span v-if="$store.state.migrationSubmitting">D\xE9marrage...</span>
                <span v-else>Lancer le transfert</span>
              </button>
            </div>
          </div>
        </div>

        <!-- MODALE D\xC9TAILS & M\xC9TADONN\xC9ES DU FICHIER -->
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
                    [[ detailMedia.is_public ? 'Public' : 'Priv\xE9' ]]
                  </span>
                </div>
              </div>
              <button type="button" class="ds-close-btn flex-shrink-0" @click="closeDetailModal">\u2715</button>
            </div>

            <!-- Aper\xE7u m\xE9dia -->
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
                  <div class="text-muted" style="font-size: 0.72rem;">Cr\xE9\xE9 le</div>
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
                    [[ detailCopiedKey === 'sha256' ? 'Copi\xE9 !' : 'Copier' ]]
                  </button>
                </div>
              </div>
            </div>

            <!-- Tra\xE7abilit\xE9 inter-modules -->
            <div class="mb-3">
              <div class="small fw-bold mb-1">Tra\xE7abilit\xE9 & Origine</div>
              <div class="p-2 rounded-2 border small" style="background: var(--ds-color-bg-subtle, #f8fafc);">
                <div class="row g-2">
                  <div class="col-6 col-sm-4">
                    <span class="text-muted">Module :</span> <strong>[[ detailMedia.source_module || 'melodi_media' ]]</strong>
                  </div>
                  <div class="col-6 col-sm-4">
                    <span class="text-muted">Entit\xE9 :</span> <strong>[[ detailMedia.source_entity_type || '\u2014' ]]</strong>
                  </div>
                  <div class="col-6 col-sm-4">
                    <span class="text-muted">ID entit\xE9 :</span> <code>[[ detailMedia.source_entity_id || '\u2014' ]]</code>
                  </div>
                  <div v-if="detailMedia.source_reference" class="col-6 col-sm-6">
                    <span class="text-muted">R\xE9f\xE9rence :</span> <strong>[[ detailMedia.source_reference ]]</strong>
                  </div>
                  <div v-if="detailMedia.uploaded_by" class="col-6 col-sm-6">
                    <span class="text-muted">Upload\xE9 par :</span> <code>[[ detailMedia.uploaded_by ]]</code>
                  </div>
                  <div v-if="detailMedia.source_url" class="col-12">
                    <span class="text-muted">Lien source :</span>
                    <a :href="detailMedia.source_url" class="text-decoration-none">[[ detailMedia.source_url ]]</a>
                  </div>
                </div>
              </div>
            </div>

            <!-- M\xE9tadonn\xE9es techniques / personnalis\xE9es -->
            <div class="mb-3">
              <div class="small fw-bold mb-1">M\xE9tadonn\xE9es d\xE9taill\xE9es</div>
              <div v-if="!detailMetadataEntries.length" class="small text-muted p-2 border rounded-2">
                Aucune m\xE9tadonn\xE9e suppl\xE9mentaire.
              </div>
              <div v-else class="table-responsive border rounded-2">
                <table class="ds-table w-100 mb-0 small">
                  <thead>
                    <tr>
                      <th style="width: 35%;">Cl\xE9</th>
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
                <div class="small fw-bold">Lien de partage temporaire (URL sign\xE9e)</div>
                <div class="d-flex align-items-center gap-1">
                  <select class="ds-input ds-input-sm" style="width: auto;" :value="detailShareTtl" @change="detailShareTtl = Number($event.target.value)">
                    <option :value="3600">1 heure</option>
                    <option :value="86400">24 heures</option>
                    <option :value="604800">7 jours</option>
                  </select>
                  <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" :disabled="detailShareBusy" @click="onGenerateShareLink">
                    [[ detailShareBusy ? 'G\xE9n\xE9ration...' : 'G\xE9n\xE9rer' ]]
                  </button>
                </div>
              </div>
              <div v-if="detailShareUrl" class="d-flex align-items-center gap-2 mt-2">
                <input type="text" class="ds-input ds-input-sm flex-grow-1 font-monospace" :value="detailShareUrl" readonly />
                <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" @click="copyDetailText('share', detailShareUrl)">
                  [[ detailCopiedKey === 'share' ? 'Copi\xE9 !' : 'Copier' ]]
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
                  <span v-else>[[ detailMedia.is_public ? 'Rendre priv\xE9' : 'Rendre public' ]]</span>
                </button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="copyDetailText('url', absoluteUrl(detailMedia.public_url))">
                  [[ detailCopiedKey === 'url' ? 'Lien copi\xE9 !' : 'Copier le lien' ]]
                </button>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" @click="openTransferFromDetail">
                  Transf\xE9rer
                </button>
                <a :href="downloadUrl(detailMedia)" class="ds-btn ds-btn-primary ds-btn-sm">
                  T\xE9l\xE9charger
                </a>
                <button type="button" class="ds-btn ds-btn-secondary ds-btn-sm" @click="closeDetailModal">
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
        <!-- Modale Audit d'int\xE9grit\xE9 & R\xE9partition d'espace -->
        <div v-if="auditModalOpen" class="med-modal-backdrop" @click.self="auditModalOpen = false">
          <div class="ds-card p-3 p-md-4 med-modal-panel" style="max-width: 780px; max-height: 90vh; overflow-y: auto;">
            <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
              <h2 class="h6 fw-bold mb-0">Audit d'int\xE9grit\xE9 & R\xE9partition de l'espace</h2>
              <button type="button" class="ds-close-btn" @click="auditModalOpen = false">\u2715</button>
            </div>

            <div v-if="$store.state.breakdown" class="row g-3 mb-3">
              <div class="col-12 col-md-6">
                <div class="p-3 rounded-2 border h-100">
                  <div class="small fw-bold mb-2">Par fournisseur de stockage</div>
                  <div v-for="row in $store.state.breakdown.by_provider" :key="row.storage_backend" class="d-flex justify-content-between small py-1 border-bottom">
                    <code>[[ row.storage_backend ]]</code>
                    <span>[[ row.file_count ]] fichier(s) \xB7 <strong>[[ fmtSize(row.total_size_bytes) ]]</strong></span>
                  </div>
                  <div class="d-flex justify-content-between small pt-2 text-muted">
                    <span>Corbeille</span>
                    <span>[[ $store.state.breakdown.trash.file_count ]] fichier(s) \xB7 [[ fmtSize($store.state.breakdown.trash.total_size_bytes) ]]</span>
                  </div>
                </div>
              </div>
              <div class="col-12 col-md-6">
                <div class="p-3 rounded-2 border h-100">
                  <div class="small fw-bold mb-2">Par module d'origine</div>
                  <div v-for="row in $store.state.breakdown.by_module" :key="row.source_module" class="d-flex justify-content-between small py-1 border-bottom">
                    <span class="ds-badge ds-badge-info">[[ row.source_module ]]</span>
                    <span>[[ row.file_count ]] fichier(s) \xB7 <strong>[[ fmtSize(row.total_size_bytes) ]]</strong></span>
                  </div>
                </div>
              </div>
            </div>

            <div class="p-3 rounded-2 border mb-3">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div>
                  <div class="small fw-bold">Audit d'int\xE9grit\xE9 ([[ $store.state.activeBackend ]])</div>
                  <div class="text-muted" style="font-size: 0.75rem;">Compare la base M\xE9diath\xE8que aux objets r\xE9els pr\xE9sents sur le fournisseur.</div>
                </div>
                <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" :disabled="$store.state.auditLoading" @click="$store.dispatch('runAudit')">
                  [[ $store.state.auditLoading ? 'Analyse en cours...' : 'Lancer l\u2019audit' ]]
                </button>
              </div>
              <div v-if="$store.state.auditResult" class="small mt-2">
                <div class="ds-alert mb-2" :class="$store.state.auditResult.healthy ? 'ds-alert-success' : 'ds-alert-warning'">
                  <span v-if="$store.state.auditResult.healthy">Fournisseur sain : aucune incoh\xE9rence d\xE9tect\xE9e ([[ $store.state.auditResult.db_records_count ]] fichiers v\xE9rifi\xE9s).</span>
                  <span v-else>
                    Incoh\xE9rences d\xE9tect\xE9es : <strong>[[ $store.state.auditResult.missing_on_provider_count ]]</strong> fiche(s) orpheline(s) en base,
                    <strong>[[ $store.state.auditResult.untracked_on_provider_count ]]</strong> objet(s) non r\xE9f\xE9renc\xE9(s) sur le provider.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `,methods:{icon(e,t){return f(e,t)},typeIcon(e){return g(e)},fmtSize(e){return h(e)},fmtDate(e){if(!e)return"\u2014";try{return new Date(e).toLocaleString()}catch{return e}},absoluteUrl(e){if(!e)return"";try{return new URL(e,window.location.origin).toString()}catch{return e}},openDetailModal(e){this.detailMedia=e,this.detailCopiedKey="";const t=e&&typeof e.metadata=="object"&&e.metadata?e.metadata:{};this.detailMetadataEntries=Object.entries(t).map(([a,s])=>({key:String(a),value:typeof s=="object"&&s!==null?JSON.stringify(s):String(s)})),this.detailShareUrl="",this.detailModalOpen=!0},closeDetailModal(){this.detailModalOpen=!1,this.detailMedia=null,this.detailMetadataEntries=[],this.detailShareUrl=""},async onGenerateShareLink(){if(!(!this.detailMedia||this.detailShareBusy)){this.detailShareBusy=!0;try{const e=await this.$store.dispatch("createShareLink",{id:this.detailMedia.id,expiresIn:this.detailShareTtl});e?.url&&(this.detailShareUrl=e.url.startsWith("http")?e.url:`${window.location.origin}${e.url}`)}finally{this.detailShareBusy=!1}}},async openAuditModal(){this.auditModalOpen=!0,await this.$store.dispatch("fetchBreakdown")},async runBulk(e,t={}){if(!this.bulkBusy&&!(e==="purge"&&!window.confirm("Supprimer d\xE9finitivement les fichiers s\xE9lectionn\xE9s ?"))){this.bulkBusy=!0;try{await this.$store.dispatch("executeBulkAction",{action:e,...t})}finally{this.bulkBusy=!1}}},async onBulkMoveFolder(){const e=window.prompt("Nom du dossier de destination (ex: archives/2026) :");!e||!e.trim()||await this.runBulk("move_folder",{folder:e.trim()})},openBulkTransferModal(){const e=(this.$store.state.items||[]).filter(s=>this.$store.state.selectedIds.includes(s.id));if(!e.length)return;const t=e[0].storage_backend||this.$store.state.activeBackend||"local",a=(this.$store.state.providers||[]).filter(s=>s.id!==t);this.transferSourceBackend=t,this.transferTargetBackend=a.length?a[0].id:"",this.transferMode="copy",this.transferConflict="skip",this.transferScope="files",this.transferFiles=e.map(s=>{const n=(s.relative_path||"").replace(/^\/+/,""),r=n.lastIndexOf("/");return{filename:r>=0?n.slice(r+1):n,path_dir:r>=0?n.slice(0,r):""}}),this.transferModalOpen=!0},async onPurgeTrash(){window.confirm("Vider d\xE9finitivement toute la corbeille ? Cette action est irr\xE9versible.")&&await this.$store.dispatch("purgeTrash",{})},async copyDetailText(e,t){if(t)try{await navigator.clipboard.writeText(t),this.detailCopiedKey=e,setTimeout(()=>{this.detailCopiedKey===e&&(this.detailCopiedKey="")},1600)}catch{}},openTransferFromDetail(){const e=this.detailMedia;this.closeDetailModal(),e&&this.openTransferModal(e)},async onDeleteFromDetail(){const e=this.detailMedia;if(!e)return;await this.onDelete(e)&&this.closeDetailModal()},previewUrl(e){return!e||!e.public_url?"#":e.public_url.includes("?")?`${e.public_url}&inline=1`:e.public_url},downloadUrl(e){return!e||!e.public_url?"#":e.public_url},setSection(e){this.$store.commit("SET_SECTION",e),e==="explorer"?this.$store.dispatch("fetchExplorer",{append:!1}):this.$store.dispatch("fetchAll")},setViewMode(e){this.$store.commit("SET_VIEW_MODE",e)},onBackendChange(e){this.$store.commit("SET_SELECTED_BACKEND",e),this.$store.state.activeSection==="explorer"?(this.$store.commit("SET_EXPLORER_PREFIX",""),this.$store.dispatch("fetchExplorer",{append:!1})):this.$store.dispatch("fetchAll")},refreshActive(){this.$store.state.activeSection==="explorer"?this.$store.dispatch("fetchExplorer",{append:!1}):this.$store.dispatch("fetchAll")},setTab(e){this.$store.commit("SET_TAB",e),this.$router.push("/"+e),this.$store.dispatch("fetchAll")},selectFolder(e){this.$store.commit("SET_CURRENT_PATH",e),this.$store.dispatch("fetchAll",{refreshTree:!1})},goParentFolder(){const t=(this.$store.state.currentPath||"").split("/").filter(Boolean);t.pop(),this.selectFolder(t.join("/"))},onToggleSubfolders(e){this.$store.commit("SET_INCLUDE_SUBFOLDERS",e),this.$store.dispatch("fetchAll",{refreshTree:!1})},goToPage(e){this.$store.commit("SET_PAGE",e),this.$store.dispatch("fetchAll",{refreshTree:!1})},onPerPageChange(e){this.$store.commit("SET_PER_PAGE",Number(e)),this.$store.dispatch("fetchAll",{refreshTree:!1})},enterExplorerDir(e){this.$store.commit("SET_EXPLORER_PREFIX",e),this.$store.dispatch("fetchExplorer",{append:!1})},goParentExplorer(){const t=(this.$store.state.explorerPrefix||"").split("/").filter(Boolean);t.pop(),this.enterExplorerDir(t.join("/"))},async onCreateFolder(){const e=window.prompt("Nom du nouveau dossier (ex: contrats_2026) :");!e||!e.trim()||await this.$store.dispatch("createFolder",e.trim())},onSearch(e){this.$store.commit("SET_SEARCH",e),o&&clearTimeout(o),o=setTimeout(()=>this.$store.dispatch("fetchAll"),250)},onSourceFilter(e){this.$store.commit("SET_SOURCE_FILTER",e),o&&clearTimeout(o),o=setTimeout(()=>this.$store.dispatch("fetchAll"),250)},onVisibilityFilter(e){this.$store.commit("SET_VISIBILITY_FILTER",e),this.$store.dispatch("fetchAll")},async toggleDetailVisibility(){if(!(!this.detailMedia||this.detailVisibilityBusy)){this.detailVisibilityBusy=!0;try{const e=await this.$store.dispatch("toggleVisibility",{id:this.detailMedia.id,isPublic:!this.detailMedia.is_public});e&&this.openDetailModal(e)}finally{this.detailVisibilityBusy=!1}}},openUpload(){this.uploadFolder=this.$store.state.currentPath||"general",this.uploadBackend=this.$store.state.activeBackend||"local",this.uploadModalOpen=!0,setTimeout(()=>this.remountUploadWidget(),30)},closeUpload(){this.uploadModalOpen=!1},openTransferModal(e){this.$store.commit("SET_ACTIVE_MIGRATION",null);const t=this.$store.state.providers||[];if(e){const s=typeof e.metadata=="object"&&e.metadata?e.metadata:{},n=e.storage_backend||"local",r=s.storage_filename||e.filename,c=s.storage_path_dir!==void 0?s.storage_path_dir:(e.relative_path||"").includes("/")?(e.relative_path||"").split("/").slice(0,-1).join("/"):"";this.transferSourceBackend=n,this.transferScope="files",this.transferFiles=[{filename:r,path_dir:c,file_size:e.size_bytes||0}]}else this.transferSourceBackend=this.$store.state.activeBackend||"local",this.transferScope=this.$store.state.currentPath?"prefix":"all",this.transferPrefix=this.$store.state.currentPath||"",this.transferFiles=[];const a=t.find(s=>s.id!==this.transferSourceBackend);this.transferTargetBackend=a?a.id:"",this.transferMode="copy",this.transferConflict="skip",this.transferModalOpen=!0},closeTransferModal(){this.transferModalOpen=!1,this._migrationPollTimer&&(clearInterval(this._migrationPollTimer),this._migrationPollTimer=null)},async startTransfer(){const e=await this.$store.dispatch("createMigrationJob",{source_backend:this.transferSourceBackend,target_backend:this.transferTargetBackend,mode:this.transferMode,scope:this.transferScope,files:this.transferScope==="files"?this.transferFiles:void 0,prefix:this.transferScope==="prefix"?this.transferPrefix:"",conflict_policy:this.transferConflict,async:!0});e&&e.job_id&&this.pollMigrationJob(e.job_id)},pollMigrationJob(e){this._migrationPollTimer&&clearInterval(this._migrationPollTimer),this._migrationPollTimer=setInterval(async()=>{const t=await this.$store.dispatch("fetchMigrationJob",e);(!t||["completed","completed_with_errors","failed","cancelled","paused"].includes(t.status))&&(clearInterval(this._migrationPollTimer),this._migrationPollTimer=null)},1500)},async controlTransfer(e){const t=this.$store.state.activeMigrationJob;if(!t?.job_id)return;const a=await this.$store.dispatch("controlMigrationJob",{jobId:t.job_id,action:e});e==="resume"&&a?.job_id&&this.pollMigrationJob(a.job_id)},remountUploadWidget(){const e=document.getElementById("melodi-media-upload-widget-slot"),t=window.melodi?.widgets;!e||!t?.mountUpload||t.mountUpload(e,{variant:"dropzone",label:`D\xE9posez vos fichiers (${this.uploadBackend})`,hint:"Supporte les gros fichiers (Go) avec pause, reprise et annulation. Enregistrement automatique dans la M\xE9diath\xE8que.",multiple:!0,pathDir:this.uploadFolder||"general",folder:this.uploadFolder||"general",backend:this.uploadBackend||"local",moduleSlug:"melodi_media",visibility:"public",autoStart:!0,registerInMedia:!0,onUploaded:()=>{this.$store.dispatch("fetchAll")}})},async onDelete(e,t=null){const a=t===null?this.$store.state.activeSection==="trash":!!t,s=e?.source_module||"melodi_media",n=e?.source_reference?` (${e.source_reference})`:"",r=e?.storage_backend||"local",c=a?`Supprimer D\xC9FINITIVEMENT \xAB ${e?.title||e?.original_filename} \xBB ?
Module : ${s}${n} \xB7 Fournisseur : ${r}
Cette action est irr\xE9versible.`:`D\xE9placer \xAB ${e?.title||e?.original_filename} \xBB dans la corbeille (r\xE9tention 30 jours) ?
Module : ${s}${n} \xB7 Fournisseur : ${r}`;return window.confirm(c)?await this.$store.dispatch("deleteMedia",{id:e.id,permanent:a}):!1}},async mounted(){const e=(window.location.hash||"").replace(/^#\/?/,"").split("?")[0];["all","image","video","audio","document","other"].includes(e)&&this.$store.commit("SET_TAB",e),await this.$store.dispatch("fetchProviders");const t=()=>{const a=document.querySelector('[data-testid="media-provider-select"]');a&&this.$store.state.selectedBackend&&(a.value=this.$store.state.selectedBackend)};t(),requestAnimationFrame(t),await this.$store.dispatch("fetchAll")}});d.use(u),d.use(b),d.mount("#melodi-media-app")}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",p):p();
//# sourceMappingURL=app.js.map
