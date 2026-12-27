"""Beginner-friendly FastAPI backend for the research game.

This prototype stores anonymous participant codes, quiz answers, gameplay events,
recovery choices, and SUS questionnaire responses in a local SQLite database.
"""

from __future__ import annotations

import csv
import io
import json
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
IMAGE_DIR = STATIC_DIR / "images"

# Railway mounts persistent volumes at RAILWAY_VOLUME_MOUNT_PATH.
# Locally, when that variable is absent, the database stays beside main.py.
VOLUME_DATA_DIR = os.getenv("RAILWAY_VOLUME_MOUNT_PATH")
DATA_DIR = Path(os.getenv("DATA_DIR") or VOLUME_DATA_DIR or BASE_DIR)
DATA_DIR.mkdir(parents=True, exist_ok=True)
DATABASE_PATH = Path(os.getenv("DATABASE_PATH") or (DATA_DIR / "research_game.db"))
DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)

# Keep the existing local default for development, but require an explicit,
# strong password when REQUIRE_ADMIN_PASSWORD=true (set this on Railway).
DEFAULT_ADMIN_PASSWORD = "change-this-before-deployment"
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", DEFAULT_ADMIN_PASSWORD)
REQUIRE_ADMIN_PASSWORD = os.getenv("REQUIRE_ADMIN_PASSWORD", "false").strip().lower() in {
    "1", "true", "yes", "on"
}
if REQUIRE_ADMIN_PASSWORD and (
    ADMIN_PASSWORD == DEFAULT_ADMIN_PASSWORD or len(ADMIN_PASSWORD) < 24
):
    raise RuntimeError(
        "Set ADMIN_PASSWORD to a unique secret of at least 24 characters before deployment."
    )

app = FastAPI(title="Digital Safety Research Game", version="1.0.0")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def get_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def create_tables() -> None:
    with get_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS participants (
                participant_code TEXT PRIMARY KEY,
                pre_form TEXT NOT NULL,
                post_form TEXT NOT NULL,
                consent_accepted INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS answers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                participant_code TEXT NOT NULL,
                phase TEXT NOT NULL,
                form_name TEXT NOT NULL,
                item_id TEXT NOT NULL,
                item_type TEXT NOT NULL,
                answer_given TEXT NOT NULL,
                is_correct INTEGER NOT NULL,
                confidence INTEGER NOT NULL,
                response_time_ms INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(participant_code, phase, item_id),
                FOREIGN KEY(participant_code) REFERENCES participants(participant_code)
            );

            CREATE TABLE IF NOT EXISTS game_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                participant_code TEXT NOT NULL,
                case_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                event_value TEXT NOT NULL,
                response_time_ms INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY(participant_code) REFERENCES participants(participant_code)
            );

            CREATE TABLE IF NOT EXISTS questionnaires (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                participant_code TEXT NOT NULL UNIQUE,
                sus_answers TEXT NOT NULL,
                sus_score REAL NOT NULL,
                confusing TEXT NOT NULL,
                helpful TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(participant_code) REFERENCES participants(participant_code)
            );
            """
        )


create_tables()


# ---------------------------------------------------------------------------
# Research content
# ---------------------------------------------------------------------------
# IMPORTANT: These are editable starter examples. Replace or review them with
# your supervisor before collecting real research data. Test stimuli must not
# be reused as training/game cases.

GAME_CASES: list[dict[str, Any]] = [
    {
        "case_id": "RAI-01",
        "module": "VOLUME I · THE FORGED EVIDENCE & FALSE ALIBIS",
        "title": "The Stolen Brooch at Whitechapel Market",
        "story": (
            "A silver brooch has disappeared from a stall at Whitechapel Market. "
            "A witness has submitted an image they say shows the market around "
            "the time of the disappearance. Your task is to examine the image, "
            "assess whether it is a genuine camera photograph or AI-generated, "
            "and decide exactly what the exhibit can—and cannot—establish. "
            "The image does not show the missing brooch itself."
        ),
        "image": "/static/images/game-rai-01.jpg",
        "image_alt": "A fabric stall with hanging textiles and mannequin heads at a market.",
        "evidence_caption": (
            "Exhibit A · Market-stall image submitted by a witness. "
            "Examine the visible details and consider what the image can "
            "establish about the witness's account."
        ),
        "source_credit": {
            "credit": '“Market Stall.jpg” by SilkTork',
            "source_url": "https://commons.wikimedia.org/wiki/File:Market_Stall.jpg",
            "license": "CC BY-SA 3.0",
            "license_url": "https://creativecommons.org/licenses/by-sa/3.0/",
            "additional": "Photograph dated 22 May 2010. The image is used without modification.",
        },
        "question": "What is the best-supported conclusion about the photograph?",
        "options": ["Real photograph", "AI-generated image"],
        "clues": [
            {
                "clue_id": "display",
                "label": "Examine the market display",
                "detail": (
                    "The image contains hanging textiles, mannequin heads and "
                    "market fixtures. Examine how these objects relate to one "
                    "another and note any details that deserve closer inspection. "
                    "Visual appearance alone cannot verify an image's origin."
                ),
            },
            {
                "clue_id": "textures",
                "label": "Inspect the fabrics and objects",
                "detail": (
                    "Look at the folds, patterns and edges of the fabrics and the "
                    "objects around the stall. Their appearance can be examined, "
                    "but blur, compression and repeated patterns are not reliable "
                    "proof of AI generation on their own."
                ),
            },
            {
                "clue_id": "source_record",
                "label": "Open the original archive record",
                "detail": (
                    "Look for a traceable catalogue entry, an original file, or "
                    "independent context. Ask what each record actually verifies. "
                    "A source record may establish an image's identity and history "
                    "without proving the event claimed in a witness statement."
                ),
            },
        ],
        "correct_answer": "Real photograph",
        "feedback": (
            "The best-supported answer is Real photograph. The original Wikimedia "
            "Commons record identifies the image as Market Stall.jpg by SilkTork "
            "and dates it to 22 May 2010. The key detective lesson is to combine "
            "visual inspection with source and provenance checks. A genuine image "
            "can still be given a misleading caption: this photograph does not "
            "prove that the witness was present on the day of the theft or that "
            "the missing brooch appears in the scene."
        ),
        "recovery_required": False,
    },
    {
        "case_id": "RAI-02",
        "module": "VOLUME I · THE FORGED EVIDENCE & FALSE ALIBIS",
        "title": "The Market-Square Alibi",
        "story": (
            "A valuable pocket watch has vanished during a gathering at Ashcombe "
            "Hall. A person of interest submits a polished image as proof that they "
            "were at a distant market square at the time. The scene looks convincing, "
            "but the detective must examine the evidence and its origin before "
            "accepting the alibi. Decide whether the image is a real photograph or "
            "AI-generated. The image alone does not establish anyone's guilt."
        ),
        "image": "/static/images/game-rai-02.png",
        "image_alt": "A town-square produce stall beneath a striped canopy, with baskets of fruit and vegetables.",
        "evidence_caption": (
            "Exhibit B · Market-square image submitted with a disputed alibi. "
            "Examine the details and decide what can be established about "
            "the image's origin."
        ),
        "source_credit": (
            "Image generated with OpenAI image generation for this research project. "
            "The generation prompt and provenance record are documented in the "
            "Research Materials & Asset Register."
        ),
        "question": "What is the best-supported conclusion about the submitted image?",
        "options": ["Real photograph", "AI-generated image"],
        "clues": [
            {
                "clue_id": "lettering",
                "label": "Inspect the market signs",
                "detail": (
                    "Examine the chalkboard lettering, spacing and small details. "
                    "AI systems can produce convincing text, but text irregularities "
                    "are not a universal or conclusive AI detector."
                ),
            },
            {
                "clue_id": "objects",
                "label": "Study the objects and patterns",
                "detail": (
                    "Compare the produce, baskets, canopy and surrounding objects. "
                    "Ask whether repeated patterns or unusual boundaries deserve a "
                    "closer look. A single visual feature should not decide the case."
                ),
            },
            {
                "clue_id": "provenance",
                "label": "Check the image's provenance",
                "detail": (
                    "The submitted file is not accompanied by an independently "
                    "verifiable camera original or a traceable capture history. "
                    "That gap is a reason to seek stronger provenance; missing "
                    "metadata alone does not prove an image is synthetic. Compare "
                    "the available details with the witness's claim."
                ),
            },
        ],
        "correct_answer": "AI-generated image",
        "feedback": (
            "The best-supported answer is AI-generated image. This market scene "
            "was created with an AI image-generation tool for this research "
            "project, rather than captured by a camera. It was designed to look "
            "photorealistic, so a convincing appearance is not proof of a real "
            "event. Inspect details, but also ask for a trustworthy original "
            "source and provenance. Do not use an unverified image alone to "
            "accuse someone or accept an alibi."
        ),
        "recovery_required": False,
    },
    {
        "case_id": "SAFE-01",
        "module": "VOLUME II · THE DIGITAL CRIME SCENE",
        "title": "The Midnight Archive Intrusion",
        "story": (
            "The Ashcombe Society's private online archive has been accessed "
            "without permission. The archivist reports receiving an urgent "
            "account-warning message shortly before an unfamiliar sign-in. "
            "A copy of the message has been preserved. Examine the wording, "
            "sender and sign-in sequence to determine how the intruder most "
            "likely obtained access."
        ),
        "image": "",
        "image_alt": "A recovered fictional account-warning email displayed as evidence.",
        "evidence_caption": "Exhibit C · Recovered Northstar Notes account-warning message.",
        "question": "Which event most likely allowed the intruder to access the archive account?",
        "options": [
            "The archivist entered a password on a fake sign-in page",
            "The archivist opened the service using a saved bookmark",
            "The archivist only read the message preview",
        ],
        "clues": [
            {
                "clue_id": "urgency",
                "label": "Examine the urgent wording",
                "detail": (
                    "The message threatens to lock the account within ten minutes. "
                    "Artificial urgency is often used to pressure someone into "
                    "acting before checking the request independently."
                ),
            },
            {
                "clue_id": "sender",
                "label": "Check the sender's identity",
                "detail": (
                    "The display name says Northstar Notes Support, but a display "
                    "name alone does not verify who sent a message. The sender "
                    "must be checked through the service's official app or site."
                ),
            },
            {
                "clue_id": "signin_route",
                "label": "Trace the sign-in route",
                "detail": (
                    "The archivist used a sign-in button inside an unexpected message "
                    "rather than navigating to the service independently. Examine "
                    "where the button led and what information the page requested."
                ),
            },
        ],
        "correct_answer": "The archivist entered a password on a fake sign-in page",
        "feedback": (
            "The likely method was credential phishing: the archivist was "
            "pressured to open a sign-in page from an unexpected message and "
            "entered the password there. A safer approach is to close the message, "
            "open the service through its known app or saved address, and check "
            "security alerts independently. The next file explains how to help "
            "someone recover a compromised account."
        ),
        "recovery_required": True,
        "support_title": "The Victim's File · Restoring account safety",
        "support_message": (
            "The archivist may have given a password to a fake sign-in page. "
            "Choose practical steps to regain control, protect other accounts "
            "and get help. Use the service's official app or website—not the "
            "link in the suspicious message."
        ),
        "recovery_steps": [
            {"id": "change_password", "label": "Change the compromised password through the service's official app or website."},
            {"id": "sign_out_sessions", "label": "Sign out of unfamiliar or other active sessions using the account security settings."},
            {"id": "change_reused_passwords", "label": "Change the same or reused password on any other account where it was used."},
            {"id": "enable_2fa", "label": "Turn on two-factor authentication (2FA)."},
            {"id": "report_account", "label": "Report the phishing message and compromised account to the service provider."},
            {"id": "tell_trusted_adult", "label": "Tell a trusted adult, parent, teacher or another appropriate support person."},
        ],
    },
    {
        "case_id": "SAFE-02",
        "module": "VOLUME II · THE DIGITAL CRIME SCENE",
        "title": "The Anonymous Correspondent",
        "story": (
            "A student society's account begins publishing cruel messages and "
            "pretending to speak for one of its members. The student says they "
            "did not write the posts. The service's records show an unfamiliar "
            "sign-in shortly after another website reported a password exposure. "
            "The student had reused the same password. Trace the evidence and "
            "identify the most likely route into the account. The person targeted "
            "is not responsible for the abuse."
        ),
        "image": "",
        "image_alt": "A fictional account security timeline and preserved cyberbullying messages.",
        "evidence_caption": "Exhibit D · Account activity record and preserved anonymous messages.",
        "question": "Which explanation best fits the account activity evidence?",
        "options": [
            "A password exposed on another service was reused to access this account",
            "The student opened a normal school notice",
            "The student received an ordinary account reminder",
        ],
        "clues": [
            {
                "clue_id": "password_reuse",
                "label": "Compare the account passwords",
                "detail": (
                    "The student used the same password on the affected society "
                    "account and another service. A password exposed on one "
                    "service may be tried on other accounts."
                ),
            },
            {
                "clue_id": "security_notice",
                "label": "Read the earlier security notice",
                "detail": (
                    "The other service reported a security incident before the "
                    "unfamiliar sign-in. This timing supports the possibility "
                    "that the exposed password was reused."
                ),
            },
            {
                "clue_id": "account_activity",
                "label": "Inspect the account activity record",
                "detail": (
                    "A device the student does not recognise accessed the account. "
                    "The activity record supports an unauthorised sign-in, but it "
                    "does not identify the person responsible by itself."
                ),
            },
            {
                "clue_id": "message_record",
                "label": "Review the preserved messages",
                "detail": (
                    "The posts were made under the student's account without the "
                    "student's permission. Preserve the evidence, do not repost it "
                    "and do not blame the person whose account was misused."
                ),
            },
        ],
        "correct_answer": "A password exposed on another service was reused to access this account",
        "feedback": (
            "The evidence points to password reuse: a password exposed in one "
            "service's security incident was then tried on another account. This "
            "is a form of credential-stuffing attack. The unfamiliar sign-in "
            "supports unauthorised access, but it does not prove who carried it "
            "out. The student targeted by the posts is not to blame. The Victim's "
            "File explains how to preserve evidence, secure the account, report "
            "the abuse and get support."
        ),
        "recovery_required": True,
        "support_title": "The Victim's File · Responding to cyberbullying",
        "support_message": (
            "Hurtful posts have been sent from an account without the student's "
            "permission. The student may feel embarrassed or worried. Choose "
            "steps that preserve evidence, reduce further contact, secure the "
            "account and connect the student with trusted support. The student "
            "does not have to manage this alone."
        ),
        "recovery_steps": [
            {"id": "preserve_evidence", "label": "Save screenshots, dates, usernames and message details. Do not repost or publicly spread the harmful content."},
            {"id": "do_not_retaliate", "label": "Do not retaliate or argue with the sender; avoid escalating the situation."},
            {"id": "block_report", "label": "Block and report the abusive or impersonating account through the platform."},
            {"id": "secure_account", "label": "Secure the account: change its password, review active sessions and enable 2FA if access may have been compromised."},
            {"id": "tell_trusted_adult", "label": "Tell a trusted adult, parent, teacher or school counsellor. The person targeted is not to blame."},
        ],
    },
]



def make_image_item(
    item_id: str,
    asset: str,
    intended_answer: str,
    short_name: str,
    dossier_title: str,
    briefing: str,
) -> dict[str, Any]:
    return {
        "item_id": item_id,
        "item_type": "image",
        "dossier_title": dossier_title,
        "briefing": briefing,
        "prompt": "What conclusion is best supported by this photographic exhibit?",
        "stimulus": short_name,
        "asset": asset,
        "evidence_caption": short_name,
        "options": ["Real photograph", "AI-generated image"],
        "correct_answer": intended_answer,
    }


def make_message_item(
    item_id: str,
    message: str,
    intended_answer: str,
    dossier_title: str,
    briefing: str,
) -> dict[str, Any]:
    return {
        "item_id": item_id,
        "item_type": "phishing",
        "dossier_title": dossier_title,
        "briefing": briefing,
        "prompt": "Which conclusion best fits this recovered correspondence?",
        "stimulus": message,
        "asset": "",
        "evidence_caption": "Recovered correspondence · Fictional service",
        "options": ["Phishing", "Legitimate"],
        "correct_answer": intended_answer,
    }


TEST_FORMS: dict[str, list[dict[str, Any]]] = {
    "A": [
        make_image_item("A-IMG-01", "/static/images/form-a-image-01-real.jpg", "Real photograph", "Photograph recovered from the Ashcombe Hall evidence ledger.", "The Photograph from Ashcombe Hall", "A photograph was found among the papers connected with a missing heirloom. Decide whether the picture is a genuine camera photograph or AI-generated."),
        make_image_item("A-IMG-02", "/static/images/form-a-image-02-ai.png", "AI-generated image", "Garden photograph submitted as a witness's location record.", "The Garden Beyond the Iron Gate", "A witness submits a garden image to support their account of where they were. Examine the photographic exhibit and determine whether it is real or AI-generated."),
        make_image_item("A-IMG-03", "/static/images/form-a-image-03-real.jpg", "Real photograph", "Market-square photograph entered into the evidence ledger.", "The Witness at Market Square", "A market image has been entered into the case ledger. Establish whether it is a real photograph or an AI-generated image before drawing conclusions about the witness."),
        make_image_item("A-IMG-04", "/static/images/form-a-image-04-ai.png", "AI-generated image", "Portrait-like scene recovered from a conservatory file.", "The Portrait in the Conservatory", "A picture was found in a conservatory file with no clear original source. Examine the image and decide whether it is real or AI-generated."),
        make_message_item("A-PH-01", "From: Northstar Notes Support\nSubject: Action required today\n\nYour account will be paused tonight. Sign in using the button in this message to keep access.\n\nNorthstar Notes Team", "Phishing", "The Midnight Account Notice", "An urgent account notice was found among the archivist's papers. Inspect the sender and the action being requested."),
        make_message_item("A-PH-02", "From: Campus Bulletin\nSubject: Friday timetable\n\nThe updated room timetable is available on the usual student portal. You can open the portal from your saved bookmark. No reply is needed.\n\nCampus Bulletin", "Legitimate", "The School Bulletin", "A routine school announcement appears in the correspondence ledger. Determine whether the message asks the reader to take an unsafe action."),
        make_message_item("A-PH-03", "From: PrizeDesk\nSubject: You have been selected\n\nYou have won a device. Reply with your account password so we can confirm your identity.\n\nPrizeDesk Team", "Phishing", "The Unclaimed Prize Letter", "An unexpected prize letter has been delivered to the case archive. Examine what personal information the sender requests."),
        make_message_item("A-PH-04", "From: Ashcombe Archive Security\nSubject: New sign-in notification\n\nA sign-in to your archive account was detected. If you recognise it, no action is needed. To review account activity, open the archive using your saved bookmark or type its usual address yourself. We will never ask you to send your password by reply.\n\nAshcombe Archive Security", "Legitimate", "The Archive Sign-in Record", "A routine security notification was recovered from the archive correspondence. Inspect the verification route and determine whether it asks for anything unsafe."),
    ],
    "B": [
        make_image_item("B-IMG-01", "/static/images/form-b-image-01-ai.png", "AI-generated image", "Workshop photograph submitted with a disputed timeline.", "The Clockmaker's Workshop", "A photograph of a workshop is offered as evidence in a disputed timeline. Decide whether it is a genuine photograph or AI-generated."),
        make_image_item("B-IMG-02", "/static/images/form-b-image-02-real.jpg", "Real photograph", "Seaside pavilion photograph recovered from a travel file.", "The Seaside Pavilion", "A seaside image was recovered from a travel file. Examine the evidence and determine whether it is a real photograph or AI-generated."),
        make_image_item("B-IMG-03", "/static/images/form-b-image-03-ai.png", "AI-generated image", "Greenhouse image attached to a witness statement.", "The Vanishing Greenhouse", "A witness attaches an image of a greenhouse to their statement. Establish whether the image is camera-made or AI-generated."),
        make_image_item("B-IMG-04", "/static/images/form-b-image-04-real.jpg", "Real photograph", "Station-platform image recovered from a travel record.", "The Station Platform Photograph", "An image of a station platform appears in a travel record. Decide whether it is a real photograph or AI-generated."),
        make_message_item("B-PH-01", "From: PageNest Security\nSubject: New sign-in notice\n\nA sign-in was detected. To review activity, open the PageNest app directly or type its usual address yourself. We will never ask you to send your password by reply.\n\nPageNest Security", "Legitimate", "The PageNest Activity Record", "A security notification was recovered from a service account. Inspect the instructions and determine whether they use a safe verification route."),
        make_message_item("B-PH-02", "From: FileShare Desk\nSubject: Your storage is full\n\nYour files will be deleted in 15 minutes. Confirm your password in the attached form to prevent deletion.\n\nFileShare Desk", "Phishing", "The Full Archive Warning", "A threatening storage warning is found in the correspondence file. Examine the deadline and the information the sender requests."),
        make_message_item("B-PH-03", "From: GreenHall Society\nSubject: Volunteer session\n\nThank you for registering. The volunteer session starts at 10 am on Saturday. Please contact the organiser using the details from the society noticeboard if you need to change your slot.\n\nGreenHall Society", "Legitimate", "The GreenHall Invitation", "A volunteer-session confirmation has been added to the case papers. Check whether it relies on a suspicious link or a request for credentials."),
        make_message_item("B-PH-04", "From: CampusCloud Team\nSubject: Urgent password check\n\nWe detected a problem. Send your current password in a reply so our team can keep your account active.\n\nCampusCloud Team", "Phishing", "The Password Verification Letter", "A password-verification request was found in the archive. Determine whether a legitimate service should ask for a password by reply."),
    ],
}


# Provisional A/B matching map. Pairs are based on intended skill, content class,
# and scenario structure. Actual difficulty equivalence must be reviewed using
# pilot item-accuracy data; the mapping is not proof that items are equally hard.
MATCHED_FORM_PAIRS: list[dict[str, str]] = [
    {"pair_id": "IMG-P1", "a_item": "A-IMG-01", "b_item": "B-IMG-02", "basis": "Real photograph · outdoor place/landmark"},
    {"pair_id": "IMG-P2", "a_item": "A-IMG-02", "b_item": "B-IMG-03", "basis": "AI image · garden/greenhouse environment"},
    {"pair_id": "IMG-P3", "a_item": "A-IMG-03", "b_item": "B-IMG-04", "basis": "Real photograph · public built environment"},
    {"pair_id": "IMG-P4", "a_item": "A-IMG-04", "b_item": "B-IMG-01", "basis": "AI image · detailed indoor environment"},
    {"pair_id": "PH-P1", "a_item": "A-PH-01", "b_item": "B-PH-02", "basis": "Phishing · urgent threat/deadline and credential action"},
    {"pair_id": "PH-P2", "a_item": "A-PH-02", "b_item": "B-PH-01", "basis": "Legitimate service notice · use a known official route"},
    {"pair_id": "PH-P3", "a_item": "A-PH-03", "b_item": "B-PH-04", "basis": "Phishing · unexpected request to disclose a password"},
    {"pair_id": "PH-P4", "a_item": "A-PH-04", "b_item": "B-PH-03", "basis": "Legitimate routine notice · ordinary schedule/event information"},
]


def item_lookup() -> dict[tuple[str, str], dict[str, Any]]:
    return {(form_name, item["item_id"]): item
            for form_name, items in TEST_FORMS.items() for item in items}



def require_admin_password(value: str | None) -> None:
    if not value or not secrets.compare_digest(value, ADMIN_PASSWORD):
        raise HTTPException(status_code=401, detail="Incorrect researcher password.")


# ---------------------------------------------------------------------------
# Request models (the format of information sent from the browser)
# ---------------------------------------------------------------------------
class StartRequest(BaseModel):
    consent_accepted: bool


class AnswerRequest(BaseModel):
    participant_code: str
    phase: str
    form_name: str
    item_id: str
    answer_given: str
    confidence: int = Field(ge=1, le=5)
    response_time_ms: int = Field(ge=0, le=3_600_000)


class GameEventRequest(BaseModel):
    participant_code: str
    case_id: str
    event_type: str
    event_value: str = ""
    response_time_ms: int = Field(default=0, ge=0, le=3_600_000)


class CaseAnswerRequest(BaseModel):
    participant_code: str
    case_id: str
    answer_given: str
    response_time_ms: int = Field(ge=0, le=3_600_000)


class RecoveryRequest(BaseModel):
    participant_code: str
    case_id: str
    selected_steps: list[str]


class QuestionnaireRequest(BaseModel):
    participant_code: str
    sus_answers: list[int]
    confusing: str = Field(default="", max_length=2000)
    helpful: str = Field(default="", max_length=2000)


# ---------------------------------------------------------------------------
# Small helper functions
# ---------------------------------------------------------------------------
def participant_exists(participant_code: str) -> bool:
    with get_connection() as connection:
        row = connection.execute(
            "SELECT participant_code FROM participants WHERE participant_code = ?",
            (participant_code,),
        ).fetchone()
    return row is not None


def get_case(case_id: str) -> dict[str, Any] | None:
    for case in GAME_CASES:
        if case["case_id"] == case_id:
            return case
    return None


def record_event(
    participant_code: str,
    case_id: str,
    event_type: str,
    event_value: str,
    response_time_ms: int = 0,
) -> None:
    with get_connection() as connection:
        connection.execute(
            """INSERT INTO game_events
               (participant_code, case_id, event_type, event_value, response_time_ms, created_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (participant_code, case_id, event_type, event_value, response_time_ms, utc_now()),
        )


def public_case(case: dict[str, Any]) -> dict[str, Any]:
    """Return player-facing case content without revealing the answer key or feedback."""
    public_fields = (
        "case_id", "module", "title", "story", "image", "image_alt",
        "evidence_caption", "question", "options", "clues", "recovery_required",
        "support_title", "support_message", "recovery_steps",
    )
    return {key: case[key] for key in public_fields if key in case}


def get_assigned_form(participant_code: str, phase: str) -> str:
    with get_connection() as connection:
        row = connection.execute(
            "SELECT pre_form, post_form FROM participants WHERE participant_code = ?",
            (participant_code,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Participant code was not found.")
    return row["pre_form"] if phase == "pre" else row["post_form"]


# ---------------------------------------------------------------------------
# Web pages
# ---------------------------------------------------------------------------
@app.get("/")
def home() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/admin")
def admin_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "admin.html")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "message": "The research game server is running."}


# ---------------------------------------------------------------------------
# Participant flow
# ---------------------------------------------------------------------------
@app.post("/api/start")
def start_participant(request: StartRequest) -> dict[str, str]:
    if not request.consent_accepted:
        raise HTTPException(status_code=400, detail="Consent must be accepted before starting.")

    with get_connection() as connection:
        counts = connection.execute(
            "SELECT pre_form, COUNT(*) AS total FROM participants GROUP BY pre_form"
        ).fetchall()
        count_by_form = {row["pre_form"]: row["total"] for row in counts}

        count_a = count_by_form.get("A", 0)
        count_b = count_by_form.get("B", 0)
        if count_a < count_b:
            pre_form = "A"
        elif count_b < count_a:
            pre_form = "B"
        else:
            pre_form = secrets.choice(["A", "B"])
        post_form = "B" if pre_form == "A" else "A"

        participant_code = "P-" + secrets.token_hex(3).upper()
        connection.execute(
            """INSERT INTO participants
               (participant_code, pre_form, post_form, consent_accepted, created_at)
               VALUES (?, ?, ?, ?, ?)""",
            (participant_code, pre_form, post_form, 1, utc_now()),
        )

    return {
        "participant_code": participant_code,
        "pre_form": pre_form,
        "post_form": post_form,
        "message": "Your anonymous session has started.",
    }


@app.get("/api/test/{form_name}")
def get_test_form(form_name: str) -> dict[str, Any]:
    form_name = form_name.upper()
    if form_name not in TEST_FORMS:
        raise HTTPException(status_code=404, detail="That test form does not exist.")

    # Never send correct_answer to the participant's browser.
    safe_items = []
    for item in TEST_FORMS[form_name]:
        safe_items.append({key: value for key, value in item.items() if key != "correct_answer"})
    return {"form_name": form_name, "items": safe_items}


@app.post("/api/answer")
def save_test_answer(request: AnswerRequest) -> dict[str, Any]:
    if request.phase not in ("pre", "post"):
        raise HTTPException(status_code=400, detail="Phase must be 'pre' or 'post'.")
    if not participant_exists(request.participant_code):
        raise HTTPException(status_code=404, detail="Participant code was not found.")

    expected_form = get_assigned_form(request.participant_code, request.phase)
    if request.form_name.upper() != expected_form:
        raise HTTPException(status_code=400, detail="This form is not assigned for this test phase.")

    items = TEST_FORMS[expected_form]
    item = next((candidate for candidate in items if candidate["item_id"] == request.item_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail="Test item was not found.")

    is_correct = int(request.answer_given == item["correct_answer"])
    with get_connection() as connection:
        connection.execute(
            """INSERT INTO answers
               (participant_code, phase, form_name, item_id, item_type, answer_given,
                is_correct, confidence, response_time_ms, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(participant_code, phase, item_id) DO UPDATE SET
                answer_given = excluded.answer_given,
                is_correct = excluded.is_correct,
                confidence = excluded.confidence,
                response_time_ms = excluded.response_time_ms,
                created_at = excluded.created_at""",
            (
                request.participant_code,
                request.phase,
                expected_form,
                item["item_id"],
                item["item_type"],
                request.answer_given,
                is_correct,
                request.confidence,
                request.response_time_ms,
                utc_now(),
            ),
        )

    return {"saved": True, "correct": bool(is_correct)}


@app.get("/api/cases")
def get_game_cases() -> dict[str, Any]:
    return {"cases": [public_case(case) for case in GAME_CASES]}


@app.post("/api/game-event")
def save_game_event(request: GameEventRequest) -> dict[str, bool]:
    if not participant_exists(request.participant_code):
        raise HTTPException(status_code=404, detail="Participant code was not found.")
    if get_case(request.case_id) is None:
        raise HTTPException(status_code=404, detail="Game case was not found.")
    record_event(
        request.participant_code,
        request.case_id,
        request.event_type,
        request.event_value,
        request.response_time_ms,
    )
    return {"saved": True}


@app.post("/api/case-answer")
def submit_case_answer(request: CaseAnswerRequest) -> dict[str, Any]:
    if not participant_exists(request.participant_code):
        raise HTTPException(status_code=404, detail="Participant code was not found.")
    case = get_case(request.case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Game case was not found.")

    correct = request.answer_given == case["correct_answer"]
    record_event(
        request.participant_code,
        request.case_id,
        "case_verdict",
        json.dumps({"answer": request.answer_given, "correct": correct}),
        request.response_time_ms,
    )
    return {
        "correct": correct,
        "correct_answer": case["correct_answer"],
        "feedback": case["feedback"],
        # Attribution/provenance is shown after the player submits a deduction,
        # so required credits do not reveal the answer before the investigation.
        "source_credit": case.get("source_credit"),
        "recovery_required": case["recovery_required"],
    }


@app.post("/api/recovery")
def save_recovery_choices(request: RecoveryRequest) -> dict[str, bool]:
    if not participant_exists(request.participant_code):
        raise HTTPException(status_code=404, detail="Participant code was not found.")
    case = get_case(request.case_id)
    if case is None or not case["recovery_required"]:
        raise HTTPException(status_code=400, detail="This case does not have a recovery branch.")

    allowed_steps = {step["id"] for step in case.get("recovery_steps", [])}
    if not allowed_steps or any(step not in allowed_steps for step in request.selected_steps):
        raise HTTPException(status_code=400, detail="An unknown recovery step was selected for this case.")

    record_event(
        request.participant_code,
        request.case_id,
        "recovery_steps_selected",
        json.dumps(request.selected_steps),
    )
    return {"saved": True}


@app.post("/api/questionnaire")
def save_questionnaire(request: QuestionnaireRequest) -> dict[str, Any]:
    if not participant_exists(request.participant_code):
        raise HTTPException(status_code=404, detail="Participant code was not found.")
    if len(request.sus_answers) != 10 or any(answer < 1 or answer > 5 for answer in request.sus_answers):
        raise HTTPException(status_code=400, detail="Please answer all 10 usability questions using 1 to 5.")

    # Standard SUS calculation: odd items subtract 1; even items subtract from 5.
    adjusted_total = 0
    for index, answer in enumerate(request.sus_answers):
        if index % 2 == 0:  # Questions 1, 3, 5, 7, 9
            adjusted_total += answer - 1
        else:  # Questions 2, 4, 6, 8, 10
            adjusted_total += 5 - answer
    sus_score = adjusted_total * 2.5

    with get_connection() as connection:
        connection.execute(
            """INSERT INTO questionnaires
               (participant_code, sus_answers, sus_score, confusing, helpful, created_at)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(participant_code) DO UPDATE SET
                sus_answers = excluded.sus_answers,
                sus_score = excluded.sus_score,
                confusing = excluded.confusing,
                helpful = excluded.helpful,
                created_at = excluded.created_at""",
            (
                request.participant_code,
                json.dumps(request.sus_answers),
                sus_score,
                request.confusing,
                request.helpful,
                utc_now(),
            ),
        )
    return {"saved": True, "sus_score": sus_score}


# ---------------------------------------------------------------------------
# Researcher dashboard (all endpoints protected by the researcher password)
# ---------------------------------------------------------------------------
@app.get("/api/admin/dashboard")
def admin_dashboard(x_admin_password: str | None = Header(default=None)) -> dict[str, Any]:
    require_admin_password(x_admin_password)

    with get_connection() as connection:
        participants_rows = connection.execute(
            "SELECT * FROM participants ORDER BY created_at"
        ).fetchall()
        answers_rows = connection.execute(
            "SELECT * FROM answers ORDER BY id"
        ).fetchall()
        events_rows = connection.execute(
            "SELECT * FROM game_events ORDER BY id"
        ).fetchall()
        questionnaire_rows = connection.execute(
            "SELECT * FROM questionnaires ORDER BY id"
        ).fetchall()

    participants = [dict(row) for row in participants_rows]
    answers = [dict(row) for row in answers_rows]
    events = [dict(row) for row in events_rows]
    questionnaires = [dict(row) for row in questionnaire_rows]
    q_by_code = {row["participant_code"]: row for row in questionnaires}
    answer_by_participant: dict[str, list[dict[str, Any]]] = {}
    event_by_participant: dict[str, list[dict[str, Any]]] = {}
    for row in answers:
        answer_by_participant.setdefault(row["participant_code"], []).append(row)
    for row in events:
        event_by_participant.setdefault(row["participant_code"], []).append(row)

    participant_summary = []
    completed_count = 0
    main_case_verdict_total = 0
    for participant in participants:
        code = participant["participant_code"]
        p_answers = answer_by_participant.get(code, [])
        p_events = event_by_participant.get(code, [])
        pre_count = sum(1 for a in p_answers if a["phase"] == "pre")
        post_count = sum(1 for a in p_answers if a["phase"] == "post")
        main_case_ids = {e["case_id"] for e in p_events if e["event_type"] == "case_verdict"}
        main_case_count = len(main_case_ids)
        main_case_verdict_total += main_case_count
        questionnaire = q_by_code.get(code)
        is_complete = pre_count >= 8 and main_case_count >= 4 and post_count >= 8 and questionnaire is not None
        if is_complete:
            completed_count += 1
        participant_summary.append({
            "participant_code": code,
            "pre_form": participant["pre_form"],
            "post_form": participant["post_form"],
            "pre_answers": pre_count,
            "post_answers": post_count,
            "main_cases": main_case_count,
            "sus_score": questionnaire["sus_score"] if questionnaire else None,
            "status": "Complete" if is_complete else "In progress",
            "created_at": participant["created_at"],
        })

    total_answers = len(answers)
    pre_answers = [a for a in answers if a["phase"] == "pre"]
    post_answers = [a for a in answers if a["phase"] == "post"]
    pre_accuracy = (100 * sum(a["is_correct"] for a in pre_answers) / len(pre_answers)) if pre_answers else None
    post_accuracy = (100 * sum(a["is_correct"] for a in post_answers) / len(post_answers)) if post_answers else None
    sus_scores = [float(q["sus_score"]) for q in questionnaires]
    mean_sus = sum(sus_scores) / len(sus_scores) if sus_scores else None

    order_a_then_b = sum(1 for p in participants if p["pre_form"] == "A")
    order_b_then_a = sum(1 for p in participants if p["pre_form"] == "B")

    # Item-level summaries: useful for spotting items that everyone or nobody
    # answers correctly. Small pilot counts should be interpreted cautiously.
    groups: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for answer in answers:
        key = (answer["phase"], answer["form_name"], answer["item_id"])
        groups.setdefault(key, []).append(answer)
    lookup = item_lookup()
    item_results = []
    for (phase, form, item_id), rows in sorted(groups.items()):
        item = lookup.get((form, item_id), {})
        attempts = len(rows)
        correct = sum(int(r["is_correct"]) for r in rows)
        item_results.append({
            "phase": phase, "form": form, "item_id": item_id,
            "title": item.get("dossier_title", item_id),
            "item_type": item.get("item_type", "unknown"),
            "attempts": attempts, "correct": correct,
            "accuracy": 100 * correct / attempts if attempts else None,
            "signal": ("All correct — review for possible ease" if correct == attempts and attempts else
                       "None correct — review for possible difficulty" if correct == 0 and attempts else
                       "Mixed responses"),
            "mean_confidence": sum(int(r["confidence"]) for r in rows) / attempts if attempts else None,
            "mean_time_seconds": sum(int(r["response_time_ms"]) for r in rows) / attempts / 1000 if attempts else None,
        })

    type_groups: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for answer in answers:
        key = (answer["phase"], answer["item_type"])
        type_groups.setdefault(key, []).append(answer)
    type_accuracy = []
    for (phase, item_type), rows in sorted(type_groups.items()):
        type_accuracy.append({
            "phase": phase, "item_type": "Image" if item_type == "image" else "Message",
            "accuracy": 100 * sum(int(r["is_correct"]) for r in rows) / len(rows),
            "attempts": len(rows),
        })

    # Aggregate accuracy by form item for the provisional A/B pairing review.
    all_item_stats: dict[tuple[str, str], dict[str, float]] = {}
    for answer in answers:
        key = (answer["form_name"], answer["item_id"])
        stat = all_item_stats.setdefault(key, {"attempts": 0, "correct": 0})
        stat["attempts"] += 1
        stat["correct"] += int(answer["is_correct"])
    matched_pairs = []
    for pair in MATCHED_FORM_PAIRS:
        a = all_item_stats.get(("A", pair["a_item"]), {"attempts": 0, "correct": 0})
        b = all_item_stats.get(("B", pair["b_item"]), {"attempts": 0, "correct": 0})
        a_acc = 100 * a["correct"] / a["attempts"] if a["attempts"] else None
        b_acc = 100 * b["correct"] / b["attempts"] if b["attempts"] else None
        matched_pairs.append({
            **pair, "a_accuracy": a_acc, "b_accuracy": b_acc,
            "difference": (a_acc - b_acc) if a_acc is not None and b_acc is not None else None,
            "a_attempts": int(a["attempts"]), "b_attempts": int(b["attempts"]),
        })

    confidence_groups: dict[int, list[dict[str, Any]]] = {}
    for answer in answers:
        confidence_groups.setdefault(int(answer["confidence"]), []).append(answer)
    confidence_accuracy = []
    for confidence, rows in sorted(confidence_groups.items()):
        correct = sum(int(r["is_correct"]) for r in rows)
        confidence_accuracy.append({
            "confidence": confidence, "answers": len(rows), "correct": correct,
            "accuracy": 100 * correct / len(rows),
        })

    feedback = [{
        "participant_code": q["participant_code"],
        "confusing": q["confusing"], "helpful": q["helpful"],
    } for q in questionnaires]

    return {
        "summary": {
            "participants": len(participants), "completed": completed_count,
            "in_progress": len(participants) - completed_count,
            "completion_rate": (100 * completed_count / len(participants)) if participants else None,
            "answer_records": total_answers, "pre_accuracy": pre_accuracy,
            "post_accuracy": post_accuracy, "main_case_verdicts": main_case_verdict_total,
            "questionnaires": len(questionnaires), "mean_sus": mean_sus,
            "sus_count": len(sus_scores), "order_a_then_b": order_a_then_b,
            "order_b_then_a": order_b_then_a,
        },
        "participants": participant_summary,
        "item_results": item_results,
        "type_accuracy": type_accuracy,
        "matched_pairs": matched_pairs,
        "confidence_accuracy": confidence_accuracy,
        "feedback": feedback,
        "admin_password_is_default": ADMIN_PASSWORD == "change-this-before-deployment",
    }


# ---------------------------------------------------------------------------
# Researcher data export
# ---------------------------------------------------------------------------
@app.get("/api/export")
def export_csv(x_admin_password: str | None = Header(default=None)) -> StreamingResponse:
    require_admin_password(x_admin_password)

    columns = [
        "record_type", "participant_code", "pre_form", "post_form", "consent_accepted",
        "phase", "form_name", "item_id", "item_type", "answer_given", "is_correct",
        "confidence", "response_time_ms", "case_id", "event_type", "event_value",
        "sus_answers", "sus_score", "confusing", "helpful", "created_at",
    ]
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()

    with get_connection() as connection:
        participants = connection.execute("SELECT * FROM participants ORDER BY created_at").fetchall()
        answers = connection.execute("SELECT * FROM answers ORDER BY id").fetchall()
        events = connection.execute("SELECT * FROM game_events ORDER BY id").fetchall()
        questionnaires = connection.execute("SELECT * FROM questionnaires ORDER BY id").fetchall()

    for row in participants:
        writer.writerow({"record_type": "participant", **dict(row)})
    for row in answers:
        writer.writerow({"record_type": "answer", **dict(row)})
    for row in events:
        writer.writerow({"record_type": "game_event", **dict(row)})
    for row in questionnaires:
        writer.writerow({"record_type": "questionnaire", **dict(row)})

    csv_bytes = io.BytesIO(output.getvalue().encode("utf-8-sig"))
    return StreamingResponse(
        csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=research_game_export.csv"},
    )
