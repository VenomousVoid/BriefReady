export type TokenType =
  | 'PERSON' | 'PHONE' | 'EMAIL' | 'UPI'
  | 'COMPANY' | 'AMOUNT' | 'ADDRESS' | 'LINK'
  | 'PAN' | 'AADHAAR' | 'CARD' | 'GSTIN' | 'IFSC' | 'CUSTOM';

export interface MaskSuggestion { start: number; end: number; value: string; type: TokenType; reason?: string; }

export interface MaskResult {
  maskedText: string;
  tokenMap: Record<string, string>; // "[[PHONE_1]]" -> original. Never sent to the server.
  tokenReasons?: Record<string, string>; // UI hint only; never sent to the server.
  suggestions: MaskSuggestion[];    // offsets in the original text
  ambiguousSuggestions?: MaskSuggestion[]; // unmasked ambiguous words the user can accept
}

export interface ExtractRequest { maskedText: string; }

export type ProjectType = 'website' | 'app' | 'logo' | 'generic';
export type Category = 'deliverable' | 'feature' | 'constraint' | 'date' | 'responsibility';

export interface ExtractedItem {
  id: string;
  category: Category;
  field: string;   // matches a checklist field id, or "other"
  text: string;
  quote: string;   // exact words from maskedText
  unclear: boolean;
}

export interface ExtractResponse { projectType: ProjectType; items: ExtractedItem[]; }

export type Label = 'Confirmed' | 'Unclear' | 'Missing' | 'Assumed';
export type Source = 'request' | 'client_reply' | 'user' | 'checklist';

export interface AuditItem {
  id: string;
  field: string;
  title: string;
  label: Label;
  value?: string;
  quote?: string;
  source: Source;
  deferred?: boolean;
  previousLabel?: Label;
  previousValue?: string;
  previousSource?: Source;
}

export type Tier = 'must' | 'should' | 'assume';

export interface Question {
  id: string;
  fieldId: string;
  text: string;
  options: string[]; // UI always adds "Other" and "Not sure"
  tier: Tier;
  assumption?: string;
  answer?: string;
  suggestedDate?: string;
  suggestedDateLabel?: string;
}
