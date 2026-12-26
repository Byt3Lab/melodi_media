"""Composants UI réutilisables (PageBuilder) du module ``melodi_media``.

Responsabilité unique :
    Fournir le composant sélecteur de médias (``media_picker_comp`` /
    ``render_media_picker``) géré directement par ``melodi_media``.
"""

from __future__ import annotations

from typing import Any

from core.page_builder import Component

MODULE_NAME = "melodi_media"


def media_picker_comp(context: dict[str, Any] | None = None) -> Component:
    """Instancie le composant PageBuilder ``media_picker``."""
    comp = Component(module_name=MODULE_NAME, name="media_picker", context=context)
    comp.add_template("components/filters/media_picker.html")
    return comp


def render_media_picker(
    selected_media_id: str | None = None,
    selected_media_ids: list[str] | None = None,
    param_name: str = "media_id",
    label: str = "Média",
    show_label: bool = True,
    is_multi: bool = False,
    max_selection: int = 0,
    media_type_filter: str = "",
    mode: str = "input",
    api_url: str = "/api/melodi_media/media",
    picker_id: str | None = None,
    filter_id: str | None = None,
    css_class: str = "",
) -> Component:
    """Helper pour instancier le composant de sélection de médias autonome API-First."""
    final_id = filter_id or picker_id
    return media_picker_comp({
        "selected_media_id": selected_media_id,
        "selected_media_ids": selected_media_ids or [],
        "param_name": param_name,
        "label": label,
        "show_label": show_label,
        "is_multi": is_multi,
        "max_selection": max_selection,
        "media_type_filter": media_type_filter,
        "mode": mode,
        "api_url": api_url,
        "picker_id": final_id,
        "css_class": css_class,
    })


__all__ = ["media_picker_comp", "render_media_picker"]
