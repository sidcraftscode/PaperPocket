import { XMLParser } from 'fast-xml-parser';
import type { Paper } from '../types';
import { getSearchIndex, hybridSearch } from './searchEngine';

const ARXIV_API_BASE = 'https://export.arxiv.org/api/query';
const SEMANTIC_SCHOLAR_API = 'https://api.semanticscholar.org/graph/v1';

interface SemanticScholarPaper {
  paperId: string;
  citationCount: number;
  influentialCitationCount: number;
}

/**
 * Get citation counts from Semantic Scholar (free API)
 */
async function getCitationCounts(arxivIds: string[]): Promise<Map<string, number>> {
  const citationMap = new Map<string, number>();

  try {
    // Batch lookup - Semantic Scholar allows up to 500 papers per request
    const paperIds = arxivIds.map(id => `ARXIV:${id.replace('v', '').split('v')[0]}`);

    const response = await fetch(`${SEMANTIC_SCHOLAR_API}/paper/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ids: paperIds.slice(0, 100), // Limit to avoid rate limits
        fields: 'citationCount,influentialCitationCount'
      })
    });

    if (response.ok) {
      const data = await response.json();
      let found = 0;
      data.forEach((paper: SemanticScholarPaper | null, index: number) => {
        if (paper && paper.citationCount) {
          citationMap.set(arxivIds[index], paper.citationCount);
          found++;
          if (paper.citationCount > 1000) {
            console.log('[SemanticScholar] High-cited paper:', arxivIds[index], '=', paper.citationCount, 'citations');
          }
        }
      });
      console.log('[SemanticScholar] Found citations for', found, '/', arxivIds.length, 'papers');
    } else {
      console.log('[SemanticScholar] API returned status:', response.status);
    }
  } catch (error) {
    console.log('[SemanticScholar] Citation lookup failed:', error);
  }

  return citationMap;
}

/**
 * Calculate relevance score for ranking
 */
function calculateRelevanceScore(
  paper: Paper,
  queryWords: string[],
  citationCount: number,
  originalQuery: string
): number {
  let score = 0;
  // Normalize: lowercase, trim, collapse whitespace, remove punctuation
  const titleNorm = paper.title.toLowerCase().trim().replace(/\s+/g, ' ').replace(/[^a-z0-9\s]/g, '');
  const queryNorm = originalQuery.toLowerCase().trim().replace(/\s+/g, ' ').replace(/[^a-z0-9\s]/g, '');
  const titleLower = paper.title.toLowerCase();
  const abstractLower = paper.abstract.toLowerCase();

  // Debug: check for the famous paper
  if (paper.authors.some(a => a.toLowerCase().includes('vaswani'))) {
    console.log('[Score] Vaswani paper found!');
    console.log('[Score]   Title:', paper.title);
    console.log('[Score]   TitleNorm:', titleNorm);
    console.log('[Score]   QueryNorm:', queryNorm);
    console.log('[Score]   Match?:', titleNorm === queryNorm);
  }

  // 1. EXACT title match (massive boost - this is THE paper they want)
  if (titleNorm === queryNorm) {
    console.log('[Score] EXACT MATCH:', paper.title, '-> +50000');
    score += 50000;
  }
  // 2. Title starts with query (almost exact)
  else if (titleNorm.startsWith(queryNorm)) {
    console.log('[Score] STARTS WITH:', paper.title, '-> +20000');
    score += 20000;
  }
  // 3. Title contains exact phrase
  else if (titleNorm.includes(queryNorm)) {
    // Don't boost as much - these are derivative papers
    score += 2000;
  }

  // 4. All query words in title (any order)
  const titleWordMatches = queryWords.filter(w => titleLower.includes(w)).length;
  if (titleWordMatches === queryWords.length) {
    score += 500;
  }
  score += (titleWordMatches / queryWords.length) * 200;

  // 5. Citation count (significant for famous papers)
  // 90k citations = ~124 pts, 1k = ~75 pts, 100 = ~50 pts
  if (citationCount > 0) {
    score += Math.log10(citationCount + 1) * 25;
    if (citationCount > 10000) {
      score += 500; // Extra boost for highly cited papers
    } else if (citationCount > 1000) {
      score += 200;
    }
  }

  // 6. Abstract relevance (small factor)
  const abstractWordMatches = queryWords.filter(w => abstractLower.includes(w)).length;
  score += (abstractWordMatches / queryWords.length) * 30;

  return score;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true, // Handle XML namespaces
});

interface ArxivEntry {
  id: string;
  title: string;
  summary: string;
  author: { name: string } | { name: string }[];
  published: string;
  updated: string;
  'arxiv:primary_category'?: { '@_term': string };
  category?: { '@_term': string } | { '@_term': string }[];
  link?: { '@_href': string; '@_type'?: string } | { '@_href': string; '@_type'?: string }[];
}

function parseEntry(entry: ArxivEntry): Paper {
  const idMatch = entry.id.match(/abs\/(.+)$/);
  const arxivId = idMatch ? idMatch[1] : entry.id;

  const authors = Array.isArray(entry.author)
    ? entry.author.map((a) => a.name)
    : entry.author ? [entry.author.name] : ['Unknown'];

  const primaryCategory = entry['arxiv:primary_category']?.['@_term'] || '';

  const categories = entry.category
    ? Array.isArray(entry.category)
      ? entry.category.map((c) => c['@_term'])
      : [entry.category['@_term']]
    : [];

  const links = entry.link
    ? Array.isArray(entry.link)
      ? entry.link
      : [entry.link]
    : [];
  const pdfLink = links.find((l) => l['@_type'] === 'application/pdf')?.['@_href'] ||
    'https://arxiv.org/pdf/' + arxivId + '.pdf';

  // Safely get published date - fall back to current date if missing
  const publishedDate = entry.published || new Date().toISOString();
  const updatedDate = entry.updated || publishedDate;

  return {
    id: arxivId,
    arxivId: arxivId,
    title: (entry.title || 'Untitled').replace(/\s+/g, ' ').trim(),
    abstract: (entry.summary || '').replace(/\s+/g, ' ').trim(),
    authors,
    publishedDate,
    updatedDate,
    categories: primaryCategory ? [primaryCategory, ...categories.filter(c => c !== primaryCategory)] : categories,
    pdfUrl: pdfLink,
    arxivUrl: 'https://arxiv.org/abs/' + arxivId,
  };
}

export async function searchPapers(
  query: string,
  maxResults: number = 20,
  start: number = 0
): Promise<Paper[]> {
  try {
    const trimmedQuery = query.trim().toLowerCase();

    // Minimal stopwords - only filter truly useless words
    // Keep words like "need", "all", "you" as they can be important in titles
    const stopWords = ['the', 'a', 'an', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'as'];

    const words = trimmedQuery
      .split(/\s+/)
      .filter(w => w.length > 1 && !stopWords.includes(w));

    // Also try exact phrase search for the full query
    const exactPhraseQuery = `ti:"${trimmedQuery.replace(/\s+/g, ' ')}"`;
    console.log('[arXiv] Exact phrase query:', exactPhraseQuery);

    if (words.length === 0) {
      // Fallback if all words were filtered
      const encoded = encodeURIComponent(trimmedQuery.replace(/\s+/g, ' '));
      const url = ARXIV_API_BASE + '?search_query=all:' + encoded + '&start=' + start + '&max_results=' + maxResults + '&sortBy=relevance&sortOrder=descending';
      console.log('[arXiv] Search URL (fallback):', url);
      const response = await fetch(url);
      const xmlText = await response.text();
      const result = parser.parse(xmlText);
      if (!result.feed?.entry) return [];
      const entries = Array.isArray(result.feed.entry) ? result.feed.entry : [result.feed.entry];
      return entries.map(parseEntry);
    }

    // Build multiple queries to maximize recall:
    // 1. Exact phrase in title (highest priority for specific paper lookup)
    // 2. All words in title
    // 3. All words in title OR abstract

    const titleAllQuery = words.map(w => `ti:${w}`).join('+AND+');
    const anyFieldQuery = words.map(w => `(ti:${w}+OR+abs:${w})`).join('+AND+');

    // Combine: exact phrase OR all-words-title OR all-words-anywhere
    const termQueries = `(${exactPhraseQuery})+OR+(${titleAllQuery})+OR+(${anyFieldQuery})`;

    // Fetch more results than needed so we can re-rank
    const fetchCount = Math.min(maxResults * 4, 150);
    const url = ARXIV_API_BASE + '?search_query=' + termQueries + '&start=' + start + '&max_results=' + fetchCount + '&sortBy=relevance&sortOrder=descending';

    console.log('[arXiv] Searching:', words.join(' '));
    const response = await fetch(url);
    const xmlText = await response.text();
    const result = parser.parse(xmlText);

    if (!result.feed?.entry) {
      console.log('[arXiv] No results found');
      return [];
    }

    const entries = Array.isArray(result.feed.entry)
      ? result.feed.entry
      : [result.feed.entry];

    let papers = entries.map(parseEntry);
    console.log('[arXiv] Found', papers.length, 'papers, fetching citations...');

    // Get citation counts from Semantic Scholar for better ranking
    const arxivIds = papers.map((p: Paper) => p.id);
    const citations = await getCitationCounts(arxivIds);
    console.log('[arXiv] Got citations for', citations.size, 'papers');

    // Calculate relevance scores and sort
    const scoredPapers = papers.map((paper: Paper) => ({
      paper,
      score: calculateRelevanceScore(paper, words, citations.get(paper.id) || 0, trimmedQuery),
      citations: citations.get(paper.id) || 0
    }));

    scoredPapers.sort((a: { score: number }, b: { score: number }) => b.score - a.score);

    // Log top 3 for debugging
    console.log('[arXiv] Top 3 ranked:');
    scoredPapers.slice(0, 3).forEach((sp: { paper: Paper; score: number; citations: number }, i: number) => {
      console.log(`  ${i + 1}. [score:${sp.score.toFixed(0)}, cites:${sp.citations}] ${sp.paper.title.substring(0, 50)}...`);
    });

    // Return ranked papers directly - our scoring is better than TF-IDF for search
    const rankedPapers = scoredPapers.slice(0, maxResults).map((sp: { paper: Paper }) => sp.paper);

    // Add to TF-IDF index for future similarity searches (but don't re-rank)
    getSearchIndex().addPapers(rankedPapers);

    console.log('[Search] Top result:', rankedPapers[0]?.title.substring(0, 60));
    return rankedPapers;
  } catch (error) {
    console.error('Error searching arXiv:', error);
    throw error;
  }
}

export async function getRecentPapers(
  categories: string[],
  maxResults: number = 50
): Promise<Paper[]> {
  try {
    const categoryQuery = categories.map((cat) => 'cat:' + cat).join('+OR+');
    const url = ARXIV_API_BASE + '?search_query=' + categoryQuery + '&start=0&max_results=' + maxResults + '&sortBy=submittedDate&sortOrder=descending';

    console.log('[arXiv] Fetching:', url);
    const response = await fetch(url);
    const xmlText = await response.text();
    console.log('[arXiv] Response length:', xmlText.length);
    console.log('[arXiv] Response preview:', xmlText.substring(0, 500));

    const result = parser.parse(xmlText);
    console.log('[arXiv] Parsed keys:', Object.keys(result));
    console.log('[arXiv] Parsed feed:', result.feed ? 'exists' : 'missing');
    if (result.feed) {
      console.log('[arXiv] Feed keys:', Object.keys(result.feed));
    }

    if (!result.feed?.entry) {
      console.log('[arXiv] No entries found in response');
      return [];
    }

    const entries = Array.isArray(result.feed.entry)
      ? result.feed.entry
      : [result.feed.entry];

    const papers = entries.map(parseEntry);
    console.log('[arXiv] Found', papers.length, 'papers');

    // Add to TF-IDF index for better search
    getSearchIndex().addPapers(papers);

    return papers;
  } catch (error) {
    console.error('Error fetching recent papers:', error);
    throw error;
  }
}

export async function getPaperById(arxivId: string): Promise<Paper | null> {
  try {
    const url = ARXIV_API_BASE + '?id_list=' + arxivId;

    const response = await fetch(url);
    const xmlText = await response.text();
    const result = parser.parse(xmlText);

    if (!result.feed?.entry) {
      return null;
    }

    const entry = Array.isArray(result.feed.entry)
      ? result.feed.entry[0]
      : result.feed.entry;

    return parseEntry(entry);
  } catch (error) {
    console.error('Error fetching paper by ID:', error);
    throw error;
  }
}

export async function getPapersForInterests(
  interests: Array<{ name: string; type: 'topic' | 'category' | 'author' }>,
  maxResults: number = 30
): Promise<Paper[]> {
  try {
    // Build query parts from interests
    const queryParts: string[] = [];

    for (const interest of interests) {
      if (interest.type === 'category') {
        queryParts.push('cat:' + interest.name);
      } else if (interest.type === 'author') {
        queryParts.push('au:' + interest.name.replace(/\s+/g, '+'));
      } else {
        // topic - search in title and abstract
        queryParts.push('all:' + interest.name.replace(/\s+/g, '+'));
      }
    }

    if (queryParts.length === 0) {
      // Default to AI/ML if no interests
      queryParts.push('cat:cs.AI', 'cat:cs.LG');
    }

    const query = queryParts.join('+OR+');
    const url = ARXIV_API_BASE + '?search_query=' + query + '&start=0&max_results=' + maxResults + '&sortBy=submittedDate&sortOrder=descending';

    const response = await fetch(url);
    const xmlText = await response.text();
    const result = parser.parse(xmlText);

    if (!result.feed?.entry) {
      return [];
    }

    const entries = Array.isArray(result.feed.entry)
      ? result.feed.entry
      : [result.feed.entry];

    return entries.map(parseEntry);
  } catch (error) {
    console.error('Error fetching papers for interests:', error);
    throw error;
  }
}

export const ARXIV_CATEGORIES = {
  'cs.AI': 'Artificial Intelligence',
  'cs.LG': 'Machine Learning',
  'cs.CL': 'Computation and Language',
  'cs.CV': 'Computer Vision',
  'cs.NE': 'Neural and Evolutionary Computing',
  'cs.RO': 'Robotics',
  'cs.IR': 'Information Retrieval',
  'stat.ML': 'Machine Learning (Stats)',
  'math.OC': 'Optimization and Control',
  'cs.CR': 'Cryptography and Security',
  'cs.DS': 'Data Structures and Algorithms',
  'cs.HC': 'Human-Computer Interaction',
  'cs.SE': 'Software Engineering',
};

export const arxivApi = {
  searchPapers,
  getRecentPapers,
  getPaperById,
  getPapersForInterests,
  ARXIV_CATEGORIES,
};
