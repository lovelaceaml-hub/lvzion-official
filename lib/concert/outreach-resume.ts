// SMTP without a final reply cannot distinguish a timeout from provider
// acceptance. Never infer retry safety from an exception's message/code alone.
export function smtpOutreachDisposition(error: unknown) {
  const code = error && typeof error === 'object' && 'responseCode' in error ? error.responseCode : undefined;
  const command = error && typeof error === 'object' && 'command' in error ? error.command : undefined;
  // The plan's daily or monthly limit is used up, and nothing was accepted.
  const reply = error && typeof error === 'object' && 'response' in error ? String(error.response) : '';
  if (typeof code === 'number' && code >= 400 && /quota/i.test(reply) && !/mailbox/i.test(reply)) return 'quota';
  // Sending too fast. A later run tries again.
  if (typeof code === 'number' && code >= 400 && /rate.?limit|too many/i.test(reply)) return 'transient_rejection';
  // The sender was refused, so no recipient was reached.
  if (typeof command === 'string' && /^MAIL FROM/.test(command) && typeof code === 'number' && code >= 400) return 'transient_rejection';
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
  let refused = 0;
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
    if (disposition === 'quota') break; // Back in line. The database holds mass email until the next day.
    if (disposition === 'accepted') { tally.sent++; refused = 0; }
    else {
      tally.failed++;
      if (++refused === 3) break; // Three in a row is the mail service, not the people.
    }
  }
  tally.waiting = await io.waiting();
  return tally;
}
