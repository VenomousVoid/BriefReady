export interface DetailsRouteState {
  hasAnalysis: boolean;
  questionsLoaded: boolean;
  questionCount: number;
  pendingQuestionCount: number;
  briefComplete: boolean;
  mergeInProgress: boolean;
}

export function shouldShowDetails({
  hasAnalysis,
  questionsLoaded,
  questionCount,
  pendingQuestionCount,
  briefComplete,
  mergeInProgress,
}: DetailsRouteState): boolean {
  return hasAnalysis &&
    questionsLoaded &&
    !mergeInProgress &&
    pendingQuestionCount === 0 &&
    (questionCount > 0 || briefComplete);
}
