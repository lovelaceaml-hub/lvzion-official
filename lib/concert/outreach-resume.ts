// SMTP without a final reply cannot distinguish a timeout from provider
// acceptance. Never infer retry safety from an exception's message/code alone.
export function smtpOutreachDisposition(error: unknown) {
  const code = error && typeof error === 'object' && 'responseCode' in error ? error.responseCode : undefined;
  const command = error && typeof error === 'object' && 'command' in error ? error.command : undefined;
  if ((command === 'RCPT TO' || command === 'DATA') && typeof code === 'number' && Number.isInteger(code)) {
    if (code >= 400 && code < 500) return 'transient_rejection';
    if (code >= 500 && code < 600) return 'terminal_failure';
  }
  return 'uncertain';
}
export type OutreachResolution = Exclude<ReturnType<typeof smtpOutreachDisposition>, 'uncertain'> | 'accepted';

/** Claims only the row about to be sent. A process exit leaves all later rows pending. */
export async function resumeOutreach<T>(io: {
  claimOne(): Promise<T | undefined>;
  deliver(row: T): Promise<boolean>;
  resolve(row: T, result: OutreachResolution): Promise<void>;
  waiting(): Promise<number>;
}, deadline: number, time = Date.now) {
  const tally = {sent:0,failed:0,waiting:0};
  while (time() < deadline) {
    const row = await io.claimOne();
    if (row === undefined) break;
    let disposition: OutreachResolution | 'uncertain';
    try { disposition = await io.deliver(row) ? 'accepted' : 'terminal_failure'; }
    catch (error) { disposition = smtpOutreachDisposition(error); }
    if (disposition === 'uncertain') {
      // Leave sending; a subsequent run must not replay it.
      tally.failed++;
      break; // Do not consume more claims during a potentially systemic outage.
    }
    // If recording acceptance fails, stop this run and leave the row held.
    await io.resolve(row, disposition);
    if (disposition === 'accepted') tally.sent++; else tally.failed++;
  }
  tally.waiting = await io.waiting();
  return tally;
}
