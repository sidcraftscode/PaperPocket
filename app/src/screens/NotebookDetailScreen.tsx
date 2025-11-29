import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  StatusBar,
  Switch,
  FlatList,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { colors, spacing, typography, borderRadius, shadows, getThemeColors } from '../theme';
import type { RootStackParamList, NotebookChatMessage, Paper, SearchResultPaper, NotebookChat, NotebookChatSettings } from '../types';
import { useAppStore } from '../store/useAppStore';
import { useResearchAgent } from '../hooks/useResearchAgent';
import { LatexText, MarkdownText } from '../components';
import * as arxivApi from '../services/arxivApi';

type NotebookDetailRouteProp = RouteProp<RootStackParamList, 'NotebookDetail'>;

const SUGGESTED_PROMPTS = [
  'Search for related papers',
  'Summarize key findings',
  'Compare methodologies',
  'Identify research gaps',
];

/**
 * Clean streaming output to hide JSON and thinking tags
 */
function cleanStreamingOutput(text: string): string {
  if (!text) return '';
  
  let cleaned = text;
  
  // Remove thinking tags
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '');
  cleaned = cleaned.replace(/<think>[\s\S]*$/gi, ''); // Remove unclosed think tag
  
  // Remove JSON code blocks
  cleaned = cleaned.replace(/```json[\s\S]*?```/gi, '');
  cleaned = cleaned.replace(/```json[\s\S]*$/gi, ''); // Remove unclosed json block
  cleaned = cleaned.replace(/```[\s\S]*?```/gi, '');
  
  // Remove raw JSON that looks like tool output
  cleaned = cleaned.replace(/\{\s*"success"\s*:[\s\S]*$/gi, '');
  cleaned = cleaned.replace(/\{\s*"papers"\s*:[\s\S]*$/gi, '');
  cleaned = cleaned.replace(/\{\s*"related_papers"\s*:[\s\S]*$/gi, '');
  
  // Remove special tokens
  cleaned = cleaned.replace(/<\|.*?\|>/g, '');
  
  // Clean up whitespace
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  cleaned = cleaned.trim();
  
  return cleaned;
}

export default function NotebookDetailScreen() {
  // Force light mode
  const isDark = false;
  const theme = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<NotebookDetailRouteProp>();
  const scrollViewRef = useRef<ScrollView>(null);

  const {
    getNotebookById,
    getNotebookPapers,
    getNotebookChatSession,
    getActiveChat,
    createNotebookChat,
    deleteNotebookChat,
    switchNotebookChat,
    renameNotebookChat,
    updateChatSettings,
    addMessageToNotebookChat,
    updateLastNotebookMessage,
    removePaperFromNotebook,
    deleteNotebook,
    loadNotebooks,
    addPaperToNotebook,
    libraryPapers,
    recommendedPapers,
  } = useAppStore();

  const notebook = getNotebookById(route.params.notebookId);
  const papers = getNotebookPapers(route.params.notebookId);
  const chatSession = getNotebookChatSession(route.params.notebookId);
  const activeChat = getActiveChat(route.params.notebookId);
  const messages = activeChat?.messages || [];
  const chatSettings = activeChat?.settings;

  const {
    isDownloaded,
    isDownloading,
    downloadProgress,
    isProcessing,
    currentStep,
    completion,
    runAgent,
    downloadModel,
    stop,
  } = useResearchAgent({
    notebookId: route.params.notebookId,
    notebookTitle: notebook?.title || 'Research',
    notebookPapers: papers,
  });

  const [inputText, setInputText] = useState('');
  const [activeTab, setActiveTab] = useState<'chat' | 'papers'>('chat');
  const [isAddPaperModalVisible, setAddPaperModalVisible] = useState(false);
  const [showChatView, setShowChatView] = useState(false); // false = show chat list, true = show active chat
  const [isChatSettingsVisible, setChatSettingsVisible] = useState(false);
  const [isRenameChatVisible, setRenameChatVisible] = useState(false);
  const [renameChatId, setRenameChatId] = useState<string | null>(null);
  const [renameChatText, setRenameChatText] = useState('');
  const [paperSearch, setPaperSearch] = useState('');
  const [addedPaperIds, setAddedPaperIds] = useState<Set<string>>(new Set());

  // Don't auto-create chat - let user do it from the list
  // Create initial chat if none exists
  useEffect(() => {
    if (notebook && (!chatSession || chatSession.chats.length === 0)) {
      createNotebookChat(notebook.id);
    }
  }, [notebook, chatSession, createNotebookChat]);

  // Load notebooks on focus
  useFocusEffect(
    useCallback(() => {
      loadNotebooks();
    }, [loadNotebooks])
  );

  // Auto-scroll on new messages
  useEffect(() => {
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
  }, [messages.length, completion, currentStep]);

  /**
   * Generate a short chat title from the user's first message
   */
  const generateChatTitle = (message: string): string => {
    // Truncate to first 40 chars and clean up
    let title = message.trim();
    if (title.length > 40) {
      title = title.substring(0, 40).trim();
      // Try to cut at last word boundary
      const lastSpace = title.lastIndexOf(' ');
      if (lastSpace > 20) {
        title = title.substring(0, lastSpace);
      }
      title += '...';
    }
    return title;
  };

  const handleSend = useCallback(async () => {
    if (!inputText.trim() || !notebook || !activeChat || isProcessing || !isDownloaded) return;

    const userMessage = inputText.trim();
    setInputText('');

    // Auto-rename chat on first user message (if still default name)
    const userMessages = messages.filter(m => m.role === 'user');
    if (userMessages.length === 0 && activeChat.title.startsWith('Chat ')) {
      const newTitle = generateChatTitle(userMessage);
      renameNotebookChat(notebook.id, activeChat.id, newTitle);
    }

    // Add user message
    const userMsg: NotebookChatMessage = {
      id: `user-${Date.now()}`,
      chatId: activeChat.id,
      role: 'user',
      content: userMessage,
      timestamp: new Date().toISOString(),
    };
    await addMessageToNotebookChat(notebook.id, activeChat.id, userMsg);

    // Add placeholder for AI response
    const aiMsg: NotebookChatMessage = {
      id: `ai-${Date.now()}`,
      chatId: activeChat.id,
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      isStreaming: true,
    };
    await addMessageToNotebookChat(notebook.id, activeChat.id, aiMsg);

    try {
      const response = await runAgent(userMessage, messages);
      updateLastNotebookMessage(notebook.id, activeChat.id, response.message, response.papers);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An error occurred';
      updateLastNotebookMessage(notebook.id, activeChat.id, `⚠️ ${errorMessage}`);
    }
  }, [inputText, notebook, activeChat, isProcessing, isDownloaded, messages, runAgent, addMessageToNotebookChat, updateLastNotebookMessage, renameNotebookChat]);

  const handleSuggestedPrompt = (prompt: string) => {
    setInputText(prompt);
  };

  const handleCreateNewChat = async () => {
    if (!notebook) return;
    await createNotebookChat(notebook.id);
    setShowChatView(true); // Go to the new chat
  };

  const handleDeleteChat = (chatId: string) => {
    if (!notebook) return;
    Alert.alert(
      'Delete Chat',
      'Are you sure you want to delete this conversation?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteNotebookChat(notebook.id, chatId);
            // If we deleted the active chat, go back to list
            if (activeChat?.id === chatId) {
              setShowChatView(false);
            }
          },
        },
      ]
    );
  };

  const handleSwitchChat = async (chatId: string) => {
    if (!notebook) return;
    await switchNotebookChat(notebook.id, chatId);
    setShowChatView(true); // Go to the selected chat
  };

  const handleStartRenameChat = (chatId: string, currentTitle: string) => {
    setRenameChatId(chatId);
    setRenameChatText(currentTitle);
    setRenameChatVisible(true);
  };

  const handleConfirmRenameChat = () => {
    if (!notebook || !renameChatId || !renameChatText.trim()) return;
    renameNotebookChat(notebook.id, renameChatId, renameChatText.trim());
    setRenameChatVisible(false);
    setRenameChatId(null);
    setRenameChatText('');
  };

  const handleRemovePaper = (paper: Paper) => {
    if (!notebook) return;
    Alert.alert(
      'Remove Paper',
      `Remove "${paper.title}" from this notebook?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => removePaperFromNotebook(notebook.id, paper.id),
        },
      ]
    );
  };

  const handleDeleteNotebook = () => {
    if (!notebook) return;
    Alert.alert(
      'Delete Notebook',
      `Are you sure you want to delete "${notebook.title}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteNotebook(notebook.id);
            navigation.goBack();
          },
        },
      ]
    );
  };

  const handleShowOptions = () => {
    Alert.alert(
      notebook?.title || 'Notebook',
      undefined,
      [
        { text: 'Delete Notebook', style: 'destructive', onPress: handleDeleteNotebook },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  // Check if a paper is already added
  const isPaperAdded = (arxivId: string) => {
    // Check if in addedPaperIds set or already in notebook
    return addedPaperIds.has(arxivId) || papers.some(p => p.arxivId === arxivId);
  };

  // Add a paper from search results to the notebook (lazy UI update)
  const handleAddSearchResultPaper = async (searchPaper: SearchResultPaper) => {
    if (!notebook) return;
    
    // If already added, remove it
    if (isPaperAdded(searchPaper.arxiv_id)) {
      // Immediately update UI (lazy)
      setAddedPaperIds(prev => {
        const next = new Set(prev);
        next.delete(searchPaper.arxiv_id);
        return next;
      });
      
      // Find and remove the paper in background
      const existingPaper = papers.find(p => p.arxivId === searchPaper.arxiv_id);
      if (existingPaper) {
        removePaperFromNotebook(notebook.id, existingPaper.id);
      }
      return;
    }
    
    // Immediately show as added (lazy UI)
    setAddedPaperIds(prev => new Set(prev).add(searchPaper.arxiv_id));
    
    // Fetch and add in background
    try {
      const fullPaper = await arxivApi.getPaperById(searchPaper.arxiv_id);
      if (fullPaper) {
        await addPaperToNotebook(notebook.id, fullPaper);
      } else {
        // Revert if failed
        setAddedPaperIds(prev => {
          const next = new Set(prev);
          next.delete(searchPaper.arxiv_id);
          return next;
        });
      }
    } catch (error) {
      // Revert on error
      setAddedPaperIds(prev => {
        const next = new Set(prev);
        next.delete(searchPaper.arxiv_id);
        return next;
      });
      Alert.alert('Error', 'Failed to add paper. Please try again.');
    }
  };

  const candidatePapers = useMemo(() => {
    // Combine library and recommended papers, unique by id
    const combined = [...libraryPapers, ...recommendedPapers];
    const uniqueMap = new Map<string, Paper>();
    combined.forEach((paper) => {
      uniqueMap.set(paper.id, paper);
    });

    const filtered = Array.from(uniqueMap.values()).filter((paper) =>
      paper.title.toLowerCase().includes(paperSearch.toLowerCase())
    );

    return filtered;
  }, [libraryPapers, recommendedPapers, paperSearch]);

  const handleAddPaperFromModal = async (paper: Paper) => {
    if (!notebook) return;
    await addPaperToNotebook(notebook.id, paper);
    Alert.alert('Added', `"${paper.title}" added to ${notebook.title}`);
    setAddPaperModalVisible(false);
  };

  if (!notebook) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={[styles.header, { paddingTop: insets.top }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={24} color={theme.primary} />
          </TouchableOpacity>
        </View>
        <View style={styles.notFoundContainer}>
          <Ionicons name="folder-outline" size={64} color={theme.textTertiary} />
          <Text style={[styles.notFoundText, { color: theme.textSecondary }]}>
            Notebook not found
          </Text>
        </View>
      </View>
    );
  }

  // Filter messages to hide tool calls and raw JSON
  const visibleMessages: NotebookChatMessage[] = messages.filter((msg: NotebookChatMessage) => {
    // Hide system messages
    if (msg.role === 'system') return false;
    // Hide tool calls/results (they are handled by the agent hook and summarized in the final response or shown as "Thinking...")
    // We only want to show user messages and assistant messages that have content
    if (msg.role === 'tool') return false;
    // If it's an assistant message with tool calls but no content yet, hide it (the streaming indicator handles it)
    if (msg.role === 'assistant' && !msg.content && msg.toolCalls) return false;

    // Hide our internal tool output messages (which we now send as 'user' role with specific prefix)
    if (msg.role === 'user' && msg.content.startsWith("Tool '")) return false;

    return true;
  });

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}
    >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top, borderBottomColor: theme.divider }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={24} color={theme.primary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={[styles.notebookIcon, { backgroundColor: notebook.color }]}>
            <Ionicons name="book" size={16} color="#fff" />
          </View>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]} numberOfLines={1}>
            {notebook.title}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => setAddPaperModalVisible(true)}
          >
            <Ionicons name="add" size={24} color={theme.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={handleShowOptions}
          >
            <Ionicons name="ellipsis-horizontal" size={24} color={theme.primary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Tabs */}
      <View style={[styles.tabsContainer, { backgroundColor: theme.background, borderBottomColor: theme.divider }]}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'chat' && { backgroundColor: isDark ? 'rgba(19, 127, 236, 0.15)' : 'rgba(19, 127, 236, 0.1)' }]}
          onPress={() => setActiveTab('chat')}
        >
          <Ionicons
            name="sparkles"
            size={18}
            color={activeTab === 'chat' ? theme.primary : theme.textTertiary}
          />
          <Text style={[
            styles.tabText,
            { color: activeTab === 'chat' ? theme.primary : theme.textTertiary },
            activeTab === 'chat' && styles.tabTextActive
          ]}>
            Research Agent
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'papers' && { backgroundColor: isDark ? 'rgba(19, 127, 236, 0.15)' : 'rgba(19, 127, 236, 0.1)' }]}
          onPress={() => setActiveTab('papers')}
        >
          <Ionicons
            name="document-text"
            size={18}
            color={activeTab === 'papers' ? theme.primary : theme.textTertiary}
          />
          <Text style={[
            styles.tabText,
            { color: activeTab === 'papers' ? theme.primary : theme.textTertiary },
            activeTab === 'papers' && styles.tabTextActive
          ]}>
            Papers ({papers.length})
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'chat' ? (
        showChatView && activeChat ? (
          <>
            {/* Chat Header Bar - Back to list + Settings */}
            <View style={[styles.chatSelectorBar, { backgroundColor: theme.cardAlt, borderBottomColor: theme.divider }]}>
              <TouchableOpacity
                style={styles.chatSelectorButton}
                onPress={() => setShowChatView(false)}
              >
                <Ionicons name="chevron-back" size={20} color={theme.primary} />
                <Text style={[styles.chatSelectorTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {activeChat.title}
                </Text>
              </TouchableOpacity>
              <View style={styles.chatSelectorActions}>
                <TouchableOpacity
                  style={styles.chatSelectorAction}
                  onPress={() => handleStartRenameChat(activeChat.id, activeChat.title)}
                >
                  <Ionicons name="pencil-outline" size={18} color={theme.textSecondary} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.chatSelectorAction}
                  onPress={() => setChatSettingsVisible(true)}
                >
                  <Ionicons name="settings-outline" size={20} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Model Download Banner */}
            {!isDownloaded && (
              <View style={[styles.downloadBanner, { backgroundColor: isDark ? 'rgba(255, 149, 0, 0.2)' : 'rgba(255, 149, 0, 0.15)' }]}>
                <Ionicons name="hardware-chip" size={24} color={theme.accent} />
                <View style={styles.downloadBannerContent}>
                  <Text style={[styles.downloadTitle, { color: theme.textPrimary }]}>
                    {isDownloading ? 'Downloading AI Model...' : 'Download AI Model'}
                  </Text>
                  <Text style={[styles.downloadSubtitle, { color: theme.textSecondary }]}>
                    {isDownloading
                      ? `${Math.round(downloadProgress * 100)}% complete`
                      : 'Required for research agent (~600MB)'}
                  </Text>
                  {isDownloading && (
                    <View style={[styles.progressBarContainer, { backgroundColor: theme.divider }]}>
                      <View style={[styles.progressBar, { width: `${downloadProgress * 100}%`, backgroundColor: theme.accent }]} />
                    </View>
                  )}
                </View>
                {!isDownloading && (
                  <TouchableOpacity style={[styles.downloadButton, { backgroundColor: theme.accent }]} onPress={downloadModel}>
                    <Ionicons name="download" size={18} color="#fff" />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Chat Messages */}
            <ScrollView
              ref={scrollViewRef}
              style={styles.messagesContainer}
              contentContainerStyle={styles.messagesContent}
              showsVerticalScrollIndicator={false}
            >
              {visibleMessages
                .filter((msg) => !(msg.isStreaming && isProcessing))
                .map((message) => (
                <View
                  key={message.id}
                  style={[
                    styles.messageRow,
                    message.role === 'user' ? styles.userMessageRow : styles.aiMessageRow,
                  ]}
                >
                  {message.role === 'assistant' && (
                    <View style={[styles.avatarContainer, { backgroundColor: isDark ? 'rgba(19, 127, 236, 0.3)' : 'rgba(19, 127, 236, 0.2)' }]}>
                      <Ionicons name="sparkles" size={16} color={theme.primary} />
                    </View>
                  )}
                  {message.role === 'user' ? (
                    <View
                      style={[
                        styles.messageBubble,
                        styles.userBubble,
                        { backgroundColor: theme.primary },
                      ]}
                    >
                      <Text style={[styles.messageText, styles.userMessageText]}>
                        {message.content}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.messageContent}>
                      <View
                        style={[
                          styles.messageBubble,
                          styles.aiBubble,
                          { backgroundColor: theme.card },
                        ]}
                      >
                        {message.content ? (
                          <MarkdownText style={styles.messageText}>
                            {message.content}
                          </MarkdownText>
                        ) : message.isStreaming ? (
                          <View style={styles.typingIndicator}>
                            <ActivityIndicator size="small" color={theme.primary} />
                            <Text style={[styles.typingText, { color: theme.textSecondary }]}>
                              {currentStep || 'Thinking...'}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    
                      {/* Paper Cards */}
                      {message.papers && message.papers.length > 0 && (
                        <ScrollView 
                          horizontal 
                          showsHorizontalScrollIndicator={false}
                          style={styles.paperCardsContainer}
                        contentContainerStyle={styles.paperCardsContent}
                      >
                        {message.papers.map((paper, index) => (
                          <TouchableOpacity
                            key={paper.arxiv_id || index}
                            style={[styles.searchPaperCard, { backgroundColor: theme.card, borderColor: theme.divider }]}
                            onPress={() => handleAddSearchResultPaper(paper)}
                            activeOpacity={0.7}
                          >
                            <View style={styles.searchPaperHeader}>
                              <View style={[styles.searchPaperIcon, { backgroundColor: theme.primary + '20' }]}>
                                <Ionicons name="document-text" size={16} color={theme.primary} />
                              </View>
                              <TouchableOpacity 
                                style={[styles.addPaperBtn, { backgroundColor: isPaperAdded(paper.arxiv_id) ? '#34C759' : theme.primary }]}
                                onPress={() => handleAddSearchResultPaper(paper)}
                              >
                                <Ionicons name={isPaperAdded(paper.arxiv_id) ? "checkmark" : "add"} size={16} color="#fff" />
                              </TouchableOpacity>
                            </View>
                            <Text style={[styles.searchPaperTitle, { color: theme.textPrimary }]} numberOfLines={2}>
                              {paper.title}
                            </Text>
                            <Text style={[styles.searchPaperAuthors, { color: theme.textSecondary }]} numberOfLines={1}>
                              {paper.authors}
                            </Text>
                            {paper.published && (
                              <Text style={[styles.searchPaperDate, { color: theme.textTertiary }]}>
                                {paper.published}
                              </Text>
                            )}
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    )}
                    </View>
                  )}
                </View>
              ))}

            {/* Streaming response */}
            {isProcessing && (
              <View style={[styles.messageRow, styles.aiMessageRow]}>
                <View style={[styles.avatarContainer, { backgroundColor: isDark ? 'rgba(19, 127, 236, 0.3)' : 'rgba(19, 127, 236, 0.2)' }]}>
                  <Ionicons name="sparkles" size={16} color={theme.primary} />
                </View>
                <View style={[styles.messageBubble, styles.aiBubble, { backgroundColor: theme.card }]}>
                  {!completion || !cleanStreamingOutput(completion) ? (
                    <View style={styles.thinkingContainer}>
                      <View style={styles.thinkingHeader}>
                        <ActivityIndicator size="small" color={theme.primary} />
                        <Text style={[styles.thinkingTitle, { color: theme.primary }]}>
                          Researching
                        </Text>
                      </View>
                      <Text style={[styles.thinkingStep, { color: theme.textSecondary }]}>
                        {currentStep || 'Analyzing request...'}
                      </Text>
                    </View>
                  ) : (
                    <>
                      <MarkdownText style={styles.messageText}>
                        {cleanStreamingOutput(completion)}
                      </MarkdownText>
                      {currentStep && (
                        <View style={[styles.toolIndicator, { backgroundColor: theme.cardAlt }]}>
                          <ActivityIndicator size="small" color={theme.textTertiary} style={{ transform: [{ scale: 0.7 }] }} />
                          <Text style={[styles.toolIndicatorText, { color: theme.textTertiary }]}>
                            {currentStep}
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                </View>
              </View>
            )}
          </ScrollView>

          {/* Input Area */}
          <View style={[styles.inputContainer, { backgroundColor: theme.background, borderTopColor: theme.divider }]}>
            {/* Suggested Prompts */}
            {messages.length <= 2 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.suggestedContainer}
              >
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <TouchableOpacity
                    key={prompt}
                    style={[styles.suggestedChip, { backgroundColor: theme.cardAlt }]}
                    onPress={() => handleSuggestedPrompt(prompt)}
                  >
                    <Text style={[styles.suggestedText, { color: theme.textPrimary }]}>
                      {prompt}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            {/* Text Input */}
            <View style={styles.inputRow}>
              <TextInput
                style={[styles.textInput, { backgroundColor: theme.cardAlt, color: theme.textPrimary }]}
                value={inputText}
                onChangeText={setInputText}
                placeholder={isDownloaded ? 'Ask your research agent...' : 'Download model to chat...'}
                placeholderTextColor={theme.textTertiary}
                multiline
                maxLength={2000}
                editable={isDownloaded && !isProcessing}
              />
              {isProcessing ? (
                <TouchableOpacity style={[styles.stopButton, { backgroundColor: theme.error }]} onPress={stop}>
                  <Ionicons name="stop" size={20} color="#fff" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[
                    styles.sendButton,
                    { backgroundColor: theme.primary },
                    (!inputText.trim() || !isDownloaded) && { backgroundColor: theme.textTertiary },
                  ]}
                  onPress={handleSend}
                  disabled={!inputText.trim() || !isDownloaded}
                >
                  <Ionicons name="arrow-up" size={20} color="#fff" />
                </TouchableOpacity>
              )}
            </View>
          </View>
          </>
        ) : (
          /* Chat List Home - ChatGPT-style */
          <View style={styles.chatListHome}>
            {/* Model Download Banner */}
            {!isDownloaded && (
              <View style={[styles.downloadBanner, { backgroundColor: isDark ? 'rgba(255, 149, 0, 0.2)' : 'rgba(255, 149, 0, 0.15)' }]}>
                <Ionicons name="hardware-chip" size={24} color={theme.accent} />
                <View style={styles.downloadBannerContent}>
                  <Text style={[styles.downloadTitle, { color: theme.textPrimary }]}>
                    {isDownloading ? 'Downloading AI Model...' : 'Download AI Model'}
                  </Text>
                  <Text style={[styles.downloadSubtitle, { color: theme.textSecondary }]}>
                    {isDownloading
                      ? `${Math.round(downloadProgress * 100)}% complete`
                      : 'Required for research agent (~600MB)'}
                  </Text>
                  {isDownloading && (
                    <View style={[styles.progressBarContainer, { backgroundColor: theme.divider }]}>
                      <View style={[styles.progressBar, { width: `${downloadProgress * 100}%`, backgroundColor: theme.accent }]} />
                    </View>
                  )}
                </View>
                {!isDownloading && (
                  <TouchableOpacity style={[styles.downloadButton, { backgroundColor: theme.accent }]} onPress={downloadModel}>
                    <Ionicons name="download" size={18} color="#fff" />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* New Chat Button */}
            <TouchableOpacity
              style={[styles.newChatButton, { backgroundColor: theme.primary }]}
              onPress={handleCreateNewChat}
            >
              <Ionicons name="add" size={22} color="#fff" />
              <Text style={styles.newChatButtonText}>New Chat</Text>
            </TouchableOpacity>

            {/* Chat List */}
            <ScrollView 
              style={styles.chatListScroll}
              contentContainerStyle={styles.chatListScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {(!chatSession || chatSession.chats.length === 0) ? (
                <View style={styles.emptyChatList}>
                  <View style={[styles.emptyChatIcon, { backgroundColor: isDark ? 'rgba(19, 127, 236, 0.2)' : 'rgba(19, 127, 236, 0.1)' }]}>
                    <Ionicons name="sparkles" size={32} color={theme.primary} />
                  </View>
                  <Text style={[styles.emptyChatTitle, { color: theme.textPrimary }]}>
                    Your Research Assistant
                  </Text>
                  <Text style={[styles.emptyChatSubtitle, { color: theme.textSecondary }]}>
                    Start a conversation to search papers,{'\n'}analyze research, and discover insights.
                  </Text>
                </View>
              ) : (
                chatSession.chats.slice().reverse().map((chat) => (
                  <TouchableOpacity
                    key={chat.id}
                    style={[styles.chatListHomeItem, { backgroundColor: theme.card, borderColor: theme.divider }]}
                    onPress={() => handleSwitchChat(chat.id)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.chatListHomeIcon, { backgroundColor: theme.primary + '20' }]}>
                      <Ionicons name="chatbubble" size={18} color={theme.primary} />
                    </View>
                    <View style={styles.chatListHomeContent}>
                      <Text style={[styles.chatListHomeTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                        {chat.title}
                      </Text>
                      <Text style={[styles.chatListHomeMeta, { color: theme.textTertiary }]}>
                        {chat.messages.length} messages • {new Date(chat.updatedAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <View style={styles.chatListHomeActions}>
                      <TouchableOpacity
                        style={styles.chatListHomeActionBtn}
                        onPress={() => handleStartRenameChat(chat.id, chat.title)}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        <Ionicons name="pencil-outline" size={16} color={theme.textTertiary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.chatListHomeActionBtn}
                        onPress={() => handleDeleteChat(chat.id)}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        <Ionicons name="trash-outline" size={16} color={theme.textTertiary} />
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        )
      ) : (
        /* Papers Tab */
        <ScrollView
          style={styles.papersContainer}
          contentContainerStyle={[styles.papersContent, { paddingBottom: insets.bottom + 20 }]}
          showsVerticalScrollIndicator={false}
        >
          {papers.length === 0 ? (
            <View style={styles.emptyPapers}>
              <Ionicons
                name="document-text-outline"
                size={48}
                color={theme.textTertiary}
              />
              <Text style={[styles.emptyPapersText, { color: theme.textSecondary }]}>
                No papers in this notebook yet
              </Text>
              <Text style={[styles.emptyPapersHint, { color: theme.textTertiary }]}>
                Add papers from search or your library
              </Text>
            </View>
          ) : (
            papers.map((paper) => (
              <View
                key={paper.id}
                style={[styles.paperCard, { backgroundColor: theme.card, shadowColor: theme.textPrimary }]}
              >
                <TouchableOpacity
                  style={styles.paperCardMain}
                  onPress={() => navigation.navigate('PaperDetails', { paperId: paper.id })}
                >
                  <View style={styles.paperContent}>
                    <LatexText
                      style={[styles.paperTitle, { color: theme.textPrimary }]}
                      numberOfLines={2}
                    >
                      {paper.title}
                    </LatexText>
                    <Text style={[styles.paperAuthors, { color: theme.textSecondary }]} numberOfLines={1}>
                      {paper.authors.slice(0, 2).join(', ')}{paper.authors.length > 2 ? ' et al.' : ''}
                    </Text>
                    <Text style={[styles.paperCategories, { color: theme.textTertiary }]}>
                      {paper.categories.slice(0, 2).join(' • ')}
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={20}
                    color={theme.textTertiary}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.paperRemoveBtn, { backgroundColor: theme.error + '15' }]}
                  onPress={() => handleRemovePaper(paper)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="trash-outline" size={18} color={theme.error} />
                </TouchableOpacity>
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Safe area padding */}
      <View
        style={{
          height: insets.bottom,
          backgroundColor: theme.background,
        }}
      />

      {/* Add Paper Modal */}
      <Modal
        visible={isAddPaperModalVisible}
        animationType="slide"
        onRequestClose={() => setAddPaperModalVisible(false)}
        presentationStyle="pageSheet"
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.divider }]}>
            <TouchableOpacity onPress={() => setAddPaperModalVisible(false)}>
              <Text style={[styles.modalCancel, { color: theme.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Add Papers</Text>
            <View style={{ width: 64 }} />
          </View>
          <View style={styles.modalContent}>
            <TextInput
              style={[styles.modalSearchInput, { backgroundColor: theme.cardAlt, color: theme.textPrimary }]}
              placeholder="Search your library..."
              placeholderTextColor={theme.textTertiary}
              value={paperSearch}
              onChangeText={setPaperSearch}
            />
            <ScrollView style={{ flex: 1 }}>
              {candidatePapers.length === 0 ? (
                <View style={styles.emptyPapers}>
                  <Ionicons
                    name="document-outline"
                    size={48}
                    color={theme.textTertiary}
                  />
                  <Text style={[styles.emptyPapersText, { color: theme.textSecondary }]}>
                    No papers match your search
                  </Text>
                  <Text style={[styles.emptyPapersHint, { color: theme.textTertiary }]}>
                    Save papers to your library first
                  </Text>
                </View>
              ) : (
                candidatePapers.map((paper) => (
                  <TouchableOpacity
                    key={paper.id}
                    style={[styles.candidateCard, { backgroundColor: theme.card }]}
                    onPress={() => handleAddPaperFromModal(paper)}
                  >
                    <View style={{ flex: 1 }}>
                      <LatexText
                        style={[styles.paperTitle, { color: theme.textPrimary }]}
                        numberOfLines={2}
                      >
                        {paper.title}
                      </LatexText>
                      <Text
                        style={[styles.paperAuthors, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        {paper.authors.slice(0, 2).join(', ')}
                        {paper.authors.length > 2 ? ' et al.' : ''}
                      </Text>
                    </View>
                    <Ionicons
                      name="add-circle"
                      size={20}
                      color={theme.primary}
                    />
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Chat Settings Modal */}
      <Modal
        visible={isChatSettingsVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setChatSettingsVisible(false)}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.background, paddingTop: insets.top }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.divider }]}>
            <TouchableOpacity onPress={() => setChatSettingsVisible(false)}>
              <Text style={[styles.modalCancel, { color: theme.primary }]}>Done</Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Chat Settings</Text>
            <View style={{ width: 50 }} />
          </View>
          <ScrollView style={styles.modalContent}>
            {/* Auto-select Papers */}
            <View style={[styles.settingsSection, { backgroundColor: theme.card, borderColor: theme.divider }]}>
              <View style={styles.settingsRow}>
                <View style={styles.settingsRowContent}>
                  <Text style={[styles.settingsRowTitle, { color: theme.textPrimary }]}>
                    Auto-select Papers
                  </Text>
                  <Text style={[styles.settingsRowSubtitle, { color: theme.textSecondary }]}>
                    Agent automatically picks relevant papers for context
                  </Text>
                </View>
                <Switch
                  value={chatSettings?.autoSelectPapers ?? true}
                  onValueChange={(value) => {
                    if (notebook && activeChat) {
                      updateChatSettings(notebook.id, activeChat.id, { autoSelectPapers: value });
                    }
                  }}
                  trackColor={{ false: theme.divider, true: theme.primary }}
                />
              </View>
            </View>

            {/* Context Depth */}
            <Text style={[styles.settingsSectionTitle, { color: theme.textSecondary }]}>
              Context Detail Level
            </Text>
            <View style={[styles.settingsSection, { backgroundColor: theme.card, borderColor: theme.divider }]}>
              {(['minimal', 'standard', 'detailed'] as const).map((depth) => (
                <TouchableOpacity
                  key={depth}
                  style={[
                    styles.settingsRow,
                    depth !== 'detailed' && { borderBottomWidth: 1, borderBottomColor: theme.divider }
                  ]}
                  onPress={() => {
                    if (notebook && activeChat) {
                      updateChatSettings(notebook.id, activeChat.id, { contextDepth: depth });
                    }
                  }}
                >
                  <View style={styles.settingsRowContent}>
                    <Text style={[styles.settingsRowTitle, { color: theme.textPrimary }]}>
                      {depth.charAt(0).toUpperCase() + depth.slice(1)}
                    </Text>
                    <Text style={[styles.settingsRowSubtitle, { color: theme.textSecondary }]}>
                      {depth === 'minimal' && 'Titles and authors only'}
                      {depth === 'standard' && 'Includes abstracts'}
                      {depth === 'detailed' && 'Full paper details'}
                    </Text>
                  </View>
                  {chatSettings?.contextDepth === depth && (
                    <Ionicons name="checkmark" size={22} color={theme.primary} />
                  )}
                </TouchableOpacity>
              ))}
            </View>

            {/* Selected Papers */}
            <Text style={[styles.settingsSectionTitle, { color: theme.textSecondary }]}>
              Papers in Context ({papers.length})
            </Text>
            <View style={[styles.settingsSection, { backgroundColor: theme.card, borderColor: theme.divider }]}>
              {papers.length === 0 ? (
                <View style={styles.settingsRow}>
                  <Text style={[styles.settingsRowSubtitle, { color: theme.textSecondary }]}>
                    No papers in notebook yet
                  </Text>
                </View>
              ) : (
                papers.map((paper, index) => (
                  <View
                    key={paper.id}
                    style={[
                      styles.settingsRow,
                      index < papers.length - 1 && { borderBottomWidth: 1, borderBottomColor: theme.divider }
                    ]}
                  >
                    <View style={styles.settingsRowContent}>
                      <Text style={[styles.settingsRowTitle, { color: theme.textPrimary }]} numberOfLines={2}>
                        {paper.title}
                      </Text>
                      <Text style={[styles.settingsRowSubtitle, { color: theme.textSecondary }]} numberOfLines={1}>
                        {paper.authors.slice(0, 2).join(', ')}
                      </Text>
                    </View>
                    <Ionicons name="checkmark-circle" size={22} color={theme.success || '#34C759'} />
                  </View>
                ))
              )}
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Rename Chat Modal */}
      <Modal
        visible={isRenameChatVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setRenameChatVisible(false)}
      >
        <TouchableOpacity 
          style={styles.renameModalOverlay} 
          activeOpacity={1} 
          onPress={() => setRenameChatVisible(false)}
        >
          <View style={[styles.renameModalContent, { backgroundColor: theme.card }]}>
            <Text style={[styles.renameModalTitle, { color: theme.textPrimary }]}>
              Rename Chat
            </Text>
            <TextInput
              style={[styles.renameModalInput, { backgroundColor: theme.cardAlt, color: theme.textPrimary, borderColor: theme.divider }]}
              value={renameChatText}
              onChangeText={setRenameChatText}
              placeholder="Enter chat name..."
              placeholderTextColor={theme.textTertiary}
              autoFocus
              selectTextOnFocus
              onSubmitEditing={handleConfirmRenameChat}
            />
            <View style={styles.renameModalButtons}>
              <TouchableOpacity 
                style={[styles.renameModalButton, { backgroundColor: theme.cardAlt }]}
                onPress={() => setRenameChatVisible(false)}
              >
                <Text style={[styles.renameModalButtonText, { color: theme.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.renameModalButton, { backgroundColor: theme.primary }]}
                onPress={handleConfirmRenameChat}
              >
                <Text style={[styles.renameModalButtonText, { color: '#fff' }]}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
  },
  backButton: {
    padding: spacing.xs,
  },
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.sm,
  },
  notebookIcon: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  headerTitle: {
    flex: 1,
    fontSize: typography.fontSize.lg,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerButton: {
    padding: spacing.xs,
  },
  addPaperButton: {
    padding: spacing.xs,
  },
  tabsContainer: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.xs,
    borderRadius: borderRadius.md,
  },
  tabText: {
    fontSize: typography.fontSize.sm,
    fontWeight: '500',
  },
  tabTextActive: {
    fontWeight: '600',
  },
  notFoundContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFoundText: {
    fontSize: typography.fontSize.lg,
    marginTop: spacing.md,
  },
  downloadBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    margin: spacing.md,
    borderRadius: borderRadius.lg,
  },
  downloadBannerContent: {
    flex: 1,
    marginLeft: spacing.md,
  },
  downloadTitle: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
  },
  downloadSubtitle: {
    fontSize: typography.fontSize.xs,
  },
  progressBarContainer: {
    height: 4,
    borderRadius: 2,
    marginTop: spacing.xs,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    borderRadius: 2,
  },
  downloadButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  messageRow: {
    flexDirection: 'row',
    marginBottom: spacing.md,
    width: '100%',
  },
  userMessageRow: {
    justifyContent: 'flex-end',
  },
  aiMessageRow: {
    justifyContent: 'flex-start',
  },
  avatarContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    flexShrink: 0,
  },
  messageContent: {
    maxWidth: '85%',
    flexShrink: 1,
  },
  messageBubble: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
  },
  userBubble: {
    borderBottomRightRadius: 4,
    maxWidth: '85%',
  },
  aiBubble: {
    borderBottomLeftRadius: 4,
    flexShrink: 1,
  },
  messageText: {
    fontSize: typography.fontSize.md,
    lineHeight: 22,
    flexShrink: 1,
  },
  userMessageText: {
    color: '#fff',
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  typingText: {
    fontSize: typography.fontSize.sm,
  },
  thinkingContainer: {
    padding: spacing.xs,
    gap: spacing.xs,
  },
  thinkingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: 4,
  },
  thinkingTitle: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
  },
  thinkingStep: {
    fontSize: typography.fontSize.sm,
    fontStyle: 'italic',
    paddingLeft: spacing.lg + spacing.xs, // Align with text start
  },
  toolIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
  },
  toolIndicatorText: {
    fontSize: typography.fontSize.xs,
    fontStyle: 'italic',
  },
  inputContainer: {
    padding: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
  suggestedContainer: {
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  suggestedChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    marginRight: spacing.sm,
  },
  suggestedText: {
    fontSize: typography.fontSize.sm,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  textInput: {
    flex: 1,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.fontSize.md,
    maxHeight: 120,
    minHeight: 44,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.5,
  },
  papersContainer: {
    flex: 1,
  },
  papersContent: {
    padding: spacing.md,
  },
  emptyPapers: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    marginTop: spacing.xl,
  },
  emptyPapersText: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
    marginTop: spacing.md,
  },
  emptyPapersHint: {
    fontSize: typography.fontSize.sm,
    marginTop: spacing.xs,
  },
  paperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.md,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  paperCardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  paperRemoveBtn: {
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    marginLeft: spacing.sm,
  },
  paperContent: {
    flex: 1,
    marginRight: spacing.sm,
  },
  paperTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
    marginBottom: 4,
  },
  paperAuthors: {
    fontSize: typography.fontSize.sm,
    marginBottom: 2,
  },
  paperCategories: {
    fontSize: typography.fontSize.xs,
  },
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: '600',
  },
  modalCancel: {
    fontSize: typography.fontSize.md,
  },
  modalContent: {
    flex: 1,
    padding: spacing.md,
  },
  modalSearchInput: {
    borderRadius: borderRadius.md,
    padding: spacing.md,
    fontSize: typography.fontSize.md,
    marginBottom: spacing.md,
  },
  candidateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.sm,
    gap: spacing.md,
  },
  // Search result paper cards
  paperCardsContainer: {
    marginTop: spacing.sm,
    marginLeft: -spacing.xs,
  },
  paperCardsContent: {
    paddingHorizontal: spacing.xs,
    gap: spacing.sm,
  },
  searchPaperCard: {
    width: 200,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    marginRight: spacing.sm,
  },
  searchPaperHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  searchPaperIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addPaperBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchPaperTitle: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
    marginBottom: spacing.xs,
    lineHeight: 18,
  },
  searchPaperAuthors: {
    fontSize: typography.fontSize.xs,
    marginBottom: spacing.xs,
  },
  searchPaperDate: {
    fontSize: typography.fontSize.xs,
  },
  // Chat selector bar
  chatSelectorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  chatSelectorButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  chatSelectorTitle: {
    flex: 1,
    fontSize: typography.fontSize.md,
    fontWeight: '500',
  },
  chatSelectorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  chatSelectorAction: {
    padding: spacing.xs,
  },
  // Chat list modal
  chatListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  chatListItemContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  chatListIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatListInfo: {
    flex: 1,
  },
  chatListTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
    marginBottom: 2,
  },
  chatListSubtitle: {
    fontSize: typography.fontSize.sm,
  },
  chatListDelete: {
    padding: spacing.sm,
  },
  // Settings styles
  settingsSectionTitle: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
    textTransform: 'uppercase',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    marginHorizontal: spacing.sm,
  },
  settingsSection: {
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    minHeight: 56,
  },
  settingsRowContent: {
    flex: 1,
    marginRight: spacing.md,
  },
  settingsRowTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '500',
    marginBottom: 2,
  },
  settingsRowSubtitle: {
    fontSize: typography.fontSize.sm,
  },
  // Chat list home styles (ChatGPT-style)
  chatListHome: {
    flex: 1,
    paddingHorizontal: spacing.md,
  },
  newChatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.lg,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  newChatButtonText: {
    color: '#fff',
    fontSize: typography.fontSize.md,
    fontWeight: '600',
  },
  chatListScroll: {
    flex: 1,
  },
  chatListScrollContent: {
    paddingBottom: spacing.xl,
  },
  emptyChatList: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl * 2,
  },
  emptyChatIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  emptyChatTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: '700',
    marginBottom: spacing.sm,
    textAlign: 'center',
  },
  emptyChatSubtitle: {
    fontSize: typography.fontSize.md,
    textAlign: 'center',
    lineHeight: 22,
  },
  chatListHomeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  chatListHomeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  chatListHomeContent: {
    flex: 1,
  },
  chatListHomeTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
    marginBottom: 2,
  },
  chatListHomeMeta: {
    fontSize: typography.fontSize.sm,
  },
  chatListHomeDelete: {
    padding: spacing.sm,
    marginLeft: spacing.sm,
  },
  chatListHomeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  chatListHomeActionBtn: {
    padding: spacing.sm,
  },
  // Rename modal styles
  renameModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  renameModalContent: {
    width: '100%',
    maxWidth: 340,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    ...shadows.lg,
  },
  renameModalTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: '600',
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  renameModalInput: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    fontSize: typography.fontSize.md,
    marginBottom: spacing.md,
  },
  renameModalButtons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  renameModalButton: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
    alignItems: 'center',
  },
  renameModalButtonText: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
  },
});
