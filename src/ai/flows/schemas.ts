import { z } from 'zod';

export const GenerateSceneSummaryInputSchema = z.object({
  objects: z.array(z.string()).describe('A list of unique objects detected in the scene.'),
});
export type GenerateSceneSummaryInput = z.infer<typeof GenerateSceneSummaryInputSchema>;

export const GenerateSceneSummaryOutputSchema = z.object({
  summary: z.string().describe('A brief, one or two-sentence summary of the situation based on the objects.'),
});
export type GenerateSceneSummaryOutput = z.infer<typeof GenerateSceneSummaryOutputSchema>;
