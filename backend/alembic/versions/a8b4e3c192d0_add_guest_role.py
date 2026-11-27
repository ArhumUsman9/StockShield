"""add_guest_role

Revision ID: a8b4e3c192d0
Revises: f702b751633d
Create Date: 2026-11-27 16:52:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a8b4e3c192d0'
down_revision: Union[str, None] = 'f702b751633d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == 'postgresql':
        op.execute("ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'guest'")
    else:
        with op.batch_alter_table('users', schema=None) as batch_op:
            batch_op.alter_column(
                'role',
                existing_type=sa.Enum('super_admin', 'manager', 'inventory_staff', 'auditor', name='user_role'),
                type_=sa.Enum('super_admin', 'manager', 'inventory_staff', 'auditor', 'guest', name='user_role'),
                existing_nullable=False,
            )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != 'postgresql':
        op.execute("UPDATE users SET role = 'auditor' WHERE role = 'guest'")
        with op.batch_alter_table('users', schema=None) as batch_op:
            batch_op.alter_column(
                'role',
                existing_type=sa.Enum('super_admin', 'manager', 'inventory_staff', 'auditor', 'guest', name='user_role'),
                type_=sa.Enum('super_admin', 'manager', 'inventory_staff', 'auditor', name='user_role'),
                existing_nullable=False,
            )
