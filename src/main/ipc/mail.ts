/**
 * Handlers IPC do domínio `mail` (F6): e-mail (`mail:*`) e o botão Testar das integrações (`integr:test`).
 * Mesmo comportamento de main.js:2415-2423 do 4.9.8.
 */
import type { EmailService } from '../services/email';
import type { IntegrationsService } from '../services/integrations';
import type { IpcRegistry } from './register';

export function registerMailIpc(
  reg: IpcRegistry,
  d: { email: EmailService; integrations: IntegrationsService },
): void {
  reg.handle('integr:test', (_e, kind, arg) => d.integrations.test(kind, arg));
  reg.handle('mail:connect', (_e, o) =>
    d.email.connect((o || {}) as Parameters<EmailService['connect']>[0]),
  );
  reg.handle('mail:disconnect', () => {
    d.email.disconnect();
    return true;
  });
  reg.handle('mail:status', () => d.email.status());
}
