"""Add vault columns

Revision ID: 2560ce4b15bd
Revises: 785653f295e0
Create Date: 2026-04-15 15:57:09.432977

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '2560ce4b15bd'
down_revision: Union[str, None] = '785653f295e0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('documents', sa.Column('is_vaulted', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('users', sa.Column('vault_password_hash', sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'vault_password_hash')
    op.drop_column('documents', 'is_vaulted')
