/** A theme pack: every word a game shows that isn't a rule. Games never name a theme themselves. */
export interface QuestionPair {
  kind: 'number' | 'text';
  /** What most players are asked. */
  ask: string;
  /** What the odd one out is asked. Its answers should pass as answers to `ask`. */
  odd: string;
}

export interface Theme {
  id: string;
  name: string;
  wrongQuestion: QuestionPair[];
  crimes: string[];
  /** `{friend}` becomes another player's name. */
  evidence: string[];
  juryQuestions: string[];
  sentences: string[];
}

/** Lists what is wrong with a theme pack, in words its author can act on. */
export function themeProblems(theme: Theme): string[] {
  const problems: string[] = [];
  const need = (label: string, list: readonly string[], least: number, longest: number) => {
    if (list.length < least) problems.push(`${label}: needs at least ${least}, has ${list.length}`);
    if (new Set(list).size !== list.length) problems.push(`${label}: has repeats`);
    for (const text of list) if (!text.trim() || text.length > longest) problems.push(`${label}: blank or over ${longest} letters: "${text}"`);
  };
  for (const kind of ['number', 'text'] as const) {
    need(`${kind} questions`, theme.wrongQuestion.filter((q) => q.kind === kind).map((q) => q.ask), 8, 90);
  }
  need('odd questions', theme.wrongQuestion.map((q) => q.odd), 16, 90);
  need('crimes', theme.crimes, 5, 90);
  need('evidence', theme.evidence, 12, 40);
  need('jury questions', theme.juryQuestions, 6, 90);
  need('sentences', theme.sentences, 5, 90);
  return problems;
}
