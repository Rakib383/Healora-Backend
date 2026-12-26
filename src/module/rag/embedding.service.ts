import { GoogleGenAI } from "@google/genai";
import { envVars } from "../../config/env";

export type EmbeddingTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export class EmbeddingService {
    private ai: GoogleGenAI;
    private embeddingModel: string;

    constructor() {
        const apiKey = envVars.RAG.GEMINI_API_KEY || "";
        this.embeddingModel = envVars.RAG.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";

        if (!apiKey) {
            throw new Error("GEMINI_API_KEY is not set in .env");
        }

        this.ai = new GoogleGenAI({ apiKey });
    }

    async generateEmbedding(
        text: string,
        taskType: EmbeddingTaskType = "RETRIEVAL_DOCUMENT",
    ): Promise<number[]> {
        try {
            const response = await this.ai.models.embedContent({
                model: this.embeddingModel,
                contents: text,
                config: {
                    taskType,
                },
            });

            const values = response.embeddings?.[0]?.values;

            if (!values || values.length === 0) {
                throw new Error("No embedding data returned from Gemini");
            }

            return values;
        } catch (error) {
            console.error("Gemini embedding generation error:", error);
            throw error;
        }
    }
}
