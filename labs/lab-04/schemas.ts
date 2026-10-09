import * as z from 'zod';

// Define the schema for an individual flashcard.
export const flashcardSchema = z.object({
application: z.string().describe(
'A 1-2 sentence real-world scenario where this concept is used or required.'
),
challenge: z.string().describe(
'A specific problem to solve within the application scenario.'
),
answer: z.string().describe(
'The correct solution to the challenge with a brief explanation. Expand all acronyms.'
),
evidence: z.string().describe(
'A direct quote from the source notes that supports the answer.'
),
misconception: z.string().describe(
'A misconception a student might make, written as a direct quote of what they might say.'
),
correction: z.string().describe(
'An explanation of why the misconception is wrong, citing facts from the source notes.'
),
});

// Define the schema for the complete API response.
export const flashcardsResponseSchema = z.object({
flashcards: z.array(flashcardSchema).describe(
'A list of flashcard objects generated from the source notes.'
),
});

// Infer TypeScript types directly from the schemas.
export type Flashcard = z.infer<typeof flashcardSchema>;
export type FlashcardsResponse = z.infer<typeof flashcardsResponseSchema>;