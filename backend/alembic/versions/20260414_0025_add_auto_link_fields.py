"""Add B4 auto_link fields to Documents and UtilityBills

Revision ID: 20260414_0025
Revises: 20260414_0024
Create Date: 2026-04-14 12:10:00.000000

"""
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "20260414_0025"
down_revision = "20260414_0024"
branch_labels = None
depends_on = None

def upgrade() -> None:
    # Documents
    op.add_column("documents", sa.Column("auto_link_attempted", sa.Boolean(), server_default="false", nullable=False))
    op.add_column("documents", sa.Column("auto_link_result", sa.String(length=50), nullable=True))
    op.add_column("documents", sa.Column("auto_link_account_id", sa.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        "fk_documents_auto_link_account_id",
        "documents",
        "utility_accounts",
        ["auto_link_account_id"],
        ["id"],
        ondelete="SET NULL"
    )

    # Utility bills
    op.add_column("utility_bills", sa.Column("source", sa.String(length=50), server_default="scraper", nullable=False))
    op.add_column("utility_bills", sa.Column("document_id", sa.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        "fk_utility_bills_document_id",
        "utility_bills",
        "documents",
        ["document_id"],
        ["id"],
        ondelete="SET NULL"
    )


def downgrade() -> None:
    # Utility bills
    op.drop_constraint("fk_utility_bills_document_id", "utility_bills", type_="foreignkey")
    op.drop_column("utility_bills", "document_id")
    op.drop_column("utility_bills", "source")

    # Documents
    op.drop_constraint("fk_documents_auto_link_account_id", "documents", type_="foreignkey")
    op.drop_column("documents", "auto_link_account_id")
    op.drop_column("documents", "auto_link_result")
    op.drop_column("documents", "auto_link_attempted")
