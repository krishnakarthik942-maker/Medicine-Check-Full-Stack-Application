"""Prescription extraction, single & multi-medicine verification, and dedicated PDF report routes."""

import json
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from app.authentication.security import get_optional_user
from app.config import get_db_path
from app.reports.pdf_builder import generate_multi_prescription_pdf, generate_single_prescription_pdf
from app.schemas.public import CompareAllRequest
from app.services.prescription_service import (
    compare_multi_packages,
    extract_prescription,
    verify_single_package_for_rx,
    verify_single_rx_vs_photos,
)

router = APIRouter(prefix="/api/prescription", tags=["prescription"])


@router.post("/extract")
async def extract_prescription_endpoint(
    prescription_file: Optional[UploadFile] = File(None),
    manual_rx_text: str = Form(""),
) -> Dict[str, Any]:
    rx_bytes = await prescription_file.read() if prescription_file else None
    fname = prescription_file.filename if prescription_file else ""
    if not rx_bytes and not (manual_rx_text or "").strip():
        raise HTTPException(status_code=400, detail="Upload a prescription image/PDF or enter prescription text.")

    # RapidOCR initialization, image preprocessing, and ONNX inference are synchronous
    # CPU-bound operations. Keep them off the ASGI event loop so the API remains
    # responsive while a prescription is being extracted.
    return await run_in_threadpool(
        extract_prescription,
        rx_bytes,
        filename=fname or "",
        manual_rx_text=manual_rx_text,
    )


@router.post("/verify-package-single")
async def verify_package_single_endpoint(
    package_index: int = Form(0),
    target_rx_id: str = Form(""),
    front_file: Optional[UploadFile] = File(None),
    back_file: Optional[UploadFile] = File(None),
    side_file: Optional[UploadFile] = File(None),
    closeup_file: Optional[UploadFile] = File(None),
    manual_text: str = Form(""),
) -> Dict[str, Any]:
    views: List[Tuple[str, str, bytes]] = []
    for label, up in (
        ("Front", front_file),
        ("Back", back_file),
        ("Side", side_file),
        ("Batch/Exp Close-up", closeup_file),
    ):
        if up is not None:
            raw = await up.read()
            if raw:
                views.append((label, up.filename or "upload.jpg", raw))

    return verify_single_package_for_rx(
        db_path=get_db_path(),
        package_index=package_index,
        target_rx_id=target_rx_id,
        views=views,
        manual_text=manual_text,
    )


@router.post("/compare-all")
def compare_all_endpoint(
    req: CompareAllRequest,
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_user),
) -> Dict[str, Any]:
    return compare_multi_packages(
        db_path=get_db_path(),
        prescribed_medicines=req.prescribed_medicines,
        packages=req.packages,
        prescription_text=req.prescription_text,
        prescription_confidence=req.prescription_confidence,
        user_id=current_user["id"] if current_user else None,
    )


@router.post("/verify-photos")
async def verify_prescription_photos_endpoint(
    prescription_file: Optional[UploadFile] = File(None),
    package_front_file: Optional[UploadFile] = File(None),
    package_back_file: Optional[UploadFile] = File(None),
    prescription_text: str = Form(""),
    manual_rx_text: str = Form(""),
    package_text: str = Form(""),
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_user),
) -> Dict[str, Any]:
    rx_bytes = await prescription_file.read() if prescription_file else None
    rx_fname = prescription_file.filename if prescription_file else ""
    pkg_views: List[Tuple[str, str, bytes]] = []
    for lbl, up in (("Front", package_front_file), ("Back", package_back_file)):
        if up is not None:
            raw = await up.read()
            if raw:
                pkg_views.append((lbl, up.filename or "upload.jpg", raw))

    return verify_single_rx_vs_photos(
        db_path=get_db_path(),
        rx_bytes=rx_bytes,
        rx_filename=rx_fname or "",
        pkg_views=pkg_views,
        prescription_text=prescription_text,
        manual_rx_text=manual_rx_text,
        package_text=package_text,
        user_id=current_user["id"] if current_user else None,
    )


@router.post("/report-pdf")
async def single_prescription_pdf_endpoint(
    report_json: str = Form(...),
    prescription_file: Optional[UploadFile] = File(None),
    package_front_file: Optional[UploadFile] = File(None),
    package_back_file: Optional[UploadFile] = File(None),
) -> Response:
    try:
        report_data = json.loads(report_json)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid report_json payload")

    images: List[Tuple[str, bytes]] = []
    for label, up in (
        ("Prescription Photo", prescription_file),
        ("Medicine Front Photo", package_front_file),
        ("Medicine Back Photo", package_back_file),
    ):
        if up is not None:
            b = await up.read()
            if b:
                images.append((label, b))

    pdf_bytes = generate_single_prescription_pdf(report_data, images)
    report_id = report_data.get("report_id") or "prescription-verification-report"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{report_id}.pdf"'},
    )


@router.post("/report-pdf-multi")
async def multi_prescription_pdf_endpoint(
    report_json: str = Form(...),
    prescription_file: Optional[UploadFile] = File(None),
    package_files: List[UploadFile] = File(default=[]),
    package_meta_json: str = Form("[]"),
) -> Response:
    try:
        report_data = json.loads(report_json)
        meta_list = json.loads(package_meta_json) if package_meta_json else []
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload for report_pdf_multi")

    rx_bytes = await prescription_file.read() if prescription_file else None
    grouped: Dict[int, List[Tuple[str, bytes]]] = {}
    for idx, up in enumerate(package_files):
        raw = await up.read()
        if not raw:
            continue
        meta = meta_list[idx] if idx < len(meta_list) else {}
        pkg_num = int(meta.get("package_index", idx))
        view_lbl = str(meta.get("view") or "Photo")
        grouped.setdefault(pkg_num, []).append((f"Pkg {pkg_num + 1} - {view_lbl}", raw))

    photo_groups = [(f"Package {k + 1}", imgs) for k, imgs in sorted(grouped.items())]
    pdf_bytes = generate_multi_prescription_pdf(report_data, rx_bytes, photo_groups)
    report_id = report_data.get("report_id") or "multi-prescription-report"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{report_id}.pdf"'},
    )
