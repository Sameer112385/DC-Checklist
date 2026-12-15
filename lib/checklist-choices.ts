export const defaultChoices = [
  {status: 'Normal', label: 'Normal'},
  {status: 'FAULTY', label: 'Faulty'},
  {status: 'Under Maintenance', label: 'Under Maintenance'},
  {status: 'Not applicable', label: 'Not applicable'},
] as const;

export type ChecklistChoice = {status: string; label: string};

export function checklistChoices(item?: {choices?: ChecklistChoice[]}) {
  return item?.choices ?? defaultChoices;
}

export function readChoices(input: unknown): ChecklistChoice[] | null {
  if (!Array.isArray(input) || input.length < 4 || input.length > 16) return null;
  const seen = new Set<string>();
  const result: ChecklistChoice[] = [];
  for (const entry of input) {
    const label = typeof entry?.label === 'string' ? entry.label.trim() : '';
    const key = label.toLowerCase();
    if (!label || label.length > 60 || seen.has(key) || key === 'select status' ||
        key === 'high temperature warning' || key === 'high temperature critical' ||
        !defaultChoices.some(choice => choice.status === entry.status)) return null;
    if (result.length < 4 && defaultChoices[result.length].status !== entry.status) return null;
    seen.add(key);
    result.push({status: entry.status, label});
  }
  return result;
}

export function savedChoiceLabel(answer: {status?: string; choice?: string; choiceStatus?: string}, status?: string) {
  return (!status || status === answer.status) && answer.choiceStatus === answer.status && answer.choice
    ? answer.choice : status || answer.status || '';
}
