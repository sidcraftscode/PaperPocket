/**
 * Research Agent Hook
 * 
 * Provides an agentic research assistant using Cactus tool calling.
 * The agent can search arXiv, analyze papers, and help with research.
 */

import { useCallback, useState, useEffect } from 'react';
import { useCactusLM, type Message, type Tool } from 'cactus-react-native';
import type { Paper, NotebookChatMessage, ToolCall, ToolResult } from '../types';
import { RESEARCH_TOOLS, executeTool, formatToolResultForDisplay } from '../services/agentTools';
import { buildRagContext, buildRagContextWithFullText } from '../services/paperRag';

// Valid Cactus models: qwen3-0.6, lfm2-1.2b, lfm2-vl-450m
// qwen3-0.6 is smaller and faster, lfm2-1.2b is more capable
const AGENT_MODEL = 'lfm2-1.2b';
const AGENT_CONTEXT_SIZE = 32768; // Keep reasonable for mobile
const MAX_TOOL_ITERATIONS = 5;

/**
 * Clean up model response by removing special tokens and artifacts
 */
function cleanModelResponse(text: string): string {
  if (!text) return '';
  
  return text
    // Remove special tokens from various model formats
    .replace(/<\|im_end\|>/g, '')
    .replace(/<\|im_start\|>/g, '')
    .replace(/<\|end\|>/g, '')
    .replace(/<\|endoftext\|>/g, '')
    .replace(/<\|pad\|>/g, '')
    .replace(/<\/s>/g, '')
    .replace(/<s>/g, '')
    // Remove any remaining angle bracket tokens
    .replace(/<\|[^>]+\|>/g, '')
    // Trim whitespace
    .trim();
}

// Patterns that indicate user wants to search for papers (triggers arXiv search)
const SEARCH_PATTERNS = [
  /find.*related/i,
  /related.*work/i,
  /related.*paper/i,
  /search.*paper/i,
  /search.*arxiv/i,
  /search.*for.*paper/i,
  /find.*paper/i,
  /find.*some.*paper/i,
  /look.*for.*paper/i,
  /similar.*paper/i,
  /get.*paper/i,
  /show.*paper/i,
  /any.*paper/i,
  /more.*paper/i,
  /search.*for/i,
  /find.*about/i,
  /papers.*on/i,
  /research.*on/i,
  /can you find/i,
  /can you search/i,
  /could you find/i,
  /please find/i,
  /please search/i,
];

// Patterns for summarizing key findings from papers in notebook
const SUMMARIZE_PATTERNS = [
  /summarize|summarise/i,
  /summary/i,
  /key.*finding/i,
  /main.*finding/i,
  /what.*papers.*about/i,
  /what.*is.*about/i,
  /tell.*about/i,
  /explain/i,
  /overview.*of/i,
  /what.*does.*paper/i,
];

// Patterns for comparing methodologies
const COMPARE_PATTERNS = [
  /compare/i,
  /comparison/i,
  /differ/i,
  /difference/i,
  /contrast/i,
  /versus|vs\.?/i,
  /how.*similar/i,
  /how.*different/i,
  /both.*papers/i,
  /two.*papers/i,
];

// Patterns for identifying research gaps
const GAPS_PATTERNS = [
  /research.*gap/i,
  /identify.*gap/i,
  /what.*missing/i,
  /future.*work/i,
  /open.*question/i,
];

// Patterns for asking about a specific paper (needs get_paper_details)
const PAPER_DETAIL_PATTERNS = [
  /tell.*about.*paper/i,
  /what.*is.*paper.*about/i,
  /explain.*paper/i,
  /details.*of.*paper/i,
  /more.*about.*paper/i,
];

/**
 * Detect if user message indicates a specific intent
 */
function detectToolIntent(message: string): 'search_arxiv' | 'summarize_sources' | 'compare_methods' | 'research_gaps' | 'get_paper_details' | null {
  const lowerMessage = message.toLowerCase();
  
  // Check for summarize intent FIRST (most common for papers in notebook)
  for (const pattern of SUMMARIZE_PATTERNS) {
    if (pattern.test(lowerMessage)) {
      return 'summarize_sources';
    }
  }
  
  // Check for search/find papers intent -> arXiv search
  for (const pattern of SEARCH_PATTERNS) {
    if (pattern.test(lowerMessage)) {
      return 'search_arxiv';
    }
  }
  
  // Check for compare methodologies intent
  for (const pattern of COMPARE_PATTERNS) {
    if (pattern.test(lowerMessage)) {
      return 'compare_methods';
    }
  }
  
  // Check for research gaps intent
  for (const pattern of GAPS_PATTERNS) {
    if (pattern.test(lowerMessage)) {
      return 'research_gaps';
    }
  }
  
  // Check for paper detail intent (for papers NOT in notebook)
  for (const pattern of PAPER_DETAIL_PATTERNS) {
    if (pattern.test(lowerMessage)) {
      return 'get_paper_details';
    }
  }
  
  // Short affirmative responses likely mean "yes, search" in context
  const affirmatives = ['yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'please', 'go ahead', 'do it'];
  const trimmed = lowerMessage.trim().replace(/[.!?,]/g, '');
  if (affirmatives.includes(trimmed)) {
    return 'search_arxiv';
  }
  
  return null;
}

/**
 * Format a paper summary from its abstract
 * Creates a structured summary without needing the LLM
 */
function formatPaperSummary(paper: Paper): string {
  const authors = paper.authors.slice(0, 3).join(', ') + (paper.authors.length > 3 ? ' et al.' : '');
  const date = paper.publishedDate?.split('T')[0] || 'Unknown date';
  
  // Parse abstract into key points
  const abstract = paper.abstract;
  const sentences = abstract.split(/[.!?]+/).filter(s => s.trim().length > 20);
  
  let summary = `**${paper.title}**\n`;
  summary += `*${authors}* • ${date}\n\n`;
  
  if (sentences.length >= 3) {
    // Try to extract: problem, approach, results
    summary += `**Overview:** ${sentences[0].trim()}.\n\n`;
    
    // Find key contributions
    const keyPoints: string[] = [];
    for (const sentence of sentences.slice(1)) {
      const s = sentence.trim();
      if (s.length > 30 && keyPoints.length < 3) {
        // Look for sentences with key indicators
        if (/propos|introduc|present|develop|design|method|approach|novel|new/i.test(s)) {
          keyPoints.push(s);
        } else if (/result|achiev|outperform|improve|demonstrate|show that/i.test(s)) {
          keyPoints.push(s);
        } else if (keyPoints.length < 2) {
          keyPoints.push(s);
        }
      }
    }
    
    if (keyPoints.length > 0) {
      summary += `**Key points:**\n`;
      keyPoints.forEach(point => {
        summary += `• ${point.trim()}.\n`;
      });
    }
  } else {
    // Short abstract - just show it
    summary += abstract;
  }
  
  if (paper.categories && paper.categories.length > 0) {
    summary += `\n**Categories:** ${paper.categories.slice(0, 3).join(', ')}`;
  }
  
  return summary;
}

/**
 * Format a basic paper comparison from abstracts
 * Used as fallback when LLM is not available
 */
function formatPaperComparison(papers: Paper[]): string {
  if (papers.length < 2) {
    return 'Need at least 2 papers to compare.';
  }
  
  let comparison = `## Comparison of ${papers.length} Papers\n\n`;
  
  // List each paper with key info
  papers.forEach((paper, i) => {
    const authors = paper.authors.slice(0, 2).join(', ') + (paper.authors.length > 2 ? ' et al.' : '');
    const date = paper.publishedDate?.split('T')[0] || '';
    
    comparison += `**${i + 1}. ${paper.title}**\n`;
    comparison += `*${authors}* (${date})\n`;
    
    // Extract first 2 sentences of abstract
    const sentences = paper.abstract.split(/[.!?]+/).filter(s => s.trim().length > 20);
    if (sentences.length > 0) {
      comparison += sentences.slice(0, 2).join('. ').trim() + '.\n';
    }
    comparison += '\n';
  });
  
  // Find common categories
  const allCategories = papers.flatMap(p => p.categories || []);
  const categoryCount = new Map<string, number>();
  allCategories.forEach(cat => categoryCount.set(cat, (categoryCount.get(cat) || 0) + 1));
  const commonCats = [...categoryCount.entries()]
    .filter(([_, count]) => count > 1)
    .map(([cat]) => cat);
  
  if (commonCats.length > 0) {
    comparison += `**Common areas:** ${commonCats.join(', ')}\n`;
  }
  
  return comparison;
}

interface UseResearchAgentOptions {
  notebookId: string;
  notebookTitle: string;
  notebookPapers: Paper[];
}

interface SearchResultPaper {
  arxiv_id: string;
  title: string;
  authors: string;
  published?: string;
  abstract_snippet: string;
  categories?: string[];
}

interface AgentResponse {
  message: string;
  toolCalls?: ToolCall[];
  toolResults?: ToolResult[];
  papers?: SearchResultPaper[]; // Papers found in search results
}

export function useResearchAgent({ notebookId, notebookTitle, notebookPapers }: UseResearchAgentOptions) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentStep, setCurrentStep] = useState<string>('');

  const cactusLM = useCactusLM({
    model: AGENT_MODEL,
    contextSize: AGENT_CONTEXT_SIZE,
  });

  /**
   * Build the system prompt for the research agent
   * Only includes paper context when needed (for summarize/compare/gaps)
   */
  const buildSystemPrompt = useCallback(async (includeFullPaperContext: boolean = false) => {
    let paperContext = '';
    
    if (includeFullPaperContext && notebookPapers.length > 0) {
      try {
        // Get full text context for analysis tasks - include abstracts
        paperContext = notebookPapers.map(p => {
          return `## ${p.title}
Authors: ${p.authors.slice(0, 3).join(', ')}${p.authors.length > 3 ? ' et al.' : ''}
Abstract: ${p.abstract}`;
        }).join('\n\n');
      } catch (error) {
        console.log('[Agent] Error building context:', error);
        paperContext = buildRagContext(notebookPapers, 'standard');
      }
    } else if (notebookPapers.length > 0) {
      // Just list paper titles for reference
      paperContext = notebookPapers.map((p, i) => `${i + 1}. "${p.title}"`).join('\n');
    }

    const contextSection = paperContext 
      ? `\n\nPAPERS IN THIS NOTEBOOK:\n${paperContext}`
      : '';

    return `You are a research assistant for the notebook "${notebookTitle}".
${contextSection}

IMPORTANT RULES:
- The papers above are ALREADY in the notebook - you have their full details
- DO NOT make up or hallucinate paper information
- DO NOT invent arXiv IDs or URLs
- Answer questions using ONLY the paper content shown above
- If comparing papers, use the titles and abstracts provided
- Be concise and factual
- Use bullet points for lists`;
  }, [notebookPapers, notebookTitle]);

  /**
   * Run the agent with tool calling support
   */
  const runAgent = useCallback(
    async (
      userMessage: string,
      chatHistory: NotebookChatMessage[] = [],
      onToken?: (token: string) => void
    ): Promise<AgentResponse> => {
      setIsProcessing(true);
      
      // Detect intent first
      const intent = detectToolIntent(userMessage);
      console.log('[Agent] Detected intent:', intent, 'for message:', userMessage);
      
      // FAST PATH: For search requests, skip the model entirely
      // Just run the arXiv search directly and return results
      if (intent === 'search_arxiv') {
        console.log('[Agent] Fast path: Direct arXiv search, skipping model');
        setCurrentStep('Searching arXiv...');
        
        // Always use notebook title as primary search query
        const searchQuery = notebookTitle;
        console.log('[Agent] Search query:', searchQuery);
        
        try {
          const toolResult = await executeTool(
            'search_arxiv',
            { query: searchQuery, max_results: 5 },
            { notebookPapers, notebookTitle }
          );
          
          // Extract papers from result
          const resultData = toolResult as { success: boolean; papers?: SearchResultPaper[] };
          const papers = resultData.papers || [];
          
          setIsProcessing(false);
          setCurrentStep('');
          
          return {
            message: papers.length > 0 
              ? `Found ${papers.length} related papers on arXiv:`
              : 'No related papers found. Try a different search.',
            toolCalls: [{
              id: `direct-search-${Date.now()}`,
              name: 'search_arxiv',
              arguments: { query: searchQuery, max_results: 5 },
            }],
            toolResults: [{
              toolCallId: `direct-search-${Date.now()}`,
              result: toolResult,
            }],
            papers,
          };
        } catch (error) {
          console.error('[Agent] Direct search failed:', error);
          setIsProcessing(false);
          setCurrentStep('');
          return {
            message: 'Failed to search arXiv. Please try again.',
          };
        }
      }
      
      // Check if this is a simple "tell me about" vs a deeper question
      const isSimpleSummaryRequest = /^(tell|what).*(about|is)/i.test(userMessage) && 
                                      !/eli5|explain.*like|simple|detail|deep|how|why|compare/i.test(userMessage);
      
      // FAST PATH: Only for simple "tell me about X paper" requests
      if (intent === 'summarize_sources' && notebookPapers.length > 0 && isSimpleSummaryRequest) {
        console.log('[Agent] Fast path: Simple paper summary');
        setCurrentStep('Reading paper...');
        
        // Try to find which paper the user is asking about
        const userMsgLower = userMessage.toLowerCase();
        const matchedPaper = notebookPapers.find(p => {
          const titleLower = p.title.toLowerCase();
          const titleWords = titleLower.split(/\s+/).filter(w => w.length > 3);
          return titleWords.some(word => userMsgLower.includes(word));
        });
        
        if (matchedPaper) {
          const summary = formatPaperSummary(matchedPaper);
          setIsProcessing(false);
          setCurrentStep('');
          return { message: summary };
        }
        
        // If only one paper, summarize it
        if (notebookPapers.length === 1) {
          const summary = formatPaperSummary(notebookPapers[0]);
          setIsProcessing(false);
          setCurrentStep('');
          return { message: summary };
        }
      }
      
      // FAST PATH: For compare requests when we have papers - don't use tools
      // The papers are already in context, just let the model compare them
      if (intent === 'compare_methods' && notebookPapers.length >= 2) {
        console.log('[Agent] Fast path: Compare papers directly');
        setCurrentStep('Comparing papers...');
        
        if (!cactusLM.isDownloaded) {
          // Provide a basic comparison without the model
          const comparison = formatPaperComparison(notebookPapers);
          setIsProcessing(false);
          setCurrentStep('');
          return { message: comparison };
        }
        
        try {
          await cactusLM.init();
        } catch (e) {
          console.log('[Agent] Model init:', e);
        }
        
        // Build context with papers
        const papersContext = notebookPapers.map((p, i) => 
          `Paper ${i + 1}: "${p.title}"\nAuthors: ${p.authors.slice(0, 3).join(', ')}\nAbstract: ${p.abstract}`
        ).join('\n\n');
        
        const comparePrompt = `Compare these papers:\n\n${papersContext}\n\nProvide a brief comparison of their approaches, methods, and contributions. Be concise.`;
        
        try {
          const result = await cactusLM.complete({
            messages: [
              { role: 'system', content: 'You are a research assistant. Compare papers based on the provided abstracts. Be concise and factual.' },
              { role: 'user', content: comparePrompt },
            ],
            options: { maxTokens: 400, temperature: 0.7 },
            mode: 'local',
          });
          
          const cleanedResponse = cleanModelResponse(result.response || '');
          setIsProcessing(false);
          setCurrentStep('');
          return { message: cleanedResponse || formatPaperComparison(notebookPapers) };
        } catch (error) {
          console.error('[Agent] Compare error:', error);
          const comparison = formatPaperComparison(notebookPapers);
          setIsProcessing(false);
          setCurrentStep('');
          return { message: comparison };
        }
      }

      // For questions about papers (ELI5, how, why, etc.) - use the model
      // But give it the paper context so it can actually answer
      if (!cactusLM.isDownloaded) {
        throw new Error('Model not downloaded');
      }

      // Initialize model if needed
      try {
        await cactusLM.init();
      } catch (initError) {
        console.log('[Agent] Model init (may already be initialized):', initError);
      }

      setCurrentStep('Analyzing your request...');

      const allToolCalls: ToolCall[] = [];
      const allToolResults: ToolResult[] = [];

      try {
        // Check if user message suggests a tool should be used
        const shouldAutoSearch = intent;
        
        // Include full paper context for any question that might be about papers
        // This includes: summarize, compare, gaps, and general questions when papers exist
        const needsFullContext = shouldAutoSearch === 'summarize_sources' || 
                                  shouldAutoSearch === 'compare_methods' || 
                                  shouldAutoSearch === 'research_gaps' ||
                                  notebookPapers.length > 0; // Always include context if we have papers
        
        // Build system prompt (include paper context)
        const systemPrompt = await buildSystemPrompt(needsFullContext);
        
        // Build conversation history
        const messages: Message[] = [
          { role: 'system', content: systemPrompt },
          ...chatHistory
            .filter(m => m.role !== 'system')
            .slice(-6) // Keep last 6 messages for context
            .map(m => ({
              role: m.role as 'user' | 'assistant',
              content: m.content,
            })),
          { role: 'user', content: userMessage },
        ];

        let finalResponse = '';
        let iterations = 0;

        // Agentic loop - keep running until no more tool calls
        while (iterations < MAX_TOOL_ITERATIONS) {
          iterations++;
          console.log(`[Agent] Iteration ${iterations}`);

          let result;
          try {
            // Get completion with tools
            result = await cactusLM.complete({
              messages,
              tools: RESEARCH_TOOLS,
              options: {
                maxTokens: 512,  // Reduced for faster response
                temperature: 0.7,
              },
              onToken,
              mode: 'local',
            });
            console.log('[Agent] Completion success, response length:', result.response?.length || 0);
          } catch (completionError: any) {
            console.error('[Agent] Completion error:', completionError?.message || completionError);
            console.error('[Agent] System prompt length:', messages[0]?.content?.length || 0);
            console.error('[Agent] Total messages:', messages.length);
            
            // If we have tool results, format them and return
            if (allToolResults.length > 0) {
              break;
            }
            throw completionError;
          }

          // Check for tool calls
          let hasToolCalls = result.functionCalls && result.functionCalls.length > 0;
          
          // If no tool calls but we detected user wants specific action, handle it
          if (!hasToolCalls && iterations === 1 && shouldAutoSearch) {
            console.log('[Agent] Auto-triggering based on user intent:', shouldAutoSearch);
            
            // Set appropriate step message
            let stepMessage = 'Processing...';
            if (shouldAutoSearch === 'summarize_sources') {
              stepMessage = 'Reading through papers...';
            } else if (shouldAutoSearch === 'compare_methods') {
              stepMessage = 'Analyzing methodologies...';
            } else if (shouldAutoSearch === 'research_gaps') {
              stepMessage = 'Identifying research gaps...';
            } else if (shouldAutoSearch === 'get_paper_details') {
              stepMessage = 'Getting paper details...';
            }
            setCurrentStep(stepMessage);
            
            // For summarize/compare/gaps, we don't call a tool - we let the LLM respond based on context
            if (shouldAutoSearch === 'summarize_sources' || shouldAutoSearch === 'compare_methods' || shouldAutoSearch === 'research_gaps') {
              // Let the model respond using the paper context already in the system prompt
              hasToolCalls = false;
            } else if (shouldAutoSearch === 'get_paper_details' && notebookPapers.length > 0) {
              // Try to find which paper the user is asking about
              const userMsgLower = userMessage.toLowerCase();
              const matchedPaper = notebookPapers.find(p => 
                userMsgLower.includes(p.title.toLowerCase().slice(0, 30)) ||
                p.title.toLowerCase().split(' ').some(word => word.length > 5 && userMsgLower.includes(word))
              );
              
              if (matchedPaper) {
                const autoToolCall: ToolCall = {
                  id: `${Date.now()}-auto-get_paper_details`,
                  name: 'get_paper_details',
                  arguments: { arxiv_id: matchedPaper.arxivId },
                };
                allToolCalls.push(autoToolCall);
                
                const toolResult = await executeTool(
                  'get_paper_details',
                  autoToolCall.arguments,
                  { notebookPapers, notebookTitle }
                );
              
                allToolResults.push({
                  toolCallId: autoToolCall.id,
                  result: toolResult,
                });
              
                messages.push({
                  role: 'user',
                  content: `Tool 'get_paper_details' output: ${JSON.stringify(toolResult)}`,
                });
                continue;
              }
            }
          }
          
          if (hasToolCalls) {
            console.log('[Agent] Tool calls:', result.functionCalls);

            // Process each tool call
            for (const call of result.functionCalls!) {
              // specific status messages based on tool
              let statusMsg = `Using tool: ${call.name}...`;
              if (call.name === 'search_arxiv') {
                const query = (call.arguments as any).query || '';
                statusMsg = `Searching arXiv for "${query}"...`;
              } else if (call.name === 'get_paper_details') {
                statusMsg = 'Getting paper details...';
              }

              setCurrentStep(statusMsg);

              const toolCall: ToolCall = {
                id: `${Date.now()}-${call.name}`,
                name: call.name,
                arguments: call.arguments,
              };
              allToolCalls.push(toolCall);

              // Execute the tool
              const toolResult = await executeTool(
                call.name,
                call.arguments,
                { notebookPapers, notebookTitle }
              );

              const result: ToolResult = {
                toolCallId: toolCall.id,
                result: toolResult,
              };
              allToolResults.push(result);

              // Add tool result to messages for next iteration
              // IMPORTANT: Use 'user' role for tool outputs so the LLM treats it as external info
              // and doesn't try to "continue" it or repeat it as its own speech.
              messages.push({
                role: 'user',
                content: `Tool '${call.name}' output: ${JSON.stringify(toolResult)}`,
              });
            }

            // Continue the loop to let the agent process tool results
            continue;
          }

          // No tool calls - this is the final response
          finalResponse = cleanModelResponse(result.response || '');
          break;
        }

        // Extract papers from results
        const foundPapers = extractPapersFromResults(allToolResults);

        // Clean up response - pass tool results to format if LLM just echoed JSON
        finalResponse = cleanAgentResponse(finalResponse, allToolResults);
        
        // Apply additional cleaning for special tokens
        finalResponse = cleanModelResponse(finalResponse);
        
        // If still empty but we have results, format them
        if (!finalResponse && allToolResults.length > 0) {
          finalResponse = formatToolResults(allToolResults);
        }

        setCurrentStep('');
        setIsProcessing(false);

        return {
          message: finalResponse || 'I completed the search but couldn\'t format the results. Please try again.',
          toolCalls: allToolCalls.length > 0 ? allToolCalls : undefined,
          toolResults: allToolResults.length > 0 ? allToolResults : undefined,
          papers: foundPapers.length > 0 ? foundPapers : undefined,
        };
      } catch (error) {
        console.error('[Agent] Error:', error);
        setCurrentStep('');
        setIsProcessing(false);
        
        // If we got tool results but failed to generate a response, format them manually
        if (allToolResults.length > 0) {
          const formatted = formatToolResults(allToolResults);
          const foundPapers = extractPapersFromResults(allToolResults);
          if (formatted) {
            return { 
              message: formatted, 
              toolCalls: allToolCalls, 
              toolResults: allToolResults,
              papers: foundPapers.length > 0 ? foundPapers : undefined,
            };
          }
        }
        
        throw error;
      }
    },
    [cactusLM, buildSystemPrompt, notebookPapers]
  );

  /**
   * Download the model if needed
   */
  const downloadModel = useCallback(async () => {
    if (cactusLM.isDownloaded || cactusLM.isDownloading) return;
    await cactusLM.download();
  }, [cactusLM]);

  /**
   * Stop the current generation
   */
  const stop = useCallback(async () => {
    await cactusLM.stop();
    setIsProcessing(false);
    setCurrentStep('');
  }, [cactusLM]);

  return {
    // State
    isDownloaded: cactusLM.isDownloaded,
    isDownloading: cactusLM.isDownloading,
    downloadProgress: cactusLM.downloadProgress,
    isProcessing,
    currentStep,
    completion: cactusLM.completion,

    // Actions
    runAgent,
    downloadModel,
    stop,
  };
}

/**
 * Check if response is mostly JSON/raw tool output
 */
function isRawJsonResponse(response: string): boolean {
  const trimmed = response.trim();
  // Check if it starts with json code block or raw JSON
  if (trimmed.startsWith('```json') || trimmed.startsWith('```\n{')) return true;
  if (trimmed.startsWith('{') && trimmed.includes('"success"')) return true;
  if (trimmed.includes('"source_paper"') || trimmed.includes('"related_papers"')) return true;
  if (trimmed.includes('"arxiv_id"') && trimmed.includes('"title"')) return true;
  return false;
}

/**
 * Extract papers from tool results
 */
function extractPapersFromResults(toolResults: ToolResult[]): SearchResultPaper[] {
  if (toolResults.length === 0) return [];
  
  const lastResult = toolResults[toolResults.length - 1].result as any;
  
  if (!lastResult?.success) return [];
  
  // Handle find_related_papers results
  if (lastResult.related_papers && Array.isArray(lastResult.related_papers)) {
    return lastResult.related_papers.map((p: any) => ({
      arxiv_id: p.arxiv_id,
      title: p.title,
      authors: p.authors,
      abstract_snippet: p.abstract_snippet,
      categories: p.categories,
    }));
  }
  
  // Handle search_arxiv results
  if (lastResult.papers && Array.isArray(lastResult.papers)) {
    return lastResult.papers.map((p: any) => ({
      arxiv_id: p.arxiv_id,
      title: p.title,
      authors: p.authors,
      published: p.published,
      abstract_snippet: p.abstract_snippet,
      categories: p.categories,
    }));
  }
  
  return [];
}

/**
 * Format tool results into a Perplexity-style readable response
 */
function formatToolResults(toolResults: ToolResult[]): string {
  if (toolResults.length === 0) return '';
  
  const lastResult = toolResults[toolResults.length - 1].result as any;
  
  if (!lastResult?.success) {
    return `I couldn't complete that search. ${lastResult?.error || 'Please try again with different terms.'}`;
  }
  
  // Handle find_related_papers results
  if (lastResult.related_papers && lastResult.related_papers.length > 0) {
    const papers = lastResult.related_papers;
    const source = lastResult.source_paper || 'your notebook topic';
    
    let response = `Here are **${papers.length} papers** related to "${source}":\n\n`;
    
    papers.slice(0, 5).forEach((p: any, i: number) => {
      response += `**${i + 1}. ${p.title}**\n`;
      response += `*${p.authors}*\n`;
      if (p.abstract_snippet) {
        response += `${p.abstract_snippet}\n`;
      }
      response += '\n';
    });
    
    response += `\nTap any paper card below to add it to your notebook.`;
    return response;
  }
  
  // Handle search_arxiv results
  if (lastResult.papers && lastResult.papers.length > 0) {
    const papers = lastResult.papers;
    const query = lastResult.query || 'your search';
    
    let response = `I found **${papers.length} papers** matching "${query}":\n\n`;
    
    papers.slice(0, 5).forEach((p: any, i: number) => {
      response += `**${i + 1}. ${p.title}**\n`;
      response += `*${p.authors}*`;
      if (p.published) response += ` • ${p.published}`;
      response += '\n';
      if (p.abstract_snippet) {
        response += `${p.abstract_snippet}\n`;
      }
      response += '\n';
    });
    
    response += `\nTap the **+** button on any paper to add it to your notebook.`;
    return response;
  }
  
  if (lastResult.related_papers?.length === 0 || lastResult.papers?.length === 0) {
    return 'No papers found for this search. Try different keywords or a broader topic.';
  }
  
  // Handle summarize_sources
  if (lastResult.count !== undefined) {
    if (lastResult.count === 0) {
      return 'Your notebook is empty. Would you like me to find some papers to get started?';
    }
    
    let response = `Your notebook contains **${lastResult.count} papers**:\n\n`;
    
    if (lastResult.papers && Array.isArray(lastResult.papers)) {
      lastResult.papers.forEach((p: any, i: number) => {
        response += `${i + 1}. **${p.title}**\n`;
        response += `   *${p.authors}*\n\n`;
      });
    }
    
    return response;
  }
  
  return '';
}

/**
 * Clean up agent response
 */
function cleanAgentResponse(response: string, toolResults?: ToolResult[]): string {
  if (!response) return '';

  let cleaned = response;

  // Remove thinking tags
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '');
  cleaned = cleaned.replace(/<think>[\s\S]*$/gi, '');
  cleaned = cleaned.replace(/<\/?(think|thought|thinking)>/gi, '');

  // Remove special tokens
  cleaned = cleaned.replace(/<\|.*?\|>/g, '');
  cleaned = cleaned.replace(/\[INST\].*?\[\/INST\]/gs, '');
  
  // Remove JSON code blocks
  cleaned = cleaned.replace(/```json[\s\S]*?```/gi, '');
  cleaned = cleaned.replace(/```[\s\S]*?```/gi, '');
  
  // Remove raw JSON objects that look like tool output
  cleaned = cleaned.replace(/\{\s*"success"\s*:[\s\S]*?\}\s*$/gi, '');

  // Clean whitespace
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  cleaned = cleaned.trim();

  // If after cleaning, the response is empty or still looks like JSON, format tool results
  if ((!cleaned || isRawJsonResponse(cleaned)) && toolResults && toolResults.length > 0) {
    return formatToolResults(toolResults);
  }

  return cleaned;
}

