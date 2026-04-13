"""repair missing soft-delete columns on upgraded databases

Revision ID: 20260413_0019
Revises: 20260413_0018
Create Date: 2026-04-13 23:05:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = "20260413_0019"
down_revision: Union[str, None] = "20260413_0018"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table_name: str, column_name: str) -> bool:
    inspector = sa.inspect(op.get_bind())
    return any(column["name"] == column_name for column in inspector.get_columns(table_name))


def _index_exists(table_name: str, index_name: str) -> bool:
    inspector = sa.inspect(op.get_bind())
    return any(index["name"] == index_name for index in inspector.get_indexes(table_name))


def upgrade() -> None:
    if not _column_exists("documents", "deleted_at"):
        op.add_column("documents", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))

    if not _column_exists("extracted_items", "deleted_at"):
        op.add_column("extracted_items", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))

    if not _column_exists("utility_accounts", "deleted_at"):
        op.add_column("utility_accounts", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))

    if not _column_exists("utility_accounts", "billing_cycle"):
        op.add_column(
            "utility_accounts",
            sa.Column("billing_cycle", sa.String(length=20), nullable=True, server_default="monthly"),
        )
        op.execute("UPDATE utility_accounts SET billing_cycle = 'monthly' WHERE billing_cycle IS NULL")
        op.alter_column("utility_accounts", "billing_cycle", existing_type=sa.String(length=20), nullable=False)

    if not _index_exists("documents", "ix_documents_deleted_at"):
        op.create_index("ix_documents_deleted_at", "documents", ["deleted_at"], unique=False)

    if not _index_exists("extracted_items", "ix_extracted_items_deleted_at"):
        op.create_index("ix_extracted_items_deleted_at", "extracted_items", ["deleted_at"], unique=False)

    if not _index_exists("utility_accounts", "ix_utility_accounts_deleted_at"):
        op.create_index("ix_utility_accounts_deleted_at", "utility_accounts", ["deleted_at"], unique=False)


def downgrade() -> None:
    if _index_exists("utility_accounts", "ix_utility_accounts_deleted_at"):
        op.drop_index("ix_utility_accounts_deleted_at", table_name="utility_accounts")

    if _index_exists("extracted_items", "ix_extracted_items_deleted_at"):
        op.drop_index("ix_extracted_items_deleted_at", table_name="extracted_items")

    if _index_exists("documents", "ix_documents_deleted_at"):
        op.drop_index("ix_documents_deleted_at", table_name="documents")

    if _column_exists("utility_accounts", "billing_cycle"):
        op.drop_column("utility_accounts", "billing_cycle")

    if _column_exists("utility_accounts", "deleted_at"):
        op.drop_column("utility_accounts", "deleted_at")

    if _column_exists("extracted_items", "deleted_at"):
        op.drop_column("extracted_items", "deleted_at")

    if _column_exists("documents", "deleted_at"):
        op.drop_column("documents", "deleted_at")
