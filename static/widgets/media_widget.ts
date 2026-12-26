// @ts-nocheck
/**
 * MELODI ERP — Widget Médiathèque multi-fournisseurs (`melodi_media`)
 * Combine :
 *  1) Sélecteur de fournisseur de stockage actif (Local, S3, MinIO, GCS...) ou provider verrouillé (`data-backend`)
 *  2) Onglet Galerie : médias catalogués dans melodi_media filtrés par provider, type et recherche
 *  3) Onglet Explorer le fournisseur : parcours direct du disque / bucket (`list_objects`) + import 1-clic dans melodi_media
 *  4) Onglet Téléverser : upload résilient gros fichiers (Go) vers le provider sélectionné avec catalogage automatique
 */

export interface MediaPickerOptions {
  label?: string;
  folder?: string;
  accept?: string;
  mediaType?: '' | 'image' | 'video' | 'audio' | 'document';
  backend?: string; // Si défini, verrouille le widget sur ce provider (ex: "s3", "local")
  multiple?: boolean;
  moduleSlug?: string;
  visibility?: 'private' | 'public';
  targetInput?: string;
  initialMediaId?: string;
  onChange?: (selected: Record<string, any> | Record<string, any>[] | null) => void;
}

function esc(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  const units = ['o', 'Ko', 'Mo', 'Go', 'To'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

function getCsrf(): string {
  const meta = document.querySelector('meta[name="csrf-token"]');
  return (meta && meta.getAttribute('content')) || '';
}

function mediaPreviewUrl(item: Record<string, any>): string {
  if (!item) return '';
  if (item.public_url) {
    return item.public_url.includes('?') ? `${item.public_url}&inline=1` : item.public_url;
  }
  const meta = typeof item.metadata === 'object' && item.metadata ? item.metadata : {};
  const filename = meta.storage_filename || item.filename || '';
  const pathDir = meta.storage_path_dir ?? item.folder ?? '';
  const backend = item.storage_backend || 'local';
  const params = new URLSearchParams({ filename, path_dir: pathDir, backend, inline: '1' });
  return `/api/base/storage/files/download?${params.toString()}`;
}

function mediaIcon(item: Record<string, any>): string {
  const t = String(item?.media_type || item?.mime_type || '').toLowerCase();
  if (t === 'video' || t.startsWith('video/')) return 'video_file';
  if (t === 'audio' || t.startsWith('audio/')) return 'audio_file';
  if (t === 'image' || t.startsWith('image/')) return 'image';
  return 'insert_drive_file';
}

export function mountMediaPicker(container: HTMLElement, rawOpts: MediaPickerOptions = {}) {
  const opts: MediaPickerOptions = {
    label: rawOpts.label || 'Média de la Médiathèque',
    folder: rawOpts.folder || 'general',
    accept: rawOpts.accept || '',
    mediaType: rawOpts.mediaType || '',
    backend: (rawOpts.backend || '').trim().toLowerCase(),
    multiple: Boolean(rawOpts.multiple),
    moduleSlug: rawOpts.moduleSlug || 'melodi_media',
    visibility: rawOpts.visibility || 'public',
    targetInput: rawOpts.targetInput || '',
    initialMediaId: rawOpts.initialMediaId || '',
    onChange: rawOpts.onChange,
  };

  let selectedItems: Record<string, any>[] = [];
  let modalOpen = false;
  let activeTab: 'gallery' | 'explorer' | 'upload' = 'gallery';
  let providers: Record<string, any>[] = [];
  let defaultProviderId = 'local';
  let activeBackend: string = opts.backend || ''; // initialisé sur defaultProviderId au chargement
  let backendInitialized = Boolean(opts.backend);

  let galleryItems: Record<string, any>[] = [];
  let galleryLoading = false;
  let galleryPage = 1;
  let galleryTotalPages = 1;
  let galleryTotal = 0;
  let searchQuery = '';
  let filterType = opts.mediaType || '';

  let explorerItems: Record<string, any>[] = [];
  let explorerLoading = false;
  let explorerPrefix = '';
  let explorerNextCursor: string | null = null;
  let explorerSupported = true;
  let importingRelPath: string | null = null;

  container.classList.add('melodi-media-widget-host');

  const resolveConcreteBackend = (): string => {
    if (opts.backend) return opts.backend;
    if (activeBackend && activeBackend !== 'all') return activeBackend;
    return defaultProviderId || 'local';
  };

  const syncHiddenInput = () => {
    if (!opts.targetInput) return;
    const input = document.querySelector<HTMLInputElement>(opts.targetInput);
    if (!input) return;
    if (!selectedItems.length) {
      input.value = '';
    } else if (opts.multiple) {
      input.value = JSON.stringify(selectedItems.map((m) => m.id));
    } else {
      input.value = String(selectedItems[0].id || '');
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const emitChange = () => {
    syncHiddenInput();
    const value = opts.multiple ? [...selectedItems] : selectedItems[0] || null;
    opts.onChange?.(value);
    container.dispatchEvent(
      new CustomEvent('melodi:media-selected', { detail: { value, items: [...selectedItems] }, bubbles: true })
    );
  };

  const selectMediaItem = (item: Record<string, any>) => {
    if (!item || !item.id) return;
    if (opts.multiple) {
      const exists = selectedItems.some((m) => m.id === item.id);
      if (exists) {
        selectedItems = selectedItems.filter((m) => m.id !== item.id);
      } else {
        selectedItems = [...selectedItems, item];
      }
    } else {
      selectedItems = [item];
      modalOpen = false;
    }
    emitChange();
    render();
  };

  const removeSelected = (mediaId: string) => {
    selectedItems = selectedItems.filter((m) => m.id !== mediaId);
    emitChange();
    render();
  };

  const fetchProviders = async () => {
    try {
      const res = await fetch('/api/melodi_media/storage/providers', { credentials: 'same-origin' });
      const payload = await res.json().catch(() => ({}));
      const data = payload.data || {};
      providers = Array.isArray(data.providers) ? data.providers : [];
      defaultProviderId = data.default_id || 'local';
      if (!backendInitialized || !activeBackend) {
        activeBackend = opts.backend || defaultProviderId;
        backendInitialized = true;
      }
      if (!providers.length) {
        providers = [{ id: 'local', name: 'Stockage Local', is_default: true }];
      }
    } catch {
      providers = [{ id: 'local', name: 'Stockage Local', is_default: true }];
      defaultProviderId = 'local';
      if (!backendInitialized || !activeBackend) {
        activeBackend = opts.backend || 'local';
        backendInitialized = true;
      }
    }
  };

  const fetchGallery = async (page = 1) => {
    galleryPage = Math.max(1, page);
    galleryLoading = true;
    renderModalBody();
    try {
      const params = new URLSearchParams({ limit: '24', page: String(galleryPage) });
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (filterType) params.set('media_type', filterType);
      if (opts.backend) {
        params.set('storage_backend', opts.backend);
      } else if (activeBackend && activeBackend !== 'all') {
        params.set('storage_backend', activeBackend);
      }
      const res = await fetch(`/api/melodi_media/media?${params.toString()}`, { credentials: 'same-origin' });
      const payload = await res.json().catch(() => ({}));
      galleryItems = Array.isArray(payload.data) ? payload.data : [];
      const meta = payload.meta || {};
      galleryTotal = Number(meta.total ?? galleryItems.length);
      galleryTotalPages = Math.max(1, Number(meta.total_pages ?? 1));
    } catch {
      galleryItems = [];
      galleryTotal = 0;
      galleryTotalPages = 1;
    } finally {
      galleryLoading = false;
      renderModalBody();
    }
  };

  const fetchExplorer = async (append = false) => {
    explorerLoading = true;
    renderModalBody();
    try {
      const targetBackend = resolveConcreteBackend();
      const params = new URLSearchParams({ backend: targetBackend, limit: '40', delimiter: '/' });
      if (explorerPrefix.trim()) params.set('prefix', explorerPrefix.trim());
      if (append && explorerNextCursor) params.set('cursor', explorerNextCursor);

      const res = await fetch(`/api/melodi_media/storage/objects?${params.toString()}`, { credentials: 'same-origin' });
      const payload = await res.json().catch(() => ({}));
      const data = payload.data || {};
      explorerSupported = data.supports_list_objects !== false;
      const newItems = Array.isArray(data.items) ? data.items : [];
      explorerItems = append ? [...explorerItems, ...newItems] : newItems;
      explorerNextCursor = data.next_cursor || null;
    } catch {
      if (!append) explorerItems = [];
      explorerNextCursor = null;
    } finally {
      explorerLoading = false;
      renderModalBody();
    }
  };

  const importAndSelectObject = async (obj: Record<string, any>) => {
    importingRelPath = obj.relative_path;
    renderModalBody();
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
      const csrf = getCsrf();
      if (csrf) headers['X-CSRFToken'] = csrf;

      const res = await fetch('/api/melodi_media/storage/import-object', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify({
          backend: obj.storage_backend || resolveConcreteBackend(),
          filename: obj.filename,
          path_dir: obj.path_dir || '',
          folder: opts.folder || obj.path_dir || 'imported',
          source_module: opts.moduleSlug || 'melodi_media',
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (payload?.data?.id) {
        obj.already_in_media = true;
        obj.media_id = payload.data.id;
        selectMediaItem(payload.data);
      }
    } finally {
      importingRelPath = null;
      renderModalBody();
    }
  };

  const modalOverlay = document.createElement('div');
  modalOverlay.style.cssText =
    'display:none; position:fixed; inset:0; z-index:1060; background:rgba(15,23,42,0.55); align-items:center; justify-content:center; padding:1rem;';

  const renderModalBody = () => {
    const bodyEl = modalOverlay.querySelector<HTMLElement>('[data-mmw-modal-body]');
    if (!bodyEl) return;

    const targetBackend = resolveConcreteBackend();

    if (activeTab === 'upload') {
      bodyEl.innerHTML = `
        <div class="small text-muted mb-2">
          Fournisseur cible pour l’upload : <span class="ds-badge ds-badge-primary">${esc(targetBackend)}</span>
        </div>
        <div data-mmw-upload-slot></div>
      `;
      const slot = bodyEl.querySelector<HTMLElement>('[data-mmw-upload-slot]');
      if (slot && window.melodi?.widgets?.mountUpload) {
        window.melodi.widgets.mountUpload(slot, {
          variant: 'dropzone',
          label: `Téléverser vers la Médiathèque (${targetBackend})`,
          hint: 'Gros fichiers supportés (pause / reprise / annulation). Le fichier sera automatiquement catalogué dans melodi_media.',
          accept: opts.accept,
          multiple: opts.multiple,
          pathDir: `media/${opts.folder || 'general'}`,
          folder: opts.folder || 'general',
          backend: targetBackend,
          moduleSlug: opts.moduleSlug || 'melodi_media',
          visibility: opts.visibility || 'public',
          autoStart: true,
          registerInMedia: true,
          onUploaded: ({ media }) => {
            if (media && media.id) {
              selectMediaItem(media);
              fetchGallery();
            }
          },
        });
      }
      return;
    }

    if (activeTab === 'explorer') {
      if (!explorerSupported) {
        bodyEl.innerHTML = `
          <div class="ds-alert ds-alert-warning small">
            Le fournisseur <code>${esc(targetBackend)}</code> n’implémente pas encore <code>list_objects()</code>.
          </div>
        `;
        return;
      }
      if (explorerLoading && !explorerItems.length) {
        bodyEl.innerHTML = `<div class="ds-skeleton-line mb-2" style="height:56px;"></div><div class="ds-skeleton-line" style="height:56px;"></div>`;
        return;
      }
      if (!explorerItems.length) {
        bodyEl.innerHTML = `
          <div class="text-center py-4 text-muted small">
            Aucun objet trouvé sur le fournisseur <code>${esc(targetBackend)}</code>${explorerPrefix ? ` pour le préfixe <code>${esc(explorerPrefix)}</code>` : ''}.
          </div>
        `;
        return;
      }

      const rowsHtml = explorerItems
        .map((obj, idx) => {
          const isBusy = importingRelPath === obj.relative_path;
          if (obj.is_dir) {
            return `
              <div class="d-flex justify-content-between align-items-center gap-2 p-2 border rounded-3 bg-white">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <img src="/static_base_icons?name=folder_open&fill=%234f46e5" alt="" style="width:20px;height:20px;flex-shrink:0;" />
                  <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none fw-semibold text-truncate" data-mmw-open-dir="${esc(obj.relative_path)}">${esc(obj.filename)}/</button>
                </div>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm flex-shrink-0" data-mmw-open-dir="${esc(obj.relative_path)}">Ouvrir</button>
              </div>
            `;
          }
          return `
            <div class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 p-2 border rounded-3 bg-white">
              <div class="d-flex align-items-center gap-2 min-w-0">
                <img src="/static_base_icons?name=${mediaIcon(obj)}&fill=%234f46e5" alt="" style="width:20px;height:20px;flex-shrink:0;" />
                <div class="min-w-0">
                  <div class="small fw-semibold text-truncate" title="${esc(obj.relative_path)}">${esc(obj.filename)}</div>
                  <div class="text-muted" style="font-size:0.75rem;">
                    <code>${esc(obj.path_dir || '/')}</code> · ${fmtSize(Number(obj.file_size || 0))} · <span class="ds-badge ds-badge-neutral">${esc(obj.storage_backend)}</span>
                  </div>
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                ${
                  obj.already_in_media
                    ? `<span class="ds-badge ds-badge-success">Catalogué (${esc(obj.media_id)})</span>
                       <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-import-idx="${idx}" ${isBusy ? 'disabled' : ''}>Sélectionner</button>`
                    : `<button type="button" class="ds-btn ds-btn-primary ds-btn-sm" data-mmw-import-idx="${idx}" ${isBusy ? 'disabled' : ''}>
                         ${isBusy ? 'Import...' : 'Importer & Sélectionner'}
                       </button>`
                }
              </div>
            </div>
          `;
        })
        .join('');

      bodyEl.innerHTML = `
        <div class="d-flex flex-column gap-2">${rowsHtml}</div>
        ${
          explorerNextCursor
            ? `<div class="text-center mt-3"><button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-load-more>Charger plus</button></div>`
            : ''
        }
      `;

      bodyEl.querySelectorAll<HTMLElement>('[data-mmw-open-dir]').forEach((el) => {
        el.addEventListener('click', () => {
          explorerPrefix = el.getAttribute('data-mmw-open-dir') || '';
          const inp = modalOverlay.querySelector<HTMLInputElement>('[data-mmw-prefix]');
          if (inp) inp.value = explorerPrefix;
          fetchExplorer(false);
        });
      });

      bodyEl.querySelectorAll<HTMLButtonElement>('[data-mmw-import-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const obj = explorerItems[Number(btn.getAttribute('data-mmw-import-idx'))];
          if (obj) importAndSelectObject(obj);
        });
      });
      bodyEl.querySelector('[data-mmw-load-more]')?.addEventListener('click', () => fetchExplorer(true));
      return;
    }

    // Onglet Galerie
    if (galleryLoading) {
      bodyEl.innerHTML = `
        <div class="row g-2">
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
        </div>
      `;
      return;
    }

    if (!galleryItems.length) {
      bodyEl.innerHTML = `
        <div class="text-center py-4 text-muted small">
          Aucun média trouvé dans la Médiathèque${activeBackend !== 'all' ? ` pour le provider <code>${esc(activeBackend)}</code>` : ''}.
          Utilisez l’onglet <strong>Explorer</strong> ou <strong>Téléverser</strong>.
        </div>
      `;
      return;
    }

    const cardsHtml = galleryItems
      .map((item) => {
        const isSel = selectedItems.some((m) => m.id === item.id);
        const isImg = String(item.media_type || '') === 'image';
        const preview = isImg
          ? `<img src="${esc(mediaPreviewUrl(item))}" alt="${esc(item.title || item.filename)}" style="width:100%;height:90px;object-fit:cover;" class="rounded-2" />`
          : `<div class="d-flex align-items-center justify-content-center rounded-2" style="height:90px;background:var(--ds-color-bg-subtle,#f1f5f9);"><img src="/static_base_icons?name=${mediaIcon(item)}&fill=%234f46e5" alt="" style="width:32px;height:32px;" /></div>`;

        return `
          <div class="col-6 col-sm-4 col-md-3">
            <div class="ds-card p-2 border rounded-3 h-100" data-mmw-pick-id="${esc(item.id)}"
                 style="cursor:pointer; ${isSel ? 'border-color: var(--ds-color-primary,#4f46e5) !important; box-shadow: 0 0 0 2px rgba(79,70,229,0.2);' : ''}">
              <div class="mb-2 position-relative">
                ${preview}
                <span class="ds-badge ds-badge-neutral position-absolute bottom-0 start-0 m-1" style="font-size:0.65rem;">${esc(item.storage_backend || 'local')}</span>
                ${isSel ? `<span class="ds-badge ds-badge-primary position-absolute top-0 end-0 m-1">✓</span>` : ''}
              </div>
              <div class="small fw-semibold text-truncate" title="${esc(item.title || item.original_filename)}">${esc(item.title || item.original_filename)}</div>
              <div class="text-muted" style="font-size:0.72rem;">${fmtSize(Number(item.size_bytes || 0))} · <code>${esc(item.id)}</code></div>
            </div>
          </div>
        `;
      })
      .join('');

    const pagerHtml =
      galleryTotalPages > 1
        ? `<div class="d-flex justify-content-between align-items-center mt-3 pt-2 border-top small">
             <span class="text-muted">Page ${galleryPage} / ${galleryTotalPages} (${galleryTotal} fichiers)</span>
             <div class="d-flex gap-2">
               <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-prev ${galleryPage <= 1 ? 'disabled' : ''}>« Précédent</button>
               <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-next ${galleryPage >= galleryTotalPages ? 'disabled' : ''}>Suivant »</button>
             </div>
           </div>`
        : '';

    bodyEl.innerHTML = `<div class="row g-2">${cardsHtml}</div>${pagerHtml}`;
    bodyEl.querySelector('[data-mmw-prev]')?.addEventListener('click', () => fetchGallery(galleryPage - 1));
    bodyEl.querySelector('[data-mmw-next]')?.addEventListener('click', () => fetchGallery(galleryPage + 1));
    bodyEl.querySelectorAll<HTMLElement>('[data-mmw-pick-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-mmw-pick-id');
        const found = galleryItems.find((g) => g.id === id);
        if (found) selectMediaItem(found);
      });
    });
  };

  const renderModal = () => {
    modalOverlay.style.display = modalOpen ? 'flex' : 'none';
    if (!modalOpen) return;

    const providerOptionsHtml = opts.backend
      ? `<option value="${esc(opts.backend)}" selected>${esc(opts.backend)} (verrouillé)</option>`
      : [
          ...(activeTab === 'gallery' ? [`<option value="all" ${activeBackend === 'all' ? 'selected' : ''}>Tous les fournisseurs</option>`] : []),
          ...providers.map(
            (p) =>
              `<option value="${esc(p.id)}" ${activeBackend === p.id || (activeTab !== 'gallery' && resolveConcreteBackend() === p.id) ? 'selected' : ''}>${esc(p.name || p.id)} (${esc(p.id)})</option>`
          ),
        ].join('');

    modalOverlay.innerHTML = `
      <div class="ds-card p-3 p-md-4 shadow-lg w-100" style="max-width:920px; max-height:90vh; display:flex; flex-direction:column;">
        <div class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 border-bottom pb-2 mb-3">
          <div class="d-flex align-items-center gap-2">
            <img src="/static_base_icons?name=perm_media&fill=%234f46e5" alt="" style="width:20px;height:20px;" />
            <strong>Médiathèque MELODI</strong>
          </div>
          <div class="d-flex align-items-center gap-2">
            <select class="ds-input ds-input-sm" data-mmw-provider ${opts.backend ? 'disabled' : ''} style="width:auto;" title="Fournisseur de stockage">
              ${providerOptionsHtml}
            </select>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-close>×</button>
          </div>
        </div>

        <div class="d-flex flex-column flex-md-row justify-content-between align-items-stretch align-items-md-center gap-2 mb-3">
          <div class="d-flex flex-wrap gap-2">
            <button type="button" class="ds-btn ds-btn-sm ${activeTab === 'gallery' ? 'ds-btn-primary' : 'ds-btn-outline'}" data-mmw-tab="gallery">
              Galerie cataloguée
            </button>
            <button type="button" class="ds-btn ds-btn-sm ${activeTab === 'explorer' ? 'ds-btn-primary' : 'ds-btn-outline'}" data-mmw-tab="explorer">
              Explorer le fournisseur
            </button>
            <button type="button" class="ds-btn ds-btn-sm ${activeTab === 'upload' ? 'ds-btn-primary' : 'ds-btn-outline'}" data-mmw-tab="upload">
              Téléverser
            </button>
          </div>
          ${
            activeTab === 'gallery'
              ? `<div class="d-flex gap-2">
                   <select class="ds-input ds-input-sm" data-mmw-type style="width:auto;">
                     <option value="" ${filterType === '' ? 'selected' : ''}>Tous types</option>
                     <option value="image" ${filterType === 'image' ? 'selected' : ''}>Images</option>
                     <option value="video" ${filterType === 'video' ? 'selected' : ''}>Vidéos</option>
                     <option value="audio" ${filterType === 'audio' ? 'selected' : ''}>Audio</option>
                     <option value="document" ${filterType === 'document' ? 'selected' : ''}>Documents</option>
                   </select>
                   <input type="search" class="ds-input ds-input-sm" data-mmw-search placeholder="Rechercher..." value="${esc(searchQuery)}" />
                 </div>`
              : activeTab === 'explorer'
              ? `<div class="d-flex gap-2">
                   <input type="text" class="ds-input ds-input-sm" data-mmw-prefix placeholder="Préfixe / dossier (ex: media/)" value="${esc(explorerPrefix)}" />
                   <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-refresh-explorer>Actualiser</button>
                 </div>`
              : ''
          }
        </div>

        <div data-mmw-modal-body style="overflow-y:auto; flex:1; min-height:240px;"></div>

        <div class="d-flex justify-content-between align-items-center border-top pt-2 mt-3">
          <span class="small text-muted">${selectedItems.length} média(s) sélectionné(s)</span>
          <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" data-mmw-close>Terminer</button>
        </div>
      </div>
    `;

    modalOverlay.querySelectorAll('[data-mmw-close]').forEach((b) =>
      b.addEventListener('click', () => {
        modalOpen = false;
        renderModal();
      })
    );
    modalOverlay.querySelectorAll<HTMLButtonElement>('[data-mmw-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        activeTab = (b.getAttribute('data-mmw-tab') as any) || 'gallery';
        renderModal();
        if (activeTab === 'gallery') fetchGallery();
        if (activeTab === 'explorer') fetchExplorer(false);
      })
    );

    modalOverlay.querySelector<HTMLSelectElement>('[data-mmw-provider]')?.addEventListener('change', (e: any) => {
      activeBackend = e.target.value || 'all';
      if (activeTab === 'gallery') fetchGallery();
      else if (activeTab === 'explorer') fetchExplorer(false);
      else renderModalBody();
    });

    let searchTimer: any = null;
    modalOverlay.querySelector<HTMLInputElement>('[data-mmw-search]')?.addEventListener('input', (e: any) => {
      searchQuery = e.target.value || '';
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => fetchGallery(), 280);
    });
    modalOverlay.querySelector<HTMLSelectElement>('[data-mmw-type]')?.addEventListener('change', (e: any) => {
      filterType = e.target.value || '';
      fetchGallery();
    });

    const prefixInput = modalOverlay.querySelector<HTMLInputElement>('[data-mmw-prefix]');
    prefixInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        explorerPrefix = prefixInput.value || '';
        fetchExplorer(false);
      }
    });
    modalOverlay.querySelector('[data-mmw-refresh-explorer]')?.addEventListener('click', () => {
      explorerPrefix = prefixInput?.value || '';
      fetchExplorer(false);
    });

    renderModalBody();
  };

  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) {
      modalOpen = false;
      renderModal();
    }
  });
  document.body.appendChild(modalOverlay);

  const render = () => {
    const selectedHtml = selectedItems.length
      ? selectedItems
          .map((item) => {
            const isImg = String(item.media_type || '') === 'image';
            const thumb = isImg
              ? `<img src="${esc(mediaPreviewUrl(item))}" alt="" class="rounded-2 flex-shrink-0" style="width:44px;height:44px;object-fit:cover;" />`
              : `<div class="rounded-2 d-flex align-items-center justify-content-center flex-shrink-0" style="width:44px;height:44px;background:var(--ds-color-bg-subtle,#f1f5f9);"><img src="/static_base_icons?name=${mediaIcon(item)}&fill=%234f46e5" alt="" style="width:22px;height:22px;" /></div>`;

            return `
              <div class="d-flex align-items-center justify-content-between gap-2 p-2 border rounded-3 bg-white">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  ${thumb}
                  <div class="min-w-0">
                    <div class="small fw-semibold text-truncate">${esc(item.title || item.original_filename || item.filename)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">
                      <code>${esc(item.id)}</code> · ${fmtSize(Number(item.size_bytes || 0))} · <span class="ds-badge ds-badge-neutral">${esc(item.storage_backend || 'local')}</span>
                    </div>
                  </div>
                </div>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm flex-shrink-0" data-mmw-remove="${esc(item.id)}" title="Détacher">×</button>
              </div>
            `;
          })
          .join('')
      : `<div class="small text-muted py-2">Aucun média sélectionné. Parcourez la Médiathèque, explorez un fournisseur ou téléversez un nouveau fichier.</div>`;

    container.innerHTML = `
      <div class="p-3 rounded-3 border" style="background: var(--ds-color-bg-subtle, #f8fafc);">
        <div class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 mb-2">
          <div class="fw-semibold small d-flex align-items-center gap-2">
            <img src="/static_base_icons?name=perm_media&fill=%234f46e5" alt="" style="width:18px;height:18px;" />
            <span>${esc(opts.label || 'Média')}</span>
            ${opts.backend ? `<span class="ds-badge ds-badge-info">${esc(opts.backend)}</span>` : ''}
          </div>
          <div class="d-flex flex-wrap gap-2">
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-open="gallery">
              Galerie
            </button>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-open="explorer">
              Explorer provider
            </button>
            <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" data-mmw-open="upload">
              Téléverser
            </button>
          </div>
        </div>
        <div class="d-flex flex-column gap-2">${selectedHtml}</div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-mmw-open]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        activeTab = (btn.getAttribute('data-mmw-open') as any) || 'gallery';
        modalOpen = true;
        if (!providers.length) {
          await fetchProviders();
        }
        renderModal();
        if (activeTab === 'gallery') fetchGallery();
        if (activeTab === 'explorer') fetchExplorer(false);
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-mmw-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-mmw-remove');
        if (id) removeSelected(id);
      });
    });

    if (modalOpen) renderModal();
  };

  render();

  if (opts.initialMediaId) {
    fetch(`/api/melodi_media/media/${encodeURIComponent(opts.initialMediaId)}`, { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((payload) => {
        if (payload?.data?.id) {
          selectedItems = [payload.data];
          syncHiddenInput();
          render();
        }
      })
      .catch(() => {});
  }

  return {
    getSelected: () => (opts.multiple ? [...selectedItems] : selectedItems[0] || null),
    clear: () => {
      selectedItems = [];
      emitChange();
      render();
    },
    destroy: () => {
      modalOverlay.remove();
    },
  };
}

export function hydrateMediaWidgets(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-melodi-media-picker]:not([data-mmw-hydrated])').forEach((el) => {
    el.setAttribute('data-mmw-hydrated', '1');
    const parseBool = (v: string | null) => ['1', 'true', 'yes', 'on'].includes(String(v || '').toLowerCase());
    mountMediaPicker(el, {
      label: el.getAttribute('data-label') || undefined,
      folder: el.getAttribute('data-folder') || 'general',
      accept: el.getAttribute('data-accept') || '',
      mediaType: (el.getAttribute('data-media-type') as any) || '',
      backend: el.getAttribute('data-backend') || '',
      multiple: parseBool(el.getAttribute('data-multiple')),
      moduleSlug: el.getAttribute('data-module-slug') || 'melodi_media',
      visibility: (el.getAttribute('data-visibility') as any) || 'public',
      targetInput: el.getAttribute('data-target-input') || '',
      initialMediaId: el.getAttribute('data-initial-media-id') || '',
    });
  });
}

if (typeof window !== 'undefined') {
  window.melodi = window.melodi || {};
  window.melodi.mediaWidgets = {
    mountPicker: mountMediaPicker,
    hydrateAll: hydrateMediaWidgets,
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => hydrateMediaWidgets(document));
  } else {
    hydrateMediaWidgets(document);
  }
}

export default { mountMediaPicker, hydrateMediaWidgets };
