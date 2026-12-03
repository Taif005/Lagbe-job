import type { ScoringConcept } from './interviewScoring'

/**
 * PUBLIC demo question for the landing page.
 *
 * This is an explicitly public sample (its answer key is meant to be seen) so
 * signed-out visitors can try keyword matching without reading the protected
 * question bank. It is scored by the same scoreAnswer() function used in the
 * applicant dashboard. Nothing typed into the demo is saved anywhere.
 */
export const DEMO_QUESTION = {
  question: 'What is React, and why is it used?',
  category: 'react',
  concepts: [
    { id: 'library', label: 'A JavaScript library', weight: 2, keywords: ['javascript library', 'js library', 'ui library', 'library'] },
    { id: 'ui', label: 'Building user interfaces', weight: 2, keywords: ['user interface', 'ui', 'frontend', 'front end', 'web apps', 'views'] },
    { id: 'components', label: 'Reusable components', weight: 2, keywords: ['reusable component', 'component', 'building blocks'] },
    { id: 'updates', label: 'Efficient UI updates when data/state changes', weight: 2, keywords: ['state', 'virtual dom', 're render', 'updates the ui', 'efficiently update', 'declarative'] },
    { id: 'why', label: 'Why teams use it (maintainability / ecosystem)', weight: 1, keywords: ['maintain', 'maintainable', 'easier to manage', 'ecosystem', 'community', 'popular', 'large applications'] },
  ] satisfies ScoringConcept[],
  sampleAnswer:
    'React is a JavaScript library for building user interfaces. Developers split the UI into reusable components, and React efficiently updates the page when the application state changes, using a virtual DOM. Teams use it because components make large applications easier to maintain, and it has a big ecosystem and community.',
  /** A realistic partial answer used to show what the feedback looks like before the visitor tries. */
  exampleAnswer: 'React is a JavaScript library made by Meta. You build pages out of small components that can be reused.',
}
