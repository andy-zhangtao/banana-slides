"""HTTP API for PPT style-shell extraction (借壳不借文)."""
import logging

from flask import Blueprint, current_app, g, request

from models import StyleShellSet, StyleShellPage
from services.auth_service import (
    auth_required_enabled,
    load_user_from_request,
    require_auth_if_enabled,
    require_quota,
)
from services.style_shell_service import (
    confirm_shell,
    create_shell_from_upload,
    delete_shell,
    retry_page_detext,
)
from utils import bad_request, error_response, not_found, success_response

logger = logging.getLogger(__name__)

style_shell_bp = Blueprint('style_shells', __name__, url_prefix='/api/style-shells')


def _current_user_id():
    user = getattr(g, 'current_user', None) or load_user_from_request()
    return user.id if user else None


@style_shell_bp.route('/from-ppt', methods=['POST'])
@require_auth_if_enabled
@require_quota(shells=1)
def from_ppt():
    try:
        if 'file' not in request.files:
            return bad_request('No file uploaded')
        file = request.files['file']
        name = (request.form.get('name') or '').strip() or None
        language = request.form.get('language') or current_app.config.get('OUTPUT_LANGUAGE', 'zh')

        shell, task = create_shell_from_upload(
            file,
            name=name,
            owner_user_id=_current_user_id(),
            language=language,
        )
        return success_response({
            'set_id': shell.id,
            'workspace_project_id': shell.workspace_project_id,
            'task_id': task.id,
            'status': shell.status,
            'page_count': shell.page_count,
        }, status_code=202)
    except ValueError as exc:
        _refund_shell_quota_if_needed()
        return bad_request(str(exc))
    except Exception as exc:
        _refund_shell_quota_if_needed()
        logger.error('from_ppt failed: %s', exc, exc_info=True)
        return error_response('SERVER_ERROR', str(exc), 500)


def _refund_shell_quota_if_needed():
    charged = getattr(g, '_quota_charged', None) or {}
    user = getattr(g, 'current_user', None)
    shells = int(charged.get('shells') or 0)
    if user and shells:
        try:
            from services.auth_service import refund_quota
            refund_quota(user, shells=shells)
        except Exception as exc:
            logger.warning('Failed to refund shell quota: %s', exc)


@style_shell_bp.route('', methods=['GET'])
@require_auth_if_enabled
def list_shells():
    query = StyleShellSet.query
    uid = _current_user_id()
    if auth_required_enabled() and uid:
        query = query.filter_by(owner_user_id=uid)
    sets = query.order_by(StyleShellSet.created_at.desc()).limit(100).all()
    return success_response({'sets': [s.to_dict(include_pages=False) for s in sets]})


@style_shell_bp.route('/<set_id>', methods=['GET'])
@require_auth_if_enabled
def get_shell(set_id: str):
    shell = StyleShellSet.query.get(set_id)
    if not shell:
        return not_found('StyleShellSet')
    uid = _current_user_id()
    if auth_required_enabled() and uid and shell.owner_user_id and shell.owner_user_id != uid:
        return error_response('FORBIDDEN', 'Not your style shell', 403)
    return success_response(shell.to_dict(include_pages=True))


@style_shell_bp.route('/<set_id>/pages/<page_id>', methods=['PATCH'])
@require_auth_if_enabled
def patch_page(set_id: str, page_id: str):
    page = StyleShellPage.query.filter_by(id=page_id, set_id=set_id).first()
    if not page:
        return not_found('StyleShellPage')
    shell = StyleShellSet.query.get(set_id)
    if shell and shell.status == 'confirmed':
        return bad_request('已确认的壳不能再修改页面')

    data = request.get_json(silent=True) or {}
    if 'user_keep' not in data:
        return bad_request('user_keep is required')
    page.user_keep = bool(data['user_keep'])
    from models import db
    db.session.commit()
    return success_response({'page': page.to_dict()})


@style_shell_bp.route('/<set_id>/pages/<page_id>/retry-detext', methods=['POST'])
@require_auth_if_enabled
def retry_detext(set_id: str, page_id: str):
    try:
        page = retry_page_detext(set_id, page_id)
        return success_response({'page': page.to_dict()}, status_code=202)
    except LookupError:
        return not_found('StyleShellPage')
    except ValueError as exc:
        return bad_request(str(exc))
    except Exception as exc:
        logger.error('retry_detext failed: %s', exc, exc_info=True)
        return error_response('SERVER_ERROR', str(exc), 500)


@style_shell_bp.route('/<set_id>/confirm', methods=['POST'])
@require_auth_if_enabled
def confirm(set_id: str):
    try:
        shell = confirm_shell(set_id)
        return success_response({'set': shell.to_dict(include_pages=True)})
    except LookupError:
        return not_found('StyleShellSet')
    except ValueError as exc:
        return bad_request(str(exc))
    except Exception as exc:
        logger.error('confirm shell failed: %s', exc, exc_info=True)
        return error_response('SERVER_ERROR', str(exc), 500)


@style_shell_bp.route('/<set_id>', methods=['DELETE'])
@require_auth_if_enabled
def remove(set_id: str):
    try:
        delete_shell(set_id)
        return success_response({'deleted': True})
    except LookupError:
        return not_found('StyleShellSet')
    except Exception as exc:
        logger.error('delete shell failed: %s', exc, exc_info=True)
        return error_response('SERVER_ERROR', str(exc), 500)
