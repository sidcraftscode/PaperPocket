/**
 * TF-IDF Search Engine - arXiv Sanity style
 * 
 * Implements local TF-IDF vectors for semantic search and paper similarity.
 */

import type { Paper } from '../types';

// Stopwords to filter out
const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'is', 'was', 'are', 'were', 'been', 'be', 'have', 'has', 'had',
  'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must',
  'shall', 'can', 'need', 'dare', 'ought', 'used', 'this', 'that', 'these', 'those',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'what', 'which', 'who', 'whom',
  'where', 'when', 'why', 'how', 'all', 'each', 'every', 'both', 'few', 'more',
  'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so',
  'than', 'too', 'very', 'just', 'also', 'now', 'here', 'there', 'then', 'once',
  'our', 'show', 'shows', 'shown', 'using', 'use', 'used', 'based', 'propose',
  'proposed', 'paper', 'method', 'methods', 'approach', 'results', 'result',
  'model', 'models', 'data', 'learning', 'network', 'networks', 'neural', 'deep',
  'training', 'trained', 'performance', 'achieve', 'achieved', 'experiments',
  'experimental', 'demonstrate', 'demonstrates', 'presented', 'present', 'work',
  'new', 'novel', 'state', 'art', 'sota', 'however', 'while', 'although', 'thus',
  'therefore', 'furthermore', 'moreover', 'addition', 'additionally', 'specifically',
]);

/**
 * Tokenize and normalize text
 */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(token => token.length > 2 && !STOPWORDS.has(token));
}

/**
 * Compute term frequency for a document
 */
function computeTF(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  const total = tokens.length;
  
  for (const token of tokens) {
    tf.set(token, (tf.get(token) || 0) + 1);
  }
  
  // Normalize by document length
  for (const [term, count] of tf) {
    tf.set(term, count / total);
  }
  
  return tf;
}

/**
 * TF-IDF Index for papers
 */
export class TFIDFIndex {
  private documents: Map<string, { paper: Paper; tokens: string[]; tf: Map<string, number> }> = new Map();
  private idf: Map<string, number> = new Map();
  private vocabulary: Set<string> = new Set();
  
  /**
   * Add papers to the index
   */
  addPapers(papers: Paper[]): void {
    for (const paper of papers) {
      if (this.documents.has(paper.id)) continue;
      
      // Combine title (weighted higher) and abstract
      const text = `${paper.title} ${paper.title} ${paper.title} ${paper.abstract}`;
      const tokens = tokenize(text);
      const tf = computeTF(tokens);
      
      this.documents.set(paper.id, { paper, tokens, tf });
      
      // Update vocabulary
      for (const token of tokens) {
        this.vocabulary.add(token);
      }
    }
    
    // Recompute IDF
    this.computeIDF();
  }
  
  /**
   * Compute IDF for all terms
   */
  private computeIDF(): void {
    const N = this.documents.size;
    if (N === 0) return;
    
    // Count document frequency for each term
    const df = new Map<string, number>();
    
    for (const [, doc] of this.documents) {
      const uniqueTerms = new Set(doc.tokens);
      for (const term of uniqueTerms) {
        df.set(term, (df.get(term) || 0) + 1);
      }
    }
    
    // Compute IDF: log(N / df) + 1
    for (const [term, docFreq] of df) {
      this.idf.set(term, Math.log(N / docFreq) + 1);
    }
  }
  
  /**
   * Get TF-IDF vector for a document
   */
  private getTFIDFVector(tf: Map<string, number>): Map<string, number> {
    const tfidf = new Map<string, number>();
    
    for (const [term, tfValue] of tf) {
      const idfValue = this.idf.get(term) || 0;
      tfidf.set(term, tfValue * idfValue);
    }
    
    return tfidf;
  }
  
  /**
   * Compute cosine similarity between two vectors
   */
  private cosineSimilarity(v1: Map<string, number>, v2: Map<string, number>): number {
    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;
    
    for (const [term, val1] of v1) {
      const val2 = v2.get(term) || 0;
      dotProduct += val1 * val2;
      norm1 += val1 * val1;
    }
    
    for (const [, val2] of v2) {
      norm2 += val2 * val2;
    }
    
    if (norm1 === 0 || norm2 === 0) return 0;
    
    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }
  
  /**
   * Search for papers matching a query
   */
  search(query: string, maxResults: number = 30): Array<{ paper: Paper; score: number }> {
    const queryTokens = tokenize(query);
    if (queryTokens.length === 0) return [];
    
    const queryTF = computeTF(queryTokens);
    const queryTFIDF = this.getTFIDFVector(queryTF);
    
    const results: Array<{ paper: Paper; score: number }> = [];
    
    for (const [, doc] of this.documents) {
      const docTFIDF = this.getTFIDFVector(doc.tf);
      const similarity = this.cosineSimilarity(queryTFIDF, docTFIDF);
      
      if (similarity > 0) {
        results.push({ paper: doc.paper, score: similarity });
      }
    }
    
    // Sort by score descending
    results.sort((a, b) => b.score - a.score);
    
    return results.slice(0, maxResults);
  }
  
  /**
   * Find similar papers to a given paper
   */
  findSimilar(paperId: string, maxResults: number = 10): Array<{ paper: Paper; score: number }> {
    const sourceDoc = this.documents.get(paperId);
    if (!sourceDoc) return [];
    
    const sourceTFIDF = this.getTFIDFVector(sourceDoc.tf);
    const results: Array<{ paper: Paper; score: number }> = [];
    
    for (const [id, doc] of this.documents) {
      if (id === paperId) continue;
      
      const docTFIDF = this.getTFIDFVector(doc.tf);
      const similarity = this.cosineSimilarity(sourceTFIDF, docTFIDF);
      
      if (similarity > 0) {
        results.push({ paper: doc.paper, score: similarity });
      }
    }
    
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, maxResults);
  }
  
  /**
   * Get index size
   */
  get size(): number {
    return this.documents.size;
  }
  
  /**
   * Clear the index
   */
  clear(): void {
    this.documents.clear();
    this.idf.clear();
    this.vocabulary.clear();
  }
}

// Singleton index instance
let globalIndex: TFIDFIndex | null = null;

export function getSearchIndex(): TFIDFIndex {
  if (!globalIndex) {
    globalIndex = new TFIDFIndex();
  }
  return globalIndex;
}

/**
 * Hybrid search: combines arXiv API results with TF-IDF ranking
 */
export async function hybridSearch(
  query: string,
  arxivPapers: Paper[],
  maxResults: number = 30
): Promise<Paper[]> {
  const index = getSearchIndex();
  
  // Add fetched papers to our local index
  index.addPapers(arxivPapers);
  
  // If we have enough papers indexed, use TF-IDF ranking
  if (index.size > 10) {
    console.log('[TF-IDF] Using local index with', index.size, 'papers');
    const tfidfResults = index.search(query, maxResults * 2);
    
    // Merge TF-IDF results with arXiv results
    // Papers found in both get boosted
    const arxivSet = new Set(arxivPapers.map(p => p.id));
    const tfidfMap = new Map(tfidfResults.map(r => [r.paper.id, r.score]));
    
    const scored = arxivPapers.map((paper, arxivRank) => {
      const tfidfScore = tfidfMap.get(paper.id) || 0;
      // Combine: TF-IDF similarity + arXiv position bonus
      const combinedScore = tfidfScore * 100 + (arxivPapers.length - arxivRank);
      return { paper, score: combinedScore };
    });
    
    // Add TF-IDF results not in arXiv results
    for (const result of tfidfResults) {
      if (!arxivSet.has(result.paper.id)) {
        scored.push({ paper: result.paper, score: result.score * 100 });
      }
    }
    
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, maxResults).map(s => s.paper);
  }
  
  // Not enough indexed, return arXiv results as-is
  return arxivPapers.slice(0, maxResults);
}

