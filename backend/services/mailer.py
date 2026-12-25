from datetime import datetime, timezone
from email.message import EmailMessage
import smtplib
from typing import Any, Dict

from config import (
    DEV_OUTBOX_DIR,
    SMTP_FROM,
    SMTP_HOST,
    SMTP_PASSWORD,
    SMTP_PORT,
    SMTP_USER,
)


def is_smtp_configured() -> bool:
    return bool(SMTP_HOST and SMTP_USER and SMTP_PASSWORD)


def send_admin_verification_email(
    recipient_email: str,
    code: str,
    verify_url: str,
    requested_ip: str = "unknown",
    ttl_minutes: int = 10,
) -> Dict[str, Any]:
    """
    Sends a real single-use admin login verification email (6-digit code + one-click magic link)
    via configured SMTP (e.g. Gmail SMTP with an App Password).

    When SMTP_USER / SMTP_PASSWORD are not yet configured locally, writes the exact email
    preview privately to backend/storage/dev_outbox/latest_admin_verify.txt instead of
    silently faking email delivery or leaking codes in HTTP API responses.
    """
    subject = f"MakeIt Studio — Verify Admin Login ({code})"
    plain_body = (
        f"MakeIt Private Studio — Admin Login Verification\n"
        f"================================================\n\n"
        f"Someone entered your admin email ({recipient_email}) to sign in to MakeIt Private Studio.\n\n"
        f"Your 6-digit verification code:\n"
        f"  {code}\n\n"
        f"Or verify in one click:\n"
        f"  {verify_url}\n\n"
        f"This code and link expire in {ttl_minutes} minutes and can only be used once.\n"
        f"Request IP: {requested_ip}\n\n"
        f"If you did not request this login, simply ignore this email — your dashboard remains locked.\n"
    )

    html_body = f"""<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#0A0B0E;color:#F5F6F3;font-family:system-ui,-apple-system,Segoe UI,sans-serif;">
    <div style="max-width:480px;margin:0 auto;background:#14161B;border:1px solid #282C36;border-radius:10px;padding:28px;">
      <p style="margin:0 0 8px;font-size:12px;color:#9BA2B0;font-weight:600;letter-spacing:0.04em;">MAKEIT PRIVATE STUDIO</p>
      <h1 style="margin:0 0 12px;font-size:22px;line-height:1.2;color:#FFFFFF;">Verify admin sign-in</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.55;color:#C5CAD4;">
        Enter this 6-digit code on the MakeIt login prompt to unlock your private studio dashboard:
      </p>
      <div style="background:#0A0B0E;border:1px solid #2D323E;border-radius:8px;padding:18px;text-align:center;margin:0 0 20px;">
        <span style="font-size:32px;font-weight:800;letter-spacing:0.24em;color:#FFFFFF;">{code}</span>
      </div>
      <div style="text-align:center;margin:0 0 22px;">
        <a href="{verify_url}" style="display:inline-block;padding:12px 24px;background:#1F4BFF;color:#FFFFFF;text-decoration:none;border-radius:999px;font-size:14px;font-weight:700;">
          Verify &amp; open admin dashboard
        </a>
      </div>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#8E95A3;">
        Expires in {ttl_minutes} minutes &bull; Single-use &bull; IP: {requested_ip}<br/>
        If you didn't request this login, you can safely ignore this message.
      </p>
    </div>
  </body>
</html>"""

    # Always write a clean local audit preview when SMTP is not configured
    if not is_smtp_configured():
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        outbox_payload = (
            f"To: {recipient_email}\n"
            f"Subject: {subject}\n"
            f"Generated-At-UTC: {ts}\n\n"
            f"{plain_body}"
        )
        latest_path = DEV_OUTBOX_DIR / "latest_admin_verify.txt"
        latest_path.write_text(outbox_payload, encoding="utf-8")
        print(
            f"\n[MakeIt Admin Email Verification — Local Outbox]\n"
            f"  To:   {recipient_email}\n"
            f"  Code: {code}\n"
            f"  Link: {verify_url}\n"
            f"  File: {latest_path}\n",
            flush=True,
        )
        return {
            "delivery": "dev_outbox",
            "sent": False,
            "outbox_file": "backend/storage/dev_outbox/latest_admin_verify.txt",
            "detail": (
                "SMTP is not configured in backend/.env yet. Verification email was saved privately "
                "to backend/storage/dev_outbox/latest_admin_verify.txt (and printed in the backend terminal). "
                "Add SMTP_USER and a Gmail App Password in backend/.env to deliver real emails to Gmail."
            ),
        }

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = SMTP_FROM or SMTP_USER
    msg["To"] = recipient_email
    msg.set_content(plain_body)
    msg.add_alternative(html_body, subtype="html")

    if SMTP_PORT == 465:
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=15) as smtp:
            smtp.login(SMTP_USER, SMTP_PASSWORD)
            smtp.send_message(msg)
    else:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as smtp:
            smtp.ehlo()
            smtp.starttls()
            smtp.ehlo()
            smtp.login(SMTP_USER, SMTP_PASSWORD)
            smtp.send_message(msg)

    return {
        "delivery": "smtp",
        "sent": True,
        "detail": f"Verification email sent to {recipient_email}. Check your inbox for the 6-digit code or link.",
    }
