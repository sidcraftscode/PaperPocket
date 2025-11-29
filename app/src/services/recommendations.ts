/**
 * Personalized Recommendation Engine
 * 
 * Uses TF-IDF similarity and user preferences to rank papers.
 * Inspired by arXiv Sanity's approach.
 */

import type { Paper, UserInterest } from '../types';
import { TFIDFIndex } from './searchEngine';

// Stopwords for text processing
const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'is', 'was', 'are', 'were', 'been', 'be', 'have', 'has', 'had',
  'this', 'that', 'these', 'those', 'we', 'our', 'show', 'propose', 'proposed',
  'paper', 'method', 'approach', 'results', 'model', 'using', 'based', 'novel', 'new',
]);

/**
 * Tokenize text into terms
 */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 2 && !STOPWORDS.has(t));
}

/**
 * Compute term frequency vector
 */
function computeTF(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const token of tokens) {
    tf.set(token, (tf.get(token) || 0) + 1);
  }
  // Normalize
  const total = tokens.length || 1;
  for (const [term, count] of tf) {
    tf.set(term, count / total);
  }
  return tf;
}

/**
 * Compute cosine similarity between two TF vectors
 */
function cosineSimilarity(v1: Map<string, number>, v2: Map<string, number>): number {
  let dot = 0;
  let norm1 = 0;
  let norm2 = 0;
  
  for (const [term, val1] of v1) {
    const val2 = v2.get(term) || 0;
    dot += val1 * val2;
    norm1 += val1 * val1;
  }
  for (const [, val2] of v2) {
    norm2 += val2 * val2;
  }
  
  if (norm1 === 0 || norm2 === 0) return 0;
  return dot / (Math.sqrt(norm1) * Math.sqrt(norm2));
}

/**
 * Build a combined interest profile from user interests
 */
function buildInterestProfile(interests: UserInterest[]): {
  terms: Map<string, number>;
  categories: Set<string>;
  authors: Set<string>;
} {
  const allTokens: string[] = [];
  const categories = new Set<string>();
  const authors = new Set<string>();
  
  for (const interest of interests) {
    if (interest.type === 'category') {
      categories.add(interest.name.toLowerCase());
      // Also tokenize the category name
      allTokens.push(...tokenize(interest.name));
    } else if (interest.type === 'author') {
      authors.add(interest.name.toLowerCase());
    } else {
      // Topic - these are important keywords
      const tokens = tokenize(interest.name);
      // Weight topics more heavily
      for (let i = 0; i < 3; i++) {
        allTokens.push(...tokens);
      }
    }
  }
  
  return {
    terms: computeTF(allTokens),
    categories,
    authors,
  };
}

/**
 * Score a paper against user's interest profile
 */
function scorePaperForUser(
  paper: Paper,
  profile: { terms: Map<string, number>; categories: Set<string>; authors: Set<string> },
  likedPaperTerms?: Map<string, number>
): number {
  let score = 0;
  
  // 1. TF-IDF similarity between paper and interest keywords
  const paperText = `${paper.title} ${paper.title} ${paper.abstract}`;
  const paperTokens = tokenize(paperText);
  const paperTF = computeTF(paperTokens);
  
  const interestSimilarity = cosineSimilarity(paperTF, profile.terms);
  score += interestSimilarity * 100;
  
  // 2. Category match bonus
  for (const cat of paper.categories) {
    const catLower = cat.toLowerCase();
    if (profile.categories.has(catLower)) {
      score += 30; // Strong boost for matching category
    }
    // Partial match (e.g., "cs.lg" matches interest "machine learning")
    for (const interestCat of profile.categories) {
      if (catLower.includes(interestCat) || interestCat.includes(catLower)) {
        score += 15;
      }
    }
  }
  
  // 3. Author match bonus
  for (const author of paper.authors) {
    const authorLower = author.toLowerCase();
    for (const interestAuthor of profile.authors) {
      if (authorLower.includes(interestAuthor) || interestAuthor.includes(authorLower)) {
        score += 50; // Big boost for matching author
      }
    }
  }
  
  // 4. Similarity to previously liked papers (if available)
  if (likedPaperTerms && likedPaperTerms.size > 0) {
    const likedSimilarity = cosineSimilarity(paperTF, likedPaperTerms);
    score += likedSimilarity * 80;
  }
  
  // 5. Recency bonus (prefer newer papers)
  const ageInDays = (Date.now() - new Date(paper.publishedDate).getTime()) / (1000 * 60 * 60 * 24);
  if (ageInDays < 7) {
    score += 20; // Very recent
  } else if (ageInDays < 30) {
    score += 10; // Last month
  } else if (ageInDays < 90) {
    score += 5; // Last quarter
  }
  
  return score;
}

/**
 * Build a profile from liked/saved papers
 */
function buildLikedPaperProfile(likedPapers: Paper[]): Map<string, number> {
  if (likedPapers.length === 0) return new Map();
  
  const allTokens: string[] = [];
  for (const paper of likedPapers) {
    const text = `${paper.title} ${paper.abstract}`;
    allTokens.push(...tokenize(text));
  }
  
  return computeTF(allTokens);
}

/**
 * Rank papers based on user preferences
 */
export function rankPapersForUser(
  papers: Paper[],
  interests: UserInterest[],
  likedPapers: Paper[] = []
): Paper[] {
  if (interests.length === 0 && likedPapers.length === 0) {
    // No personalization data - return as-is (sorted by date)
    return papers.sort((a, b) => 
      new Date(b.publishedDate).getTime() - new Date(a.publishedDate).getTime()
    );
  }
  
  console.log('[Recommend] Building profile from', interests.length, 'interests and', likedPapers.length, 'liked papers');
  
  const profile = buildInterestProfile(interests);
  const likedProfile = buildLikedPaperProfile(likedPapers);
  
  console.log('[Recommend] Profile has', profile.terms.size, 'terms,', profile.categories.size, 'categories');
  
  // Score all papers
  const scored = papers.map(paper => ({
    paper,
    score: scorePaperForUser(paper, profile, likedProfile)
  }));
  
  // Sort by score
  scored.sort((a, b) => b.score - a.score);
  
  // Log top recommendations
  console.log('[Recommend] Top 3 recommendations:');
  scored.slice(0, 3).forEach((s, i) => {
    console.log(`  ${i + 1}. [score: ${s.score.toFixed(1)}] ${s.paper.title.substring(0, 50)}...`);
  });
  
  return scored.map(s => s.paper);
}

/**
 * Get diverse recommendations (not all from same topic)
 */
export function getDiverseRecommendations(
  papers: Paper[],
  interests: UserInterest[],
  likedPapers: Paper[] = [],
  maxResults: number = 30
): Paper[] {
  const ranked = rankPapersForUser(papers, interests, likedPapers);
  
  // Ensure diversity by not having too many papers from same category
  const result: Paper[] = [];
  const categoryCount = new Map<string, number>();
  const maxPerCategory = Math.ceil(maxResults / Math.max(interests.length, 3));
  
  for (const paper of ranked) {
    if (result.length >= maxResults) break;
    
    const primaryCat = paper.categories[0] || 'unknown';
    const catCount = categoryCount.get(primaryCat) || 0;
    
    // Allow paper if we haven't hit category limit
    if (catCount < maxPerCategory) {
      result.push(paper);
      categoryCount.set(primaryCat, catCount + 1);
    }
  }
  
  // Fill remaining slots if needed
  if (result.length < maxResults) {
    for (const paper of ranked) {
      if (result.length >= maxResults) break;
      if (!result.includes(paper)) {
        result.push(paper);
      }
    }
  }
  
  return result;
}

/**
 * Find papers similar to a given paper using TF-IDF similarity
 * (arXiv Sanity / Karpathy style)
 */
export function findSimilarPapers(
  targetPaper: Paper,
  candidatePapers: Paper[],
  maxResults: number = 5
): Paper[] {
  // Filter out the target paper itself
  const candidates = candidatePapers.filter(p => p.id !== targetPaper.id);
  
  if (candidates.length === 0) return [];
  
  // Build TF vector for target paper (weight title more heavily)
  const targetText = `${targetPaper.title} ${targetPaper.title} ${targetPaper.title} ${targetPaper.abstract}`;
  const targetTokens = tokenize(targetText);
  const targetTF = computeTF(targetTokens);
  
  // Score each candidate
  const scored = candidates.map(paper => {
    const paperText = `${paper.title} ${paper.title} ${paper.title} ${paper.abstract}`;
    const paperTokens = tokenize(paperText);
    const paperTF = computeTF(paperTokens);
    
    // Base similarity from TF-IDF cosine
    let score = cosineSimilarity(targetTF, paperTF);
    
    // Category overlap bonus
    const targetCats = new Set(targetPaper.categories.map(c => c.toLowerCase()));
    for (const cat of paper.categories) {
      if (targetCats.has(cat.toLowerCase())) {
        score += 0.1; // Boost for same category
      }
    }
    
    // Shared author bonus
    const targetAuthors = new Set(targetPaper.authors.map(a => a.toLowerCase().split(' ').pop() || ''));
    for (const author of paper.authors) {
      const lastName = author.toLowerCase().split(' ').pop() || '';
      if (targetAuthors.has(lastName)) {
        score += 0.15; // Boost for same author
      }
    }
    
    return { paper, score };
  });
  
  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);
  
  // Return top results
  return scored.slice(0, maxResults).map(s => s.paper);
}

