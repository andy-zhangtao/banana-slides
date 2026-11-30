"""Cross-project visual shell extracted from an uploaded PPT (de-texted pages)."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from . import db


class StyleShellSet(db.Model):
    __tablename__ = 'style_shell_sets'

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    owner_user_id = db.Column(db.String(36), nullable=True, index=True)
    workspace_project_id = db.Column(
        db.String(36),
        db.ForeignKey('projects.id', ondelete='SET NULL'),
        nullable=True,
        index=True,
    )
    name = db.Column(db.String(200), nullable=False)
    source_filename = db.Column(db.String(500), nullable=True)
    source_relpath = db.Column(db.String(500), nullable=True)
    page_count = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String(20), nullable=False, default='pending')
    # pending | processing | preview_ready | confirmed | failed
    error_message = db.Column(db.Text, nullable=True)
    aspect_ratio = db.Column(db.String(10), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    pages = db.relationship(
        'StyleShellPage',
        back_populates='shell_set',
        cascade='all, delete-orphan',
        order_by='StyleShellPage.sort_order',
        lazy='select',
    )

    def to_dict(self, include_pages: bool = False) -> dict:
        data = {
            'id': self.id,
            'owner_user_id': self.owner_user_id,
            'workspace_project_id': self.workspace_project_id,
            'name': self.name,
            'source_filename': self.source_filename,
            'page_count': self.page_count,
            'status': self.status,
            'error_message': self.error_message,
            'aspect_ratio': self.aspect_ratio,
            'created_at': self.created_at.isoformat() + 'Z' if self.created_at else None,
            'updated_at': self.updated_at.isoformat() + 'Z' if self.updated_at else None,
        }
        if include_pages:
            data['pages'] = [p.to_dict() for p in self.pages]
        return data


class StyleShellPage(db.Model):
    __tablename__ = 'style_shell_pages'

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    set_id = db.Column(
        db.String(36),
        db.ForeignKey('style_shell_sets.id', ondelete='CASCADE'),
        nullable=False,
        index=True,
    )
    page_index = db.Column(db.Integer, nullable=False)
    original_image_path = db.Column(db.String(500), nullable=False)
    cleaned_image_path = db.Column(db.String(500), nullable=True)
    thumb_path = db.Column(db.String(500), nullable=True)
    detext_status = db.Column(db.String(20), nullable=False, default='pending')
    # pending | processing | completed | failed | rejected
    detext_error = db.Column(db.Text, nullable=True)
    detext_attempt = db.Column(db.Integer, nullable=False, default=0)
    user_keep = db.Column(db.Boolean, nullable=False, default=True)
    sort_order = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    shell_set = db.relationship('StyleShellSet', back_populates='pages')

    def _file_url(self, relpath: Optional[str]) -> Optional[str]:
        if not relpath:
            return None
        # Paths look like style-shells/<set_id>/pages/page_001_clean.png
        parts = relpath.split('/')
        if len(parts) >= 2 and parts[-2] == 'pages':
            return f'/files/style-shells/{self.set_id}/pages/{parts[-1]}'
        return f'/files/style-shells/{self.set_id}/{parts[-1]}'

    def to_dict(self) -> dict:
        return {
            'id': self.id,
            'set_id': self.set_id,
            'page_index': self.page_index,
            'original_url': self._file_url(self.original_image_path),
            'cleaned_url': self._file_url(self.cleaned_image_path),
            'thumb_url': self._file_url(self.thumb_path),
            'detext_status': self.detext_status,
            'detext_error': self.detext_error,
            'detext_attempt': self.detext_attempt,
            'user_keep': bool(self.user_keep),
            'sort_order': self.sort_order,
        }
