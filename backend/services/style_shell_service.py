"""Style-shell domain: extract de-texted PPT shells and import into projects."""
from __future__ import annotations

import logging
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Tuple

from flask import current_app
from werkzeug.datastructures import FileStorage
from werkzeug.utils import secure_filename

from models import (
    db, Project, ProjectTemplateAsset, StyleShellSet, StyleShellPage, Task, Page,
)
from services.deck_render_service import DeckRenderError, render_deck_to_page_images
from services.file_service import FileService
from services.style_shell_detext import (
    DEFAULT_MAX_ATTEMPTS,
    StyleShellDetextError,
    detext_page_image,
)
from utils.validators import normalize_aspect_ratio

logger = logging.getLogger(__name__)

TASK_EXTRACT_STYLE_SHELL = 'EXTRACT_STYLE_SHELL'
TASK_DETEXT_STYLE_SHELL_PAGE = 'DETEXT_STYLE_SHELL_PAGE'


def _upload_root() -> Path:
    return Path(current_app.config['UPLOAD_FOLDER'])


def shell_dir(set_id: str) -> Path:
    path = _upload_root() / 'style-shells' / set_id
    path.mkdir(parents=True, exist_ok=True)
    return path


def pages_dir(set_id: str) -> Path:
    path = shell_dir(set_id) / 'pages'
    path.mkdir(parents=True, exist_ok=True)
    return path


def relpath_from_upload(abs_path: Path) -> str:
    return abs_path.relative_to(_upload_root()).as_posix()


def create_shell_from_upload(
    file: FileStorage,
    *,
    name: Optional[str] = None,
    owner_user_id: Optional[str] = None,
    language: str = 'zh',
) -> Tuple[StyleShellSet, Task]:
    """Save upload, create workspace project + shell set, enqueue extract task."""
    if not file or not file.filename:
        raise ValueError('No file uploaded')

    filename = file.filename
    lower = filename.lower()
    if not (lower.endswith('.pdf') or lower.endswith('.pptx') or lower.endswith('.ppt')):
        raise ValueError('Only PDF and PPTX files are supported')

    set_id = str(uuid.uuid4())
    display_name = (name or Path(filename).stem or 'style-shell').strip()[:200]

    workspace = Project(
        creation_type='style_shell_workspace',
        project_title=f'[style-shell] {display_name}',
        owner_user_id=owner_user_id,
        status='PROCESSING',
    )
    db.session.add(workspace)
    db.session.flush()

    dest_dir = shell_dir(set_id)
    ext = filename.rsplit('.', 1)[-1].lower()
    safe_name = f'original.{ext}'
    abs_source = dest_dir / safe_name
    file.save(str(abs_source))

    shell = StyleShellSet(
        id=set_id,
        owner_user_id=owner_user_id,
        workspace_project_id=workspace.id,
        name=display_name,
        source_filename=secure_filename(filename) or safe_name,
        source_relpath=relpath_from_upload(abs_source),
        status='pending',
    )
    db.session.add(shell)

    task = Task(
        project_id=workspace.id,
        task_type=TASK_EXTRACT_STYLE_SHELL,
        status='PENDING',
    )
    task.set_progress({
        'set_id': set_id,
        'stage': 'queued',
        'total': 0,
        'completed': 0,
        'failed': 0,
    })
    db.session.add(task)
    db.session.commit()

    from services.task_manager import task_manager, extract_style_shell_task
    app = current_app._get_current_object()
    try:
        task_manager.submit_task(
            task.id,
            extract_style_shell_task,
            set_id,
            language,
            app,
        )
    except Exception as exc:
        task.status = 'FAILED'
        task.error_message = f'Task submission failed: {exc}'
        task.completed_at = datetime.utcnow()
        shell.status = 'failed'
        shell.error_message = task.error_message
        db.session.commit()
        raise

    return shell, task


def run_extract_style_shell(set_id: str, language: str = 'zh') -> None:
    """Render deck pages and enqueue/run per-page detext (sync body of EXTRACT task)."""
    shell = StyleShellSet.query.get(set_id)
    if not shell:
        raise ValueError(f'StyleShellSet not found: {set_id}')

    shell.status = 'processing'
    shell.error_message = None
    db.session.commit()

    src = _upload_root() / shell.source_relpath
    render_out = pages_dir(set_id) / '_render'
    render_out.mkdir(parents=True, exist_ok=True)

    try:
        _pdf_path, renders, first_size = render_deck_to_page_images(
            str(src),
            str(render_out),
            dpi=150,
            max_pages=50,
            language=language,
        )
    except DeckRenderError as exc:
        shell.status = 'failed'
        shell.error_message = str(exc)
        db.session.commit()
        raise

    if first_size and first_size[0] > 0 and first_size[1] > 0:
        try:
            shell.aspect_ratio = normalize_aspect_ratio(
                f'{int(round(first_size[0]))}:{int(round(first_size[1]))}'
            )
        except (ValueError, OverflowError):
            shell.aspect_ratio = '16:9'

    # Clear previous pages if re-run
    StyleShellPage.query.filter_by(set_id=set_id).delete()
    db.session.commit()

    created_pages: List[StyleShellPage] = []
    for render in renders:
        page_index = int(render['index'])
        src_path = render.get('path')
        if not src_path:
            continue
        original_name = f'page_{page_index:03d}_original.png'
        original_abs = pages_dir(set_id) / original_name
        shutil.copyfile(src_path, str(original_abs))
        page = StyleShellPage(
            set_id=set_id,
            page_index=page_index,
            original_image_path=relpath_from_upload(original_abs),
            detext_status='pending',
            sort_order=page_index - 1,
        )
        db.session.add(page)
        created_pages.append(page)

    shell.page_count = len(created_pages)
    db.session.commit()

    if not created_pages:
        shell.status = 'failed'
        shell.error_message = 'No pages rendered'
        db.session.commit()
        raise DeckRenderError(shell.error_message)

    # Detext synchronously inside extract task for simpler progress (thread pool
    # already isolates the extract task). Per-page failures don't abort the set.
    upload_folder = str(_upload_root())
    completed = 0
    failed = 0
    for page in created_pages:
        ok = _detext_one_page(page, upload_folder=upload_folder)
        if ok:
            completed += 1
        else:
            failed += 1

    if completed == 0:
        shell.status = 'failed'
        shell.error_message = 'All pages failed de-text'
    else:
        shell.status = 'preview_ready'
        shell.error_message = None
    db.session.commit()

    return {
        'total': len(created_pages),
        'completed': completed,
        'failed': failed,
    }


def _detext_one_page(page: StyleShellPage, *, upload_folder: str) -> bool:
    if page.detext_status == 'rejected':
        return False

    page.detext_status = 'processing'
    page.detext_attempt = int(page.detext_attempt or 0) + 1
    page.detext_error = None
    db.session.commit()

    original_abs = _upload_root() / page.original_image_path
    clean_name = f'page_{page.page_index:03d}_clean.png'
    clean_abs = pages_dir(page.set_id) / clean_name
    thumb_name = f'page_{page.page_index:03d}_thumb.jpg'
    thumb_abs = pages_dir(page.set_id) / thumb_name

    try:
        detext_page_image(
            str(original_abs),
            str(clean_abs),
            upload_folder=upload_folder,
            max_attempts=1,  # outer attempt counter owns retries
        )
        # thumbnail
        try:
            from PIL import Image
            from services.file_service import convert_image_to_rgb, resize_image_for_thumbnail
            with Image.open(str(clean_abs)) as img:
                thumb = convert_image_to_rgb(resize_image_for_thumbnail(img, 600))
                thumb.save(str(thumb_abs), 'JPEG', quality=80, optimize=True)
            page.thumb_path = relpath_from_upload(thumb_abs)
        except Exception as thumb_exc:
            logger.warning('thumb failed for shell page %s: %s', page.id, thumb_exc)
            page.thumb_path = None

        page.cleaned_image_path = relpath_from_upload(clean_abs)
        page.detext_status = 'completed'
        db.session.commit()
        return True
    except Exception as exc:
        page.detext_error = str(exc)
        if page.detext_attempt >= DEFAULT_MAX_ATTEMPTS:
            page.detext_status = 'rejected'
        else:
            page.detext_status = 'failed'
        db.session.commit()
        logger.warning('detext page %s failed: %s', page.id, exc)
        return False


def retry_page_detext(set_id: str, page_id: str) -> StyleShellPage:
    page = StyleShellPage.query.filter_by(id=page_id, set_id=set_id).first()
    if not page:
        raise LookupError('StyleShellPage not found')
    if page.detext_status == 'rejected':
        raise ValueError('该页去字已耗尽重试，已失效')
    if page.detext_status == 'completed' and page.cleaned_image_path:
        raise ValueError('该页已经去字成功')

    shell = StyleShellSet.query.get(set_id)
    if not shell:
        raise LookupError('StyleShellSet not found')
    if shell.status == 'confirmed':
        raise ValueError('已确认的壳不能再重试去字')

    ok = _detext_one_page(page, upload_folder=str(_upload_root()))
    # Refresh set status if we recovered at least one page
    if ok and shell.status == 'failed':
        shell.status = 'preview_ready'
        shell.error_message = None
        db.session.commit()
    elif not ok:
        # keep preview_ready if other pages ok
        remaining_ok = StyleShellPage.query.filter_by(
            set_id=set_id, detext_status='completed'
        ).count()
        if remaining_ok == 0:
            shell.status = 'failed'
            shell.error_message = 'All pages failed de-text'
            db.session.commit()
    return page


def confirm_shell(set_id: str) -> StyleShellSet:
    shell = StyleShellSet.query.get(set_id)
    if not shell:
        raise LookupError('StyleShellSet not found')
    if shell.status == 'confirmed':
        return shell

    usable = [
        p for p in shell.pages
        if p.user_keep and p.detext_status == 'completed' and p.cleaned_image_path
    ]
    if not usable:
        raise ValueError('至少需要一页去字成功且保留的页面才能确认')

    shell.status = 'confirmed'
    shell.error_message = None
    shell.updated_at = datetime.utcnow()
    db.session.commit()
    return shell


def delete_shell(set_id: str) -> None:
    shell = StyleShellSet.query.get(set_id)
    if not shell:
        raise LookupError('StyleShellSet not found')
    workspace_id = shell.workspace_project_id
    db.session.delete(shell)
    db.session.commit()

    dest = _upload_root() / 'style-shells' / set_id
    if dest.exists():
        shutil.rmtree(dest, ignore_errors=True)

    if workspace_id:
        workspace = Project.query.get(workspace_id)
        if workspace and workspace.creation_type == 'style_shell_workspace':
            db.session.delete(workspace)
            db.session.commit()


def import_shell_into_project(
    project: Project,
    set_id: str,
    *,
    mode: str = 'multi',
    enqueue_analyze: bool = True,
) -> List[ProjectTemplateAsset]:
    """Copy confirmed shell pages into project template assets."""
    shell = StyleShellSet.query.get(set_id)
    if not shell:
        raise LookupError('StyleShellSet not found')
    if shell.status != 'confirmed':
        raise ValueError('Style shell must be confirmed before use')

    mode = mode if mode in ('single', 'multi') else 'multi'
    pages = [
        p for p in sorted(shell.pages, key=lambda x: x.sort_order)
        if p.user_keep and p.detext_status == 'completed' and p.cleaned_image_path
    ]
    if not pages:
        raise ValueError('Style shell has no usable pages')

    if mode == 'single':
        pages = pages[:1]

    file_service = FileService(current_app.config['UPLOAD_FOLDER'])
    base_sort = (
        db.session.query(db.func.coalesce(db.func.max(ProjectTemplateAsset.sort_order), -1))
        .filter(ProjectTemplateAsset.project_id == project.id)
        .scalar()
    ) + 1

    created: List[ProjectTemplateAsset] = []
    for i, page in enumerate(pages):
        asset_id = str(uuid.uuid4())
        src = _upload_root() / page.cleaned_image_path
        image_path, thumb_path = file_service.save_template_asset_from_path(
            str(src), project.id, asset_id
        )
        asset = ProjectTemplateAsset(
            id=asset_id,
            project_id=project.id,
            image_path=image_path,
            thumb_path=thumb_path,
            source='style_shell',
            source_page_index=page.page_index,
            analysis_status='pending',
            user_label=f'{shell.name} · p{page.page_index}',
            sort_order=base_sort + i,
        )
        db.session.add(asset)
        created.append(asset)

    project.template_mode = mode
    if shell.aspect_ratio:
        try:
            project.image_aspect_ratio = normalize_aspect_ratio(shell.aspect_ratio)
        except ValueError:
            pass

    db.session.flush()

    if mode == 'single' and created:
        asset_id = created[0].id
        for page_row in Page.query.filter_by(project_id=project.id).all():
            page_row.template_asset_id = asset_id
            page_row.template_selection_source = 'batch_apply'
            page_row.template_match_reason = None
            page_row.template_match_confidence = None

    db.session.commit()

    if enqueue_analyze:
        try:
            from controllers.template_asset_controller import _enqueue_analyze_template
            for asset in created:
                _enqueue_analyze_template(project.id, asset.id)
        except Exception as exc:
            logger.warning('Failed to enqueue template analyze after shell import: %s', exc)

    return created
