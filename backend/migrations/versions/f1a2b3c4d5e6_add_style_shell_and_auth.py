"""Add style shell tables and auth/billing tables.

Revision ID: f1a2b3c4d5e6
Revises: e72c8f1a903b
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = 'f1a2b3c4d5e6'
down_revision = 'e72c8f1a903b'
branch_labels = None
depends_on = None


def _has_table(name: str) -> bool:
    return name in inspect(op.get_bind()).get_table_names()


def _has_column(table: str, column: str) -> bool:
    bind = op.get_bind()
    insp = inspect(bind)
    if table not in insp.get_table_names():
        return False
    return column in [c['name'] for c in insp.get_columns(table)]


def upgrade():
    if not _has_column('projects', 'owner_user_id'):
        op.add_column('projects', sa.Column('owner_user_id', sa.String(length=36), nullable=True))
        op.create_index('ix_projects_owner_user_id', 'projects', ['owner_user_id'])

    if not _has_table('style_shell_sets'):
        op.create_table(
            'style_shell_sets',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('owner_user_id', sa.String(36), nullable=True),
            sa.Column('workspace_project_id', sa.String(36), sa.ForeignKey('projects.id', ondelete='SET NULL'), nullable=True),
            sa.Column('name', sa.String(200), nullable=False),
            sa.Column('source_filename', sa.String(500), nullable=True),
            sa.Column('source_relpath', sa.String(500), nullable=True),
            sa.Column('page_count', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('status', sa.String(20), nullable=False, server_default='pending'),
            sa.Column('error_message', sa.Text(), nullable=True),
            sa.Column('aspect_ratio', sa.String(10), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_style_shell_sets_owner_user_id', 'style_shell_sets', ['owner_user_id'])
        op.create_index('ix_style_shell_sets_workspace_project_id', 'style_shell_sets', ['workspace_project_id'])

    if not _has_table('style_shell_pages'):
        op.create_table(
            'style_shell_pages',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('set_id', sa.String(36), sa.ForeignKey('style_shell_sets.id', ondelete='CASCADE'), nullable=False),
            sa.Column('page_index', sa.Integer(), nullable=False),
            sa.Column('original_image_path', sa.String(500), nullable=False),
            sa.Column('cleaned_image_path', sa.String(500), nullable=True),
            sa.Column('thumb_path', sa.String(500), nullable=True),
            sa.Column('detext_status', sa.String(20), nullable=False, server_default='pending'),
            sa.Column('detext_error', sa.Text(), nullable=True),
            sa.Column('detext_attempt', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('user_keep', sa.Boolean(), nullable=False, server_default=sa.text('1')),
            sa.Column('sort_order', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_style_shell_pages_set_id', 'style_shell_pages', ['set_id'])

    if not _has_table('users'):
        op.create_table(
            'users',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('email', sa.String(255), nullable=False),
            sa.Column('password_hash', sa.String(255), nullable=False),
            sa.Column('status', sa.String(20), nullable=False, server_default='active'),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
            sa.UniqueConstraint('email'),
        )
        op.create_index('ix_users_email', 'users', ['email'], unique=True)

    if not _has_table('billing_plans'):
        op.create_table(
            'billing_plans',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('code', sa.String(50), nullable=False),
            sa.Column('name', sa.String(100), nullable=False),
            sa.Column('price_cents', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('currency', sa.String(10), nullable=False, server_default='CNY'),
            sa.Column('quota_images', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('quota_shells', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.text('1')),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.UniqueConstraint('code'),
        )

    if not _has_table('orders'):
        op.create_table(
            'orders',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('user_id', sa.String(36), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('plan_id', sa.String(36), sa.ForeignKey('billing_plans.id', ondelete='SET NULL'), nullable=True),
            sa.Column('amount_cents', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('currency', sa.String(10), nullable=False, server_default='CNY'),
            sa.Column('status', sa.String(20), nullable=False, server_default='created'),
            sa.Column('provider', sa.String(50), nullable=True),
            sa.Column('provider_ref', sa.String(200), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
        )
        op.create_index('ix_orders_user_id', 'orders', ['user_id'])

    if not _has_table('entitlements'):
        op.create_table(
            'entitlements',
            sa.Column('id', sa.String(36), primary_key=True),
            sa.Column('user_id', sa.String(36), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('quota_images_remaining', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('quota_shells_remaining', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
            sa.UniqueConstraint('user_id'),
        )
        op.create_index('ix_entitlements_user_id', 'entitlements', ['user_id'], unique=True)


def downgrade():
    for table in ('entitlements', 'orders', 'billing_plans', 'users', 'style_shell_pages', 'style_shell_sets'):
        if _has_table(table):
            op.drop_table(table)
    if _has_column('projects', 'owner_user_id'):
        op.drop_index('ix_projects_owner_user_id', table_name='projects')
        op.drop_column('projects', 'owner_user_id')
