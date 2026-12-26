import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContentBlock } from '../../course-app/LessonBlocks';
import { keepsWrittenOrder, optionOrder } from '../../course-app/option-order';
import type { Block, Question } from '../../course-app/types';

const question = (texts: string[], explanation = 'Because it is.', text = '<p>Which one?</p>', right = 0): Question => ({
  id: 'q1', question: text, explanation, options: texts.map((value, i) => ({ id: 'ABCD'[i], text: value, isCorrect: i === right })),
}) as Question;
const four = ['north', 'south', 'east', 'west'];
const shown = () => screen.getAllByRole('radio').map(radio => radio.closest('label')!.textContent);
afterEach(() => vi.restoreAllMocks());

describe('practice option order', () => {
  it('shows every option once and spreads the right answer over all places', () => {
    const places = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) {
      const order = optionOrder(question(four));
      expect([...order].sort()).toEqual([0, 1, 2, 3]);
      places[order.indexOf(0)]++;
    }
    places.forEach(count => expect(count).toBeGreaterThan(800));
  });

  it.each([
    ['an explanation that names options in brackets', question(four, 'src holds what you wrote (C). build (A) and log (D) are produced.')],
    ['an explanation that says Option C', question(four, 'Only option C makes a claim.')],
    ['All of the above', question(['one', 'two', 'three', 'All of the above'])],
    ['None of these', question(['one', 'two', 'three', '<p>None of these</p>'])],
    ['Both A and B', question(['one', 'two', 'Both A and B work', 'four'])],
  ])('keeps the written order for %s', (_name, item) => {
    expect(keepsWrittenOrder(item)).toBe(true);
    expect(optionOrder(item, () => 0)).toEqual([0, 1, 2, 3]);
  });

  it.each([
    question(four, 'P(A|B) = P(A ∩ B) / P(B), so P(A) falls.'),
    question(['A and B are independent', 'south', 'east', 'All entries below 1'].map((t, i) => i === 0 ? 'Events A and B are independent' : t)),
    question(four, 'De Morgan: NOT(A AND B) = NOT(A) OR NOT(B).'),
  ])('still mixes questions that only use letters as maths', item => {
    expect(keepsWrittenOrder(item)).toBe(false);
  });

  it('marks the right answer after mixing, and keeps the order while the learner answers', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<ContentBlock block={{ id: 'b', type: 'quiz', content: { questions: [question(four)] } } as unknown as Block} />);
    const before = shown();
    expect(before).toEqual(['south', 'east', 'west', 'north']);
    fireEvent.click(screen.getByLabelText('south'));
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(screen.getByRole('status')).toHaveTextContent('Not quite');
    expect(screen.getByLabelText('north').closest('label')).toHaveClass('correct-answer');
    fireEvent.click(screen.getByLabelText('north'));
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(within(screen.getByRole('status')).getByText('Correct.')).toBeInTheDocument();
    expect(shown()).toEqual(before);
  });
});
