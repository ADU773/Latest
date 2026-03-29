'use server';

import { generateSceneSummary } from '@/ai/flows/generate-summary-flow';
import type { GenerateSceneSummaryInput } from '@/ai/flows/schemas';

export async function generateSummaryAction(input: GenerateSceneSummaryInput) {
    try {
        const result = await generateSceneSummary(input);
        return { summary: result.summary };
    } catch (error) {
        console.error("Error in generateSummaryAction:", error);
        let errorMessage = "Could not generate AI summary.";
        if (error instanceof Error) {
            if (error.message.includes("API key not valid")) {
                errorMessage = "AI summary failed: The Google AI API key is not valid or has not been provided. Please set it in your .env file.";
            } else {
                errorMessage = `AI Error: ${error.message}`;
            }
        }
        return { summary: errorMessage, error: true };
    }
}
