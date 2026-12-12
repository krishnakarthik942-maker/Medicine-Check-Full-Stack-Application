"""Protected Admin Portal API routes (Access Key + bcrypt + JWT + RBAC)."""

from typing import Any, Dict, Optional

import bcrypt
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status

from app.authentication.security import (
    check_rate_limit,
    clear_failed_logins,
    create_access_token,
    record_failed_login,
    require_admin,
    revoke_token,
    verify_access_key,
)
from app.config import JWT_EXPIRE_MINUTES, get_db_path
from app.importers.unified_importer import UnifiedImporter
from app.repositories.admin_repo import AdminRepository
from app.repositories.medicine_repo import MedicineRepository
from app.schemas.admin import (
    AdminCreateUserRequest,
    AdminLoginRequest,
    AdminLoginResponse,
    AdminSettingsUpdateRequest,
    MedicineCreateRequest,
    MedicineUpdateRequest,
)
from app.services.health_service import run_system_health_checks

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.post("/login", response_model=AdminLoginResponse)
def admin_login(req: AdminLoginRequest, request: Request) -> AdminLoginResponse:
    db_path = get_db_path()
    repo = AdminRepository(db_path)
    client_ip = request.client.host if request.client else "unknown"
    rate_key = f"{client_ip}:{req.email.lower()}"
    check_rate_limit(rate_key)

    if not verify_access_key(req.access_key):
        record_failed_login(rate_key)
        repo.log_audit(req.email.lower(), "ADMIN_LOGIN_FAILED", "admin", details="Invalid admin access key", outcome="DENIED")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access key or credentials")

    row = repo.get_admin_row(req.email.lower())
    if not row or not bcrypt.checkpw(req.password.encode("utf-8"), row["password_hash"].encode("utf-8")):
        record_failed_login(rate_key)
        repo.log_audit(req.username, "ADMIN_LOGIN_FAILED", "admin", details="Invalid username or password", outcome="DENIED")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access key or credentials")

    clear_failed_logins(rate_key)
    token = create_access_token(username=row["username"], role=row["role"], admin_id=int(row["id"]), db_path=db_path)
    repo.log_audit(row["username"], "ADMIN_LOGIN_SUCCESS", "admin", outcome="SUCCESS")
    return AdminLoginResponse(
        access_token=token,
        username=row["username"],
        role=row["role"],
        expires_in_minutes=JWT_EXPIRE_MINUTES,
    )


@router.post("/logout")
def admin_logout(admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    revoke_token(admin.get("jti"), role="admin", db_path=get_db_path())
    AdminRepository(get_db_path()).log_audit(admin["sub"], "ADMIN_LOGOUT", "admin", outcome="SUCCESS")
    return {"logged_out": True}


@router.get("/verifications")
def admin_list_verifications(limit: int = Query(50, ge=1, le=200), admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).list_verification_activity(limit=limit)


@router.get("/imports")
def admin_list_imports(admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).get_catalogue_status()


@router.get("/db-status")
def admin_db_status(admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).get_db_status()


@router.get("/dashboard")
def admin_dashboard(admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).get_dashboard()


@router.get("/medicines")
def admin_list_medicines(
    limit: int = Query(25, ge=1, le=200),
    offset: int = Query(0, ge=0),
    q: str = Query(""),
    ingredient: str = Query(""),
    strength: str = Query(""),
    verified: Optional[int] = Query(None),
    admin: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    items, total, _ = MedicineRepository(get_db_path()).search_medicines(
        q=q,
        ingredient=ingredient,
        strength=strength,
        verified=verified,
        limit=limit,
        offset=offset,
    )
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/medicines/{med_id}")
def admin_get_medicine(med_id: int, admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    item = MedicineRepository(get_db_path()).get_by_id(med_id)
    if not item:
        raise HTTPException(status_code=404, detail="Medicine not found")
    return item


@router.post("/medicines", status_code=status.HTTP_201_CREATED)
def admin_create_medicine(
    req: MedicineCreateRequest,
    admin: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        return AdminRepository(get_db_path()).create_medicine(req.model_dump(), admin["sub"])
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.put("/medicines/{med_id}")
def admin_update_medicine(
    med_id: int,
    req: MedicineUpdateRequest,
    admin: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    try:
        updated = AdminRepository(get_db_path()).update_medicine(med_id, req.model_dump(exclude_none=True), admin["sub"])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not updated:
        raise HTTPException(status_code=404, detail="Medicine not found")
    return updated


@router.delete("/medicines/{med_id}")
def admin_delete_medicine(
    med_id: int,
    confirm: bool = Query(False, description="Explicit confirmation (?confirm=true) required"),
    admin: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    if not confirm:
        raise HTTPException(status_code=400, detail="Explicit confirmation (?confirm=true) is required to delete a record")
    deleted = AdminRepository(get_db_path()).delete_medicine(med_id, admin["sub"])
    if not deleted:
        raise HTTPException(status_code=404, detail="Medicine not found")
    return {"deleted": True, "id": med_id}


@router.get("/catalogue/status")
def admin_catalogue_status(admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).get_catalogue_status()


@router.post("/catalogue/import-csv")
async def admin_import_catalogue_csv(
    file: UploadFile = File(...),
    admin: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty")
    db_path = get_db_path()
    try:
        res = UnifiedImporter(db_path).import_csv_bytes(raw, file.filename or "import.csv", admin["sub"])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    AdminRepository(db_path).log_audit(
        admin["sub"],
        "CATALOGUE_CSV_IMPORTED",
        "catalogue_import",
        str(res["import_id"]),
        f"{file.filename}: inserted={res['created']}, skipped={res['duplicates']}, conflicts={res['conflicts']}",
        "SUCCESS",
    )
    return {
        "import_id": res["import_id"],
        "filename": file.filename,
        "inserted_count": res["created"],
        "skipped_count": res["duplicates"],
        "rejected_count": res["rejected"],
        "conflict_count": res["conflicts"],
        "backup_path": res["backup_filename"],
        "status": "ACTIVE",
    }


@router.post("/catalogue/rollback/{import_id}")
def admin_rollback_catalogue(import_id: int, admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    db_path = get_db_path()
    try:
        removed = UnifiedImporter(db_path).rollback_import(import_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    AdminRepository(db_path).log_audit(
        admin["sub"],
        "CATALOGUE_IMPORT_ROLLED_BACK",
        "catalogue_import",
        str(import_id),
        f"Removed {removed} imported rows",
        "SUCCESS",
    )
    return {"import_id": import_id, "removed_records": removed, "status": "ROLLED_BACK"}


@router.get("/users")
def admin_list_users(admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).list_users()


@router.post("/users", status_code=status.HTTP_201_CREATED)
def admin_create_user(req: AdminCreateUserRequest, admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    try:
        return AdminRepository(get_db_path()).create_admin(req.username, req.password, req.role, admin["sub"])
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.delete("/users/{user_id}")
def admin_delete_user(user_id: int, admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    try:
        deleted = AdminRepository(get_db_path()).delete_admin(user_id, admin["sub"])
    except PermissionError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not deleted:
        raise HTTPException(status_code=404, detail="Admin user not found")
    return {"deleted": True, "id": user_id}


@router.get("/audit-logs")
def admin_audit_logs(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    action: str = Query(""),
    admin: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).list_audit_logs(limit=limit, offset=offset, action=action)


@router.get("/system-health")
def admin_system_health(admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    return run_system_health_checks(get_db_path())


@router.get("/settings")
def admin_get_settings(admin: Dict[str, Any] = Depends(require_admin)) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).get_settings()


@router.put("/settings")
def admin_update_settings(
    req: AdminSettingsUpdateRequest,
    admin: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return AdminRepository(get_db_path()).update_settings(req.model_dump(exclude_none=True), admin["sub"])
