export interface EmailSendResult {
  sent: boolean;
  disabled?: boolean;
  devPreviewLink?: string;
}

export interface Mailer {
  readonly isConfigured: boolean;
  readonly devExposeLinks: boolean;
  sendVerificationEmail(to: string, verifyUrl: string, username: string): Promise<EmailSendResult>;
  sendPasswordResetEmail(to: string, resetUrl: string, username: string): Promise<EmailSendResult>;
}

/**
 * Pluggable Resend HTTP API mailer.
 * - Production (`devExposeLinks = false`) with no API key: NEVER logs or returns plaintext verification/reset links.
 * - Explicit local dev/test (`devExposeLinks = true`) with no API key: returns `devPreviewLink` for local testing.
 */
export function createMailer(opts?: {
  resendApiKey?: string;
  fromAddress?: string;
  devExposeLinks?: boolean;
}): Mailer {
  const apiKey = opts?.resendApiKey?.trim();
  const from = opts?.fromAddress?.trim() || 'Tank War <noreply@tankwar.bond>';
  const devExposeLinks = Boolean(opts?.devExposeLinks);
  const isConfigured = Boolean(apiKey);

  const dispatch = async (
    purpose: 'verify_email' | 'reset_password',
    to: string,
    subject: string,
    html: string,
    link: string,
  ): Promise<EmailSendResult> => {
    if (!apiKey) {
      if (devExposeLinks) {
        console.log(`[Tank War Mailer - Dev Preview] purpose=${purpose} | link=${link}`);
        return { sent: false, devPreviewLink: link };
      }
      // Production safety (S5): NEVER write plaintext links or recipient addresses to logs when unconfigured
      console.warn(`[Tank War Mailer] Email delivery disabled (RESEND_API_KEY missing) | purpose=${purpose}`);
      return { sent: false, disabled: true };
    }
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html }),
      });
      if (!res.ok) {
        console.error(`[Tank War Mailer] Resend HTTP ${res.status} | purpose=${purpose}`);
        return { sent: false };
      }
      return { sent: true };
    } catch (err) {
      console.error(
        `[Tank War Mailer] Network error | purpose=${purpose}:`,
        err instanceof Error ? err.message : String(err),
      );
      return { sent: false };
    }
  };

  return {
    isConfigured,
    devExposeLinks,
    async sendVerificationEmail(to, verifyUrl, username) {
      return dispatch(
        'verify_email',
        to,
        '坦克大战 · 验证找回邮箱',
        `<p>你好，<strong>${username}</strong>：</p><p>请点击下方链接完成找回邮箱验证（15 分钟内有效，单次使用）：</p><p><a href="${verifyUrl}">${verifyUrl}</a></p>`,
        verifyUrl,
      );
    },
    async sendPasswordResetEmail(to, resetUrl, username) {
      return dispatch(
        'reset_password',
        to,
        '坦克大战 · 重置账号密码',
        `<p>你好，<strong>${username}</strong>：</p><p>我们收到了你的密码重置请求，请点击下方链接设置新密码（15 分钟内有效，单次使用）：</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>如果这不是你的操作，请忽略此邮件。</p>`,
        resetUrl,
      );
    },
  };
}
