import type { Question } from './types';

// Lesson practice questions were often written with the right answer in the same place, so the options are shown in a
// fresh order each time a lesson is opened. A question keeps its written order when its wording depends on that order:
// the explanation names an option by letter ("Option C", "sudo (A)"), or an option points at the others
// ("All of the above", "Both A and B"). P(A) and similar maths is not a reference to an option.
const LETTER_REFERENCE = /(?<![\w)|])\([A-H]\)|\b(?:options?|answers?|choices?) \(?[A-H]\b/i;
const OPTION_REFERENCE = /^(?:all|none|both|neither|any) (?:of )?(?:the above|these|the following)\b|\bthe above\b|^(?:both|neither) [A-H] (?:and|nor) [A-H]\b|^[A-H] (?:and|or) [A-H]\b/i;
const plain = (html = '') => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function keepsWrittenOrder(question: Question): boolean {
  return LETTER_REFERENCE.test(`${plain(question.question)} ${plain(question.explanation)}`)
    || question.options.some(option => OPTION_REFERENCE.test(plain(option.text)));
}

// Positions of the options in the order to show them. random returns a number from 0 up to, but not including, 1.
export function optionOrder(question: Question, random: () => number = Math.random): number[] {
  const order = question.options.map((_, index) => index);
  if (keepsWrittenOrder(question)) return order;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
