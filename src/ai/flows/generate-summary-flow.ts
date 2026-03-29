'use server';
/**
 * @fileOverview A flow for generating a summary from detected objects.
 *
 * - generateSceneSummary - A function that calls the Genkit flow.
 */

import {ai} from '@/ai/genkit';
import { 
  GenerateSceneSummaryInputSchema,
  GenerateSceneSummaryOutputSchema,
  type GenerateSceneSummaryInput,
  type GenerateSceneSummaryOutput,
} from './schemas';


export async function generateSceneSummary(input: GenerateSceneSummaryInput): Promise<GenerateSceneSummaryOutput> {
  return generateSummaryFlow(input);
}

const prompt = ai.definePrompt({
  name: 'generateSummaryPrompt',
  input: {schema: GenerateSceneSummaryInputSchema},
  output: {schema: GenerateSceneSummaryOutputSchema},
  prompt: `You are a security analyst observing a video feed. You have been given a list of all unique objects detected in a short video clip.

Your task is to write a brief, one-to-two-sentence summary of the situation.

Focus on the interactions between objects. For example:
- If you see 'person' and 'trash', you might say 'A person was detected near a trash object.'
- If you only see 'car', you might say 'A vehicle was observed in the area.'
- If no significant objects are detected, state that.

Objects detected: {{{json objects}}}

Generate your summary.`,
});

const generateSummaryFlow = ai.defineFlow(
  {
    name: 'generateSummaryFlow',
    inputSchema: GenerateSceneSummaryInputSchema,
    outputSchema: GenerateSceneSummaryOutputSchema,
  },
  async input => {
    // If there are no objects, return a default summary.
    if (input.objects.length === 0) {
        return { summary: "No objects of interest were detected based on the current confidence threshold." };
    }

    const {output} = await prompt(input);
    return output!;
  }
);
