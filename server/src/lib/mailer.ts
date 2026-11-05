import type { Config } from '../config.ts';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export type Mailer = (mail: Mail) => Promise<void>;

/** Sends through Resend when a key is set. In development it prints to the console. */
export function createMailer(config: Config): Mailer {
  if (config.mail.provider === 'console') {
    return async ({ to, subject, text }) => {
      if (config.env !== 'test') console.log(`\n[mail] to ${to}\n${subject}\n${text}\n`);
    };
  }
  return async ({ to, subject, text }) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.mail.resendApiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ from: config.mail.from, to, subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Mail provider returned ${response.status}`);
  };
}
