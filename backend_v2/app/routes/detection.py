"""Package detection & dedicated package screening PDF routes."""

import json

from starlette.concurrency import run_in_threadpool
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile

from app.authentication.security import get_optional_user
from app.config import get_db_path
from app.reports.pdf_builder import generate_package_screening_pdf
from app.services.detection_service import analyze_package_views

router = APIRouter(prefix="/api/detection", tags=["detection"])

_ALLOWED_IMG_EXT = (".jpg", ".jpeg", ".png", ".webp", ".avif")


@router.post("/analyze-package")
@router.post("/analyze")
async def analyze_package_endpoint(
    file: Optional[UploadFile] = File(None),
    front_file: Optional[UploadFile] = File(None),
    back_file: Optional[UploadFile] = File(None),
    side_file: Optional[UploadFile] = File(None),
    manual_text: Optional[str] = Form(None),
    manual_batch: Optional[str] = Form(None),
    manual_mfg: Optional[str] = Form(None),
    manual_exp: Optional[str] = Form(None),
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_user),
) -> Dict[str, Any]:
    uploads: List[Tuple[str, UploadFile]] = []
    primary = front_file or file
    if primary is not None:
        uploads.append(("Front", primary))
    if back_file is not None:
        uploads.append(("Back", back_file))
    if side_file is not None:
        uploads.append(("Side/Close-up", side_file))

    if not uploads and not (manual_text and manual_text.strip()):
        raise HTTPException(status_code=400, detail="Please upload at least one package photograph or enter manual text.")

    views: List[Tuple[str, str, bytes]] = []
    for label, up in uploads:
        fname = (up.filename or "upload.jpg").lower()
        if up.content_type and not (up.content_type.startswith("image/") or fname.endswith(_ALLOWED_IMG_EXT)):
            raise HTTPException(status_code=400, detail=f"Unsupported file format for {label}: {up.filename}")
        raw = await up.read()
        if raw:
            views.append((label, up.filename or "upload.jpg", raw))

    # OCR, image processing, and catalogue matching are synchronous and can be CPU/DB intensive.
    # Keep them off the ASGI event loop so health checks and other requests remain responsive.
    return await run_in_threadpool(
        analyze_package_views,
        db_path=get_db_path(),
        views=views,
        manual_text=manual_text,
        manual_batch=manual_batch,
        manual_mfg=manual_mfg,
        manual_exp=manual_exp,
        log_event=True,
        user_id=current_user["id"] if current_user else None,
    )


@router.post("/report-pdf")
async def detection_report_pdf_endpoint(
    report_json: str = Form(...),
    front_file: Optional[UploadFile] = File(None),
    back_file: Optional[UploadFile] = File(None),
    side_file: Optional[UploadFile] = File(None),
) -> Response:
    try:
        report_data = json.loads(report_json)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid report_json payload")

    images: List[Tuple[str, bytes]] = []
    for label, up in (("Front", front_file), ("Back", back_file), ("Side / Close-up", side_file)):
        if up is not None:
            b = await up.read()
            if b:
                images.append((label, b))

    pdf_bytes = generate_package_screening_pdf(report_data, images)
    report_id = report_data.get("report_id") or "medicine-check-report"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{report_id}.pdf"'},
    )
