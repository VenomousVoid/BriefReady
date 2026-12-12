import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type {
  AuditItem,
  ExtractResponse,
  MaskResult,
  Question,
} from '../types';

interface BriefContextValue {
  rawText: string;
  setRawText: (text: string) => void;
  maskResult: MaskResult | null;
  setMaskResult: (result: MaskResult | null) => void;
  extractResponse: ExtractResponse | null;
  setExtractResponse: (response: ExtractResponse | null) => void;
  auditItems: AuditItem[];
  setAuditItems: Dispatch<SetStateAction<AuditItem[]>>;
  questions: Question[];
  setQuestions: Dispatch<SetStateAction<Question[]>>;
}

const BriefContext = createContext<BriefContextValue | null>(null);

export function BriefProvider({ children }: { children: ReactNode }) {
  const [rawText, setRawTextState] = useState('');
  const [maskResult, setMaskResult] = useState<MaskResult | null>(null);
  const [extractResponse, setExtractResponse] = useState<ExtractResponse | null>(null);
  const [auditItems, setAuditItems] = useState<AuditItem[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const setRawText = useCallback((text: string) => {
    setRawTextState(text);
    setMaskResult(null);
    setExtractResponse(null);
    setAuditItems([]);
    setQuestions([]);
  }, []);
  const value = useMemo(
    () => ({
      rawText,
      setRawText,
      maskResult,
      setMaskResult,
      extractResponse,
      setExtractResponse,
      auditItems,
      setAuditItems,
      questions,
      setQuestions,
    }),
    [rawText, maskResult, extractResponse, auditItems, questions],
  );

  return <BriefContext.Provider value={value}>{children}</BriefContext.Provider>;
}

export function useBrief() {
  const context = useContext(BriefContext);
  if (!context) {
    throw new Error('useBrief must be used within BriefProvider');
  }
  return context;
}
