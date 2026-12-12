"""Database-grounded informational chat route for MediBot.

MediBot only repeats clinical information explicitly stored in the medicine
catalogue. It does not diagnose, prescribe, or calculate a personal dose.
"""

import re
from typing import Any, Dict, List

from fastapi import APIRouter

from app.config import get_db_path
from app.repositories.medicine_repo import MedicineRepository
from app.schemas.public import AssistantChatRequest

router = APIRouter(prefix="/api/assistant", tags=["assistant"])

_QUERY_STOPWORDS = {
    "a", "about", "and", "are", "can", "could", "do", "does", "for", "give",
    "how", "i", "is", "it", "me", "medicine", "of", "please", "tell", "the",
    "this", "to", "use", "used", "uses", "what", "which", "with", "ยา",
    "side", "effect", "effects", "warning", "warnings", "precaution",
    "precautions", "dosage", "dose", "dos",
}
_URGENT_TERMS = (
    "overdose", "took too much", "poison", "can't breathe", "cannot breathe",
    "difficulty breathing", "unconscious", "seizure", "convulsion",
    "severe allergic", "swelling of the face", "chest pain",
)
_DOSE_TERMS = ("dose", "dosage", "how many", "how much", "take daily", "frequency")


def _query_candidates(message: str) -> List[str]:
    """Build conservative catalogue queries from a short natural-language question."""
    cleaned = re.sub(r"([A-Za-z])([0-9])", r"\1 \2", message.strip())
    cleaned = re.sub(r"([0-9])([A-Za-z])", r"\1 \2", cleaned)
    cleaned = re.sub(r"[^A-Za-z0-9+\- ]", " ", cleaned)
    words = [w for w in cleaned.split() if w.lower() not in _QUERY_STOPWORDS]
    candidates: List[str] = []
    if words:
        candidates.append(" ".join(words))
        # A common brand query such as "Dolo 650 side effects" becomes "Dolo 650".
        if len(words) > 2:
            candidates.append(" ".join(words[:2]))
        if len(words) > 1:
            candidates.append(words[0])
    compact = re.sub(r"\s+", "", cleaned)
    if compact and compact.lower() not in {c.lower() for c in candidates}:
        candidates.append(compact)
    return list(dict.fromkeys(c for c in candidates if c))


def _present(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    return str(value).strip()


def _append_field(lines: List[str], label: str, value: Any) -> None:
    text = _present(value)
    if text:
        lines.append(f"- **{label}:** {text}")


def _is_emergency(message: str) -> bool:
    lower = message.lower()
    return any(term in lower for term in _URGENT_TERMS)


def _answer_for_medicine(message: str, medicine: Dict[str, Any]) -> str:
    name = _present(medicine.get("brand_name") or medicine.get("name")) or "Medicine"
    lines = [f"**{name} — catalogue information**"]
    _append_field(lines, "Generic name", medicine.get("generic_name"))
    _append_field(lines, "Active ingredient(s)", medicine.get("active_ingredients") or medicine.get("short_composition1"))
    _append_field(lines, "Strength", medicine.get("strength"))
    _append_field(lines, "Dosage form", medicine.get("dosage_form") or medicine.get("product_type"))
    _append_field(lines, "Manufacturer listed", medicine.get("manufacturer_name"))

    info_fields = (
        ("Approved uses recorded in the database", "approved_uses"),
        ("Common side effects recorded", "common_side_effects"),
        ("Warnings recorded", "warnings"),
        ("Contraindications recorded", "contraindications"),
        ("Interactions recorded", "interactions"),
        ("Storage information", "storage_information"),
        ("Prescription category", "prescription_category"),
    )
    for label, key in info_fields:
        _append_field(lines, label, medicine.get(key))

    has_clinical_info = any(_present(medicine.get(key)) for _, key in info_fields)
    if not has_clinical_info:
        lines.append(
            "\nThe current catalogue record does not contain a clinical information "
            "leaflet for this medicine, so I can't reliably state its uses or side effects."
        )

    lower = message.lower()
    if any(term in lower for term in _DOSE_TERMS):
        lines.append(
            "\n**Dose safety:** I can't recommend a personal dose or schedule. Follow "
            "the prescription or the product leaflet and confirm with a pharmacist or "
            "doctor, especially for children, pregnancy, liver or kidney disease, or "
            "when taking other medicines."
        )
    else:
        lines.append(
            "\nDo not start, stop, combine, or change the dose of a medicine based only "
            "on this chat. Confirm with a licensed pharmacist or physician."
        )

    source = _present(medicine.get("source_name"))
    source_url = _present(medicine.get("source_url"))
    if source:
        lines.append(f"\n**Information source listed:** {source}")
    if source_url:
        lines.append(f"**Source link:** {source_url}")
    lines.append(
        "\nCatalogue matching identifies a database record; it does not authenticate "
        "a physical pack or prove that the record applies to your specific product."
    )
    return "\n".join(lines)


@router.post("/chat")
def assistant_chat(req: AssistantChatRequest) -> Dict[str, Any]:
    msg = req.message.strip()
    if _is_emergency(msg):
        return {
            "reply": (
                "This may be an emergency. If someone has trouble breathing, is "
                "unconscious, has a seizure, or may have taken an overdose, seek "
                "urgent medical help now. In India, call 112 or go to the nearest "
                "emergency department. Do not wait for a chat response. Keep the "
                "medicine packaging available for medical staff."
            ),
            "language": req.language,
            "is_emergency": True,
        }

    repo = MedicineRepository(get_db_path())
    matches = []
    for candidate in _query_candidates(msg):
        items, total, _suggestion = repo.search_medicines(q=candidate, limit=5)
        if items:
            matches = items
            break

    if not matches:
        reply = (
            "I couldn't find a confident match in the medicine catalogue. Please "
            "check the spelling or search by the exact brand name or active ingredient "
            "using Medicine Search. I don't want to guess about a medicine. For advice "
            "about taking it, ask a licensed pharmacist or physician."
        )
    elif len(matches) == 1:
        reply = _answer_for_medicine(msg, matches[0])
    else:
        # A broad generic query can match many products; identify candidates rather
        # than presenting one product's details as if they applied to all.
        names = []
        for item in matches[:5]:
            brand = _present(item.get("brand_name") or item.get("name"))
            strength = _present(item.get("strength"))
            generic = _present(item.get("generic_name"))
            detail = ", ".join(v for v in (generic, strength) if v)
            names.append(f"- **{brand}**" + (f" ({detail})" if detail else ""))
        reply = (
            "I found several catalogue matches. Which exact brand and strength do "
            "you mean?\n" + "\n".join(names) +
            "\nPlease confirm the exact product before relying on medicine-specific information."
        )

    return {"reply": reply, "language": req.language, "is_emergency": False}
