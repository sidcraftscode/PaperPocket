// Paper types
export interface Paper {
  id: string;
  arxivId: string;
  title: string;
  authors: string[];
  abstract: string;
  categories: string[];
  primaryCategory: string;
  publishedDate: string;
  updatedDate: string;
  pdfUrl: string;
  arxivUrl: string;
  thumbnailUrl?: string;
  embedding?: number[];
  // Computed/UI fields
  matchedInterest?: string;
  similarityScore?: number;
  citationCount?: number;
}

// Notebook types (NotebookLM-style)
export interface Notebook {
  id: string;
  title: string;
  description?: string;
  color: string; // Accent color for the notebook
  paperIds: string[]; // Papers added to this notebook
  createdAt: string;
  updatedAt: string;
}

export interface NotebookSource {
  id: string;
  notebookId: string;
  type: 'paper' | 'url' | 'text';
  paperId?: string; // For paper sources
  url?: string; // For web sources
  title: string;
  content?: string; // Extracted text content
  addedAt: string;
}

export interface SearchResultPaper {
  arxiv_id: string;
  title: string;
  authors: string;
  published?: string;
  abstract_snippet: string;
  categories?: string[];
}

export interface NotebookChatMessage {
  id: string;
  chatId: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  toolCalls?: ToolCall[];
  toolResults?: ToolResult[];
  papers?: SearchResultPaper[]; // Papers found by search tools
  timestamp: string;
  isStreaming?: boolean;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  toolCallId: string;
  result: unknown;
}

// Settings for individual chat
export interface NotebookChatSettings {
  autoSelectPapers: boolean; // Agent can automatically choose relevant papers
  selectedPaperIds: string[]; // Papers to include in chat context
  contextDepth: 'minimal' | 'standard' | 'detailed'; // How much paper detail to include
}

// Individual chat within a notebook
export interface NotebookChat {
  id: string;
  notebookId: string;
  title: string;
  messages: NotebookChatMessage[];
  settings: NotebookChatSettings;
  createdAt: string;
  updatedAt: string;
}

// Session that holds all chats for a notebook
export interface NotebookChatSession {
  id: string;
  notebookId: string;
  chats: NotebookChat[];
  activeChatId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaperNote {
  id: string;
  paperId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

// User types
export interface UserInterest {
  id: string;
  name: string;
  type: 'topic' | 'category' | 'author';
  embedding?: number[];
  createdAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  subscription: 'free' | 'pro';
}

// Chat types
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  isStreaming?: boolean;
}

export interface ChatSession {
  id: string;
  paperId: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

// Agent Activity
export interface AgentActivity {
  id: string;
  type: 'paper_processed' | 'embedding_generated' | 'recommendation_updated';
  paperId?: string;
  paperTitle?: string;
  status: 'completed' | 'in_progress' | 'failed';
  timestamp: string;
}

// Navigation types
export type RootStackParamList = {
  MainTabs: undefined;
  PaperDetails: { paperId: string };
  AIChat: { paperId: string };
  AddInterest: undefined;
  AddFromUrl: undefined;
  Library: undefined;
  APIKeys: undefined;
  Notifications: undefined;
  Appearance: undefined;
  DataSync: undefined;
  About: undefined;
  // Notebook screens
  NotebookDetail: { notebookId: string };
  NotebookChat: { notebookId: string };
  CreateNotebook: undefined;
  AddToNotebook: { paperId: string };
};

export type MainTabParamList = {
  Dashboard: undefined;
  Search: undefined;
  Notebooks: undefined;
  Library: undefined;
  Settings: undefined;
};

// App Settings
export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  notificationsEnabled: boolean;
  dailyDigestEnabled: boolean;
  defaultPaperSource: 'arxiv' | 'semantic_scholar';
  modelSlug: string;
}
