import { create } from 'zustand';
import type {
  Paper,
  UserInterest,
  UserProfile,
  ChatSession,
  AgentActivity,
  AppSettings,
  PaperNote,
  ChatMessage,
  Notebook,
  NotebookChatMessage,
  NotebookChatSession,
  NotebookChat,
  NotebookChatSettings,
  SearchResultPaper,
} from '../types';
import * as storage from '../services/storage';
import * as arxivApi from '../services/arxivApi';
import { getDiverseRecommendations } from '../services/recommendations';
import { indexPaper, removePaperFromIndex } from '../services/paperRag';

// Default chat settings
const DEFAULT_CHAT_SETTINGS: NotebookChatSettings = {
  autoSelectPapers: true,
  selectedPaperIds: [],
  contextDepth: 'standard',
};

interface AppState {
  // Initialization
  isInitialized: boolean;
  initializeApp: () => Promise<void>;

  // User
  user: UserProfile | null;
  setUser: (user: UserProfile | null) => void;

  // Interests
  interests: UserInterest[];
  addInterest: (interest: UserInterest) => Promise<void>;
  removeInterest: (id: string) => Promise<void>;
  setInterests: (interests: UserInterest[]) => void;
  loadInterests: () => Promise<void>;

  // Papers - Recommended Feed
  recommendedPapers: Paper[];
  isLoadingPapers: boolean;
  papersError: string | null;
  fetchRecommendedPapers: () => Promise<void>;
  setRecommendedPapers: (papers: Paper[]) => void;

  // Papers - Library (saved)
  libraryPapers: Paper[];
  addToLibrary: (paper: Paper) => Promise<void>;
  removeFromLibrary: (id: string) => Promise<void>;
  loadLibrary: () => Promise<void>;
  isInLibrary: (paperId: string) => boolean;

  // Search
  searchQuery: string;
  searchResults: Paper[];
  isSearching: boolean;
  setSearchQuery: (query: string) => void;
  searchPapers: (query: string) => Promise<void>;
  clearSearch: () => void;

  // Notes
  notes: Record<string, PaperNote[]>;
  addNote: (paperId: string, note: PaperNote) => Promise<void>;
  updateNote: (paperId: string, noteId: string, content: string) => Promise<void>;
  deleteNote: (paperId: string, noteId: string) => Promise<void>;
  loadNotes: () => Promise<void>;

  // Chat Sessions
  chatSessions: Record<string, ChatSession>;
  getChatSession: (paperId: string) => ChatSession | undefined;
  addMessageToSession: (paperId: string, message: ChatMessage) => Promise<void>;
  updateLastMessage: (paperId: string, content: string) => Promise<void>;
  loadChatSessions: () => Promise<void>;

  // Agent Activity
  agentActivities: AgentActivity[];
  addActivity: (activity: AgentActivity) => void;

  // Settings
  settings: AppSettings;
  updateSettings: (settings: Partial<AppSettings>) => void;

  // Paper lookup helper
  getPaperById: (paperId: string) => Paper | undefined;

  // Notebooks
  notebooks: Notebook[];
  notebookChatSessions: Record<string, NotebookChatSession>;
  createNotebook: (title: string, description?: string) => Promise<Notebook>;
  updateNotebook: (id: string, updates: Partial<Notebook>) => Promise<void>;
  deleteNotebook: (id: string) => Promise<void>;
  addPaperToNotebook: (notebookId: string, paper: Paper) => Promise<void>;
  removePaperFromNotebook: (notebookId: string, paperId: string) => Promise<void>;
  getNotebookPapers: (notebookId: string) => Paper[];
  getNotebookById: (notebookId: string) => Notebook | undefined;
  
  // Multi-chat notebook functions
  getNotebookChatSession: (notebookId: string) => NotebookChatSession | undefined;
  getActiveChat: (notebookId: string) => NotebookChat | undefined;
  createNotebookChat: (notebookId: string, title?: string) => Promise<NotebookChat>;
  deleteNotebookChat: (notebookId: string, chatId: string) => Promise<void>;
  switchNotebookChat: (notebookId: string, chatId: string) => Promise<void>;
  renameNotebookChat: (notebookId: string, chatId: string, title: string) => Promise<void>;
  updateChatSettings: (notebookId: string, chatId: string, settings: Partial<NotebookChatSettings>) => Promise<void>;
  addMessageToNotebookChat: (notebookId: string, chatId: string, message: NotebookChatMessage) => Promise<void>;
  updateLastNotebookMessage: (notebookId: string, chatId: string, content: string, papers?: SearchResultPaper[]) => Promise<void>;
  loadNotebooks: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  // ==================== Initialization ====================
  isInitialized: false,

  initializeApp: async () => {
    try {
      await Promise.all([
        get().loadInterests(),
        get().loadLibrary(),
        get().loadNotes(),
        get().loadChatSessions(),
      ]);
      set({ isInitialized: true });
    } catch (error) {
      console.error('Error initializing app:', error);
      set({ isInitialized: true }); // Still mark as initialized to show UI
    }
  },

  // ==================== User ====================
  user: {
    id: '1',
    name: 'Researcher',
    email: 'researcher@example.com',
    subscription: 'free',
  },
  setUser: (user) => set({ user }),

  // ==================== Interests ====================
  interests: [],

  loadInterests: async () => {
    try {
      const interests = await storage.getInterests();
      set({ interests });
    } catch (error) {
      console.error('Error loading interests:', error);
    }
  },

  addInterest: async (interest) => {
    const { interests } = get();
    const newInterests = [...interests, interest];
    set({ interests: newInterests });
    await storage.saveInterests(newInterests);
  },

  removeInterest: async (id) => {
    const { interests } = get();
    const newInterests = interests.filter((i) => i.id !== id);
    set({ interests: newInterests });
    await storage.saveInterests(newInterests);
  },

  setInterests: (interests) => set({ interests }),

  // ==================== Recommended Papers ====================
  recommendedPapers: [],
  isLoadingPapers: false,
  papersError: null,

  fetchRecommendedPapers: async () => {
    const { interests, libraryPapers } = get();
    console.log('[Store] Fetching papers, interests:', interests.length, 'liked:', libraryPapers.length);
    set({ isLoadingPapers: true, papersError: null });

    try {
      let papers: Paper[];

      if (interests.length > 0) {
        // Fetch papers based on user interests
        console.log('[Store] Fetching based on interests');
        papers = await arxivApi.getPapersForInterests(interests);
      } else {
        // Default: fetch recent ML/AI papers
        console.log('[Store] Fetching default ML/AI papers');
        papers = await arxivApi.getRecentPapers(['cs.LG', 'cs.CL', 'cs.AI', 'cs.CV'], 50);
      }
      console.log('[Store] Got papers:', papers.length);

      // Apply personalized ranking using TF-IDF similarity
      const rankedPapers = getDiverseRecommendations(papers, interests, libraryPapers, 30);
      console.log('[Store] Ranked papers for user');

      // Cache the papers
      await storage.savePapersCache(rankedPapers);

      // Add activity for paper processing
      const activity: AgentActivity = {
        id: Date.now().toString(),
        type: 'paper_processed',
        paperTitle: interests.length > 0 
          ? `Found ${rankedPapers.length} papers for your interests` 
          : `Fetched ${rankedPapers.length} recent papers`,
        status: 'completed',
        timestamp: new Date().toISOString(),
      };

      set({
        recommendedPapers: rankedPapers,
        isLoadingPapers: false,
        agentActivities: [activity, ...get().agentActivities].slice(0, 20),
      });
    } catch (error) {
      console.error('Error fetching papers:', error);
      
      // Try to load from cache
      const cached = await storage.getPapersCache();
      if (cached) {
        set({
          recommendedPapers: cached.papers,
          isLoadingPapers: false,
          papersError: 'Using cached data (network error)',
        });
      } else {
        set({
          isLoadingPapers: false,
          papersError: error instanceof Error ? error.message : 'Failed to fetch papers',
        });
      }
    }
  },

  setRecommendedPapers: (papers) => set({ recommendedPapers: papers }),

  // ==================== Library ====================
  libraryPapers: [],

  loadLibrary: async () => {
    try {
      const papers = await storage.getLibraryPapers();
      set({ libraryPapers: papers });
    } catch (error) {
      console.error('Error loading library:', error);
    }
  },

  addToLibrary: async (paper) => {
    const { libraryPapers } = get();
    if (libraryPapers.some((p) => p.id === paper.id)) return;

    const newLibrary = [paper, ...libraryPapers];
    set({ libraryPapers: newLibrary });
    await storage.saveLibraryPapers(newLibrary);
  },

  removeFromLibrary: async (id) => {
    const { libraryPapers } = get();
    const newLibrary = libraryPapers.filter((p) => p.id !== id);
    set({ libraryPapers: newLibrary });
    await storage.saveLibraryPapers(newLibrary);
  },

  isInLibrary: (paperId) => {
    return get().libraryPapers.some((p) => p.id === paperId);
  },

  // ==================== Search ====================
  searchQuery: '',
  searchResults: [],
  isSearching: false,

  setSearchQuery: (query) => set({ searchQuery: query }),

  searchPapers: async (query) => {
    if (!query.trim()) {
      set({ searchResults: [], isSearching: false });
      return;
    }

    set({ isSearching: true, searchQuery: query });

    try {
      console.log('[Store] Searching for:', query);
      const papers = await arxivApi.searchPapers(query, 30);
      console.log('[Store] Search results:', papers.length);
      set({ searchResults: papers, isSearching: false });
    } catch (error) {
      console.error('Error searching papers:', error);
      set({ isSearching: false });
    }
  },

  clearSearch: () => set({ searchQuery: '', searchResults: [] }),

  // ==================== Notes ====================
  notes: {},

  loadNotes: async () => {
    try {
      const notes = await storage.getAllNotes();
      set({ notes });
    } catch (error) {
      console.error('Error loading notes:', error);
    }
  },

  addNote: async (paperId, note) => {
    const { notes } = get();
    const paperNotes = notes[paperId] || [];
    const newNotes = {
      ...notes,
      [paperId]: [...paperNotes, note],
    };
    set({ notes: newNotes });
    await storage.saveAllNotes(newNotes);
  },

  updateNote: async (paperId, noteId, content) => {
    const { notes } = get();
    const paperNotes = notes[paperId] || [];
    const updatedNotes = paperNotes.map((n) =>
      n.id === noteId ? { ...n, content, updatedAt: new Date().toISOString() } : n
    );
    const newNotes = { ...notes, [paperId]: updatedNotes };
    set({ notes: newNotes });
    await storage.saveAllNotes(newNotes);
  },

  deleteNote: async (paperId, noteId) => {
    const { notes } = get();
    const paperNotes = notes[paperId] || [];
    const filteredNotes = paperNotes.filter((n) => n.id !== noteId);
    const newNotes = { ...notes, [paperId]: filteredNotes };
    set({ notes: newNotes });
    await storage.saveAllNotes(newNotes);
  },

  // ==================== Chat Sessions ====================
  chatSessions: {},

  loadChatSessions: async () => {
    try {
      const sessions = await storage.getChatSessions();
      set({ chatSessions: sessions });
    } catch (error) {
      console.error('Error loading chat sessions:', error);
    }
  },

  getChatSession: (paperId) => {
    return get().chatSessions[paperId];
  },

  addMessageToSession: async (paperId, message) => {
    const { chatSessions } = get();
    const existingSession = chatSessions[paperId];

    const updatedSession: ChatSession = existingSession
      ? {
          ...existingSession,
          messages: [...existingSession.messages, message],
          updatedAt: new Date().toISOString(),
        }
      : {
          id: paperId,
          paperId,
          messages: [message],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

    const newSessions = { ...chatSessions, [paperId]: updatedSession };
    set({ chatSessions: newSessions });
    await storage.saveChatSessions(newSessions);
  },

  updateLastMessage: async (paperId, content) => {
    const { chatSessions } = get();
    const session = chatSessions[paperId];
    if (!session || session.messages.length === 0) return;

    const messages = [...session.messages];
    messages[messages.length - 1] = {
      ...messages[messages.length - 1],
      content,
      isStreaming: false,
    };

    const newSessions = {
      ...chatSessions,
      [paperId]: { ...session, messages, updatedAt: new Date().toISOString() },
    };

    set({ chatSessions: newSessions });
    await storage.saveChatSessions(newSessions);
  },

  // ==================== Agent Activity ====================
  agentActivities: [],

  addActivity: (activity) => {
    set((state) => ({
      agentActivities: [activity, ...state.agentActivities].slice(0, 50),
    }));
  },

  // ==================== Settings ====================
  settings: {
    theme: 'system',
    notificationsEnabled: true,
    dailyDigestEnabled: false,
    defaultPaperSource: 'arxiv',
    modelSlug: 'lfm2-1.2b',
  },

  updateSettings: (newSettings) => {
    set((state) => ({
      settings: { ...state.settings, ...newSettings },
    }));
  },

  // ==================== Helpers ====================
  getPaperById: (paperId) => {
    const { recommendedPapers, libraryPapers, searchResults } = get();
    return (
      recommendedPapers.find((p) => p.id === paperId) ||
      libraryPapers.find((p) => p.id === paperId) ||
      searchResults.find((p) => p.id === paperId)
    );
  },

  // ==================== Notebooks ====================
  notebooks: [],
  notebookChatSessions: {},

  loadNotebooks: async () => {
    try {
      const notebooks = await storage.getNotebooks();
      const sessions = await storage.getNotebookChatSessions();
      set({ notebooks: notebooks || [], notebookChatSessions: sessions || {} });
    } catch (error) {
      console.error('Error loading notebooks:', error);
    }
  },

  createNotebook: async (title, description) => {
    const colors = ['#6366f1', '#8b5cf6', '#ec4899', '#f97316', '#14b8a6', '#3b82f6'];
    const randomColor = colors[Math.floor(Math.random() * colors.length)];
    
    const notebook: Notebook = {
      id: `notebook-${Date.now()}`,
      title,
      description,
      color: randomColor,
      paperIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const newNotebooks = [...get().notebooks, notebook];
    set({ notebooks: newNotebooks });
    await storage.saveNotebooks(newNotebooks);
    return notebook;
  },

  updateNotebook: async (id, updates) => {
    const { notebooks } = get();
    const newNotebooks = notebooks.map((n) =>
      n.id === id ? { ...n, ...updates, updatedAt: new Date().toISOString() } : n
    );
    set({ notebooks: newNotebooks });
    await storage.saveNotebooks(newNotebooks);
  },

  deleteNotebook: async (id) => {
    const { notebooks, notebookChatSessions } = get();
    const newNotebooks = notebooks.filter((n) => n.id !== id);
    const newSessions = { ...notebookChatSessions };
    delete newSessions[id];
    
    set({ notebooks: newNotebooks, notebookChatSessions: newSessions });
    await storage.saveNotebooks(newNotebooks);
    await storage.saveNotebookChatSessions(newSessions);
  },

  addPaperToNotebook: async (notebookId, paper) => {
    const { notebooks, libraryPapers, addToLibrary } = get();
    
    // Also add to library if not already there
    if (!libraryPapers.find((p) => p.id === paper.id)) {
      await addToLibrary(paper);
    }

    // Index paper for RAG
    await indexPaper(paper);

    const newNotebooks = notebooks.map((n) => {
      if (n.id === notebookId && !n.paperIds.includes(paper.id)) {
        return {
          ...n,
          paperIds: [...n.paperIds, paper.id],
          updatedAt: new Date().toISOString(),
        };
      }
      return n;
    });
    
    set({ notebooks: newNotebooks });
    await storage.saveNotebooks(newNotebooks);
  },

  removePaperFromNotebook: async (notebookId, paperId) => {
    const { notebooks } = get();
    const newNotebooks = notebooks.map((n) => {
      if (n.id === notebookId) {
        return {
          ...n,
          paperIds: n.paperIds.filter((id) => id !== paperId),
          updatedAt: new Date().toISOString(),
        };
      }
      return n;
    });
    
    set({ notebooks: newNotebooks });
    await storage.saveNotebooks(newNotebooks);
  },

  getNotebookPapers: (notebookId) => {
    const { notebooks, libraryPapers } = get();
    const notebook = notebooks.find((n) => n.id === notebookId);
    if (!notebook) return [];
    
    return notebook.paperIds
      .map((id) => libraryPapers.find((p) => p.id === id))
      .filter((p): p is Paper => p !== undefined);
  },

  getNotebookById: (notebookId) => {
    return get().notebooks.find((n) => n.id === notebookId);
  },

  getNotebookChatSession: (notebookId) => {
    return get().notebookChatSessions[notebookId];
  },

  getActiveChat: (notebookId) => {
    const session = get().notebookChatSessions[notebookId];
    if (!session || !session.activeChatId) return undefined;
    return session.chats.find(c => c.id === session.activeChatId);
  },

  createNotebookChat: async (notebookId, title) => {
    const { notebookChatSessions, notebooks } = get();
    const notebook = notebooks.find(n => n.id === notebookId);
    const existingSession = notebookChatSessions[notebookId];
    
    const chatNumber = existingSession ? existingSession.chats.length + 1 : 1;
    const newChat: NotebookChat = {
      id: `chat-${Date.now()}`,
      notebookId,
      title: title || `Chat ${chatNumber}`,
      messages: [],
      settings: { ...DEFAULT_CHAT_SETTINGS },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Add welcome message
    const welcomeMessage: NotebookChatMessage = {
      id: `welcome-${newChat.id}`,
      chatId: newChat.id,
      role: 'assistant',
      content: `Hi! I'm your research assistant for **"${notebook?.title || 'this notebook'}"**. I can help you search arXiv for papers, find related work, analyze research, and answer questions. What would you like to explore?`,
      timestamp: new Date().toISOString(),
    };
    newChat.messages.push(welcomeMessage);

    const updatedSession: NotebookChatSession = existingSession
      ? {
          ...existingSession,
          chats: [...existingSession.chats, newChat],
          activeChatId: newChat.id,
          updatedAt: new Date().toISOString(),
        }
      : {
          id: `session-${notebookId}`,
          notebookId,
          chats: [newChat],
          activeChatId: newChat.id,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

    const newSessions = { ...notebookChatSessions, [notebookId]: updatedSession };
    set({ notebookChatSessions: newSessions });
    await storage.saveNotebookChatSessions(newSessions);
    
    return newChat;
  },

  deleteNotebookChat: async (notebookId, chatId) => {
    const { notebookChatSessions } = get();
    const session = notebookChatSessions[notebookId];
    if (!session) return;

    const updatedChats = session.chats.filter(c => c.id !== chatId);
    const newActiveChatId = session.activeChatId === chatId
      ? (updatedChats.length > 0 ? updatedChats[updatedChats.length - 1].id : null)
      : session.activeChatId;

    const updatedSession: NotebookChatSession = {
      ...session,
      chats: updatedChats,
      activeChatId: newActiveChatId,
      updatedAt: new Date().toISOString(),
    };

    const newSessions = { ...notebookChatSessions, [notebookId]: updatedSession };
    set({ notebookChatSessions: newSessions });
    await storage.saveNotebookChatSessions(newSessions);
  },

  switchNotebookChat: async (notebookId, chatId) => {
    const { notebookChatSessions } = get();
    const session = notebookChatSessions[notebookId];
    if (!session) return;

    const updatedSession: NotebookChatSession = {
      ...session,
      activeChatId: chatId,
      updatedAt: new Date().toISOString(),
    };

    const newSessions = { ...notebookChatSessions, [notebookId]: updatedSession };
    set({ notebookChatSessions: newSessions });
    await storage.saveNotebookChatSessions(newSessions);
  },

  renameNotebookChat: async (notebookId, chatId, title) => {
    const { notebookChatSessions } = get();
    const session = notebookChatSessions[notebookId];
    if (!session) return;

    const updatedChats = session.chats.map(c =>
      c.id === chatId ? { ...c, title, updatedAt: new Date().toISOString() } : c
    );

    const updatedSession: NotebookChatSession = {
      ...session,
      chats: updatedChats,
      updatedAt: new Date().toISOString(),
    };

    const newSessions = { ...notebookChatSessions, [notebookId]: updatedSession };
    set({ notebookChatSessions: newSessions });
    await storage.saveNotebookChatSessions(newSessions);
  },

  updateChatSettings: async (notebookId, chatId, settings) => {
    const { notebookChatSessions } = get();
    const session = notebookChatSessions[notebookId];
    if (!session) return;

    const updatedChats = session.chats.map(c =>
      c.id === chatId
        ? { ...c, settings: { ...c.settings, ...settings }, updatedAt: new Date().toISOString() }
        : c
    );

    const updatedSession: NotebookChatSession = {
      ...session,
      chats: updatedChats,
      updatedAt: new Date().toISOString(),
    };

    const newSessions = { ...notebookChatSessions, [notebookId]: updatedSession };
    set({ notebookChatSessions: newSessions });
    await storage.saveNotebookChatSessions(newSessions);
  },

  addMessageToNotebookChat: async (notebookId, chatId, message) => {
    const { notebookChatSessions } = get();
    let session = notebookChatSessions[notebookId];

    // If no session or no active chat, create one
    if (!session || session.chats.length === 0) {
      await get().createNotebookChat(notebookId);
      session = get().notebookChatSessions[notebookId];
      chatId = session.activeChatId!;
    }

    const updatedChats = session.chats.map(c =>
      c.id === chatId
        ? { ...c, messages: [...c.messages, message], updatedAt: new Date().toISOString() }
        : c
    );

    const updatedSession: NotebookChatSession = {
      ...session,
      chats: updatedChats,
      updatedAt: new Date().toISOString(),
    };

    const newSessions = { ...notebookChatSessions, [notebookId]: updatedSession };
    set({ notebookChatSessions: newSessions });
    await storage.saveNotebookChatSessions(newSessions);
  },

  updateLastNotebookMessage: async (notebookId, chatId, content, papers) => {
    const { notebookChatSessions } = get();
    const session = notebookChatSessions[notebookId];
    if (!session) return;

    const chat = session.chats.find(c => c.id === chatId);
    if (!chat || chat.messages.length === 0) return;

    const updatedMessages = [...chat.messages];
    updatedMessages[updatedMessages.length - 1] = {
      ...updatedMessages[updatedMessages.length - 1],
      content,
      papers,
      isStreaming: false,
    };

    const updatedChats = session.chats.map(c =>
      c.id === chatId
        ? { ...c, messages: updatedMessages, updatedAt: new Date().toISOString() }
        : c
    );

    const updatedSession: NotebookChatSession = {
      ...session,
      chats: updatedChats,
      updatedAt: new Date().toISOString(),
    };

    const newSessions = { ...notebookChatSessions, [notebookId]: updatedSession };
    set({ notebookChatSessions: newSessions });
    await storage.saveNotebookChatSessions(newSessions);
  },
}));
