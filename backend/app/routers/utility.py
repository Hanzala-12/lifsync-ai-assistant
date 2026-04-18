from __future__ import annotations

import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from urllib.parse import urlparse
import uuid
import uuid
from uuid import UUID
import builtins
builtins.UUID = UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import limiter
from app.database import get_db
from app.models.extracted_item import ExtractedItem
from app.models.reminder import Reminder
from app.models.user import User
from app.models.utility_account import UtilityAccount
from app.models.utility_bill import UtilityBill
from app.schemas.utility import (
    BillComparisonItem,
    ManualFetchResponse,
    UtilityAccountCreate,
    UtilityAccountResponse,
    UtilityAccountUpdate,
    UtilityBillMarkPaidRequest,
)
from app.services.audit_service import enqueue_audit_event
from app.services.auth_service import AuthService
from app.services.scrapers.base import DEFAULT_HEADERS, BeautifulSoup
from app.services.scrapers.taxonomy import ALL_PROVIDER_IDS, UTILITY_TAXONOMY
from app.services.utility_service import (
    add_utility_account,
    export_bill_history,
    fetch_and_save_bill,
    get_analytics_for_user,
    get_comparison_for_account,
    render_single_bill_pdf,
    resolve_bill_source_url,
    serialize_account,
    serialize_bill,
)

router = APIRouter()

_manual_fetch_counts: dict[str, int] = defaultdict(int)

_PITC_PROVIDER_IDS = {
    "LESCO",
    "IESCO",
    "FESCO",
    "GEPCO",
    "MEPCO",
    "HESCO",
    "PESCO",
    "QESCO",
    "SEPCO",
    "TESCO",
}

_PITC_NO_BILL_TOKENS = (
    "no bill found",
    "incorrect reference",
    "record not found",
    "reference number not found",
    "reference no not found",
    "consumer not found",
    "no record found",
    "u r given ref/app no is invalid",
    "the given input does not belongs",
    "does not belongs to",
)

_PITC_PROVIDER_BASE_URLS = {
    provider_id: f"https://bill.pitc.com.pk/{provider_id.lower()}bill" for provider_id in _PITC_PROVIDER_IDS
}


def _inject_base_href(html: str, source_url: str) -> str:
    parsed = urlparse(source_url)
    base_href = f"{parsed.scheme}://{parsed.netloc}/"

    if re.search(r"(?i)<base\s+href=", html):
        return html

    head_match = re.search(r"(?i)<head[^>]*>", html)
    if not head_match:
        return f'<head><base href="{base_href}"></head>{html}'

    insert_at = head_match.end()
    return html[:insert_at] + f'\n<base href="{base_href}">\n' + html[insert_at:]


async def _render_provider_html_to_pdf(html: str, source_url: str) -> bytes:
    try:
        from playwright.async_api import async_playwright
    except Exception as exc:  # pragma: no cover - runtime dependency check
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=(
                "Original PDF conversion is not available on this server right now. "
                "Please open the original bill page and print to PDF."
            ),
        ) from exc

    html_with_base = _inject_base_href(html, source_url)

    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"],
        )
        page = await browser.new_page(viewport={"width": 1400, "height": 2200})
        await page.set_content(html_with_base, wait_until="load")
        await page.wait_for_timeout(4500)

        await page.evaluate(
            """
            () => {
              const loader = document.getElementById('loader-container');
              if (loader) {
                loader.style.display = 'none';
              }

              const tabs = document.querySelectorAll('.tab');
              const contents = document.querySelectorAll('.tab-content');
              tabs.forEach((tab, idx) => tab.classList.toggle('active', idx === 0));
              contents.forEach((content, idx) => content.classList.toggle('active', idx === 0));
            }
            """
        )

        pdf_bytes = await page.pdf(
            format="A4",
            print_background=True,
            prefer_css_page_size=True,
            margin={"top": "6mm", "right": "6mm", "bottom": "6mm", "left": "6mm"},
        )
        await browser.close()

    return pdf_bytes


async def _fetch_provider_content(source_url: str) -> httpx.Response:
    try:
        async with httpx.AsyncClient(timeout=30, headers=DEFAULT_HEADERS, follow_redirects=True) as client:
            provider_response = await client.get(source_url)
    except (httpx.TimeoutException, httpx.RequestError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Provider website is unavailable right now. Please try again later.",
        )

    if provider_response.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Provider returned HTTP {provider_response.status_code}. Please try again later.",
        )

    return provider_response


def _extract_pitc_hidden_fields(html: str) -> dict[str, str]:
    if BeautifulSoup is None:
        return {}

    soup = BeautifulSoup(html, "lxml")
    hidden: dict[str, str] = {}
    for name in (
        "__VIEWSTATE",
        "__VIEWSTATEGENERATOR",
        "__EVENTVALIDATION",
        "__RequestVerificationToken",
    ):
        node = soup.find("input", attrs={"name": name})
        if node and node.get("value"):
            hidden[name] = str(node.get("value"))
    return hidden


def _normalize_provider_text(html: str) -> str:
    if BeautifulSoup is None:
        plain = re.sub(r"<[^>]+>", " ", html)
    else:
        plain = BeautifulSoup(html, "lxml").get_text(" ")
    return re.sub(r"\s+", " ", plain).strip().lower()


async def _fetch_pitc_provider_content(provider_id: str, reference_number: str) -> tuple[httpx.Response, str]:
    provider_key = (provider_id or "").upper().strip()
    base_url = _PITC_PROVIDER_BASE_URLS.get(provider_key)
    if not base_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"PITC provider '{provider_id}' is not supported for original bill retrieval.",
        )

    normalized_ref = re.sub(r"\D", "", reference_number or "") or (reference_number or "").strip()
    if len(normalized_ref) < 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid reference number for PITC provider lookup.",
        )

    try:
        async with httpx.AsyncClient(timeout=30, headers=DEFAULT_HEADERS, follow_redirects=True) as client:
            page = await client.get(base_url)
            if page.status_code >= 400:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail=f"Provider returned HTTP {page.status_code}. Please try again later.",
                )

            payload = {
                "__EVENTTARGET": "",
                "__EVENTARGUMENT": "",
                "__LASTFOCUS": "",
                "rbSearchByList": "refno",
                "searchTextBox": normalized_ref,
                "btnSearch": "Search",
            }
            payload.update(_extract_pitc_hidden_fields(page.text))

            response = await client.post(base_url, data=payload)
    except (httpx.TimeoutException, httpx.RequestError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Provider website is unavailable right now. Please try again later.",
        )

    if response.status_code >= 500:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Provider returned HTTP {response.status_code}. Please try again later.",
        )

    if response.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Provider returned HTTP {response.status_code}. Please try again later.",
        )

    normalized_text = _normalize_provider_text(response.text)
    if any(token in normalized_text for token in _PITC_NO_BILL_TOKENS):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No bill found for this reference number on provider website.",
        )

    return response, str(response.url)


def _original_download_headers(filename: str) -> dict[str, str]:
    return {"Content-Disposition": f"attachment; filename=\"{filename}\""}


def _original_provider_html_response(
    account: UtilityAccount,
    bill: UtilityBill,
    provider_response: httpx.Response,
) -> Response:
    content_type = provider_response.headers.get("content-type", "text/html").split(";")[0].strip() or "text/html"
    ext = "html" if "html" in content_type.lower() else "txt"
    filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_original.{ext}"
    return Response(
        content=provider_response.content,
        media_type=content_type,
        headers=_original_download_headers(filename),
    )


def _rate_limit_key(user_id: UUID, account_id: UUID) -> str:
    return f"{user_id}:{account_id}:{datetime.now(timezone.utc).strftime('%Y-%m-%d')}"


def _is_recent_new_bill(bill: UtilityBill | None) -> bool:
    if not bill or bill.bill_status == "paid":
        return False

    fetched_at = bill.fetched_at
    if fetched_at.tzinfo is None:
        fetched_at = fetched_at.replace(tzinfo=timezone.utc)

    return (datetime.now(timezone.utc) - fetched_at) <= timedelta(days=3)


async def _get_latest_bill_for_account(account_id: UUID, db: AsyncSession) -> UtilityBill | None:
    stmt = (
        select(UtilityBill)
        .where(UtilityBill.utility_account_id == account_id)
        .order_by(UtilityBill.billing_month_key.desc(), UtilityBill.fetched_at.desc())
        .limit(24)
    )
    result = await db.execute(stmt)
    bills = result.scalars().all()
    if not bills:
        return None

    for bill in bills:
        raw = bill.raw_data if isinstance(bill.raw_data, dict) else {}
        if str(raw.get("mode", "")).strip().lower() != "mock":
            return bill

    return bills[0]


@router.get("/taxonomy")
async def get_taxonomy():
    return {
        "taxonomy": UTILITY_TAXONOMY,
        "provider_ids": ALL_PROVIDER_IDS,
    }


@router.get("/accounts", response_model=dict[str, object])
async def list_accounts(
    category: str | None = Query(None),
    property: str | None = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    filters = [UtilityAccount.user_id == user.id, UtilityAccount.deleted_at.is_(None)]

    if category:
        filters.append(UtilityAccount.category == category)
    if property:
        filters.append(UtilityAccount.property_label == property)

    offset = (page - 1) * limit
    count_stmt = select(func.count()).select_from(UtilityAccount).where(*filters)
    stmt = (
        select(UtilityAccount)
        .where(*filters)
        .order_by(UtilityAccount.category.asc(), UtilityAccount.created_at.desc())
        .offset(offset)
        .limit(limit)
    )

    result = await db.execute(stmt)
    count_result = await db.execute(count_stmt)
    total = int(count_result.scalar_one() or 0)
    accounts = result.scalars().all()

    payload: list[dict] = []
    for account in accounts:
        latest_bill = await _get_latest_bill_for_account(account.id, db)
        payload.append(
            serialize_account(
                account,
                latest_bill=latest_bill,
                latest_new_bill=_is_recent_new_bill(latest_bill),
            )
        )
    return {
        "items": payload,
        "page": page,
        "limit": limit,
        "total": total,
        "last_synced_at": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/accounts", response_model=UtilityAccountResponse)
async def create_account(
    body: UtilityAccountCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    try:
        result = await add_utility_account(
            user_id=user.id,
            category=body.category,
            provider_id=body.provider_id,
            reference_number=body.reference_number,
            nickname=body.nickname,
            property_label=body.property_label,
            billing_cycle=body.billing_cycle,
            budget_limit=body.budget_limit,
            split_count=body.split_count,
            db=db,
        )

        if result.get("no_bill_found"):
            provider_id = body.provider_id.upper().strip()
            ptcl_hint = ""
            if provider_id in {"PTCL_BB", "PTCL_LANDLINE"}:
                ptcl_hint = (
                    " If needed, try both identifiers separated by '|': "
                    "MDN|ESN for PTCL Broadband, or PhoneNo|AccountID for PTCL Landline."
                )
            return JSONResponse(
                status_code=status.HTTP_202_ACCEPTED,
                content={
                    "status": "saved",
                    "message": (
                        "Account saved, but no current bill is available yet. "
                        "We will check again during nightly sync."
                        f"{ptcl_hint}"
                    ),
                },
            )

        return serialize_account(result["account"], latest_bill=result.get("bill"), latest_new_bill=result.get("new_bill", False))
    except HTTPException as exc:
        if exc.status_code == status.HTTP_503_SERVICE_UNAVAILABLE:
            return JSONResponse(
                status_code=status.HTTP_202_ACCEPTED,
                content={
                    "status": "saved",
                    "message": "Account saved. Bill will be fetched tonight.",
                },
            )
        raise


@router.patch("/accounts/{account_id}", response_model=UtilityAccountResponse)
async def update_account(
    account_id: UUID,
    body: UtilityAccountUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(UtilityAccount).where(
        UtilityAccount.id == account_id,
        UtilityAccount.user_id == user.id,
        UtilityAccount.deleted_at.is_(None),
    )
    result = await db.execute(stmt)
    account = result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    updates = body.model_dump(exclude_unset=True)
    for key, value in updates.items():
        if key == "budget_limit" and value is not None:
            setattr(account, key, Decimal(str(value)))
        else:
            setattr(account, key, value)

    await db.commit()
    await db.refresh(account)

    latest_bill = await _get_latest_bill_for_account(account.id, db)
    return serialize_account(account, latest_bill=latest_bill)


@router.delete("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    account_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(UtilityAccount).where(
        UtilityAccount.id == account_id,
        UtilityAccount.user_id == user.id,
        UtilityAccount.deleted_at.is_(None),
    )
    result = await db.execute(stmt)
    account = result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    account.deleted_at = datetime.now(timezone.utc)
    account.is_active = False
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/accounts/{account_id}/restore", response_model=UtilityAccountResponse)
async def restore_account(
    account_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(UtilityAccount).where(
        UtilityAccount.id == account_id,
        UtilityAccount.user_id == user.id,
        UtilityAccount.deleted_at.is_not(None),
    )
    result = await db.execute(stmt)
    account = result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    account.deleted_at = None
    account.is_active = True
    await db.commit()
    await db.refresh(account)

    latest_bill = await _get_latest_bill_for_account(account.id, db)
    return serialize_account(account, latest_bill=latest_bill)


@router.post("/accounts/{account_id}/fetch", response_model=ManualFetchResponse)
@limiter.limit("10/minute")
async def fetch_now(
    account_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = select(UtilityAccount).where(
        UtilityAccount.id == account_id,
        UtilityAccount.user_id == user.id,
        UtilityAccount.deleted_at.is_(None),
    )
    result = await db.execute(stmt)
    account = result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    key = _rate_limit_key(user.id, account_id)
    if _manual_fetch_counts[key] >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Maximum 5 manual refreshes per day for this account. Next reset: midnight.",
        )
    _manual_fetch_counts[key] += 1

    enqueue_audit_event(
        event="utility.fetch.manual",
        user_id=user.id,
        ip_address=(request.client.host if request.client else None),
        metadata={"account_id": str(account_id), "provider_id": account.provider_id},
    )

    fetch_result = await fetch_and_save_bill(account, db)
    await db.commit()

    if not fetch_result.get("success"):
        if fetch_result.get("error") == "No bill found":
            ptcl_hint = ""
            if account.provider_id in {"PTCL_BB", "PTCL_LANDLINE"}:
                ptcl_hint = (
                    " For PTCL, try entering both identifiers separated by '|': "
                    "MDN|ESN for PTCL Broadband, or PhoneNo|AccountID for PTCL Landline."
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"No current bill was found for reference '{account.reference_number}' on {account.provider_id}. "
                    "The reference may still be correct (for example, if a bill is not issued yet). "
                    f"Please try again later or verify on the provider portal. "
                    f"Your account remains saved and will be checked in nightly sync.{ptcl_hint}"
                ),
            )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"{account.provider_id} website is currently unavailable. Your account is saved and will sync tonight at 7 AM.",
        )

    bill_payload = serialize_bill(
        fetch_result.get("bill"),
        split_count=account.split_count,
        new_bill=fetch_result.get("new_bill", False),
        provider_id=account.provider_id,
        reference_number=account.reference_number,
    )
    return {
        "success": True,
        "new_bill": fetch_result.get("new_bill", False),
        "bill": bill_payload,
        "error": None,
    }


@router.get("/accounts/{account_id}/history", response_model=list[BillComparisonItem])
async def bill_history(
    account_id: UUID,
    months: int = Query(12, ge=1, le=36),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_comparison_for_account(account_id=account_id, user_id=user.id, months=months, db=db)


@router.get("/accounts/{account_id}/export")
async def export_history(
    account_id: UUID,
    format: str = Query("csv"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    content = await export_bill_history(account_id=account_id, user_id=user.id, format=format, db=db)

    account_stmt = select(UtilityAccount).where(
        UtilityAccount.id == account_id,
        UtilityAccount.user_id == user.id,
        UtilityAccount.deleted_at.is_(None),
    )
    account_result = await db.execute(account_stmt)
    account = account_result.scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    today_str = datetime.now(timezone.utc).strftime("%Y%m%d")
    ext = "pdf" if format.lower() == "pdf" else "csv"
    filename = f"{account.provider_id}_{account.reference_number}_{today_str}.{ext}"

    media_type = "application/pdf" if ext == "pdf" else "text/csv"
    headers = {"Content-Disposition": f"attachment; filename=\"{filename}\""}
    return Response(content=content, media_type=media_type, headers=headers)


@router.get("/bills/{bill_id}/pdf")
async def export_single_bill(
    bill_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = (
        select(UtilityBill, UtilityAccount)
        .join(UtilityAccount, UtilityBill.utility_account_id == UtilityAccount.id)
        .where(
            UtilityBill.id == bill_id,
            UtilityBill.user_id == user.id,
            UtilityAccount.user_id == user.id,
            UtilityAccount.deleted_at.is_(None),
        )
    )
    result = await db.execute(stmt)
    row = result.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bill not found.")

    bill, account = row
    provider_id = (account.provider_id or "").upper().strip()
    source_url = resolve_bill_source_url(account.provider_id, account.reference_number, bill.raw_data)

    # Backward-compatible behavior: when legacy clients call /pdf for PITC providers,
    # return provider-original styled PDF instead of app snapshot.
    if provider_id in _PITC_PROVIDER_IDS:
        provider_response: httpx.Response | None = None
        provider_source_url = source_url
        try:
            provider_response, provider_source_url = await _fetch_pitc_provider_content(
                provider_id=provider_id,
                reference_number=account.reference_number,
            )
        except HTTPException:
            provider_response = None

        if provider_response is not None:
            content_type = provider_response.headers.get("content-type", "").lower()

            if "pdf" in content_type or provider_response.content[:4] == b"%PDF":
                filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_original.pdf"
                headers = _original_download_headers(filename)
                return Response(content=provider_response.content, media_type="application/pdf", headers=headers)

            if "html" in content_type or "text/" in content_type:
                try:
                    pdf_bytes = await _render_provider_html_to_pdf(provider_response.text, provider_source_url or "https://bill.pitc.com.pk/")
                    filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_original.pdf"
                    headers = _original_download_headers(filename)
                    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)
                except Exception:
                    # Keep legacy /pdf usable even if browser conversion dependencies are unavailable.
                    return _original_provider_html_response(account=account, bill=bill, provider_response=provider_response)

    elif source_url:
        provider_response = await _fetch_provider_content(source_url)
        content_type = provider_response.headers.get("content-type", "").lower()

        if "pdf" in content_type or provider_response.content[:4] == b"%PDF":
            filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_original.pdf"
            headers = _original_download_headers(filename)
            return Response(content=provider_response.content, media_type="application/pdf", headers=headers)

        if "html" in content_type or "text/" in content_type:
            try:
                pdf_bytes = await _render_provider_html_to_pdf(provider_response.text, source_url)
                filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_original.pdf"
                headers = _original_download_headers(filename)
                return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)
            except Exception:
                return _original_provider_html_response(account=account, bill=bill, provider_response=provider_response)

    content = render_single_bill_pdf(account=account, bill=bill)
    filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_snapshot.pdf"
    headers = {"Content-Disposition": f"attachment; filename=\"{filename}\""}
    return Response(content=content, media_type="application/pdf", headers=headers)


@router.get("/bills/{bill_id}/snapshot-pdf")
async def export_single_bill_snapshot_pdf(
    bill_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = (
        select(UtilityBill, UtilityAccount)
        .join(UtilityAccount, UtilityBill.utility_account_id == UtilityAccount.id)
        .where(
            UtilityBill.id == bill_id,
            UtilityBill.user_id == user.id,
            UtilityAccount.user_id == user.id,
            UtilityAccount.deleted_at.is_(None),
        )
    )
    result = await db.execute(stmt)
    row = result.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bill not found.")

    bill, account = row
    content = render_single_bill_pdf(account=account, bill=bill)
    filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_snapshot.pdf"
    headers = {"Content-Disposition": f"attachment; filename=\"{filename}\""}
    return Response(content=content, media_type="application/pdf", headers=headers)


@router.get("/bills/{bill_id}/original")
async def download_original_bill(
    bill_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = (
        select(UtilityBill, UtilityAccount)
        .join(UtilityAccount, UtilityBill.utility_account_id == UtilityAccount.id)
        .where(
            UtilityBill.id == bill_id,
            UtilityBill.user_id == user.id,
            UtilityAccount.user_id == user.id,
            UtilityAccount.deleted_at.is_(None),
        )
    )
    result = await db.execute(stmt)
    row = result.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bill not found.")

    bill, account = row
    provider_id = (account.provider_id or "").upper().strip()

    if provider_id in _PITC_PROVIDER_IDS:
        provider_response, _ = await _fetch_pitc_provider_content(
            provider_id=provider_id,
            reference_number=account.reference_number,
        )
    else:
        source_url = resolve_bill_source_url(account.provider_id, account.reference_number, bill.raw_data)
        if not source_url:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Original provider bill URL is not available for this bill yet. Please refresh the account and try again.",
            )
        provider_response = await _fetch_provider_content(source_url)

    content_type = provider_response.headers.get("content-type", "text/html").split(";")[0].strip() or "text/html"
    ext = "pdf" if "pdf" in content_type.lower() else "html"
    filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_original.{ext}"
    headers = {"Content-Disposition": f"attachment; filename=\"{filename}\""}
    return Response(content=provider_response.content, media_type=content_type, headers=headers)


@router.get("/bills/{bill_id}/original-pdf")
async def download_original_bill_pdf(
    bill_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    stmt = (
        select(UtilityBill, UtilityAccount)
        .join(UtilityAccount, UtilityBill.utility_account_id == UtilityAccount.id)
        .where(
            UtilityBill.id == bill_id,
            UtilityBill.user_id == user.id,
            UtilityAccount.user_id == user.id,
            UtilityAccount.deleted_at.is_(None),
        )
    )
    result = await db.execute(stmt)
    row = result.first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bill not found.")

    bill, account = row
    provider_id = (account.provider_id or "").upper().strip()

    if provider_id in _PITC_PROVIDER_IDS:
        provider_response, provider_source_url = await _fetch_pitc_provider_content(
            provider_id=provider_id,
            reference_number=account.reference_number,
        )
    else:
        source_url = resolve_bill_source_url(account.provider_id, account.reference_number, bill.raw_data)
        if not source_url:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Original provider bill URL is not available for this bill yet. Please refresh the account and try again.",
            )
        provider_response = await _fetch_provider_content(source_url)
        provider_source_url = source_url

    content_type = provider_response.headers.get("content-type", "").lower()

    if "pdf" in content_type or provider_response.content[:4] == b"%PDF":
        filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_original.pdf"
        headers = _original_download_headers(filename)
        return Response(content=provider_response.content, media_type="application/pdf", headers=headers)

    if "html" in content_type or "text/" in content_type:
        try:
            pdf_bytes = await _render_provider_html_to_pdf(provider_response.text, provider_source_url)
            filename = f"{account.provider_id}_{account.reference_number}_{bill.billing_month_key}_original.pdf"
            headers = _original_download_headers(filename)
            return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)
        except Exception:
            return _original_provider_html_response(account=account, bill=bill, provider_response=provider_response)

    raise HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail="Provider returned unsupported content for PDF conversion.",
    )


@router.patch("/bills/{bill_id}/mark-paid")
async def mark_bill_paid(
    bill_id: UUID,
    request: UtilityBillMarkPaidRequest | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    bill_stmt = (
        select(UtilityBill)
        .join(UtilityAccount, UtilityBill.utility_account_id == UtilityAccount.id)
        .where(
            UtilityBill.id == bill_id,
            UtilityBill.user_id == user.id,
            UtilityAccount.user_id == user.id,
            UtilityAccount.deleted_at.is_(None),
        )
    )
    bill_result = await db.execute(bill_stmt)
    bill = bill_result.scalar_one_or_none()
    if not bill:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    now = datetime.now(timezone.utc)
    bill.bill_status = "paid"
    paid_at_value = request.paid_at if request else None
    paid_amount_value = request.paid_amount_pkr if request else None
    bill.paid_at = paid_at_value or now
    if paid_amount_value is not None:
        bill.paid_amount_pkr = Decimal(str(paid_amount_value))
    elif bill.payable_amount is not None:
        bill.paid_amount_pkr = bill.payable_amount

    if bill.extracted_item_id:
        item_stmt = select(ExtractedItem).where(
            ExtractedItem.id == bill.extracted_item_id,
            ExtractedItem.user_id == user.id,
            ExtractedItem.deleted_at.is_(None),
        )
        item_result = await db.execute(item_stmt)
        item = item_result.scalar_one_or_none()
        if item:
            item.is_resolved = True
            item.resolved_at = now
            item.completed_at = now

        reminder_stmt = select(Reminder).where(
            Reminder.user_id == user.id,
            Reminder.extracted_item_id == bill.extracted_item_id,
            Reminder.sent.is_(False),
        )
        reminder_result = await db.execute(reminder_stmt)
        for reminder in reminder_result.scalars().all():
            reminder.sent = True
            reminder.sent_at = now

    await db.commit()
    await db.refresh(bill)
    return {
        "success": True,
        "bill": serialize_bill(
            bill,
            split_count=1,
            provider_id=None,
            reference_number=None,
        ),
    }


@router.get("/analytics")
async def utility_analytics(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(AuthService.get_current_user),
):
    return await get_analytics_for_user(user_id=user.id, db=db)
