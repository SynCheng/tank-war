export interface EmailSendResult {
  sent: boolean;
  devPreviewLink?: string;
}

export interface Mailer {
  sendVerificationEmail(to: string, verifyUrl: string, username: string): Promise<EmailSendResult>;
  sendPasswordResetEmail(to: string, resetUrl: string, username: string): Promise<EmailSendResult>;
}

/**
 * Pluggable Resend HTTP API mailer with graceful degradation when unconfigured.
 * Never throws or blocks registration, login, or gameplay when email service is offline.
 */
export function createMailer(opts?: {
  resendApiKey?: string;
  fromAddress?: string;
  devExposeLinks?: boolean;
}): Mailer {
  const apiKey = opts?.resendApiKey?.trim();
  const from = opts?.fromAddress?.trim() || 'Tank War <noreply@tankwar.bond>';
  const devExposeLinks = Boolean(opts?.devExposeLinks);

  const dispatch = async (
    to: string,
    subject: string,
    html: string,
    link: string,
  ): Promise<EmailSendResult> => {
    if (!apiKey) {
      console.log(`[Tank War Mailer - Dev Fallback] To: ${to} | Subject: ${subject} | Link: ${link}`);
      return { sent: false, ...(devExposeLinks ? { devPreviewLink: link } : {}) };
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
        console.error(`[Tank War Mailer] Resend HTTP ${res.status}`);
        return { sent: false };
      }
      return { sent: true };
    } catch (err) {
      console.error('[Tank War Mailer] Network error:', err);
      return { sent: false };
    }
  };

  return {
    async sendVerificationEmail(to, verifyUrl, username) {
      return dispatch(
        to,
        '坦克大战 · 验证找回邮箱',
        `<p>你好，<strong>${username}</strong>：</p><p>请点击下方链接完成找回邮箱验证（15 分钟内有效，单次使用）：</p><p><a href="${verifyUrl}">${verifyUrl}</a></p>`,
        verifyUrl,
      );
    },
    async sendPasswordResetEmail(to, resetUrl, username) {
      return dispatch(
        to,
        '坦克大战 · 重置账号密码',
        `<p>你好，<strong>${username}</strong>：</p><p>我们收到了你的密码重置请求，请点击下方链接设置新密码（15 分钟内有效，单次使用）：</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>如果这不是你的操作，请忽略此邮件。</p>`,
        resetUrl,
      );
    },
  };
}
