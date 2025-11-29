/**
 * Research Agent Tools
 * 
 * Tool definitions and implementations for the agentic research assistant.
 * Uses Cactus tool calling framework.
 */

import type { Tool } from 'cactus-react-native';
import type { Paper } from '../types';
import * as arxivApi from './arxivApi';

// Tool definitions for Cactus - keep descriptions concise for smaller models
export const RESEARCH_TOOLS: Tool[] = [
  {
    name: 'search_arxiv',
    description: 'Search arXiv for papers. Always use this when asked to find papers.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search terms',
        },
        max_results: {
          type: 'number',
          description: 'Max results (default 5)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_paper_details',
    description: 'Get full details of a paper by arXiv ID. Use when user asks about a specific paper.',
    parameters: {
      type: 'object',
      properties: {
        arxiv_id: {
          type: 'string',
          description: 'arXiv ID like 2312.01234',
        },
      },
      required: ['arxiv_id'],
    },
  },
];

// Tool execution functions
export interface ToolExecutionContext {
  notebookPapers: Paper[];
  notebookTitle?: string;
}

/**
 * Execute a tool call and return the result
 */
export async function executeTool(
  toolName: string,
  args: Record<string, unknown> | undefined,
  context: ToolExecutionContext
): Promise<unknown> {
  console.log(`[Agent] Executing tool: ${toolName}`, args);
  
  // Ensure args is at least an empty object
  const safeArgs = args || {};

  switch (toolName) {
    case 'search_arxiv':
      return await executeSearchArxiv(safeArgs, context);

    case 'get_paper_details':
      return await executeGetPaperDetails(safeArgs);

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

/**
 * Search arXiv for papers
 */
async function executeSearchArxiv(args: Record<string, unknown>, context: ToolExecutionContext): Promise<unknown> {
  let query = args.query as string;
  const maxResults = Math.min((args.max_results as number) || 5, 10);

  // If no query provided, use notebook title
  if (!query && context.notebookTitle) {
    query = context.notebookTitle;
  }

  if (!query) {
    return {
      success: false,
      error: 'No search query provided',
    };
  }

  try {
    const papers = await arxivApi.searchPapers(query, maxResults);

    // Return simplified paper info for the LLM
    return {
      success: true,
      query,
      count: papers.length,
      papers: papers.map(p => ({
        arxiv_id: p.arxivId,
        title: p.title,
        authors: p.authors.slice(0, 3).join(', ') + (p.authors.length > 3 ? ' et al.' : ''),
        published: p.publishedDate.split('T')[0],
        categories: p.categories.slice(0, 3),
        abstract_snippet: p.abstract.slice(0, 200) + '...',
      })),
    };
  } catch (error) {
    return {
      success: false,
      error: 'Failed to search arXiv',
    };
  }
}

/**
 * Get details about a specific paper
 */
async function executeGetPaperDetails(args: Record<string, unknown>): Promise<unknown> {
  const arxivId = args.arxiv_id as string;

  try {
    const paper = await arxivApi.getPaperById(arxivId);

    if (!paper) {
      return {
        success: false,
        error: `Paper not found: ${arxivId}`,
      };
    }

    return {
      success: true,
      paper: {
        arxiv_id: paper.arxivId,
        title: paper.title,
        authors: paper.authors,
        abstract: paper.abstract,
        categories: paper.categories,
        published: paper.publishedDate,
        pdf_url: paper.pdfUrl,
        arxiv_url: paper.arxivUrl,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: `Failed to get paper details: ${arxivId}`,
    };
  }
}

/**
 * Format tool results for display
 */
export function formatToolResultForDisplay(
  toolName: string,
  result: unknown
): string {
  const r = result as Record<string, unknown>;

  if (!r.success) {
    return `❌ ${r.error || 'Tool execution failed'}`;
  }

  switch (toolName) {
    case 'search_arxiv': {
      const papers = r.papers as Array<Record<string, unknown>>;
      if (papers.length === 0) return '📄 No papers found.';
      return `📄 Found ${papers.length} papers:\n` +
        papers.map((p, i) => `${i + 1}. **${p.title}**\n   ${p.authors} (${p.published})`).join('\n\n');
    }

    case 'get_paper_details': {
      const paper = r.paper as Record<string, unknown>;
      return `📄 **${paper.title}**\n\n${paper.abstract}`;
    }

    default:
      return JSON.stringify(result, null, 2);
  }
}
