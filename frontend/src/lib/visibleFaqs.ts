import type { PublicFAQ } from '../types/api';
import type { Lang } from './i18n';

export function visibleFaqs(items: PublicFAQ[] | undefined, lang: Lang) {
  return (items ?? []).flatMap(item => {
    const en = [item.questionEn, item.answerEn];
    const pair = lang === 'mr' ? [item.questionMr, item.answerMr]
      : lang === 'hi' ? [item.questionHi, item.answerHi] : en;
    const localized = pair.every(value => value?.trim());
    const [question, answer] = localized ? pair : en;
    if (!question?.trim() || !answer?.trim()) return [];
    return [{ id: item.id, question: question.trim(), answer: answer.trim(), language: localized ? lang : 'en' }];
  });
}
