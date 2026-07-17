"""
AquaPredict — Notification Engine
===================================
Handles real email delivery via SMTP and SMS via Twilio (optional).
All credentials are read from environment variables — never hardcoded.

Environment variables:
  Email (SMTP):
    SMTP_HOST       — e.g. smtp.gmail.com
    SMTP_PORT       — e.g. 587
    SMTP_USER       — sender email address
    SMTP_PASS       — app password (not your login password)

  SMS (Twilio — optional):
    TWILIO_SID      — Account SID
    TWILIO_TOKEN    — Auth Token
    TWILIO_FROM     — Twilio phone number e.g. +1234567890
"""

import os
import smtplib
import logging
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import Optional

logger = logging.getLogger("aquapredict.notifier")


# ── SMTP config from env ──────────────────────────────────────────────────────
SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")

# ── Twilio config from env ────────────────────────────────────────────────────
TWILIO_SID   = os.environ.get("TWILIO_SID", "")
TWILIO_TOKEN = os.environ.get("TWILIO_TOKEN", "")
TWILIO_FROM  = os.environ.get("TWILIO_FROM", "")


def _smtp_configured() -> bool:
    return bool(SMTP_HOST and SMTP_USER and SMTP_PASS)


def _twilio_configured() -> bool:
    return bool(TWILIO_SID and TWILIO_TOKEN and TWILIO_FROM)


def send_email(to_address: str, subject: str, body_html: str) -> dict:
    """
    Send an HTML email via SMTP.
    Returns { success, message }.
    """
    if not _smtp_configured():
        return {
            "success": False,
            "message": "SMTP not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS environment variables.",
            "setup_required": True,
        }

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"]    = SMTP_USER
        msg["To"]      = to_address

        # Plain text fallback
        plain = body_html.replace("<br>", "\n").replace("<strong>", "").replace("</strong>", "")
        msg.attach(MIMEText(plain, "plain"))
        msg.attach(MIMEText(body_html, "html"))

        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as server:
            server.ehlo()
            server.starttls()
            server.login(SMTP_USER, SMTP_PASS)
            server.sendmail(SMTP_USER, to_address, msg.as_string())

        logger.info(f"Email sent to {to_address}: {subject}")
        return {"success": True, "message": f"Email delivered to {to_address}"}

    except smtplib.SMTPAuthenticationError:
        return {"success": False, "message": "SMTP authentication failed. Check SMTP_USER and SMTP_PASS."}
    except smtplib.SMTPConnectError:
        return {"success": False, "message": f"Cannot connect to SMTP server {SMTP_HOST}:{SMTP_PORT}."}
    except Exception as e:
        logger.error(f"Email error: {e}")
        return {"success": False, "message": str(e)}


def send_sms(to_number: str, body: str) -> dict:
    """
    Send an SMS via Twilio.
    Returns { success, message }.
    """
    if not _twilio_configured():
        return {
            "success": False,
            "message": "Twilio not configured. Set TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM environment variables.",
            "setup_required": True,
        }

    try:
        from twilio.rest import Client
        client = Client(TWILIO_SID, TWILIO_TOKEN)
        message = client.messages.create(body=body, from_=TWILIO_FROM, to=to_number)
        logger.info(f"SMS sent to {to_number}: SID={message.sid}")
        return {"success": True, "message": f"SMS delivered to {to_number} (SID: {message.sid})"}
    except ImportError:
        return {
            "success": False,
            "message": "Twilio library not installed. Run: pip install twilio",
            "setup_required": True,
        }
    except Exception as e:
        logger.error(f"SMS error: {e}")
        return {"success": False, "message": str(e)}


def get_config_status() -> dict:
    """Returns which notification channels are configured."""
    return {
        "email": {
            "configured": _smtp_configured(),
            "host": SMTP_HOST or None,
            "user": SMTP_USER or None,
            "instructions": "Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS environment variables. "
                            "For Gmail: use smtp.gmail.com:587 with an App Password.",
        },
        "sms": {
            "configured": _twilio_configured(),
            "from_number": TWILIO_FROM or None,
            "instructions": "Set TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM environment variables. "
                            "Sign up at twilio.com for a free trial number.",
        },
    }
