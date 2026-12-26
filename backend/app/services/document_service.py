"""Document ingest and processing logic will live here."""

from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Document, DocumentType
from app.models.extracted_item import ExtractedItem, ItemType
from app.models.utility_account import UtilityAccount
from app.models.utility_bill import UtilityBill
from app.services.utility_service import _generate_bill_anomaly_explanation


class DocumentService:
    @staticmethod
    async def attempt_utility_auto_link(
        db: AsyncSession,
        document: Document,
        extracted_items: list[ExtractedItem],
        user_id: UUID
    ) -> None:
        if document.document_type != DocumentType.utility_bill.value:
            return

        bill_items = [i for i in extracted_items if i.item_type in (ItemType.bill, ItemType.utility_bill)]
        
        account_found = False
        matched_account = None
        matched_item = None

        for item in bill_items:
            entity_name = item.entity_name
            if not entity_name:
                continue

            stmt = select(UtilityAccount).where(
                UtilityAccount.user_id == user_id,
                UtilityAccount.deleted_at.is_(None),
                or_(
                    UtilityAccount.provider_id.ilike(f"%{entity_name}%"),
                    UtilityAccount.provider_name.ilike(f"%{entity_name}%") if hasattr(UtilityAccount, 'provider_name') else UtilityAccount.provider_id.ilike(""),
                    UtilityAccount.nickname.ilike(f"%{entity_name}%")
                )
            ).order_by(UtilityAccount.created_at.desc())

            result = await db.execute(stmt)
            account = result.scalars().first()

            if account:
                matched_account = account
                matched_item = item
                account_found = True
                break

        document.auto_link_attempted = True

        if account_found and matched_account:
            # One bill per account per month: a second upload must not fail on the unique key.
            existing = await db.execute(
                select(UtilityBill.id).where(
                    UtilityBill.utility_account_id == matched_account.id,
                    UtilityBill.billing_month_key == doc_to_billing_month(document.created_at).strftime("%Y-%m"),
                )
            )
            if existing.first() is not None:
                document.auto_link_result = "bill_already_recorded"
                document.auto_link_account_id = matched_account.id
                await db.commit()
                return

        if account_found and matched_account and matched_item:
            # Create a UtilityBill linked to the account
            now = datetime.now(timezone.utc)
            billing_month = doc_to_billing_month(document.created_at)

            # Determine billing month based on extraction or document date
            new_bill = UtilityBill(
                utility_account_id=matched_account.id,
                user_id=user_id,
                document_id=document.id,
                extracted_item_id=matched_item.id,
                billing_month=billing_month.strftime("%B %Y"),
                billing_month_key=billing_month.strftime("%Y-%m"),
                due_date=matched_item.due_date,
                issue_date=None,
                payable_amount=matched_item.amount,
                after_due_amount=None,
                units_consumed=None,
                bill_status="new",
                fetched_at=now,
                raw_data=None,
                source="document_extraction"
            )

            # Assign utility_account_id to ExtractedItem as well
            matched_item.utility_account_id = matched_account.id

            db.add(new_bill)

            # Anomaly Detection
            await db.flush()
            await _generate_bill_anomaly_explanation(
                db,
                matched_account,
                new_bill,
                current_amount=new_bill.payable_amount,
                current_units=new_bill.units_consumed,
            )

            document.auto_link_result = "success"
            document.auto_link_account_id = matched_account.id
        else:
            document.auto_link_result = "no_matching_account"

        await db.commit()

def doc_to_billing_month(dt: datetime) -> datetime:
    return dt.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
