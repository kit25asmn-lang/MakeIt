from datetime import datetime, timezone
from email.message import EmailMessage
import json
import smtplib
import socket
import ssl
from typing import Any, Dict
import urllib.error
import urllib.request

from config import (
    DEV_OUTBOX_DIR,
    RESEND_API_KEY,
    RESEND_FROM,
    SMTP_FROM,
    SMTP_HOST,
    SMTP_PASSWORD,
    SMTP_PORT,
    SMTP_USER,
)


def is_resend_configured() -> bool:
    return bool(RESEND_API_KEY)


def is_smtp_configured() -> bool:
    return bool(SMTP_HOST and SMTP_USER and SMTP_PASSWORD)


def _send_via_resend(
    *,
    recipient_email: str,
    subject: str,
    plain_body: str,
    html_body: str,
) -> Dict[str, Any]:
    """Send email over HTTPS (port 443) via Resend API — works on Railway/Render where SMTP ports are blocked."""
    payload = json.dumps(
        {
            "from": RESEND_FROM or "MakeIt Studio <onboarding@resend.dev>",
            "to": [recipient_email],
            "subject": subject,
            "text": plain_body,
            "html": html_body,
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {RESEND_API_KEY}",
            "Content-Type": "application/json",
            "User-Agent": "MakeIt-Studio/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            if resp.status >= 400:
                raise RuntimeError(f"Resend HTTP {resp.status}: {body}")
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Resend API error ({exc.code}): {err_body}") from exc

    return {
        "delivery": "resend",
        "sent": True,
        "detail": f"Verification email sent to {recipient_email}. Check your inbox for the 6-digit code or link.",
    }


def _resolve_ipv4_host(host: str, port: int) -> str:
    """Resolve IPv4 address explicitly so containers without IPv6 routing avoid [Errno 101]."""
    try:
        infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
        if infos:
            return infos[0][4][0]
    except OSError:
        pass
    return host


class _IPv4SMTP(smtplib.SMTP):
    """SMTP client that connects via IPv4 while preserving original hostname for TLS SNI/cert validation."""

    def _get_socket(self, host, port, timeout):
        ipv4 = _resolve_ipv4_host(host, port)
        return socket.create_connection((ipv4, port), timeout, self.source_address)


class _IPv4SMTP_SSL(smtplib.SMTP_SSL):
    """SMTP_SSL client that connects via IPv4 while preserving original hostname for TLS SNI/cert validation."""

    def _get_socket(self, host, port, timeout):
        ipv4 = _resolve_ipv4_host(host, port)
        raw = socket.create_connection((ipv4, port), timeout, self.source_address)
        return self.context.wrap_socket(raw, server_hostname=host)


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

    # 1. Prefer HTTPS Email API (Resend, port 443) when configured — never blocked by Railway/Render SMTP firewalls
    if is_resend_configured():
        return _send_via_resend(
            recipient_email=recipient_email,
            subject=subject,
            plain_body=plain_body,
            html_body=html_body,
        )

    # 2. Local fallback when neither Resend nor SMTP is configured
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
                "Email provider is not configured yet. Verification email was saved privately "
                "to backend/storage/dev_outbox/latest_admin_verify.txt (and printed in the backend terminal). "
                "Add RESEND_API_KEY (recommended on Railway) or SMTP_USER/SMTP_PASSWORD to deliver real emails."
            ),
        }

    # 3. Direct SMTP delivery (with IPv4 fallback for containers without IPv6 routing)
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = SMTP_FROM or SMTP_USER
    msg["To"] = recipient_email
    msg.set_content(plain_body)
    msg.add_alternative(html_body, subtype="html")

    context = ssl.create_default_context()
    if SMTP_PORT == 465:
        with _IPv4SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=15, context=context) as smtp:
            smtp.login(SMTP_USER, SMTP_PASSWORD)
            smtp.send_message(msg)
    else:
        with _IPv4SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as smtp:
            smtp.ehlo()
            smtp.starttls(context=context)
            smtp.ehlo()
            smtp.login(SMTP_USER, SMTP_PASSWORD)
            smtp.send_message(msg)

    return {
        "delivery": "smtp",
        "sent": True,
        "detail": f"Verification email sent to {recipient_email}. Check your inbox for the 6-digit code or link.",
    }
