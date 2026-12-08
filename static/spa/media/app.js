import{createApp as b}from"/static/base/melodiJS/index.js";import{store as c}from"./store.js";import{router as r}from"./router.js";function u(){const l=document.getElementById("melodi-media-i18n");if(!l)return{};try{return JSON.parse(l.textContent||"{}")}catch{return{}}}function p(l,i){const e=window._url;if(typeof e=="function")return e("icons",i?{name:l,fill:i}:{name:l});const s=new URLSearchParams({name:l});return i&&s.set("fill",i),`/static_base_icons?${s.toString()}`}function v(l){if(!l||l<=0)return"0 o";const i=["o","Ko","Mo","Go"];let e=l,s=0;for(;e>=1024&&s<i.length-1;)e/=1024,s+=1;return`${e.toFixed(s===0?0:1)} ${i[s]}`}function m(){if(!document.getElementById("melodi-media-app"))return;const i=u();let e=null,s=null;const d=b({store:c,router:r,data(){return{labels:i,uploadModalOpen:!1,folder:"general",title:""}},template:`
      <div>
        <div class="d-flex flex-column flex-md-row justify-content-between align-items-stretch align-items-md-center gap-3 mb-3">
          <div>
            <h1 class="h4 fw-bold mb-1">[[ labels.title ]]</h1>
            <p class="text-muted small mb-0">[[ labels.subtitle ]]</p>
          </div>
          <div class="d-flex flex-column flex-sm-row gap-2">
            <button type="button" class="ds-btn ds-btn-secondary ds-btn-sm" :disabled="$store.state.loading" @click="$store.dispatch('fetchAll')">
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

        <!-- Filtres -->
        <div class="ds-card p-3 mb-3">
          <div class="med-tabs-scroll mb-3">
            <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'all' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('all')">[[ labels.tabAll ]]</button>
            <button type="button" class="ds-btn ds-btn-sm med-tab-btn" :class="$store.state.activeTab === 'image' ? 'ds-btn-primary' : 'ds-btn-secondary'" @click="setTab('image')">[[ labels.tabImage ]]</button>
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

        <div v-if="$store.state.loading" class="ds-card p-3">
          <div class="ds-skeleton-line mb-2" style="height: 44px;"></div>
          <div class="ds-skeleton-line" style="height: 44px;"></div>
        </div>

        <div v-else-if="$store.state.items.length === 0" class="ds-card p-4 text-center">
          <h2 class="h6 fw-bold mb-1">[[ labels.emptyTitle ]]</h2>
          <p class="text-muted small mb-0">[[ labels.emptyDesc ]]</p>
        </div>

        <div v-else class="ds-card p-0 overflow-hidden">
          <div class="table-responsive">
            <table class="ds-table w-100 mb-0">
              <thead>
                <tr>
                  <th>[[ labels.colFile ]]</th>
                  <th class="d-none d-sm-table-cell">[[ labels.colSize ]]</th>
                  <th class="d-none d-md-table-cell">[[ labels.colFolder ]]</th>
                  <th class="d-none d-md-table-cell">[[ labels.colSource ]]</th>
                  <th class="text-end">[[ labels.colActions ]]</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in $store.state.items" :key="m.id">
                  <td>
                    <div class="d-flex align-items-center gap-2">
                      <img v-if="m.media_type === 'image'" :src="m.public_url" alt="" class="med-thumb" />
                      <div v-else class="med-thumb d-flex align-items-center justify-content-center">
                        <img :src="icon('description')" alt="" width="20" height="20">
                      </div>
                      <div>
                        <div class="fw-semibold">[[ m.title || m.original_filename ]]</div>
                        <div class="small text-muted">[[ m.mime_type ]]</div>
                      </div>
                    </div>
                  </td>
                  <td class="d-none d-sm-table-cell small">[[ fmtSize(m.size_bytes) ]]</td>
                  <td class="d-none d-md-table-cell"><span class="ds-badge ds-badge-neutral">[[ m.folder ]]</span></td>
                  <td class="d-none d-md-table-cell"><span class="ds-badge ds-badge-info ds-badge-pill">[[ m.source_module ]]</span></td>
                  <td class="text-end text-nowrap">
                    <a :href="m.public_url" target="_blank" rel="noopener" class="ds-btn ds-btn-ghost ds-btn-sm">
                      <img :src="icon('open_in_new')" alt="" width="16" height="16">
                    </a>
                    <button type="button" class="ds-btn ds-btn-ghost ds-btn-sm" @click="onDelete(m.id)">
                      <img :src="icon('delete', '#dc2626')" alt="" width="16" height="16">
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- MODALE UPLOAD -->
        <div v-if="uploadModalOpen" class="med-modal-backdrop" @click.self="uploadModalOpen = false">
          <div class="med-modal-dialog">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h5 fw-bold mb-0">[[ labels.upload ]]</h2>
              <button type="button" class="ds-close-btn" @click="uploadModalOpen = false">\u2715</button>
            </div>
            <form @submit.prevent="submitUpload" class="row g-3">
              <div class="col-12">
                <label class="ds-label mb-1">[[ labels.fieldFile ]] *</label>
                <input type="file" class="ds-input w-100" @change="onFileSelected" required />
              </div>
              <div class="col-12 col-sm-6">
                <label class="ds-label mb-1">[[ labels.fieldFolder ]]</label>
                <input type="text" class="ds-input w-100" v-model="folder" />
              </div>
              <div class="col-12 col-sm-6">
                <label class="ds-label mb-1">[[ labels.fieldTitle ]]</label>
                <input type="text" class="ds-input w-100" v-model="title" />
              </div>
              <div class="col-12 d-flex flex-column-reverse flex-sm-row justify-content-end gap-2 mt-3">
                <button type="button" class="ds-btn ds-btn-secondary" @click="uploadModalOpen = false">[[ labels.cancel ]]</button>
                <button type="submit" class="ds-btn ds-btn-primary" :disabled="$store.state.uploading">[[ labels.uploadSubmit ]]</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `,methods:{icon(t,n){return p(t,n)},fmtSize(t){return v(t)},setTab(t){this.$store.commit("SET_TAB",t),this.$router.push("/"+t),this.$store.dispatch("fetchAll")},onSearch(t){this.$store.commit("SET_SEARCH",t),e&&clearTimeout(e),e=setTimeout(()=>this.$store.dispatch("fetchAll"),250)},onSourceFilter(t){this.$store.commit("SET_SOURCE_FILTER",t),e&&clearTimeout(e),e=setTimeout(()=>this.$store.dispatch("fetchAll"),250)},openUpload(){s=null,this.folder="general",this.title="",this.uploadModalOpen=!0},onFileSelected(t){s=t?.target?.files?.[0]||null},async submitUpload(t){const n=t?.target?.querySelector?.('input[type="file"]'),o=s||n?.files?.[0]||null;if(!o)return;const a=new FormData;a.append("file",o),a.append("folder",this.folder||"general"),this.title&&a.append("title",this.title),await this.$store.dispatch("uploadFile",{formData:a,successMessage:this.labels.uploadedSuccess})&&(s=null,this.uploadModalOpen=!1)},async onDelete(t){window.confirm(this.labels.deleteConfirm||"Confirmer ?")&&await this.$store.dispatch("deleteMedia",{id:t,successMessage:this.labels.deletedSuccess})}},mounted(){const t=(window.location.hash||"").replace(/^#\/?/,"").split("?")[0];["all","image","document","other"].includes(t)&&this.$store.commit("SET_TAB",t),this.$store.dispatch("fetchAll")}});d.use(c),d.use(r),d.mount("#melodi-media-app")}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",m):m();
//# sourceMappingURL=app.js.map
