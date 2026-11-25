// Ce folosesc toate uneltele MCP-ului (worker/mcp-tools.ts pentru proiecte, worker/mcp-acts.ts pentru acte): contextul
// prin care citesc datele, erorile și forma schemelor. Separat, ca cele două fișiere de unelte să nu se importe reciproc.

export type Json = Record<string, unknown>;

export type SemanticHit = { slug: string; text: string | null; where: string | null };
export type SemanticResult = SemanticHit[] | { error: 'limit' | 'down' | 'timeout' | 'bad_response' };

export interface McpContext {
  /** Un fișier de la /date; aruncă DataError dacă nu se poate citi. */
  load<T>(file: string): Promise<T>;
  semantic(query: string, n: number): Promise<SemanticResult>;
  /** Un GET la API-ul actelor (https://acte.destraja.ro/api/…); aruncă ActsError. */
  acts<T>(path: string, query?: Record<string, string | undefined>): Promise<T>;
  /** YYYY-MM-DD la București. */
  today: string;
}

/** Argumente care nu respectă schema publicată: JSON-RPC -32602. */
export class InvalidParams extends Error {}
/** O problemă de domeniu (proiect necunoscut, cursor expirat): rezultat cu isError, ca modelul să se poată corecta. */
export class ToolError extends Error {}
/** Datele nu se pot citi acum: nu e același lucru cu „niciun rezultat”. */
export class DataError extends Error {}

/**
 * Un răspuns al API-ului actelor care nu e 200: not_found și bad_request vin cu mesajul serverului (în română); limit =
 * 429; down = serverul nu răspunde, răspunde prea greu sau dă altceva decât JSON (VM-ul sau tunelul căzut).
 */
export class ActsError extends Error {
  readonly kind: 'not_found' | 'bad_request' | 'limit' | 'down';
  constructor(kind: ActsError['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

export type Prop = {
  type: 'string' | 'integer' | 'boolean';
  description?: string;
  enum?: readonly string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  default?: unknown;
};
export type Schema = { type: 'object'; properties: Record<string, Prop>; required?: string[]; additionalProperties: false };
export const ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
export type Tool = { name: string; title: string; description: string; inputSchema: Schema; annotations: typeof ANNOTATIONS };

/** Un text venit de la utilizator, tăiat înainte să ajungă înapoi într-un mesaj. */
export const echo = (v: unknown) => {
  const s = typeof v === 'string' ? v : (JSON.stringify(v) ?? '');
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
};
