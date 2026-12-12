"""Pydantic schemas for Admin Portal authentication, dashboard, CRUD, imports, health, and settings."""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class AdminLoginRequest(BaseModel):
    access_key: str = Field(..., min_length=1)
    email: str = Field(..., min_length=5, max_length=254, pattern=r"^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    password: str = Field(..., min_length=1)


class AdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    role: str
    expires_in_minutes: int


class MedicineCreateRequest(BaseModel):
    brand_name: str = Field(..., min_length=1)
    generic_name: Optional[str] = ""
    active_ingredients: Optional[str] = ""
    strength: Optional[str] = ""
    dosage_form: Optional[str] = ""
    route: Optional[str] = ""
    release_type: Optional[str] = ""
    manufacturer: Optional[str] = ""
    pack_size: Optional[str] = ""
    source: Optional[str] = "Admin"
    verified: int = 0


class MedicineUpdateRequest(BaseModel):
    brand_name: Optional[str] = None
    generic_name: Optional[str] = None
    active_ingredients: Optional[str] = None
    strength: Optional[str] = None
    dosage_form: Optional[str] = None
    route: Optional[str] = None
    release_type: Optional[str] = None
    manufacturer: Optional[str] = None
    verification_status: Optional[str] = Field(None, pattern="^(VERIFIED|UNVERIFIED|PROVISIONAL)$")


class AdminCreateUserRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=254, pattern=r"^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    password: str = Field(..., min_length=8)
    role: str = Field("admin", pattern="^(admin)$")


class AdminSettingsUpdateRequest(BaseModel):
    require_exact_ingredient_match: Optional[bool] = None
    log_all_admin_edits: Optional[bool] = None
    max_upload_mb: Optional[int] = Field(None, ge=1, le=50)


class AdminDashboardResponse(BaseModel):
    total_medicines: int
    verified_medicines: int
    unverified_medicines: int
    conflict_medicines: int
    total_package_screenings: int
    total_prescription_verifications: int
    matched_count: int
    not_matched_count: int
    unverified_verdicts_count: int
    expiry_warnings_count: int
    historical_available: bool
    recent_activity: List[Dict[str, Any]]
    system_status: str
