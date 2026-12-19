export function isEmailDeliveryConfigured(): boolean {
  return Boolean((process.env['RESEND_API_KEY'] || '').trim() && (process.env['EMAIL_FROM'] || '').trim());
}

async function sendEmailViaResend(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<boolean> {
  const apiKey = (process.env['RESEND_API_KEY'] || '').trim();
  const from = (process.env['EMAIL_FROM'] || '').trim();
  if (!apiKey || !from) return false;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.warn(`Email delivery skipped or rejected by provider (HTTP ${res.status}).`);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Email delivery error:', err instanceof Error ? err.message : 'unknown');
    return false;
  }
}

export async function sendVerificationEmail(to: string, code: string, lang: 'ar' | 'en' = 'ar'): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) return false;
  const subject = lang === 'ar' ? 'CSPORTS – رمز توثيق البريد الإلكتروني' : 'CSPORTS – Verify Your Email Address';
  const text =
    lang === 'ar'
      ? `رمز توثيق بريدك الإلكتروني في منصة CSPORTS هو: ${code}`
      : `Your CSPORTS email verification code is: ${code}`;
  const html = `<div style="font-family:sans-serif;padding:24px;background:#090D16;color:#F8FAFC;border-radius:12px;">
    <h2 style="color:#10B981;margin:0 0 12px;">CSPORTS</h2>
    <p style="margin:0 0 16px;">${text}</p>
    <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:12px 16px;background:#111827;border-radius:8px;display:inline-block;">${code}</div>
  </div>`;
  return sendEmailViaResend({ to, subject, html, text });
}

export async function sendPasswordResetEmail(to: string, code: string, lang: 'ar' | 'en' = 'ar'): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) return false;
  const subject = lang === 'ar' ? 'CSPORTS – استعادة كلمة المرور' : 'CSPORTS – Password Reset Code';
  const text =
    lang === 'ar'
      ? `رمز استعادة كلمة المرور لحسابك في CSPORTS هو: ${code} (صالح لمدة 15 دقيقة).`
      : `Your CSPORTS password reset code is: ${code} (expires in 15 minutes).`;
  const html = `<div style="font-family:sans-serif;padding:24px;background:#090D16;color:#F8FAFC;border-radius:12px;">
    <h2 style="color:#10B981;margin:0 0 12px;">CSPORTS</h2>
    <p style="margin:0 0 16px;">${text}</p>
    <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:12px 16px;background:#111827;border-radius:8px;display:inline-block;">${code}</div>
  </div>`;
  return sendEmailViaResend({ to, subject, html, text });
}
