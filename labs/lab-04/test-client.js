import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

// Path to the sample notes file.
const notesPath = path.resolve('notes.md');

async function main() {
  try {
    // 1. Read the notes.
    console.log(`📖 Reading notes from: ${notesPath}`);
    const notesContent = await readFile(notesPath, 'utf-8');

    // 2. Prepare the request payload.
    const payload = {
      notes: notesContent,
      cards: 2,
    };

    // 3. Send the POST request.
    console.log('⚡ Sending request to server...');
    const startTime = performance.now();

    const response = await fetch('http://localhost:3000/api/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const endTime = performance.now();

    console.log(
      `⏱️ Request took ${((endTime - startTime) / 1000).toFixed(2)} seconds`,
    );

    // 4. Handle HTTP errors.
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Server error ${response.status}: ${errorText}`);
    }

    // 5. Parse and display the complete JSON response.
    const data = await response.json();

    console.log('\n✅ Success! Received Structured Data:');
    console.log(JSON.stringify(data, null, 2));
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exitCode = 1;
  }
}

main();
