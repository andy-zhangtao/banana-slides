"""End-user account, plans, orders, and entitlements (AUTH_REQUIRED deployments)."""
import uuid
from datetime import datetime

from werkzeug.security import check_password_hash, generate_password_hash

from . import db


class User(db.Model):
    __tablename__ = 'users'

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = db.Column(db.String(255), nullable=False, unique=True, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    status = db.Column(db.String(20), nullable=False, default='active')
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    entitlement = db.relationship(
        'Entitlement', uselist=False, back_populates='user', cascade='all, delete-orphan'
    )
    orders = db.relationship('Order', back_populates='user', cascade='all, delete-orphan')

    def set_password(self, password: str) -> None:
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    def to_dict(self) -> dict:
        return {
            'id': self.id,
            'email': self.email,
            'status': self.status,
            'created_at': self.created_at.isoformat() + 'Z' if self.created_at else None,
        }


class Plan(db.Model):
    __tablename__ = 'billing_plans'

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    code = db.Column(db.String(50), nullable=False, unique=True)
    name = db.Column(db.String(100), nullable=False)
    price_cents = db.Column(db.Integer, nullable=False, default=0)
    currency = db.Column(db.String(10), nullable=False, default='CNY')
    quota_images = db.Column(db.Integer, nullable=False, default=0)
    quota_shells = db.Column(db.Integer, nullable=False, default=0)
    active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    def to_dict(self) -> dict:
        return {
            'id': self.id,
            'code': self.code,
            'name': self.name,
            'price_cents': self.price_cents,
            'currency': self.currency,
            'quota_images': self.quota_images,
            'quota_shells': self.quota_shells,
            'active': bool(self.active),
        }


class Order(db.Model):
    __tablename__ = 'orders'

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(
        db.String(36), db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False, index=True
    )
    plan_id = db.Column(
        db.String(36), db.ForeignKey('billing_plans.id', ondelete='SET NULL'), nullable=True
    )
    amount_cents = db.Column(db.Integer, nullable=False, default=0)
    currency = db.Column(db.String(10), nullable=False, default='CNY')
    status = db.Column(db.String(20), nullable=False, default='created')
    # created | pending | paid | failed | refunded
    provider = db.Column(db.String(50), nullable=True)
    provider_ref = db.Column(db.String(200), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    user = db.relationship('User', back_populates='orders')
    plan = db.relationship('Plan')

    def to_dict(self) -> dict:
        return {
            'id': self.id,
            'user_id': self.user_id,
            'plan_id': self.plan_id,
            'plan': self.plan.to_dict() if self.plan else None,
            'amount_cents': self.amount_cents,
            'currency': self.currency,
            'status': self.status,
            'provider': self.provider,
            'provider_ref': self.provider_ref,
            'created_at': self.created_at.isoformat() + 'Z' if self.created_at else None,
            'updated_at': self.updated_at.isoformat() + 'Z' if self.updated_at else None,
        }


class Entitlement(db.Model):
    __tablename__ = 'entitlements'

    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = db.Column(
        db.String(36),
        db.ForeignKey('users.id', ondelete='CASCADE'),
        nullable=False,
        unique=True,
        index=True,
    )
    quota_images_remaining = db.Column(db.Integer, nullable=False, default=0)
    quota_shells_remaining = db.Column(db.Integer, nullable=False, default=0)
    updated_at = db.Column(
        db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    user = db.relationship('User', back_populates='entitlement')

    def to_dict(self) -> dict:
        return {
            'user_id': self.user_id,
            'quota_images_remaining': self.quota_images_remaining,
            'quota_shells_remaining': self.quota_shells_remaining,
            'updated_at': self.updated_at.isoformat() + 'Z' if self.updated_at else None,
        }
