import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  Alert,
  Share,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { colors, spacing, typography, borderRadius, shadows } from '../theme';
import type { RootStackParamList, Paper } from '../types';
import { useAppStore } from '../store/useAppStore';
import { LatexText } from '../components';
import * as arxivApi from '../services/arxivApi';
import { findSimilarPapers } from '../services/recommendations';

type PaperDetailsRouteProp = RouteProp<RootStackParamList, 'PaperDetails'>;

type TabType = 'abstract' | 'related';

export default function PaperDetailsScreen() {
  // Force light mode
  const isDark = false;
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<PaperDetailsRouteProp>();

  const { recommendedPapers = [], libraryPapers = [], searchResults = [], addToLibrary, removeFromLibrary, notebooks, addPaperToNotebook } = useAppStore();
  const [activeTab, setActiveTab] = useState<TabType>('abstract');
  const [showNotebookModal, setShowNotebookModal] = useState(false);
  const [relatedPapers, setRelatedPapers] = useState<Paper[]>([]);
  const [loadingRelated, setLoadingRelated] = useState(false);

  // Find paper from recommended, library, or search results
  const paper = [...recommendedPapers, ...libraryPapers, ...searchResults].find(
    (p) => p.id === route.params.paperId
  );

  const isInLibrary = libraryPapers.some((p) => p.id === paper?.id);

  // Fetch related papers when switching to related tab
  useEffect(() => {
    if (activeTab === 'related' && paper && relatedPapers.length === 0 && !loadingRelated) {
      fetchRelatedPapers();
    }
  }, [activeTab, paper]);

  const fetchRelatedPapers = async () => {
    if (!paper) return;
    setLoadingRelated(true);
    try {
      console.log('[Related] Finding papers similar to:', paper.title);
      
      // First, try to find similar papers from papers we already have (Karpathy/arXiv-sanity style)
      const allKnownPapers = [...libraryPapers, ...recommendedPapers, ...searchResults];
      const localSimilar = findSimilarPapers(paper, allKnownPapers, 5);
      console.log('[Related] Local similar papers found:', localSimilar.length);
      
      if (localSimilar.length >= 3) {
        // We have enough local results using TF-IDF similarity
        setRelatedPapers(localSimilar);
      } else {
        // Fetch more from arXiv using key terms from title
        const stopWords = ['the', 'a', 'an', 'of', 'in', 'for', 'on', 'with', 'to', 'and', 'or', 'is', 'are', 'using', 'based', 'via'];
        const keyTerms = paper.title
          .split(/[\s\-:,]+/)
          .filter(w => w.length > 3 && !stopWords.includes(w.toLowerCase()))
          .slice(0, 3)
          .join(' ');
        
        console.log('[Related] Searching arXiv for:', keyTerms);
        
        if (keyTerms && keyTerms.length > 3) {
          const arxivResults = await arxivApi.searchPapers(keyTerms, 10);
          console.log('[Related] arXiv results:', arxivResults?.length || 0);
          
          // Combine arXiv results with local papers
          const combinedCandidates = [...localSimilar, ...(arxivResults || [])];
          const uniqueCandidates = combinedCandidates.filter((p, index, self) => 
            index === self.findIndex(t => t.id === p.id) && p.id !== paper.id
          );
          
          // Re-rank using TF-IDF similarity (Karpathy style)
          const ranked = findSimilarPapers(paper, uniqueCandidates, 5);
          setRelatedPapers(ranked);
        } else {
          setRelatedPapers(localSimilar);
        }
      }
    } catch (error: any) {
      console.error('[Related] Error:', error?.message || error);
      // Fall back to local similar papers only
      const allKnownPapers = [...libraryPapers, ...recommendedPapers, ...searchResults];
      const localSimilar = findSimilarPapers(paper, allKnownPapers, 5);
      setRelatedPapers(localSimilar);
    } finally {
      setLoadingRelated(false);
    }
  };

  const handleShare = useCallback(async () => {
    if (paper) {
      try {
        await Share.share({
          title: paper.title,
          message: `${paper.title}\n\nby ${paper.authors.join(', ')}\n\n${paper.arxivUrl}`,
          url: paper.arxivUrl,
        });
      } catch (error) {
        console.error('Error sharing:', error);
      }
    }
  }, [paper]);

  const handleBookmark = useCallback(() => {
    if (paper) {
      if (isInLibrary) {
        removeFromLibrary(paper.id);
      } else {
        addToLibrary(paper);
      }
    }
  }, [paper, isInLibrary, addToLibrary, removeFromLibrary]);

  const handleReadPaper = useCallback(() => {
    if (paper) {
      // Open arXiv HTML version (better for mobile reading)
      // Format: https://arxiv.org/html/{arxiv_id}
      // paper.arxivId is already clean (e.g., "2312.01234"), or extract from id
      const arxivId = paper.arxivId || paper.id.replace(/v\d+$/, '');
      const htmlUrl = `https://arxiv.org/html/${arxivId}`;
      Linking.openURL(htmlUrl);
    }
  }, [paper]);

  const handleAskAI = useCallback(() => {
    if (paper) {
      navigation.navigate('AIChat', { paperId: paper.id });
    }
  }, [paper, navigation]);

  const handleAddToNotebook = useCallback(() => {
    if (!paper) return;
    
    if (notebooks.length === 0) {
      Alert.alert(
        'No Notebooks',
        'Create a notebook first to add papers.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Create Notebook', onPress: () => navigation.getParent()?.navigate('Notebooks') },
        ]
      );
      return;
    }

    // Show notebook selection modal
    setShowNotebookModal(true);
  }, [paper, notebooks, navigation]);

  const handleSelectNotebook = useCallback(async (notebookId: string, notebookTitle: string) => {
    if (!paper) return;
    
    await addPaperToNotebook(notebookId, paper);
    setShowNotebookModal(false);
    Alert.alert('Added!', `Paper added to "${notebookTitle}"`);
  }, [paper, addPaperToNotebook]);

  const handleCreateNewNotebook = useCallback(() => {
    // Navigate to notebooks tab to create new
    setShowNotebookModal(false);
    navigation.getParent()?.navigate('Notebooks');
  }, [navigation]);

  if (!paper) {
    return (
      <View style={[styles.container, isDark && styles.containerDark]}>
        <View style={[styles.header, { paddingTop: insets.top }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={28} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <View style={styles.notFoundContainer}>
          <Text style={[styles.notFoundText, isDark && styles.notFoundTextDark]}>
            Paper not found
          </Text>
        </View>
      </View>
    );
  }

  const handleRelatedPaperPress = (relatedPaper: Paper) => {
    navigation.push('PaperDetails', { paperId: relatedPaper.id });
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'abstract':
        return (
          <LatexText style={[styles.abstractText, isDark && styles.abstractTextDark]}>
            {paper.abstract}
          </LatexText>
        );
      case 'related':
        if (loadingRelated) {
          return (
            <View style={styles.placeholderContent}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.placeholderText, isDark && styles.placeholderTextDark]}>
                Finding related papers...
              </Text>
            </View>
          );
        }
        
        if (relatedPapers.length === 0) {
          return (
            <View style={styles.placeholderContent}>
              <Ionicons
                name="documents-outline"
                size={48}
                color={isDark ? colors.textTertiaryDark : colors.textTertiaryLight}
              />
              <Text style={[styles.placeholderText, isDark && styles.placeholderTextDark]}>
                No related papers found
              </Text>
            </View>
          );
        }
        
        return (
          <View style={styles.relatedPapersContainer}>
            {relatedPapers.map((relatedPaper) => (
              <TouchableOpacity
                key={relatedPaper.id}
                style={[styles.relatedPaperCard, isDark && styles.relatedPaperCardDark]}
                onPress={() => handleRelatedPaperPress(relatedPaper)}
              >
                <Text 
                  style={[styles.relatedPaperTitle, isDark && styles.relatedPaperTitleDark]}
                  numberOfLines={2}
                >
                  {relatedPaper.title}
                </Text>
                <Text style={styles.relatedPaperAuthors} numberOfLines={1}>
                  {relatedPaper.authors.slice(0, 2).join(', ')}{relatedPaper.authors.length > 2 ? ' et al.' : ''}
                </Text>
                <Text style={[styles.relatedPaperDate, isDark && styles.relatedPaperDateDark]}>
                  {new Date(relatedPaper.publishedDate).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'short',
                  })}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        );
    }
  };

  return (
    <View style={[styles.container, isDark && styles.containerDark]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="chevron-back" size={28} color={colors.primary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]} numberOfLines={1}>
          Paper Details
        </Text>
        <TouchableOpacity onPress={handleShare} style={styles.shareButton}>
          <Ionicons name="share-outline" size={24} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 150 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Title */}
        <LatexText style={[styles.title, isDark && styles.titleDark]}>{paper.title}</LatexText>

        {/* Authors */}
        <Text style={styles.authors}>{paper.authors.join(', ')}</Text>

        {/* Meta */}
        <Text style={[styles.meta, isDark && styles.metaDark]}>
          Published: {new Date(paper.publishedDate).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </Text>

        {/* Categories/Tags */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tagsContainer}
        >
          {paper.categories.map((category) => (
            <View key={category} style={[styles.tag, isDark && styles.tagDark]}>
              <Text style={styles.tagText}>{category}</Text>
            </View>
          ))}
          {paper.matchedInterest && (
            <View style={[styles.tag, isDark && styles.tagDark]}>
              <Text style={styles.tagText}>{paper.matchedInterest}</Text>
            </View>
          )}
        </ScrollView>

        {/* Tabs */}
        <View style={[styles.tabsContainer, isDark && styles.tabsContainerDark]}>
          {(['abstract', 'related'] as TabType[]).map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, activeTab === tab && styles.tabActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text
                style={[
                  styles.tabText,
                  isDark && styles.tabTextDark,
                  activeTab === tab && styles.tabTextActive,
                ]}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Tab Content */}
        <View style={styles.tabContent}>{renderTabContent()}</View>
      </ScrollView>

      {/* Footer Actions */}
      <View
        style={[
          styles.footer,
          isDark && styles.footerDark,
          { paddingBottom: insets.bottom + spacing.md },
        ]}
      >
        {/* Top row: Create new + Add to existing */}
        <View style={styles.footerRow}>
          <TouchableOpacity 
            style={[styles.createNotebookButton, isDark && styles.createNotebookButtonDark]} 
            onPress={handleCreateNewNotebook}
          >
            <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
            <Text style={styles.createNotebookText}>Create new notebook</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.existingNotebookButton, isDark && styles.existingNotebookButtonDark]} 
            onPress={notebooks.length > 0 ? handleAddToNotebook : handleCreateNewNotebook}
          >
            <Ionicons name="folder-outline" size={18} color={colors.primary} />
            <Text style={styles.existingNotebookText}>Existing</Text>
          </TouchableOpacity>
        </View>
        
        {/* Bottom row: Ask AI + Read Paper */}
        <View style={styles.footerRow}>
          <TouchableOpacity style={styles.askAiButton} onPress={handleAskAI}>
            <Ionicons name="sparkles" size={20} color="#fff" />
            <Text style={styles.askAiButtonText}>Ask AI</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.readButton} onPress={handleReadPaper}>
            <Ionicons name="reader-outline" size={20} color="#fff" />
            <Text style={styles.readButtonText}>Read Paper</Text>
          </TouchableOpacity>
        </View>
      </View>
      
      {/* Notebook Selection Modal */}
      <Modal
        visible={showNotebookModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowNotebookModal(false)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay} 
          activeOpacity={1} 
          onPress={() => setShowNotebookModal(false)}
        >
          <View style={[styles.modalContent, isDark && styles.modalContentDark]}>
            <View style={styles.modalHandle} />
            <Text style={[styles.modalTitle, isDark && styles.modalTitleDark]}>
              Add to Notebook
            </Text>
            <ScrollView style={styles.notebookList} showsVerticalScrollIndicator={false}>
              {notebooks.map((notebook) => (
                <TouchableOpacity
                  key={notebook.id}
                  style={[styles.notebookItem, isDark && styles.notebookItemDark]}
                  onPress={() => handleSelectNotebook(notebook.id, notebook.title)}
                >
                  <View style={styles.notebookItemIcon}>
                    <Ionicons name="book" size={24} color={colors.primary} />
                  </View>
                  <View style={styles.notebookItemContent}>
                    <Text style={[styles.notebookItemTitle, isDark && styles.notebookItemTitleDark]}>
                      {notebook.title}
                    </Text>
                    <Text style={styles.notebookItemCount}>
                      {notebook.paperIds?.length || 0} papers
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.textTertiaryLight} />
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity 
              style={styles.modalCancelButton}
              onPress={() => setShowNotebookModal(false)}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.backgroundLight,
  },
  containerDark: {
    backgroundColor: colors.backgroundDark,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.dividerLight,
    backgroundColor: 'rgba(246, 247, 248, 0.8)',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  headerTitle: {
    flex: 1,
    fontSize: typography.fontSize.md,
    fontWeight: '600',
    color: colors.textPrimaryLight,
    textAlign: 'center',
  },
  headerTitleDark: {
    color: colors.textPrimaryDark,
  },
  shareButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
  },
  title: {
    fontSize: typography.fontSize.xxl,
    fontWeight: '700',
    color: colors.textPrimaryLight,
    lineHeight: typography.fontSize.xxl * 1.2,
    letterSpacing: -0.5,
    marginBottom: spacing.sm,
  },
  titleDark: {
    color: colors.textPrimaryDark,
  },
  authors: {
    fontSize: typography.fontSize.sm,
    fontWeight: '500',
    color: colors.primary,
    marginBottom: spacing.sm,
  },
  meta: {
    fontSize: typography.fontSize.sm,
    color: colors.textSecondaryLight,
    marginBottom: spacing.lg,
  },
  metaDark: {
    color: colors.textSecondaryDark,
  },
  tagsContainer: {
    gap: spacing.sm,
    paddingBottom: spacing.lg,
  },
  tag: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primaryLight,
  },
  tagDark: {
    backgroundColor: colors.primaryDark,
  },
  tagText: {
    fontSize: typography.fontSize.sm,
    fontWeight: '500',
    color: colors.primary,
  },
  tabsContainer: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.dividerLight,
    marginBottom: spacing.lg,
  },
  tabsContainerDark: {
    borderBottomColor: colors.dividerDark,
  },
  tab: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: colors.primary,
  },
  tabText: {
    fontSize: typography.fontSize.sm,
    fontWeight: '500',
    color: colors.textSecondaryLight,
  },
  tabTextDark: {
    color: colors.textSecondaryDark,
  },
  tabTextActive: {
    color: colors.primary,
    fontWeight: '600',
  },
  tabContent: {
    minHeight: 200,
  },
  abstractText: {
    fontSize: typography.fontSize.md,
    lineHeight: typography.fontSize.md * 1.6,
    color: colors.textPrimaryLight,
  },
  abstractTextDark: {
    color: colors.textPrimaryDark,
  },
  placeholderContent: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
    gap: spacing.md,
  },
  placeholderText: {
    fontSize: typography.fontSize.md,
    color: colors.textSecondaryLight,
  },
  placeholderTextDark: {
    color: colors.textSecondaryDark,
  },
  addNoteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.lg,
    marginTop: spacing.md,
  },
  addNoteButtonText: {
    color: '#fff',
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: spacing.md,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    backgroundColor: 'rgba(246, 247, 248, 0.95)',
    borderTopWidth: 1,
    borderTopColor: colors.dividerLight,
  },
  footerDark: {
    backgroundColor: 'rgba(16, 25, 34, 0.95)',
    borderTopColor: colors.dividerDark,
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  createNotebookButton: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    height: 44,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: 'transparent',
  },
  createNotebookButtonDark: {
    backgroundColor: 'rgba(19, 127, 236, 0.1)',
  },
  createNotebookText: {
    color: colors.primary,
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
  },
  existingNotebookButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    height: 44,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: 'transparent',
  },
  existingNotebookButtonDark: {
    backgroundColor: 'rgba(19, 127, 236, 0.1)',
  },
  existingNotebookText: {
    color: colors.primary,
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
  },
  askAiButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: 48,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.accent,
  },
  askAiButtonText: {
    color: '#fff',
    fontSize: typography.fontSize.md,
    fontWeight: '700',
  },
  readButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: 48,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.primary,
  },
  readButtonText: {
    color: '#fff',
    fontSize: typography.fontSize.md,
    fontWeight: '700',
  },
  notFoundContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notFoundText: {
    fontSize: typography.fontSize.lg,
    color: colors.textSecondaryLight,
  },
  notFoundTextDark: {
    color: colors.textSecondaryDark,
  },
  // Related papers styles
  relatedPapersContainer: {
    gap: spacing.md,
  },
  relatedPaperCard: {
    padding: spacing.md,
    backgroundColor: colors.cardLight,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.dividerLight,
  },
  relatedPaperCardDark: {
    backgroundColor: colors.cardDark,
    borderColor: colors.dividerDark,
  },
  relatedPaperTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
    color: colors.textPrimaryLight,
    marginBottom: spacing.xs,
  },
  relatedPaperTitleDark: {
    color: colors.textPrimaryDark,
  },
  relatedPaperAuthors: {
    fontSize: typography.fontSize.sm,
    color: colors.primary,
    marginBottom: spacing.xs,
  },
  relatedPaperDate: {
    fontSize: typography.fontSize.xs,
    color: colors.textTertiaryLight,
  },
  relatedPaperDateDark: {
    color: colors.textTertiaryDark,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: colors.backgroundLight,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
    maxHeight: '70%',
  },
  modalContentDark: {
    backgroundColor: colors.backgroundDark,
  },
  modalHandle: {
    width: 36,
    height: 4,
    backgroundColor: colors.dividerLight,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.lg,
  },
  modalTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: '700',
    color: colors.textPrimaryLight,
    marginBottom: spacing.lg,
  },
  modalTitleDark: {
    color: colors.textPrimaryDark,
  },
  notebookList: {
    maxHeight: 300,
  },
  notebookItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    backgroundColor: colors.cardLight,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.sm,
  },
  notebookItemDark: {
    backgroundColor: colors.cardDark,
  },
  notebookItemIcon: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.md,
    backgroundColor: 'rgba(19, 127, 236, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  notebookItemContent: {
    flex: 1,
  },
  notebookItemTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
    color: colors.textPrimaryLight,
  },
  notebookItemTitleDark: {
    color: colors.textPrimaryDark,
  },
  notebookItemCount: {
    fontSize: typography.fontSize.sm,
    color: colors.textSecondaryLight,
    marginTop: 2,
  },
  modalCancelButton: {
    marginTop: spacing.md,
    padding: spacing.md,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: typography.fontSize.md,
    color: colors.primary,
    fontWeight: '600',
  },
});

