from __future__ import annotations

import json
from core.routing import Request, Response
from modules.melodi_media.services.media_service import MediaService
from base.repositories.setting_repository import SettingRepository
from base.services.storage_service_registry import StorageServiceRegistry


class MediaAPIController:
    @staticmethod
    async def list_storage_services_api(request: Request, response: Response):
        """
        GET /api/melodi_media/media/storage-services
        Retourne la liste des services de stockage actifs pour sélection côté frontend.
        """
        try:
            base_mod = request.app.module_manager.get_module("base") if hasattr(request.app, "module_manager") else request.app
            repo = SettingRepository(base_mod or request.app)
            registry = StorageServiceRegistry.get_instance(request.app)
            active_services = await registry.list_active_services(repo)
            all_services = await registry.list_services_enriched(repo)
            return response.send_json({
                "success": True,
                "data": [s.to_dict() for s in active_services],
                "all": [s.to_dict() for s in all_services]
            })
        except Exception as e:
            response.set_status(500)
            return response.send_json({"success": False, "error": str(e), "data": [], "all": []})

    @staticmethod
    async def list_media_api(request: Request, response: Response):
        """
        GET /api/melodi_media/media
        Recherche et liste les médias filtrés et paginés.
        """
        try:
            query = getattr(request, "query", {}) or {}
            page = int(query.get("page", 1))
            per_page = int(query.get("per_page", 20))
            search = query.get("search")
            media_type = query.get("type") or query.get("media_type")
            storage_backend = query.get("storage") or query.get("storage_backend")
            module_name = query.get("module") or query.get("module_name")
            entity_type = query.get("entity_type")
            entity_id = query.get("entity_id")
            sort = query.get("sort", "created_desc")

            media_mod = request.app.module_manager.get_module("melodi_media") if hasattr(request.app, "module_manager") else getattr(request, "module", None)
            media_service = MediaService(media_mod or request.app)
            result = await media_service.list_media(
                page=page,
                per_page=per_page,
                search=search,
                media_type=media_type,
                storage_backend=storage_backend,
                module_name=module_name,
                entity_type=entity_type,
                entity_id=entity_id,
                sort=sort
            )

            return response.send_json({
                "success": True,
                "data": result["items"],
                "items": result["items"],
                "total": result["total"],
                "page": result["page"],
                "per_page": result["per_page"],
                "total_pages": result["total_pages"]
            })
        except Exception as e:
            response.set_status(500)
            return response.send_json({
                "success": False,
                "error": str(e),
                "data": [],
                "items": [],
                "total": 0,
                "page": 1,
                "per_page": 20,
                "total_pages": 1
            })

    @staticmethod
    async def get_media_api(request: Request, response: Response):
        """
        GET /api/melodi_media/media/<media_id>
        Retourne la fiche détaillée d'un média par son ID.
        """
        try:
            params = getattr(request, "params", {}) or {}
            query = getattr(request, "query", {}) or {}
            media_id = params.get("media_id") or query.get("media_id")

            if not media_id:
                response.set_status(400)
                return response.send_json({"success": False, "error": "media_id est requis"})

            media_mod = request.app.module_manager.get_module("melodi_media") if hasattr(request.app, "module_manager") else getattr(request, "module", None)
            media_service = MediaService(media_mod or request.app)
            media = await media_service.get_media_by_id(media_id)
            if not media:
                response.set_status(404)
                return response.send_json({"success": False, "error": "Média introuvable"})

            return response.send_json({
                "success": True,
                "data": media
            })
        except Exception as e:
            response.set_status(500)
            return response.send_json({"success": False, "error": str(e)})

    @staticmethod
    async def upload_media_api(request: Request, response: Response):
        """
        POST /api/melodi_media/media/upload
        Téléverse un ou plusieurs fichiers et les enregistre dans la médiathèque.
        """
        try:
            files = getattr(request, "files", None)
            if not files:
                response.set_status(400)
                return response.send_json({"success": False, "error": "Aucun fichier fourni dans la requête (multipart/form-data requis)"})

            file_objs = []
            for k in ["file", "files", "files[]", "media"]:
                if k in files:
                    val = files.getlist(k) if hasattr(files, "getlist") else files.get(k)
                    if isinstance(val, list):
                        file_objs.extend(val)
                    elif val:
                        file_objs.append(val)

            if not file_objs:
                for f_list in files.values():
                    if isinstance(f_list, list):
                        file_objs.extend(f_list)
                    elif f_list:
                        file_objs.append(f_list)

            if not file_objs:
                response.set_status(400)
                return response.send_json({"success": False, "error": "Aucun fichier valide extrait de la requête"})

            form = getattr(request, "form", {}) or {}
            title = form.get("title")
            alt_text = form.get("alt_text")
            caption = form.get("caption")
            description = form.get("description")
            module_name = form.get("module_name") or form.get("module")
            entity_type = form.get("entity_type")
            entity_id = form.get("entity_id")
            storage_backend = form.get("storage") or form.get("storage_backend")

            user = getattr(request, "user", None)
            user_id = str(user.user_id) if (user and hasattr(user, "user_id")) else (user.get("user_id") if isinstance(user, dict) else None)

            media_mod = request.app.module_manager.get_module("melodi_media") if hasattr(request.app, "module_manager") else getattr(request, "module", None)
            media_service = MediaService(media_mod or request.app)

            uploaded_records = []
            for f in file_objs:
                res = await media_service.upload_media(
                    file=f,
                    title=title,
                    alt_text=alt_text,
                    caption=caption,
                    description=description,
                    module_name=module_name,
                    entity_type=entity_type,
                    entity_id=entity_id,
                    user_id=user_id,
                    storage_backend=storage_backend
                )
                uploaded_records.append(res)

            if len(uploaded_records) == 1:
                return response.send_json({
                    "success": True,
                    "message": "Fichier téléversé avec succès dans la médiathèque.",
                    "data": uploaded_records[0]
                })

            return response.send_json({
                "success": True,
                "message": f"{len(uploaded_records)} fichier(s) téléversé(s) avec succès.",
                "data": uploaded_records
            })
        except Exception as e:
            response.set_status(500)
            return response.send_json({"success": False, "error": str(e)})

    @staticmethod
    async def update_media_api(request: Request, response: Response):
        """
        POST /api/melodi_media/media/<media_id>/update
        Modifie les métadonnées (titre, alt, description) d'un média.
        """
        try:
            params = getattr(request, "params", {}) or {}
            query = getattr(request, "query", {}) or {}
            payload = await request.json() if hasattr(request, "json") and callable(request.json) else {}
            if not payload and hasattr(request, "form"):
                payload = dict(request.form or {})

            media_id = params.get("media_id") or query.get("media_id") or (payload.get("media_id") if isinstance(payload, dict) else None)
            if not media_id:
                response.set_status(400)
                return response.send_json({"success": False, "error": "media_id est requis"})

            media_mod = request.app.module_manager.get_module("melodi_media") if hasattr(request.app, "module_manager") else getattr(request, "module", None)
            media_service = MediaService(media_mod or request.app)
            updated_media = await media_service.update_media_metadata(media_id, payload)
            if not updated_media:
                response.set_status(404)
                return response.send_json({"success": False, "error": "Média introuvable ou mise à jour échouée"})

            return response.send_json({
                "success": True,
                "message": "Métadonnées du média mises à jour avec succès.",
                "data": updated_media
            })
        except Exception as e:
            response.set_status(500)
            return response.send_json({"success": False, "error": str(e)})

    @staticmethod
    async def delete_media_api(request: Request, response: Response):
        """
        POST /api/melodi_media/media/<media_id>/delete
        Supprime définitivement un média et son fichier physique associé.
        """
        try:
            params = getattr(request, "params", {}) or {}
            query = getattr(request, "query", {}) or {}
            payload = await request.json() if hasattr(request, "json") and callable(request.json) else {}

            media_id = params.get("media_id") or query.get("media_id") or (payload.get("media_id") if isinstance(payload, dict) else None)
            if not media_id:
                response.set_status(400)
                return response.send_json({"success": False, "error": "media_id est requis"})

            media_mod = request.app.module_manager.get_module("melodi_media") if hasattr(request.app, "module_manager") else getattr(request, "module", None)
            media_service = MediaService(media_mod or request.app)
            success = await media_service.delete_media(media_id)
            if not success:
                response.set_status(404)
                return response.send_json({"success": False, "error": "Média introuvable pour suppression"})

            return response.send_json({
                "success": True,
                "message": "Média supprimé avec succès.",
                "media_id": media_id
            })
        except Exception as e:
            response.set_status(500)
            return response.send_json({"success": False, "error": str(e)})
