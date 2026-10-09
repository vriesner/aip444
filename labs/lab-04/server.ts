import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { timing } from 'hono/timing';
import { logger } from 'hono/logger';
import { zValidator } from '@hono/zod-validator';
import * as z from 'zod';

// NOTE: you will implement this code in the steps below...
import { generateFlashcards } from './flashcard-generator.js';

const app = new Hono();

// Register middleware 
// The logger middleware logs incoming requests and the timing middleware measures the time taken to process each request.
// The cors middleware adds CORS headers to the responses for API routes, allowing cross-origin requests.
// The logger and timing middleware are applied globally to all routes, while the cors middleware is applied only to routes that match the pattern '/api/*'.
// The order of middleware registration is important, as it determines the sequence in which they are executed for each request.
app.use(logger(), timing());
app.use('/api/*', cors());

// Define the schema for validating the request body using Zod
// The schema requires a 'notes' field of type string and a 'cards' field of type number
// The 'notes' field must be a non-empty string, and the 'cards' field is optional but will default to 3 if not provided.
const generateSchema = z.object({
  notes: z.string().min(1, "Field 'notes' is required."),
  cards: z.number().optional().default(3),
});

// Define the API route for generating flashcards
// The route expects a POST request with a JSON body containing 'notes' and an optional 'cards' field.
app.post('/api/generate', 
  zValidator('json', generateSchema), // zValidator is used to validate the request body against the defined schema.
  async (c) => {
  try { // The request body has been validated and is available in c.req.valid('json')
    const { notes, cards } = await c.req.valid('json'); // Retrieves the validated data
    const result = await generateFlashcards(notes, cards); 

    return c.json(result); // Returns the generated flashcards as a JSON response
  } catch (error: any) { // Catches any errors that occur during the flashcard generation process
    console.error('Server Error:', error);
    return c.json(
      {
        error: 'Failed to generate flashcards.',
        details: error.message, // Provides additional error details in the response
      },
      500
    );
  }
});

const port = 3000;
console.log(`🚀 Server running on http://localhost:${port}`);

// Start the server using the Hono Node server
serve({
  fetch: app.fetch,
  port,
});