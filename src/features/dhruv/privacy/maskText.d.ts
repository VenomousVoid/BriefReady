import type { TokenType } from '../../../types';

export interface MaskTextOptions {
  enableOptional?: string[];
  customValues?: string[];
  existingTokenMap?: Record<string, string>;
  existingTokens?: string[];
}

export interface MaskFinding {
  token: string;
  type: TokenType | 'URL';
  original: string;
  start: number;
  end: number;
}

export function maskText(
  text: string,
  options?: MaskTextOptions,
): {
  maskedText: string;
  tokenMap: Record<string, string>;
  findings: MaskFinding[];
};
