function s(n){return String(n||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function P(n){if(!Number.isFinite(n)||n<=0)return"0 o";const i=["o","Ko","Mo","Go","To"],a=Math.min(i.length-1,Math.floor(Math.log(n)/Math.log(1024)));return`${(n/Math.pow(1024,a)).toFixed(a>=2?2:0)} ${i[a]}`}function J(){const n=document.querySelector('meta[name="csrf-token"]');return n&&n.getAttribute("content")||""}function U(n){if(!n)return"";if(n.public_url)return n.public_url.includes("?")?`${n.public_url}&inline=1`:n.public_url;const i=typeof n.metadata=="object"&&n.metadata?n.metadata:{},a=i.storage_filename||n.filename||"",r=i.storage_path_dir??n.folder??"",f=n.storage_backend||"local";return`/api/base/storage/files/download?${new URLSearchParams({filename:a,path_dir:r,backend:f,inline:"1"}).toString()}`}function j(n){const i=String(n?.media_type||n?.mime_type||"").toLowerCase();return i==="video"||i.startsWith("video/")?"video_file":i==="audio"||i.startsWith("audio/")?"audio_file":i==="image"||i.startsWith("image/")?"image":"insert_drive_file"}function z(n,i={}){const a={label:i.label||"M\xE9dia de la M\xE9diath\xE8que",folder:i.folder||"general",accept:i.accept||"",mediaType:i.mediaType||"",backend:(i.backend||"").trim().toLowerCase(),multiple:!!i.multiple,moduleSlug:i.moduleSlug||"melodi_media",visibility:i.visibility||"public",targetInput:i.targetInput||"",initialMediaId:i.initialMediaId||"",onChange:i.onChange};let r=[],f=!1,c="gallery",x=[],A="local",p=a.backend||"all",_=[],I=!1,L="",b=a.mediaType||"",y=[],H=!1,h="",k=null,B=!0,q=null;n.classList.add("melodi-media-widget-host");const E=()=>a.backend?a.backend:p&&p!=="all"?p:A||"local",N=()=>{if(!a.targetInput)return;const e=document.querySelector(a.targetInput);e&&(r.length?a.multiple?e.value=JSON.stringify(r.map(l=>l.id)):e.value=String(r[0].id||""):e.value="",e.dispatchEvent(new Event("change",{bubbles:!0})))},C=()=>{N();const e=a.multiple?[...r]:r[0]||null;a.onChange?.(e),n.dispatchEvent(new CustomEvent("melodi:media-selected",{detail:{value:e,items:[...r]},bubbles:!0}))},R=e=>{!e||!e.id||(a.multiple?r.some(d=>d.id===e.id)?r=r.filter(d=>d.id!==e.id):r=[...r,e]:(r=[e],f=!1),C(),S())},D=e=>{r=r.filter(l=>l.id!==e),C(),S()},F=async()=>{try{const d=(await(await fetch("/api/melodi_media/storage/providers",{credentials:"same-origin"})).json().catch(()=>({}))).data||{};x=Array.isArray(d.providers)?d.providers:[],A=d.default_id||"local",x.length||(x=[{id:"local",name:"Stockage Local",is_default:!0}])}catch{x=[{id:"local",name:"Stockage Local",is_default:!0}],A="local"}},w=async()=>{I=!0,v();try{const e=new URLSearchParams({limit:"36",offset:"0"});L.trim()&&e.set("search",L.trim()),b&&e.set("media_type",b),a.backend?e.set("storage_backend",a.backend):p&&p!=="all"&&e.set("storage_backend",p);const d=await(await fetch(`/api/melodi_media/media?${e.toString()}`,{credentials:"same-origin"})).json().catch(()=>({}));_=Array.isArray(d.data)?d.data:[]}catch{_=[]}finally{I=!1,v()}},$=async(e=!1)=>{H=!0,v();try{const l=E(),d=new URLSearchParams({backend:l,limit:"40"});h.trim()&&d.set("prefix",h.trim()),e&&k&&d.set("cursor",k);const m=(await(await fetch(`/api/melodi_media/storage/objects?${d.toString()}`,{credentials:"same-origin"})).json().catch(()=>({}))).data||{};B=m.supports_list_objects!==!1;const g=Array.isArray(m.items)?m.items:[];y=e?[...y,...g]:g,k=m.next_cursor||null}catch{e||(y=[]),k=null}finally{H=!1,v()}},G=async e=>{q=e.relative_path,v();try{const l={"Content-Type":"application/json",Accept:"application/json"},d=J();d&&(l["X-CSRFToken"]=d);const o=await(await fetch("/api/melodi_media/storage/import-object",{method:"POST",credentials:"same-origin",headers:l,body:JSON.stringify({backend:e.storage_backend||E(),filename:e.filename,path_dir:e.path_dir||"",folder:a.folder||e.path_dir||"imported",source_module:a.moduleSlug||"melodi_media"})})).json().catch(()=>({}));o?.data?.id&&(e.already_in_media=!0,e.media_id=o.data.id,R(o.data))}finally{q=null,v()}},u=document.createElement("div");u.style.cssText="display:none; position:fixed; inset:0; z-index:1060; background:rgba(15,23,42,0.55); align-items:center; justify-content:center; padding:1rem;";const v=()=>{const e=u.querySelector("[data-mmw-modal-body]");if(!e)return;const l=E();if(c==="upload"){e.innerHTML=`
        <div class="small text-muted mb-2">
          Fournisseur cible pour l\u2019upload : <span class="ds-badge ds-badge-primary">${s(l)}</span>
        </div>
        <div data-mmw-upload-slot></div>
      `;const t=e.querySelector("[data-mmw-upload-slot]");t&&window.melodi?.widgets?.mountUpload&&window.melodi.widgets.mountUpload(t,{variant:"dropzone",label:`T\xE9l\xE9verser vers la M\xE9diath\xE8que (${l})`,hint:"Gros fichiers support\xE9s (pause / reprise / annulation). Le fichier sera automatiquement catalogu\xE9 dans melodi_media.",accept:a.accept,multiple:a.multiple,pathDir:`media/${a.folder||"general"}`,folder:a.folder||"general",backend:l,moduleSlug:a.moduleSlug||"melodi_media",visibility:a.visibility||"public",autoStart:!0,registerInMedia:!0,onUploaded:({media:o})=>{o&&o.id&&(R(o),w())}});return}if(c==="explorer"){if(!B){e.innerHTML=`
          <div class="ds-alert ds-alert-warning small">
            Le fournisseur <code>${s(l)}</code> n\u2019impl\xE9mente pas encore <code>list_objects()</code>.
          </div>
        `;return}if(H&&!y.length){e.innerHTML='<div class="ds-skeleton-line mb-2" style="height:56px;"></div><div class="ds-skeleton-line" style="height:56px;"></div>';return}if(!y.length){e.innerHTML=`
          <div class="text-center py-4 text-muted small">
            Aucun objet trouv\xE9 sur le fournisseur <code>${s(l)}</code>${h?` pour le pr\xE9fixe <code>${s(h)}</code>`:""}.
          </div>
        `;return}const t=y.map((o,m)=>{const g=q===o.relative_path;return`
            <div class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 p-2 border rounded-3 bg-white">
              <div class="d-flex align-items-center gap-2 min-w-0">
                <img src="/static_base_icons?name=${j(o)}&fill=%234f46e5" alt="" style="width:20px;height:20px;flex-shrink:0;" />
                <div class="min-w-0">
                  <div class="small fw-semibold text-truncate" title="${s(o.relative_path)}">${s(o.filename)}</div>
                  <div class="text-muted" style="font-size:0.75rem;">
                    <code>${s(o.path_dir||"/")}</code> \xB7 ${P(Number(o.file_size||0))} \xB7 <span class="ds-badge ds-badge-neutral">${s(o.storage_backend)}</span>
                  </div>
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                ${o.already_in_media?`<span class="ds-badge ds-badge-success">Catalogu\xE9 (${s(o.media_id)})</span>
                       <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-import-idx="${m}" ${g?"disabled":""}>S\xE9lectionner</button>`:`<button type="button" class="ds-btn ds-btn-primary ds-btn-sm" data-mmw-import-idx="${m}" ${g?"disabled":""}>
                         ${g?"Import...":"Importer & S\xE9lectionner"}
                       </button>`}
              </div>
            </div>
          `}).join("");e.innerHTML=`
        <div class="d-flex flex-column gap-2">${t}</div>
        ${k?'<div class="text-center mt-3"><button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-load-more>Charger plus</button></div>':""}
      `,e.querySelectorAll("[data-mmw-import-idx]").forEach(o=>{o.addEventListener("click",()=>{const m=y[Number(o.getAttribute("data-mmw-import-idx"))];m&&G(m)})}),e.querySelector("[data-mmw-load-more]")?.addEventListener("click",()=>$(!0));return}if(I){e.innerHTML=`
        <div class="row g-2">
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
        </div>
      `;return}if(!_.length){e.innerHTML=`
        <div class="text-center py-4 text-muted small">
          Aucun m\xE9dia trouv\xE9 dans la M\xE9diath\xE8que${p!=="all"?` pour le provider <code>${s(p)}</code>`:""}.
          Utilisez l\u2019onglet <strong>Explorer</strong> ou <strong>T\xE9l\xE9verser</strong>.
        </div>
      `;return}const d=_.map(t=>{const o=r.some(W=>W.id===t.id),g=String(t.media_type||"")==="image"?`<img src="${s(U(t))}" alt="${s(t.title||t.filename)}" style="width:100%;height:90px;object-fit:cover;" class="rounded-2" />`:`<div class="d-flex align-items-center justify-content-center rounded-2" style="height:90px;background:var(--ds-color-bg-subtle,#f1f5f9);"><img src="/static_base_icons?name=${j(t)}&fill=%234f46e5" alt="" style="width:32px;height:32px;" /></div>`;return`
          <div class="col-6 col-sm-4 col-md-3">
            <div class="ds-card p-2 border rounded-3 h-100" data-mmw-pick-id="${s(t.id)}"
                 style="cursor:pointer; ${o?"border-color: var(--ds-color-primary,#4f46e5) !important; box-shadow: 0 0 0 2px rgba(79,70,229,0.2);":""}">
              <div class="mb-2 position-relative">
                ${g}
                <span class="ds-badge ds-badge-neutral position-absolute bottom-0 start-0 m-1" style="font-size:0.65rem;">${s(t.storage_backend||"local")}</span>
                ${o?'<span class="ds-badge ds-badge-primary position-absolute top-0 end-0 m-1">\u2713</span>':""}
              </div>
              <div class="small fw-semibold text-truncate" title="${s(t.title||t.original_filename)}">${s(t.title||t.original_filename)}</div>
              <div class="text-muted" style="font-size:0.72rem;">${P(Number(t.size_bytes||0))} \xB7 <code>${s(t.id)}</code></div>
            </div>
          </div>
        `}).join("");e.innerHTML=`<div class="row g-2">${d}</div>`,e.querySelectorAll("[data-mmw-pick-id]").forEach(t=>{t.addEventListener("click",()=>{const o=t.getAttribute("data-mmw-pick-id"),m=_.find(g=>g.id===o);m&&R(m)})})},M=()=>{if(u.style.display=f?"flex":"none",!f)return;const e=a.backend?`<option value="${s(a.backend)}" selected>${s(a.backend)} (verrouill\xE9)</option>`:[...c==="gallery"?[`<option value="all" ${p==="all"?"selected":""}>Tous les fournisseurs</option>`]:[],...x.map(t=>`<option value="${s(t.id)}" ${p===t.id||c!=="gallery"&&E()===t.id?"selected":""}>${s(t.name||t.id)} (${s(t.id)})</option>`)].join("");u.innerHTML=`
      <div class="ds-card p-3 p-md-4 shadow-lg w-100" style="max-width:920px; max-height:90vh; display:flex; flex-direction:column;">
        <div class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 border-bottom pb-2 mb-3">
          <div class="d-flex align-items-center gap-2">
            <img src="/static_base_icons?name=perm_media&fill=%234f46e5" alt="" style="width:20px;height:20px;" />
            <strong>M\xE9diath\xE8que MELODI</strong>
          </div>
          <div class="d-flex align-items-center gap-2">
            <select class="ds-input ds-input-sm" data-mmw-provider ${a.backend?"disabled":""} style="width:auto;" title="Fournisseur de stockage">
              ${e}
            </select>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-close>\xD7</button>
          </div>
        </div>

        <div class="d-flex flex-column flex-md-row justify-content-between align-items-stretch align-items-md-center gap-2 mb-3">
          <div class="d-flex flex-wrap gap-2">
            <button type="button" class="ds-btn ds-btn-sm ${c==="gallery"?"ds-btn-primary":"ds-btn-outline"}" data-mmw-tab="gallery">
              Galerie catalogu\xE9e
            </button>
            <button type="button" class="ds-btn ds-btn-sm ${c==="explorer"?"ds-btn-primary":"ds-btn-outline"}" data-mmw-tab="explorer">
              Explorer le fournisseur
            </button>
            <button type="button" class="ds-btn ds-btn-sm ${c==="upload"?"ds-btn-primary":"ds-btn-outline"}" data-mmw-tab="upload">
              T\xE9l\xE9verser
            </button>
          </div>
          ${c==="gallery"?`<div class="d-flex gap-2">
                   <select class="ds-input ds-input-sm" data-mmw-type style="width:auto;">
                     <option value="" ${b===""?"selected":""}>Tous types</option>
                     <option value="image" ${b==="image"?"selected":""}>Images</option>
                     <option value="video" ${b==="video"?"selected":""}>Vid\xE9os</option>
                     <option value="audio" ${b==="audio"?"selected":""}>Audio</option>
                     <option value="document" ${b==="document"?"selected":""}>Documents</option>
                   </select>
                   <input type="search" class="ds-input ds-input-sm" data-mmw-search placeholder="Rechercher..." value="${s(L)}" />
                 </div>`:c==="explorer"?`<div class="d-flex gap-2">
                   <input type="text" class="ds-input ds-input-sm" data-mmw-prefix placeholder="Pr\xE9fixe / dossier (ex: media/)" value="${s(h)}" />
                   <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-refresh-explorer>Actualiser</button>
                 </div>`:""}
        </div>

        <div data-mmw-modal-body style="overflow-y:auto; flex:1; min-height:240px;"></div>

        <div class="d-flex justify-content-between align-items-center border-top pt-2 mt-3">
          <span class="small text-muted">${r.length} m\xE9dia(s) s\xE9lectionn\xE9(s)</span>
          <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" data-mmw-close>Terminer</button>
        </div>
      </div>
    `,u.querySelectorAll("[data-mmw-close]").forEach(t=>t.addEventListener("click",()=>{f=!1,M()})),u.querySelectorAll("[data-mmw-tab]").forEach(t=>t.addEventListener("click",()=>{c=t.getAttribute("data-mmw-tab")||"gallery",M(),c==="gallery"&&w(),c==="explorer"&&$(!1)})),u.querySelector("[data-mmw-provider]")?.addEventListener("change",t=>{p=t.target.value||"all",c==="gallery"?w():c==="explorer"?$(!1):v()});let l=null;u.querySelector("[data-mmw-search]")?.addEventListener("input",t=>{L=t.target.value||"",clearTimeout(l),l=setTimeout(()=>w(),280)}),u.querySelector("[data-mmw-type]")?.addEventListener("change",t=>{b=t.target.value||"",w()});const d=u.querySelector("[data-mmw-prefix]");d?.addEventListener("keydown",t=>{t.key==="Enter"&&(h=d.value||"",$(!1))}),u.querySelector("[data-mmw-refresh-explorer]")?.addEventListener("click",()=>{h=d?.value||"",$(!1)}),v()};u.addEventListener("click",e=>{e.target===u&&(f=!1,M())}),document.body.appendChild(u);const S=()=>{const e=r.length?r.map(l=>`
              <div class="d-flex align-items-center justify-content-between gap-2 p-2 border rounded-3 bg-white">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  ${String(l.media_type||"")==="image"?`<img src="${s(U(l))}" alt="" class="rounded-2 flex-shrink-0" style="width:44px;height:44px;object-fit:cover;" />`:`<div class="rounded-2 d-flex align-items-center justify-content-center flex-shrink-0" style="width:44px;height:44px;background:var(--ds-color-bg-subtle,#f1f5f9);"><img src="/static_base_icons?name=${j(l)}&fill=%234f46e5" alt="" style="width:22px;height:22px;" /></div>`}
                  <div class="min-w-0">
                    <div class="small fw-semibold text-truncate">${s(l.title||l.original_filename||l.filename)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">
                      <code>${s(l.id)}</code> \xB7 ${P(Number(l.size_bytes||0))} \xB7 <span class="ds-badge ds-badge-neutral">${s(l.storage_backend||"local")}</span>
                    </div>
                  </div>
                </div>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm flex-shrink-0" data-mmw-remove="${s(l.id)}" title="D\xE9tacher">\xD7</button>
              </div>
            `).join(""):'<div class="small text-muted py-2">Aucun m\xE9dia s\xE9lectionn\xE9. Parcourez la M\xE9diath\xE8que, explorez un fournisseur ou t\xE9l\xE9versez un nouveau fichier.</div>';n.innerHTML=`
      <div class="p-3 rounded-3 border" style="background: var(--ds-color-bg-subtle, #f8fafc);">
        <div class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 mb-2">
          <div class="fw-semibold small d-flex align-items-center gap-2">
            <img src="/static_base_icons?name=perm_media&fill=%234f46e5" alt="" style="width:18px;height:18px;" />
            <span>${s(a.label||"M\xE9dia")}</span>
            ${a.backend?`<span class="ds-badge ds-badge-info">${s(a.backend)}</span>`:""}
          </div>
          <div class="d-flex flex-wrap gap-2">
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-open="gallery">
              Galerie
            </button>
            <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-open="explorer">
              Explorer provider
            </button>
            <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" data-mmw-open="upload">
              T\xE9l\xE9verser
            </button>
          </div>
        </div>
        <div class="d-flex flex-column gap-2">${e}</div>
      </div>
    `,n.querySelectorAll("[data-mmw-open]").forEach(l=>{l.addEventListener("click",async()=>{c=l.getAttribute("data-mmw-open")||"gallery",f=!0,x.length||await F(),M(),c==="gallery"&&w(),c==="explorer"&&$(!1)})}),n.querySelectorAll("[data-mmw-remove]").forEach(l=>{l.addEventListener("click",()=>{const d=l.getAttribute("data-mmw-remove");d&&D(d)})}),f&&M()};return S(),a.initialMediaId&&fetch(`/api/melodi_media/media/${encodeURIComponent(a.initialMediaId)}`,{credentials:"same-origin"}).then(e=>e.json()).then(e=>{e?.data?.id&&(r=[e.data],N(),S())}).catch(()=>{}),{getSelected:()=>a.multiple?[...r]:r[0]||null,clear:()=>{r=[],C(),S()},destroy:()=>{u.remove()}}}function T(n=document){n.querySelectorAll("[data-melodi-media-picker]:not([data-mmw-hydrated])").forEach(i=>{i.setAttribute("data-mmw-hydrated","1");const a=r=>["1","true","yes","on"].includes(String(r||"").toLowerCase());z(i,{label:i.getAttribute("data-label")||void 0,folder:i.getAttribute("data-folder")||"general",accept:i.getAttribute("data-accept")||"",mediaType:i.getAttribute("data-media-type")||"",backend:i.getAttribute("data-backend")||"",multiple:a(i.getAttribute("data-multiple")),moduleSlug:i.getAttribute("data-module-slug")||"melodi_media",visibility:i.getAttribute("data-visibility")||"public",targetInput:i.getAttribute("data-target-input")||"",initialMediaId:i.getAttribute("data-initial-media-id")||""})})}typeof window<"u"&&(window.melodi=window.melodi||{},window.melodi.mediaWidgets={mountPicker:z,hydrateAll:T},document.readyState==="loading"?document.addEventListener("DOMContentLoaded",()=>T(document)):T(document));var O={mountMediaPicker:z,hydrateMediaWidgets:T};export{O as default,T as hydrateMediaWidgets,z as mountMediaPicker};
//# sourceMappingURL=media_widget.js.map
