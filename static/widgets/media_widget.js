function n(s){return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function U(s){if(!Number.isFinite(s)||s<=0)return"0 o";const i=["o","Ko","Mo","Go","To"],a=Math.min(i.length-1,Math.floor(Math.log(s)/Math.log(1024)));return`${(s/Math.pow(1024,a)).toFixed(a>=2?2:0)} ${i[a]}`}function X(){const s=document.querySelector('meta[name="csrf-token"]');return s&&s.getAttribute("content")||""}function O(s){if(!s)return"";if(s.public_url)return s.public_url.includes("?")?`${s.public_url}&inline=1`:s.public_url;const i=typeof s.metadata=="object"&&s.metadata?s.metadata:{},a=i.storage_filename||s.filename||"",o=i.storage_path_dir??s.folder??"",b=s.storage_backend||"local";return`/api/base/storage/files/download?${new URLSearchParams({filename:a,path_dir:o,backend:b,inline:"1"}).toString()}`}function D(s){const i=String(s?.media_type||s?.mime_type||"").toLowerCase();return i==="video"||i.startsWith("video/")?"video_file":i==="audio"||i.startsWith("audio/")?"audio_file":i==="image"||i.startsWith("image/")?"image":"insert_drive_file"}function F(s,i={}){const a={label:i.label||"M\xE9dia de la M\xE9diath\xE8que",folder:i.folder||"general",accept:i.accept||"",mediaType:i.mediaType||"",backend:(i.backend||"").trim().toLowerCase(),multiple:!!i.multiple,moduleSlug:i.moduleSlug||"melodi_media",visibility:i.visibility||"public",targetInput:i.targetInput||"",initialMediaId:i.initialMediaId||"",onChange:i.onChange};let o=[],b=!1,m="gallery",_=[],A="local",p=a.backend||"",I=!!a.backend,S=[],C=!1,x=1,L=1,R=0,H="",v=a.mediaType||"",w=[],z=!1,f="",M=null,G=!0,j=null;s.classList.add("melodi-media-widget-host");const q=()=>a.backend?a.backend:p&&p!=="all"?p:A||"local",W=()=>{if(!a.targetInput)return;const e=document.querySelector(a.targetInput);e&&(o.length?a.multiple?e.value=JSON.stringify(o.map(t=>t.id)):e.value=String(o[0].id||""):e.value="",e.dispatchEvent(new Event("change",{bubbles:!0})))},B=()=>{W();const e=a.multiple?[...o]:o[0]||null;a.onChange?.(e),s.dispatchEvent(new CustomEvent("melodi:media-selected",{detail:{value:e,items:[...o]},bubbles:!0}))},N=e=>{!e||!e.id||(a.multiple?o.some(c=>c.id===e.id)?o=o.filter(c=>c.id!==e.id):o=[...o,e]:(o=[e],b=!1),B(),T())},J=e=>{o=o.filter(t=>t.id!==e),B(),T()},K=async()=>{try{const c=(await(await fetch("/api/melodi_media/storage/providers",{credentials:"same-origin"})).json().catch(()=>({}))).data||{};_=Array.isArray(c.providers)?c.providers:[],A=c.default_id||"local",(!I||!p)&&(p=a.backend||A,I=!0),_.length||(_=[{id:"local",name:"Stockage Local",is_default:!0}])}catch{_=[{id:"local",name:"Stockage Local",is_default:!0}],A="local",(!I||!p)&&(p=a.backend||"local",I=!0)}},y=async(e=1)=>{x=Math.max(1,e),C=!0,h();try{const t=new URLSearchParams({limit:"24",page:String(x)});H.trim()&&t.set("search",H.trim()),v&&t.set("media_type",v),a.backend?t.set("storage_backend",a.backend):p&&p!=="all"&&t.set("storage_backend",p);const r=await(await fetch(`/api/melodi_media/media?${t.toString()}`,{credentials:"same-origin"})).json().catch(()=>({}));S=Array.isArray(r.data)?r.data:[];const d=r.meta||{};R=Number(d.total??S.length),L=Math.max(1,Number(d.total_pages??1))}catch{S=[],R=0,L=1}finally{C=!1,h()}},$=async(e=!1)=>{z=!0,h();try{const t=q(),c=new URLSearchParams({backend:t,limit:"40",delimiter:"/"});f.trim()&&c.set("prefix",f.trim()),e&&M&&c.set("cursor",M);const l=(await(await fetch(`/api/melodi_media/storage/objects?${c.toString()}`,{credentials:"same-origin"})).json().catch(()=>({}))).data||{};G=l.supports_list_objects!==!1;const g=Array.isArray(l.items)?l.items:[];w=e?[...w,...g]:g,M=l.next_cursor||null}catch{e||(w=[]),M=null}finally{z=!1,h()}},Q=async e=>{j=e.relative_path,h();try{const t={"Content-Type":"application/json",Accept:"application/json"},c=X();c&&(t["X-CSRFToken"]=c);const d=await(await fetch("/api/melodi_media/storage/import-object",{method:"POST",credentials:"same-origin",headers:t,body:JSON.stringify({backend:e.storage_backend||q(),filename:e.filename,path_dir:e.path_dir||"",folder:a.folder||e.path_dir||"imported",source_module:a.moduleSlug||"melodi_media"})})).json().catch(()=>({}));d?.data?.id&&(e.already_in_media=!0,e.media_id=d.data.id,N(d.data))}finally{j=null,h()}},u=document.createElement("div");u.style.cssText="display:none; position:fixed; inset:0; z-index:1060; background:rgba(15,23,42,0.55); align-items:center; justify-content:center; padding:1rem;";const h=()=>{const e=u.querySelector("[data-mmw-modal-body]");if(!e)return;const t=q();if(m==="upload"){e.innerHTML=`
        <div class="small text-muted mb-2">
          Fournisseur cible pour l\u2019upload : <span class="ds-badge ds-badge-primary">${n(t)}</span>
        </div>
        <div data-mmw-upload-slot></div>
      `;const d=e.querySelector("[data-mmw-upload-slot]");d&&window.melodi?.widgets?.mountUpload&&window.melodi.widgets.mountUpload(d,{variant:"dropzone",label:`T\xE9l\xE9verser vers la M\xE9diath\xE8que (${t})`,hint:"Gros fichiers support\xE9s (pause / reprise / annulation). Le fichier sera automatiquement catalogu\xE9 dans melodi_media.",accept:a.accept,multiple:a.multiple,pathDir:`media/${a.folder||"general"}`,folder:a.folder||"general",backend:t,moduleSlug:a.moduleSlug||"melodi_media",visibility:a.visibility||"public",autoStart:!0,registerInMedia:!0,onUploaded:({media:l})=>{l&&l.id&&(N(l),y())}});return}if(m==="explorer"){if(!G){e.innerHTML=`
          <div class="ds-alert ds-alert-warning small">
            Le fournisseur <code>${n(t)}</code> n\u2019impl\xE9mente pas encore <code>list_objects()</code>.
          </div>
        `;return}if(z&&!w.length){e.innerHTML='<div class="ds-skeleton-line mb-2" style="height:56px;"></div><div class="ds-skeleton-line" style="height:56px;"></div>';return}if(!w.length){e.innerHTML=`
          <div class="text-center py-4 text-muted small">
            Aucun objet trouv\xE9 sur le fournisseur <code>${n(t)}</code>${f?` pour le pr\xE9fixe <code>${n(f)}</code>`:""}.
          </div>
        `;return}const d=w.map((l,g)=>{const k=j===l.relative_path;return l.is_dir?`
              <div class="d-flex justify-content-between align-items-center gap-2 p-2 border rounded-3 bg-white">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <img src="/static_base_icons?name=folder_open&fill=%234f46e5" alt="" style="width:20px;height:20px;flex-shrink:0;" />
                  <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none fw-semibold text-truncate" data-mmw-open-dir="${n(l.relative_path)}">${n(l.filename)}/</button>
                </div>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm flex-shrink-0" data-mmw-open-dir="${n(l.relative_path)}">Ouvrir</button>
              </div>
            `:`
            <div class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 p-2 border rounded-3 bg-white">
              <div class="d-flex align-items-center gap-2 min-w-0">
                <img src="/static_base_icons?name=${D(l)}&fill=%234f46e5" alt="" style="width:20px;height:20px;flex-shrink:0;" />
                <div class="min-w-0">
                  <div class="small fw-semibold text-truncate" title="${n(l.relative_path)}">${n(l.filename)}</div>
                  <div class="text-muted" style="font-size:0.75rem;">
                    <code>${n(l.path_dir||"/")}</code> \xB7 ${U(Number(l.file_size||0))} \xB7 <span class="ds-badge ds-badge-neutral">${n(l.storage_backend)}</span>
                  </div>
                </div>
              </div>
              <div class="d-flex align-items-center gap-2 flex-shrink-0">
                ${l.already_in_media?`<span class="ds-badge ds-badge-success">Catalogu\xE9 (${n(l.media_id)})</span>
                       <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-import-idx="${g}" ${k?"disabled":""}>S\xE9lectionner</button>`:`<button type="button" class="ds-btn ds-btn-primary ds-btn-sm" data-mmw-import-idx="${g}" ${k?"disabled":""}>
                         ${k?"Import...":"Importer & S\xE9lectionner"}
                       </button>`}
              </div>
            </div>
          `}).join("");e.innerHTML=`
        <div class="d-flex flex-column gap-2">${d}</div>
        ${M?'<div class="text-center mt-3"><button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-load-more>Charger plus</button></div>':""}
      `,e.querySelectorAll("[data-mmw-open-dir]").forEach(l=>{l.addEventListener("click",()=>{f=l.getAttribute("data-mmw-open-dir")||"";const g=u.querySelector("[data-mmw-prefix]");g&&(g.value=f),$(!1)})}),e.querySelectorAll("[data-mmw-import-idx]").forEach(l=>{l.addEventListener("click",()=>{const g=w[Number(l.getAttribute("data-mmw-import-idx"))];g&&Q(g)})}),e.querySelector("[data-mmw-load-more]")?.addEventListener("click",()=>$(!0));return}if(C){e.innerHTML=`
        <div class="row g-2">
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
          <div class="col-6 col-md-4"><div class="ds-skeleton-line" style="height:110px;"></div></div>
        </div>
      `;return}if(!S.length){e.innerHTML=`
        <div class="text-center py-4 text-muted small">
          Aucun m\xE9dia trouv\xE9 dans la M\xE9diath\xE8que${p!=="all"?` pour le provider <code>${n(p)}</code>`:""}.
          Utilisez l\u2019onglet <strong>Explorer</strong> ou <strong>T\xE9l\xE9verser</strong>.
        </div>
      `;return}const c=S.map(d=>{const l=o.some(V=>V.id===d.id),k=String(d.media_type||"")==="image"?`<img src="${n(O(d))}" alt="${n(d.title||d.filename)}" style="width:100%;height:90px;object-fit:cover;" class="rounded-2" />`:`<div class="d-flex align-items-center justify-content-center rounded-2" style="height:90px;background:var(--ds-color-bg-subtle,#f1f5f9);"><img src="/static_base_icons?name=${D(d)}&fill=%234f46e5" alt="" style="width:32px;height:32px;" /></div>`;return`
          <div class="col-6 col-sm-4 col-md-3">
            <div class="ds-card p-2 border rounded-3 h-100" data-mmw-pick-id="${n(d.id)}"
                 style="cursor:pointer; ${l?"border-color: var(--ds-color-primary,#4f46e5) !important; box-shadow: 0 0 0 2px rgba(79,70,229,0.2);":""}">
              <div class="mb-2 position-relative">
                ${k}
                <span class="ds-badge ds-badge-neutral position-absolute bottom-0 start-0 m-1" style="font-size:0.65rem;">${n(d.storage_backend||"local")}</span>
                ${l?'<span class="ds-badge ds-badge-primary position-absolute top-0 end-0 m-1">\u2713</span>':""}
              </div>
              <div class="small fw-semibold text-truncate" title="${n(d.title||d.original_filename)}">${n(d.title||d.original_filename)}</div>
              <div class="text-muted" style="font-size:0.72rem;">${U(Number(d.size_bytes||0))} \xB7 <code>${n(d.id)}</code></div>
            </div>
          </div>
        `}).join(""),r=L>1?`<div class="d-flex justify-content-between align-items-center mt-3 pt-2 border-top small">
             <span class="text-muted">Page ${x} / ${L} (${R} fichiers)</span>
             <div class="d-flex gap-2">
               <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-prev ${x<=1?"disabled":""}>\xAB Pr\xE9c\xE9dent</button>
               <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-next ${x>=L?"disabled":""}>Suivant \xBB</button>
             </div>
           </div>`:"";e.innerHTML=`<div class="row g-2">${c}</div>${r}`,e.querySelector("[data-mmw-prev]")?.addEventListener("click",()=>y(x-1)),e.querySelector("[data-mmw-next]")?.addEventListener("click",()=>y(x+1)),e.querySelectorAll("[data-mmw-pick-id]").forEach(d=>{d.addEventListener("click",()=>{const l=d.getAttribute("data-mmw-pick-id"),g=S.find(k=>k.id===l);g&&N(g)})})},E=()=>{if(u.style.display=b?"flex":"none",!b)return;const e=a.backend?`<option value="${n(a.backend)}" selected>${n(a.backend)} (verrouill\xE9)</option>`:[...m==="gallery"?[`<option value="all" ${p==="all"?"selected":""}>Tous les fournisseurs</option>`]:[],..._.map(r=>`<option value="${n(r.id)}" ${p===r.id||m!=="gallery"&&q()===r.id?"selected":""}>${n(r.name||r.id)} (${n(r.id)})</option>`)].join("");u.innerHTML=`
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
            <button type="button" class="ds-btn ds-btn-sm ${m==="gallery"?"ds-btn-primary":"ds-btn-outline"}" data-mmw-tab="gallery">
              Galerie catalogu\xE9e
            </button>
            <button type="button" class="ds-btn ds-btn-sm ${m==="explorer"?"ds-btn-primary":"ds-btn-outline"}" data-mmw-tab="explorer">
              Explorer le fournisseur
            </button>
            <button type="button" class="ds-btn ds-btn-sm ${m==="upload"?"ds-btn-primary":"ds-btn-outline"}" data-mmw-tab="upload">
              T\xE9l\xE9verser
            </button>
          </div>
          ${m==="gallery"?`<div class="d-flex gap-2">
                   <select class="ds-input ds-input-sm" data-mmw-type style="width:auto;">
                     <option value="" ${v===""?"selected":""}>Tous types</option>
                     <option value="image" ${v==="image"?"selected":""}>Images</option>
                     <option value="video" ${v==="video"?"selected":""}>Vid\xE9os</option>
                     <option value="audio" ${v==="audio"?"selected":""}>Audio</option>
                     <option value="document" ${v==="document"?"selected":""}>Documents</option>
                   </select>
                   <input type="search" class="ds-input ds-input-sm" data-mmw-search placeholder="Rechercher..." value="${n(H)}" />
                 </div>`:m==="explorer"?`<div class="d-flex gap-2">
                   <input type="text" class="ds-input ds-input-sm" data-mmw-prefix placeholder="Pr\xE9fixe / dossier (ex: media/)" value="${n(f)}" />
                   <button type="button" class="ds-btn ds-btn-outline ds-btn-sm" data-mmw-refresh-explorer>Actualiser</button>
                 </div>`:""}
        </div>

        <div data-mmw-modal-body style="overflow-y:auto; flex:1; min-height:240px;"></div>

        <div class="d-flex justify-content-between align-items-center border-top pt-2 mt-3">
          <span class="small text-muted">${o.length} m\xE9dia(s) s\xE9lectionn\xE9(s)</span>
          <button type="button" class="ds-btn ds-btn-primary ds-btn-sm" data-mmw-close>Terminer</button>
        </div>
      </div>
    `,u.querySelectorAll("[data-mmw-close]").forEach(r=>r.addEventListener("click",()=>{b=!1,E()})),u.querySelectorAll("[data-mmw-tab]").forEach(r=>r.addEventListener("click",()=>{m=r.getAttribute("data-mmw-tab")||"gallery",E(),m==="gallery"&&y(),m==="explorer"&&$(!1)})),u.querySelector("[data-mmw-provider]")?.addEventListener("change",r=>{p=r.target.value||"all",m==="gallery"?y():m==="explorer"?$(!1):h()});let t=null;u.querySelector("[data-mmw-search]")?.addEventListener("input",r=>{H=r.target.value||"",clearTimeout(t),t=setTimeout(()=>y(),280)}),u.querySelector("[data-mmw-type]")?.addEventListener("change",r=>{v=r.target.value||"",y()});const c=u.querySelector("[data-mmw-prefix]");c?.addEventListener("keydown",r=>{r.key==="Enter"&&(f=c.value||"",$(!1))}),u.querySelector("[data-mmw-refresh-explorer]")?.addEventListener("click",()=>{f=c?.value||"",$(!1)}),h()};u.addEventListener("click",e=>{e.target===u&&(b=!1,E())}),document.body.appendChild(u);const T=()=>{const e=o.length?o.map(t=>`
              <div class="d-flex align-items-center justify-content-between gap-2 p-2 border rounded-3 bg-white">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  ${String(t.media_type||"")==="image"?`<img src="${n(O(t))}" alt="" class="rounded-2 flex-shrink-0" style="width:44px;height:44px;object-fit:cover;" />`:`<div class="rounded-2 d-flex align-items-center justify-content-center flex-shrink-0" style="width:44px;height:44px;background:var(--ds-color-bg-subtle,#f1f5f9);"><img src="/static_base_icons?name=${D(t)}&fill=%234f46e5" alt="" style="width:22px;height:22px;" /></div>`}
                  <div class="min-w-0">
                    <div class="small fw-semibold text-truncate">${n(t.title||t.original_filename||t.filename)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">
                      <code>${n(t.id)}</code> \xB7 ${U(Number(t.size_bytes||0))} \xB7 <span class="ds-badge ds-badge-neutral">${n(t.storage_backend||"local")}</span>
                    </div>
                  </div>
                </div>
                <button type="button" class="ds-btn ds-btn-outline ds-btn-sm flex-shrink-0" data-mmw-remove="${n(t.id)}" title="D\xE9tacher">\xD7</button>
              </div>
            `).join(""):'<div class="small text-muted py-2">Aucun m\xE9dia s\xE9lectionn\xE9. Parcourez la M\xE9diath\xE8que, explorez un fournisseur ou t\xE9l\xE9versez un nouveau fichier.</div>';s.innerHTML=`
      <div class="p-3 rounded-3 border" style="background: var(--ds-color-bg-subtle, #f8fafc);">
        <div class="d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-2 mb-2">
          <div class="fw-semibold small d-flex align-items-center gap-2">
            <img src="/static_base_icons?name=perm_media&fill=%234f46e5" alt="" style="width:18px;height:18px;" />
            <span>${n(a.label||"M\xE9dia")}</span>
            ${a.backend?`<span class="ds-badge ds-badge-info">${n(a.backend)}</span>`:""}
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
    `,s.querySelectorAll("[data-mmw-open]").forEach(t=>{t.addEventListener("click",async()=>{m=t.getAttribute("data-mmw-open")||"gallery",b=!0,_.length||await K(),E(),m==="gallery"&&y(),m==="explorer"&&$(!1)})}),s.querySelectorAll("[data-mmw-remove]").forEach(t=>{t.addEventListener("click",()=>{const c=t.getAttribute("data-mmw-remove");c&&J(c)})}),b&&E()};return T(),a.initialMediaId&&fetch(`/api/melodi_media/media/${encodeURIComponent(a.initialMediaId)}`,{credentials:"same-origin"}).then(e=>e.json()).then(e=>{e?.data?.id&&(o=[e.data],W(),T())}).catch(()=>{}),{getSelected:()=>a.multiple?[...o]:o[0]||null,clear:()=>{o=[],B(),T()},destroy:()=>{u.remove()}}}function P(s=document){s.querySelectorAll("[data-melodi-media-picker]:not([data-mmw-hydrated])").forEach(i=>{i.setAttribute("data-mmw-hydrated","1");const a=o=>["1","true","yes","on"].includes(String(o||"").toLowerCase());F(i,{label:i.getAttribute("data-label")||void 0,folder:i.getAttribute("data-folder")||"general",accept:i.getAttribute("data-accept")||"",mediaType:i.getAttribute("data-media-type")||"",backend:i.getAttribute("data-backend")||"",multiple:a(i.getAttribute("data-multiple")),moduleSlug:i.getAttribute("data-module-slug")||"melodi_media",visibility:i.getAttribute("data-visibility")||"public",targetInput:i.getAttribute("data-target-input")||"",initialMediaId:i.getAttribute("data-initial-media-id")||""})})}typeof window<"u"&&(window.melodi=window.melodi||{},window.melodi.mediaWidgets={mountPicker:F,hydrateAll:P},document.readyState==="loading"?document.addEventListener("DOMContentLoaded",()=>P(document)):P(document));var Y={mountMediaPicker:F,hydrateMediaWidgets:P};export{Y as default,P as hydrateMediaWidgets,F as mountMediaPicker};
//# sourceMappingURL=media_widget.js.map
