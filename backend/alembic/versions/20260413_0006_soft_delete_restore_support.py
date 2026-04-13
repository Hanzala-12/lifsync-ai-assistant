"""add soft delete columns for documents items and utility accounts

Revision ID: 20260413_0006
Revises: 20260412_0005
Create Date: 2026-04-13 14:30:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "20260413_0006"
down_revision: Union[str, None] = "20260412_0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("documents", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("extracted_items", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("utility_accounts", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "utility_accounts",
        sa.Column("billing_cycle", sa.String(length=20), nullable=False, server_default="monthly"),
    )

    op.create_index("ix_documents_deleted_at", "documents", ["deleted_at"], unique=False)
    op.create_index("ix_extracted_items_deleted_at", "extracted_items", ["deleted_at"], unique=False)
    op.create_index("ix_utility_accounts_deleted_at", "utility_accounts", ["deleted_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_utility_accounts_deleted_at", table_name="utility_accounts")
    op.drop_index("ix_extracted_items_deleted_at", table_name="extracted_items")
    op.drop_index("ix_documents_deleted_at", table_name="documents")

    op.drop_column("utility_accounts", "deleted_at")
    op.drop_column("utility_accounts", "billing_cycle")
    op.drop_column("extracted_items", "deleted_at")
    op.drop_column("documents", "deleted_at")
