"""Style-shell API: extract → confirm → bind on create project."""
import io
import uuid
from pathlib import Path

import pytest
from PIL import Image


@pytest.fixture
def stub_submit_task(monkeypatch):
    calls = []

    def _record(task_id, func, *args, **kwargs):
        calls.append({'task_id': task_id, 'func': func.__name__, 'args': args})

    from services import task_manager as tm
    monkeypatch.setattr(tm.task_manager, 'submit_task', _record)
    return calls


def _png_bytes(color=(240, 240, 240)):
    img = Image.new('RGB', (80, 45), color=color)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    buf.seek(0)
    return buf


def _fake_pdf_bytes():
    # Minimal PDF header so content-type checks don't matter; we stub render.
    return b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'


def test_from_ppt_creates_shell_and_enqueues_extract(client, stub_submit_task, app):
    resp = client.post(
        '/api/style-shells/from-ppt',
        data={'file': (io.BytesIO(_fake_pdf_bytes()), 'deck.pdf'), 'name': '公司壳'},
        content_type='multipart/form-data',
    )
    assert resp.status_code == 202
    data = resp.get_json()['data']
    assert data['set_id']
    assert data['task_id']
    assert data['workspace_project_id']
    assert any(c['func'] == 'extract_style_shell_task' for c in stub_submit_task)

    detail = client.get(f"/api/style-shells/{data['set_id']}")
    assert detail.status_code == 200
    shell = detail.get_json()['data']
    assert shell['name'] == '公司壳'
    assert shell['status'] == 'pending'


def test_confirm_requires_usable_page(client, app):
    from models import db, StyleShellSet, StyleShellPage, Project

    workspace = Project(creation_type='style_shell_workspace', status='PROCESSING')
    db.session.add(workspace)
    db.session.flush()
    shell = StyleShellSet(
        id=str(uuid.uuid4()),
        workspace_project_id=workspace.id,
        name='empty',
        status='preview_ready',
        page_count=0,
    )
    db.session.add(shell)
    db.session.commit()

    resp = client.post(f'/api/style-shells/{shell.id}/confirm')
    assert resp.status_code == 400


def test_confirm_and_create_project_imports_assets(client, app, monkeypatch, stub_submit_task):
    from models import db, StyleShellSet, StyleShellPage, Project, ProjectTemplateAsset

    upload = Path(app.config['UPLOAD_FOLDER'])
    set_id = str(uuid.uuid4())
    pages_dir = upload / 'style-shells' / set_id / 'pages'
    pages_dir.mkdir(parents=True)
    clean = pages_dir / 'page_001_clean.png'
    Image.new('RGB', (64, 36), (10, 20, 30)).save(clean)

    workspace = Project(creation_type='style_shell_workspace', status='DRAFT')
    db.session.add(workspace)
    db.session.flush()
    shell = StyleShellSet(
        id=set_id,
        workspace_project_id=workspace.id,
        name='vi',
        status='preview_ready',
        page_count=1,
        aspect_ratio='16:9',
    )
    db.session.add(shell)
    db.session.flush()
    page = StyleShellPage(
        set_id=set_id,
        page_index=1,
        original_image_path=f'style-shells/{set_id}/pages/page_001_original.png',
        cleaned_image_path=f'style-shells/{set_id}/pages/page_001_clean.png',
        detext_status='completed',
        user_keep=True,
        sort_order=0,
    )
    # original may be missing for this test; only cleaned is required for import
    Image.new('RGB', (64, 36), (200, 200, 200)).save(pages_dir / 'page_001_original.png')
    db.session.add(page)
    db.session.commit()

    # Avoid analyze enqueue side effects exploding
    monkeypatch.setattr(
        'controllers.template_asset_controller._enqueue_analyze_template',
        lambda *a, **k: 'fake-task',
    )

    confirm = client.post(f'/api/style-shells/{set_id}/confirm')
    assert confirm.status_code == 200
    assert confirm.get_json()['data']['set']['status'] == 'confirmed'

    create = client.post('/api/projects', json={
        'creation_type': 'idea',
        'idea_prompt': '用公司壳做新主题',
        'style_shell_set_id': set_id,
        'style_shell_mode': 'single',
    })
    assert create.status_code == 201
    body = create.get_json()['data']
    project_id = body['project_id']
    assert body['imported_template_asset_ids']
    assets = ProjectTemplateAsset.query.filter_by(project_id=project_id).all()
    assert len(assets) == 1
    assert assets[0].source == 'style_shell'


def test_run_extract_with_mocked_render_and_detext(client, app, monkeypatch):
    from models import db, StyleShellSet, Project
    from services import style_shell_service as svc

    upload = Path(app.config['UPLOAD_FOLDER'])
    set_id = str(uuid.uuid4())
    shell_root = upload / 'style-shells' / set_id
    shell_root.mkdir(parents=True)
    src = shell_root / 'original.pdf'
    src.write_bytes(_fake_pdf_bytes())

    workspace = Project(creation_type='style_shell_workspace', status='PROCESSING')
    db.session.add(workspace)
    db.session.flush()
    shell = StyleShellSet(
        id=set_id,
        workspace_project_id=workspace.id,
        name='mock-extract',
        source_relpath=f'style-shells/{set_id}/original.pdf',
        status='pending',
    )
    db.session.add(shell)
    db.session.commit()

    page_png = shell_root / 'pages' / '_render' / 'page_1.png'
    page_png.parent.mkdir(parents=True, exist_ok=True)
    Image.new('RGB', (40, 30), (1, 2, 3)).save(page_png)

    def _fake_render(src_path, output_dir, **kwargs):
        return str(src), [{'index': 1, 'path': str(page_png)}], (1920.0, 1080.0)

    def _fake_detext(image_path, output_clean_path, **kwargs):
        Image.new('RGB', (40, 30), (9, 9, 9)).save(output_clean_path)
        return output_clean_path

    monkeypatch.setattr(svc, 'render_deck_to_page_images', _fake_render)
    monkeypatch.setattr(svc, 'detext_page_image', _fake_detext)

    progress = svc.run_extract_style_shell(set_id, language='zh')
    assert progress['completed'] == 1
    db.session.refresh(shell)
    assert shell.status == 'preview_ready'
    assert shell.page_count == 1
    assert shell.pages[0].detext_status == 'completed'
    assert shell.pages[0].cleaned_image_path
