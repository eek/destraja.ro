export type ReportMail = { subject: string; html: string; text: string };

export function billUrl(slug: string): string;
export function targetsText(targets: string[]): string;
export function reportResultEmail(
  bill: { id: string; slug: string },
  entry: { status: 'fixed' | 'rejected'; targets: string[]; claim: string; quote: string; before?: string; after?: string; why?: string; name?: string },
): ReportMail;
export function decisionEmail(billId: string, decision: { status: 'fixed' | 'rejected'; name?: string; why?: string }): ReportMail;
