import type { TokenType } from '../../../types';

export interface MaskTextOptions {
  enableOptional?: string[];
  enableCues?: boolean;
  enableGazetteer?: boolean;
  customValues?: string[];
  existingTokenMap?: Record<string, string>;
  existingTokens?: string[];
  gazetteer?: Iterable<string>;
}

export interface MaskFinding {
  token: string;
  type: TokenType | 'URL';
  original: string;
  start: number;
  end: number;
  reason?: string;
}

export interface AmbiguousFinding {
  value: string;
  type: 'PERSON';
  start: number;
  end: number;
}

export function isGazetteerLoaded(): boolean;
export function loadGazetteer(): Promise<Set<string>>;

export function maskText(
  text: string,
  options?: MaskTextOptions,
): {
  maskedText: string;
  tokenMap: Record<string, string>;
  tokenReasons: Record<string, string>;
  findings: MaskFinding[];
  ambiguousSuggestions: AmbiguousFinding[];
};
