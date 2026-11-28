import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";

export interface NoteBatch {
  origin: string;
  notes: { key: string; text: string }[];
}

export interface SubmitCounts {
  created: number;
  alreadyPresent: number;
}

export interface KnowledgeSubmitter {
  readonly submit: (batch: NoteBatch) => Promise<SubmitCounts>;
  readonly close: () => Promise<void>;
}

const resultSchema = z.object({ created: z.number().int(), alreadyPresent: z.number().int() });

export function createMcpSubmitter(apiUrl: string, token: string): KnowledgeSubmitter {
  const client = new Client({ name: "book-quotes-import", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL("/mcp", apiUrl), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  let connected: Promise<void> | undefined;

  return {
    submit: async (batch) => {
      connected ??= client.connect(transport);
      await connected;

      const response = await client.callTool({
        name: "submit_knowledge",
        arguments: { notes: batch.notes, sourceKind: "book-quote", origin: batch.origin },
      });

      if (response.isError) {
        throw new Error("Post Anki refused the notes (check the token has the knowledge-write scope)");
      }

      const parsed = resultSchema.safeParse(response.structuredContent);

      if (!parsed.success) {
        throw new Error("Post Anki answered in an unexpected shape");
      }

      return parsed.data;
    },
    close: async () => {
      if (connected) {
        await client.close();
      }
    },
  };
}
