from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.document import Document, DocumentSource
from app.models.extracted_item import ExtractedItem, ItemType, UrgencyLevel
from app.models.fuel_log import FuelLog
from app.models.medication import Medication
from app.models.medication_fill import MedicationFill
from app.models.monthly_report import MonthlyReport
from app.models.reminder import Reminder, ReminderChannel
from app.models.user import User
from app.models.utility_account import UtilityAccount
from app.models.utility_bill import UtilityBill
from app.models.vehicle import Vehicle

DEMO_PREFIX = "[DEMO]"
DEMO_MARKER = "lifsync_demo"


def _demo_prefix_like() -> str:
    return f"{DEMO_PREFIX}%"


def _shift_month(base: date, months_back: int) -> date:
    year = base.year
    month = base.month - months_back
    while month <= 0:
        month += 12
        year -= 1
    return date(year, month, 1)


def _month_key(value: date) -> str:
    return value.strftime("%Y-%m")


def _month_label(value: date) -> str:
    return value.strftime("%b %Y")


async def _count_rows(db: AsyncSession, statement) -> int:
    result = await db.execute(statement)
    return int(result.scalar() or 0)


async def get_demo_status(db: AsyncSession, user_id: UUID) -> dict[str, object]:
    prefix = _demo_prefix_like()

    counts = {
        "documents": await _count_rows(
            db,
            select(func.count()).select_from(Document).where(Document.user_id == user_id, Document.title.like(prefix)),
        ),
        "utility_accounts": await _count_rows(
            db,
            select(func.count())
            .select_from(UtilityAccount)
            .where(UtilityAccount.user_id == user_id, or_(UtilityAccount.nickname.like(prefix), UtilityAccount.property_label == DEMO_MARKER)),
        ),
        "vehicles": await _count_rows(
            db,
            select(func.count()).select_from(Vehicle).where(Vehicle.user_id == user_id, Vehicle.name.like(prefix)),
        ),
        "medications": await _count_rows(
            db,
            select(func.count())
            .select_from(Medication)
            .where(Medication.user_id == user_id, or_(Medication.name.like(prefix), Medication.notes.like(f"%{DEMO_MARKER}%"))),
        ),
        "reports": await _count_rows(
            db,
            select(func.count())
            .select_from(MonthlyReport)
            .where(MonthlyReport.user_id == user_id, MonthlyReport.ai_summary.like(prefix)),
        ),
    }

    return {
        "active": any(value > 0 for value in counts.values()),
        "counts": counts,
    }


async def clear_demo_data(db: AsyncSession, user_id: UUID) -> dict[str, int]:
    prefix = _demo_prefix_like()

    deleted_documents = await db.execute(
        delete(Document).where(Document.user_id == user_id, Document.title.like(prefix))
    )
    deleted_accounts = await db.execute(
        delete(UtilityAccount).where(
            UtilityAccount.user_id == user_id,
            or_(UtilityAccount.nickname.like(prefix), UtilityAccount.property_label == DEMO_MARKER),
        )
    )
    deleted_vehicles = await db.execute(
        delete(Vehicle).where(Vehicle.user_id == user_id, Vehicle.name.like(prefix))
    )
    deleted_medications = await db.execute(
        delete(Medication).where(
            Medication.user_id == user_id,
            or_(Medication.name.like(prefix), Medication.notes.like(f"%{DEMO_MARKER}%")),
        )
    )
    deleted_reports = await db.execute(
        delete(MonthlyReport).where(MonthlyReport.user_id == user_id, MonthlyReport.ai_summary.like(prefix))
    )

    user = await db.get(User, user_id)
    if user is not None and user.anomaly_explanation and user.anomaly_explanation.startswith(DEMO_PREFIX):
        user.anomaly_explanation = None

    await db.commit()

    return {
        "documents": int(deleted_documents.rowcount or 0),
        "utility_accounts": int(deleted_accounts.rowcount or 0),
        "vehicles": int(deleted_vehicles.rowcount or 0),
        "medications": int(deleted_medications.rowcount or 0),
        "reports": int(deleted_reports.rowcount or 0),
    }


async def seed_demo_data(db: AsyncSession, user_id: UUID) -> dict[str, object]:
    # Keep seed idempotent: each seed call recreates the same demo snapshot.
    await clear_demo_data(db, user_id)

    user = await db.get(User, user_id)
    if user is None:
        return {"active": False, "seeded": False, "counts": {}}

    now = datetime.now(timezone.utc)
    today = now.date()

    utility_due_date = today + timedelta(days=3)
    appointment_due_date = today + timedelta(days=2)
    renewal_due_date = today + timedelta(days=10)

    utility_doc = Document(
        user_id=user_id,
        title=f"{DEMO_PREFIX} IESCO Electricity Bill",
        raw_text=(
            "IESCO Electricity Bill\n"
            "Amount Due: PKR 12,450\n"
            f"Due Date: {utility_due_date.isoformat()}\n"
            "Reference: 01111222333444"
        ),
        source=DocumentSource.manual,
        document_type="utility_bill",
        original_filename="demo_iesco_bill.pdf",
        file_hash=f"demo-{user_id}-iesco-bill",
        ai_processed=True,
        extraction_status="success",
        page_count=1,
        token_estimate=420,
        chunk_count=1,
        ocr_confidence=97.0,
        ocr_quality="high",
    )
    db.add(utility_doc)
    await db.flush()

    utility_item = ExtractedItem(
        document_id=utility_doc.id,
        user_id=user_id,
        item_type=ItemType.bill,
        title="Pay IESCO electricity bill",
        description="Monthly home electricity bill payment.",
        due_date=utility_due_date,
        amount=Decimal("12450.00"),
        currency="PKR",
        entity_name="IESCO",
        urgency=UrgencyLevel.high,
        context_priority="high",
        priority_reason="Bill is due within a few days.",
        final_urgency=ExtractedItem.compute_final_urgency("high", utility_due_date),
        confidence=0.95,
        source_text="Amount Due: PKR 12,450 | Due Date shown on bill",
        is_grounded=True,
        grounding_reason="source_text_match; amount_match",
        requires_confirmation=False,
        confirmed_at=now,
        is_resolved=False,
    )
    db.add(utility_item)
    await db.flush()

    reminder_date = datetime.combine(utility_due_date - timedelta(days=2), time(9, 0), tzinfo=timezone.utc)
    if reminder_date < now:
        reminder_date = now + timedelta(minutes=10)
    db.add(
        Reminder(
            extracted_item_id=utility_item.id,
            user_id=user_id,
            remind_at=reminder_date,
            channel=ReminderChannel.in_app,
        )
    )

    medical_doc = Document(
        user_id=user_id,
        title=f"{DEMO_PREFIX} Chughtai Lab Follow-up",
        raw_text=(
            "Lab Follow-up Note\n"
            "Book physician review in 2 days\n"
            f"Suggested date: {appointment_due_date.isoformat()}"
        ),
        source=DocumentSource.manual,
        document_type="medical_report",
        original_filename="demo_lab_follow_up.pdf",
        file_hash=f"demo-{user_id}-lab-followup",
        ai_processed=True,
        extraction_status="success",
        page_count=1,
        token_estimate=250,
        chunk_count=1,
        ocr_confidence=95.0,
        ocr_quality="high",
    )
    db.add(medical_doc)
    await db.flush()

    db.add(
        ExtractedItem(
            document_id=medical_doc.id,
            user_id=user_id,
            item_type=ItemType.appointment,
            title="Book follow-up with physician",
            description="Discuss CBC and medication adjustments.",
            due_date=appointment_due_date,
            amount=None,
            currency="PKR",
            entity_name="Chughtai Lab",
            urgency=UrgencyLevel.medium,
            context_priority="medium",
            priority_reason="Timely follow-up is recommended.",
            final_urgency=ExtractedItem.compute_final_urgency("medium", appointment_due_date),
            confidence=0.89,
            source_text="Book physician review in 2 days",
            is_grounded=True,
            grounding_reason="source_text_match",
            requires_confirmation=False,
            confirmed_at=now,
            is_resolved=False,
        )
    )

    renewal_doc = Document(
        user_id=user_id,
        title=f"{DEMO_PREFIX} Netflix Renewal Notice",
        raw_text=(
            "Your monthly subscription renews soon.\n"
            f"Renewal date: {renewal_due_date.isoformat()}\n"
            "Amount: PKR 2,500"
        ),
        source=DocumentSource.manual,
        document_type="general",
        original_filename="demo_subscription_notice.txt",
        file_hash=f"demo-{user_id}-subscription-renewal",
        ai_processed=True,
        extraction_status="success",
        page_count=1,
        token_estimate=180,
        chunk_count=1,
        ocr_confidence=96.0,
        ocr_quality="high",
    )
    db.add(renewal_doc)
    await db.flush()

    db.add(
        ExtractedItem(
            document_id=renewal_doc.id,
            user_id=user_id,
            item_type=ItemType.subscription,
            title="Review Netflix plan and renew",
            description="Decide whether to continue current plan.",
            due_date=renewal_due_date,
            amount=Decimal("2500.00"),
            currency="PKR",
            entity_name="Netflix",
            urgency=UrgencyLevel.low,
            context_priority="low",
            priority_reason="No immediate action required today.",
            final_urgency=ExtractedItem.compute_final_urgency("low", renewal_due_date),
            confidence=0.84,
            source_text="Your monthly subscription renews soon",
            is_grounded=True,
            grounding_reason="source_text_match; amount_match",
            requires_confirmation=False,
            confirmed_at=now,
            is_resolved=True,
            resolved_at=now - timedelta(days=1),
            completed_at=now - timedelta(days=1),
        )
    )

    electricity_account = UtilityAccount(
        user_id=user_id,
        category="Electricity",
        provider_id="IESCO",
        reference_number="01111222333444",
        nickname=f"{DEMO_PREFIX} Home Electricity",
        property_label=DEMO_MARKER,
        is_active=True,
        budget_limit=Decimal("15000.00"),
        split_count=1,
        last_checked_at=now,
    )
    gas_account = UtilityAccount(
        user_id=user_id,
        category="Gas",
        provider_id="SNGPL",
        reference_number="998877665544",
        nickname=f"{DEMO_PREFIX} Home Gas",
        property_label=DEMO_MARKER,
        is_active=True,
        budget_limit=Decimal("7000.00"),
        split_count=1,
        last_checked_at=now,
    )
    internet_account = UtilityAccount(
        user_id=user_id,
        category="Internet",
        provider_id="PTCL",
        reference_number="4433221100",
        nickname=f"{DEMO_PREFIX} Internet",
        property_label=DEMO_MARKER,
        is_active=True,
        budget_limit=Decimal("5000.00"),
        split_count=1,
        last_checked_at=now,
    )
    db.add_all([electricity_account, gas_account, internet_account])
    await db.flush()

    current_month = _shift_month(today, 0)
    previous_month = _shift_month(today, 1)

    db.add_all(
        [
            UtilityBill(
                utility_account_id=electricity_account.id,
                user_id=user_id,
                billing_month=_month_label(current_month),
                billing_month_key=_month_key(current_month),
                due_date=utility_due_date,
                issue_date=today - timedelta(days=5),
                payable_amount=Decimal("12450.00"),
                after_due_amount=Decimal("12800.00"),
                units_consumed=412,
                bill_status="new",
                paid_at=None,
                paid_amount_pkr=None,
                raw_data={"source": DEMO_MARKER, "mode": "demo"},
                extracted_item_id=utility_item.id,
                fetched_at=now,
                created_at=now,
            ),
            UtilityBill(
                utility_account_id=gas_account.id,
                user_id=user_id,
                billing_month=_month_label(current_month),
                billing_month_key=_month_key(current_month),
                due_date=today - timedelta(days=1),
                issue_date=today - timedelta(days=18),
                payable_amount=Decimal("4200.00"),
                after_due_amount=Decimal("4490.00"),
                units_consumed=87,
                bill_status="new",
                paid_at=None,
                paid_amount_pkr=None,
                raw_data={"source": DEMO_MARKER, "mode": "demo"},
                extracted_item_id=None,
                fetched_at=now,
                created_at=now,
            ),
            UtilityBill(
                utility_account_id=internet_account.id,
                user_id=user_id,
                billing_month=_month_label(previous_month),
                billing_month_key=_month_key(previous_month),
                due_date=today - timedelta(days=10),
                issue_date=today - timedelta(days=20),
                payable_amount=Decimal("2999.00"),
                after_due_amount=Decimal("3299.00"),
                units_consumed=None,
                bill_status="paid",
                paid_at=now - timedelta(days=8),
                paid_amount_pkr=Decimal("2999.00"),
                raw_data={"source": DEMO_MARKER, "mode": "demo"},
                extracted_item_id=None,
                fetched_at=now,
                created_at=now,
            ),
        ]
    )

    vehicle = Vehicle(
        user_id=user_id,
        name=f"{DEMO_PREFIX} Honda City",
        fuel_type="petrol",
        license_plate="DEMO-123",
        is_active=True,
        created_at=now,
        updated_at=now,
    )
    db.add(vehicle)
    await db.flush()

    fuel_month_0 = _shift_month(today, 0)
    fuel_month_1 = _shift_month(today, 1)
    fuel_month_2 = _shift_month(today, 2)
    fuel_month_3 = _shift_month(today, 3)

    db.add_all(
        [
            FuelLog(
                vehicle_id=vehicle.id,
                user_id=user_id,
                log_date=fuel_month_0.replace(day=3),
                litres=Decimal("58.82"),
                amount_pkr=Decimal("16000.00"),
                odometer_km=Decimal("45120.0"),
                price_per_litre=Decimal("272.00"),
                notes=f"{DEMO_MARKER}: monthly refuel",
                created_at=now,
            ),
            FuelLog(
                vehicle_id=vehicle.id,
                user_id=user_id,
                log_date=fuel_month_0.replace(day=16),
                litres=Decimal("29.41"),
                amount_pkr=Decimal("8000.00"),
                odometer_km=Decimal("45660.0"),
                price_per_litre=Decimal("272.00"),
                notes=f"{DEMO_MARKER}: top-up",
                created_at=now,
            ),
            FuelLog(
                vehicle_id=vehicle.id,
                user_id=user_id,
                log_date=fuel_month_1.replace(day=10),
                litres=Decimal("43.02"),
                amount_pkr=Decimal("11700.00"),
                odometer_km=Decimal("44510.0"),
                price_per_litre=Decimal("272.00"),
                notes=f"{DEMO_MARKER}: last month",
                created_at=now - timedelta(days=25),
            ),
            FuelLog(
                vehicle_id=vehicle.id,
                user_id=user_id,
                log_date=fuel_month_2.replace(day=8),
                litres=Decimal("39.71"),
                amount_pkr=Decimal("10800.00"),
                odometer_km=Decimal("43880.0"),
                price_per_litre=Decimal("272.00"),
                notes=f"{DEMO_MARKER}: two months ago",
                created_at=now - timedelta(days=55),
            ),
            FuelLog(
                vehicle_id=vehicle.id,
                user_id=user_id,
                log_date=fuel_month_3.replace(day=6),
                litres=Decimal("35.66"),
                amount_pkr=Decimal("9700.00"),
                odometer_km=Decimal("43210.0"),
                price_per_litre=Decimal("272.00"),
                notes=f"{DEMO_MARKER}: three months ago",
                created_at=now - timedelta(days=85),
            ),
        ]
    )

    medication = Medication(
        user_id=user_id,
        name=f"{DEMO_PREFIX} Rosuvastatin",
        dosage="10mg",
        frequency="once_daily",
        quantity_per_fill=30,
        days_supply=30,
        cost_per_fill_pkr=Decimal("2850.00"),
        pharmacy_name="D-Watson",
        notes=f"{DEMO_MARKER}: sample medication record",
        is_active=True,
        created_at=now,
        updated_at=now,
    )
    db.add(medication)
    await db.flush()

    db.add(
        MedicationFill(
            medication_id=medication.id,
            user_id=user_id,
            fill_date=today - timedelta(days=5),
            cost_pkr=Decimal("2850.00"),
            quantity=30,
            days_supply=30,
            next_refill_date=today + timedelta(days=2),
            pharmacy_name="D-Watson",
            notes=f"{DEMO_MARKER}: recent fill",
            reminder_sent=False,
            created_at=now,
        )
    )

    report_month_date = _shift_month(today, 1)
    report_result = await db.execute(
        select(MonthlyReport).where(
            MonthlyReport.user_id == user_id,
            MonthlyReport.month == report_month_date.month,
            MonthlyReport.year == report_month_date.year,
        )
    )
    existing_report = report_result.scalar_one_or_none()
    if existing_report is None:
        db.add(
            MonthlyReport(
                user_id=user_id,
                month=report_month_date.month,
                year=report_month_date.year,
                total_amount=Decimal("29649.00"),
                report_data={
                    "count_by_type": {"bill": 2, "appointment": 1, "subscription": 1},
                    "spending_by_type": {"bill": 16650.0, "subscription": 2500.0},
                    "top_entities": [
                        {"entity_name": "IESCO", "total_amount": 12450.0, "count": 1},
                        {"entity_name": "SNGPL", "total_amount": 4200.0, "count": 1},
                    ],
                    "overdue_count": 1,
                    "resolved_count": 1,
                    "unresolved_count": 2,
                },
                ai_summary=(
                    f"{DEMO_PREFIX} Utilities and transport costs increased this cycle due to one high electricity invoice "
                    "and two larger fuel refuels. You still have one overdue gas bill and one due-soon medical follow-up. "
                    "Clearing these this week should stabilize your upcoming reminders."
                ),
                generated_at=now,
                created_at=now,
            )
        )

    user.anomaly_explanation = (
        f"{DEMO_PREFIX} Spending is elevated this month because two fuel refuels happened closer together than usual."
    )

    await db.commit()

    status = await get_demo_status(db, user_id)
    status["seeded"] = True
    return status
