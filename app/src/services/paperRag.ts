/**
 * Paper RAG (Retrieval-Augmented Generation) Service
 * 
 * Provides paper content for the research agent to use as context.
 * Fetches and parses HTML versions of arXiv papers for full text.
 */

import * as FileSystem from 'expo-file-system';
import type { Paper } from '../types';

const RAG_DIR = `${FileSystem.documentDirectory}paperpocket/rag/`;
const PAPER_CONTENT_FILE = `${RAG_DIR}paper_content.json`;

interface PaperContent {
  paperId: string;
  arxivId: string;
  title: string;
  authors: string[];
  abstract: string;
  fullText?: string;
  sections?: PaperSection[];
  fetchedAt?: string;
  indexedAt: string;
}

interface PaperSection {
  title: string;
  content: string;
}

interface PaperContentStore {
  papers: Record<string, PaperContent>;
  lastUpdated: string;
}

/**
 * Get arXiv HTML URL from PDF URL
 * Example: https://arxiv.org/pdf/2312.01234 -> https://arxiv.org/html/2312.01234
 */
function getHtmlUrl(paper: Paper): string {
  // arXiv URL format: https://arxiv.org/abs/2312.01234 or https://arxiv.org/pdf/2312.01234
  const arxivId = paper.arxivId.replace(/v\d+$/, ''); // Remove version suffix
  return `https://arxiv.org/html/${arxivId}`;
}

/**
 * Parse HTML content from arXiv
 * Extracts main text content, stripping navigation and metadata
 */
function parseArxivHtml(html: string): { sections: PaperSection[], fullText: string } {
  const sections: PaperSection[] = [];
  let fullText = '';
  
  try {
    // Remove script and style tags
    let cleaned = html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '')
      .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, '')
      .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '');
    
    // Try to find main content area
    const mainMatch = cleaned.match(/<main[^>]*>([\s\S]*?)<\/main>/i) ||
                      cleaned.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
                      cleaned.match(/<div[^>]*class="[^"]*ltx_page_content[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    
    if (mainMatch) {
      cleaned = mainMatch[1];
    }
    
    // Extract sections (h2, h3 headers with content)
    const sectionRegex = /<h([23])[^>]*>([^<]+)<\/h[23]>([\s\S]*?)(?=<h[23]|$)/gi;
    let match;
    
    while ((match = sectionRegex.exec(cleaned)) !== null) {
      const title = match[2].trim();
      let content = match[3];
      
      // Strip HTML tags but keep text
      content = content
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#\d+;/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      
      if (content.length > 50) {
        sections.push({ title, content: content.slice(0, 2000) });
      }
    }
    
    // Get full text by stripping all HTML
    fullText = cleaned
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#\d+;/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    
    // Limit full text length to avoid memory issues
    if (fullText.length > 15000) {
      fullText = fullText.slice(0, 15000) + '...';
    }
    
  } catch (error) {
    console.error('[RAG] Error parsing HTML:', error);
  }
  
  return { sections, fullText };
}

/**
 * Fetch paper HTML from arXiv
 */
async function fetchPaperHtml(paper: Paper): Promise<{ sections: PaperSection[], fullText: string } | null> {
  const htmlUrl = getHtmlUrl(paper);
  console.log('[RAG] Fetching HTML from:', htmlUrl);
  
  try {
    const response = await fetch(htmlUrl, {
      headers: {
        'User-Agent': 'PaperPocket/1.0 (Research App)',
      },
    });
    
    if (!response.ok) {
      console.log('[RAG] HTML not available for paper:', paper.arxivId, 'Status:', response.status);
      return null;
    }
    
    const html = await response.text();
    return parseArxivHtml(html);
  } catch (error) {
    console.error('[RAG] Error fetching paper HTML:', error);
    return null;
  }
}

/**
 * Ensure RAG directory exists
 */
async function ensureRagDir(): Promise<void> {
  const dirInfo = await FileSystem.getInfoAsync(RAG_DIR);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(RAG_DIR, { intermediates: true });
  }
}

/**
 * Load paper content store
 */
async function loadContentStore(): Promise<PaperContentStore> {
  try {
    await ensureRagDir();
    const fileInfo = await FileSystem.getInfoAsync(PAPER_CONTENT_FILE);
    if (!fileInfo.exists) {
      return { papers: {}, lastUpdated: new Date().toISOString() };
    }
    const content = await FileSystem.readAsStringAsync(PAPER_CONTENT_FILE);
    return JSON.parse(content);
  } catch (error) {
    console.error('[RAG] Error loading content store:', error);
    return { papers: {}, lastUpdated: new Date().toISOString() };
  }
}

/**
 * Save paper content store
 */
async function saveContentStore(store: PaperContentStore): Promise<void> {
  try {
    await ensureRagDir();
    await FileSystem.writeAsStringAsync(PAPER_CONTENT_FILE, JSON.stringify(store));
  } catch (error) {
    console.error('[RAG] Error saving content store:', error);
  }
}

/**
 * Index a paper for RAG
 * Fetches HTML content from arXiv and stores it with metadata
 */
export async function indexPaper(paper: Paper, fetchFullText: boolean = true): Promise<void> {
  const store = await loadContentStore();
  
  // Check if already indexed with full text
  const existing = store.papers[paper.id];
  if (existing?.fullText && existing.fullText.length > 100) {
    console.log('[RAG] Paper already indexed with full text:', paper.arxivId);
    return;
  }
  
  let fullText: string | undefined;
  let sections: PaperSection[] | undefined;
  
  // Try to fetch HTML content
  if (fetchFullText) {
    const htmlContent = await fetchPaperHtml(paper);
    if (htmlContent) {
      fullText = htmlContent.fullText;
      sections = htmlContent.sections;
      console.log('[RAG] Fetched full text for:', paper.arxivId, '- Length:', fullText?.length || 0);
    }
  }
  
  const paperContent: PaperContent = {
    paperId: paper.id,
    arxivId: paper.arxivId,
    title: paper.title,
    authors: paper.authors,
    abstract: paper.abstract,
    fullText,
    sections,
    fetchedAt: fullText ? new Date().toISOString() : undefined,
    indexedAt: new Date().toISOString(),
  };
  
  store.papers[paper.id] = paperContent;
  store.lastUpdated = new Date().toISOString();
  
  await saveContentStore(store);
  console.log('[RAG] Indexed paper:', paper.title.slice(0, 50));
}

/**
 * Index multiple papers (without fetching full text to avoid rate limits)
 */
export async function indexPapers(papers: Paper[]): Promise<void> {
  const store = await loadContentStore();
  
  for (const paper of papers) {
    // Only update if not already indexed
    if (!store.papers[paper.id]) {
      store.papers[paper.id] = {
        paperId: paper.id,
        arxivId: paper.arxivId,
        title: paper.title,
        authors: paper.authors,
        abstract: paper.abstract,
        indexedAt: new Date().toISOString(),
      };
    }
  }
  
  store.lastUpdated = new Date().toISOString();
  await saveContentStore(store);
  console.log('[RAG] Indexed', papers.length, 'papers');
}

/**
 * Get paper content for RAG context
 */
export async function getPaperContent(paperId: string): Promise<PaperContent | null> {
  const store = await loadContentStore();
  return store.papers[paperId] || null;
}

/**
 * Get content for multiple papers
 */
export async function getPapersContent(paperIds: string[]): Promise<PaperContent[]> {
  const store = await loadContentStore();
  return paperIds
    .map(id => store.papers[id])
    .filter((p): p is PaperContent => p !== undefined);
}

/**
 * Build RAG context string for the agent
 * This creates a formatted context with all paper information
 * Uses cached full text when available
 */
export function buildRagContext(papers: Paper[], depth: 'minimal' | 'standard' | 'detailed' = 'standard'): string {
  if (papers.length === 0) {
    return 'No papers in this notebook yet.';
  }

  const sections: string[] = [];
  
  for (const paper of papers) {
    let paperSection = `## ${paper.title}\n`;
    paperSection += `**Authors:** ${paper.authors.slice(0, 5).join(', ')}${paper.authors.length > 5 ? ' et al.' : ''}\n`;
    paperSection += `**Categories:** ${paper.categories.slice(0, 3).join(', ')}\n`;
    paperSection += `**Published:** ${paper.publishedDate.split('T')[0]}\n`;
    
    if (depth === 'minimal') {
      // Just title and authors
    } else if (depth === 'standard') {
      // Include truncated abstract
      const abstractSnippet = paper.abstract.length > 500 
        ? paper.abstract.slice(0, 500) + '...'
        : paper.abstract;
      paperSection += `\n**Abstract:**\n${abstractSnippet}\n`;
    } else {
      // Full abstract
      paperSection += `\n**Abstract:**\n${paper.abstract}\n`;
    }
    
    sections.push(paperSection);
  }
  
  return sections.join('\n---\n\n');
}

/**
 * Build RAG context with full text from cached HTML content
 * This provides more detailed paper content for analysis
 */
export async function buildRagContextWithFullText(
  papers: Paper[], 
  maxCharsPerPaper: number = 3000
): Promise<string> {
  if (papers.length === 0) {
    return 'No papers in this notebook yet.';
  }

  const store = await loadContentStore();
  const sections: string[] = [];
  
  for (const paper of papers) {
    const cached = store.papers[paper.id];
    
    let paperSection = `## ${paper.title}\n`;
    paperSection += `**Authors:** ${paper.authors.slice(0, 5).join(', ')}${paper.authors.length > 5 ? ' et al.' : ''}\n`;
    paperSection += `**arXiv ID:** ${paper.arxivId}\n`;
    paperSection += `**Published:** ${paper.publishedDate.split('T')[0]}\n\n`;
    
    // Use full text if available, otherwise fall back to abstract
    if (cached?.fullText && cached.fullText.length > 100) {
      paperSection += `**Full Paper Content:**\n`;
      
      // If we have sections, use them for better structure
      if (cached.sections && cached.sections.length > 0) {
        for (const section of cached.sections.slice(0, 5)) {
          const sectionContent = section.content.slice(0, 500);
          paperSection += `\n### ${section.title}\n${sectionContent}${section.content.length > 500 ? '...' : ''}\n`;
        }
      } else {
        // Use full text directly
        const contentSnippet = cached.fullText.slice(0, maxCharsPerPaper);
        paperSection += `${contentSnippet}${cached.fullText.length > maxCharsPerPaper ? '...' : ''}\n`;
      }
    } else {
      // Fall back to abstract
      paperSection += `**Abstract:**\n${paper.abstract}\n`;
      paperSection += `\n*Note: Full paper text not yet indexed. The agent is using the abstract.*\n`;
    }
    
    sections.push(paperSection);
  }
  
  return sections.join('\n---\n\n');
}

/**
 * Check if a paper has full text indexed
 */
export async function hasPaperFullText(paperId: string): Promise<boolean> {
  const store = await loadContentStore();
  const paper = store.papers[paperId];
  return !!(paper?.fullText && paper.fullText.length > 100);
}

/**
 * Get indexing status for papers
 */
export async function getPapersIndexStatus(paperIds: string[]): Promise<Record<string, { indexed: boolean, hasFullText: boolean }>> {
  const store = await loadContentStore();
  const status: Record<string, { indexed: boolean, hasFullText: boolean }> = {};
  
  for (const id of paperIds) {
    const paper = store.papers[id];
    status[id] = {
      indexed: !!paper,
      hasFullText: !!(paper?.fullText && paper.fullText.length > 100),
    };
  }
  
  return status;
}

/**
 * Search papers by keyword (simple text search)
 */
export function searchPapersContent(papers: Paper[], query: string): Paper[] {
  const queryLower = query.toLowerCase();
  const queryWords = queryLower.split(/\s+/).filter(w => w.length > 2);
  
  return papers
    .map(paper => {
      let score = 0;
      const titleLower = paper.title.toLowerCase();
      const abstractLower = paper.abstract.toLowerCase();
      
      for (const word of queryWords) {
        if (titleLower.includes(word)) score += 3;
        if (abstractLower.includes(word)) score += 1;
      }
      
      // Exact phrase match bonus
      if (titleLower.includes(queryLower)) score += 10;
      if (abstractLower.includes(queryLower)) score += 5;
      
      return { paper, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ paper }) => paper);
}

/**
 * Remove paper from RAG index
 */
export async function removePaperFromIndex(paperId: string): Promise<void> {
  const store = await loadContentStore();
  delete store.papers[paperId];
  store.lastUpdated = new Date().toISOString();
  await saveContentStore(store);
}

/**
 * Clear all indexed papers
 */
export async function clearIndex(): Promise<void> {
  await saveContentStore({ papers: {}, lastUpdated: new Date().toISOString() });
}

export default {
  indexPaper,
  indexPapers,
  getPaperContent,
  getPapersContent,
  buildRagContext,
  buildRagContextWithFullText,
  hasPaperFullText,
  getPapersIndexStatus,
  searchPapersContent,
  removePaperFromIndex,
  clearIndex,
};
