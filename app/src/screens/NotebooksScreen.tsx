import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  RefreshControl,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { colors, spacing, typography, borderRadius, shadows, getThemeColors } from '../theme';
import type { RootStackParamList, Notebook } from '../types';
import { useAppStore } from '../store/useAppStore';

export default function NotebooksScreen() {
  // Force light mode
  const isDark = false;
  const theme = getThemeColors(isDark);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const {
    notebooks,
    loadNotebooks,
    createNotebook,
    deleteNotebook,
    getNotebookPapers,
  } = useAppStore();

  const [isModalVisible, setIsModalVisible] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Load notebooks on mount
  useFocusEffect(
    useCallback(() => {
      loadNotebooks();
    }, [loadNotebooks])
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadNotebooks();
    setIsRefreshing(false);
  };

  const handleCreateNotebook = async () => {
    if (!newTitle.trim()) {
      Alert.alert('Error', 'Please enter a notebook title');
      return;
    }

    await createNotebook(newTitle.trim(), newDescription.trim() || undefined);
    setNewTitle('');
    setNewDescription('');
    setIsModalVisible(false);
  };

  const handleDeleteNotebook = (notebook: Notebook) => {
    Alert.alert(
      'Delete Notebook',
      `Are you sure you want to delete "${notebook.title}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteNotebook(notebook.id),
        },
      ]
    );
  };

  const handleOpenNotebook = (notebookId: string) => {
    navigation.navigate('NotebookDetail', { notebookId });
  };

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <View style={[styles.emptyIcon, { backgroundColor: isDark ? 'rgba(19, 127, 236, 0.1)' : 'rgba(19, 127, 236, 0.05)' }]}>
        <Ionicons name="journal-outline" size={64} color={theme.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
        No Notebooks Yet
      </Text>
      <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
        Create a notebook to organize your research.{'\n'}
        Each notebook has an AI research assistant.
      </Text>
      <TouchableOpacity
        style={[styles.emptyButton, { backgroundColor: theme.primary }]}
        onPress={() => setIsModalVisible(true)}
      >
        <Ionicons name="add" size={20} color="#fff" />
        <Text style={styles.emptyButtonText}>Create Notebook</Text>
      </TouchableOpacity>
    </View>
  );

  const renderNotebook = (notebook: Notebook) => {
    const papers = getNotebookPapers(notebook.id);
    const paperCount = papers.length;

    return (
      <TouchableOpacity
        key={notebook.id}
        style={[
          styles.notebookCard, 
          { 
            backgroundColor: theme.card,
            borderColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.02)',
            borderWidth: 1,
          }
        ]}
        onPress={() => handleOpenNotebook(notebook.id)}
        activeOpacity={0.7}
      >
        <View style={[styles.notebookIcon, { backgroundColor: notebook.color }]}>
          <Ionicons name="book" size={24} color="#fff" />
        </View>
        <View style={styles.notebookContent}>
          <Text style={[styles.notebookTitle, { color: theme.textPrimary }]} numberOfLines={1}>
            {notebook.title}
          </Text>
          {notebook.description && (
            <Text style={[styles.notebookDesc, { color: theme.textSecondary }]} numberOfLines={2}>
              {notebook.description}
            </Text>
          )}
          <View style={styles.notebookMeta}>
            <View style={styles.metaItem}>
              <Ionicons
                name="document-text-outline"
                size={14}
                color={theme.textTertiary}
              />
              <Text style={[styles.metaText, { color: theme.textTertiary }]}>
                {paperCount} {paperCount === 1 ? 'paper' : 'papers'}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons
                name="sparkles"
                size={14}
                color={theme.primary}
              />
              <Text style={[styles.metaText, { color: theme.textTertiary }]}>
                AI Assistant
              </Text>
            </View>
          </View>
        </View>
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => handleDeleteNotebook(notebook)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons
            name="trash-outline"
            size={20}
            color={theme.textTertiary}
          />
        </TouchableOpacity>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <View>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>Workspace</Text>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Research Notebooks</Text>
        </View>
        <TouchableOpacity
          style={[styles.addButton, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)' }]}
          onPress={() => setIsModalVisible(true)}
        >
          <Ionicons name="add" size={24} color={theme.primary} />
        </TouchableOpacity>
      </View>

      {/* Hero Card */}
      <LinearGradient
        colors={isDark ? ['#1e3a8a', '#1e40af'] : ['#eff6ff', '#dbeafe']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.heroCard, { borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'transparent', borderWidth: isDark ? 1 : 0 }]}
      >
        <View>
          <Text style={[styles.heroLabel, { color: isDark ? '#93c5fd' : '#3b82f6' }]}>Active Notebooks</Text>
          <Text style={[styles.heroTitle, { color: isDark ? '#fff' : '#1e40af' }]}>{notebooks.length || 0}</Text>
        </View>
        <View style={[styles.heroDivider, { backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : 'rgba(59, 130, 246, 0.2)' }]} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.heroText, { color: isDark ? '#dbeafe' : '#1e3a8a' }]}>
            Organize papers by topic and let the agent research across all sources inside a notebook.
          </Text>
          <TouchableOpacity
            style={[styles.heroButton, { backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : '#2563eb' }]}
            onPress={() => setIsModalVisible(true)}
          >
            <Ionicons name="add-circle" size={18} color="#fff" />
            <Text style={styles.heroButtonText}>New Notebook</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {/* Notebooks List */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 100 },
          notebooks.length === 0 && styles.scrollContentEmpty,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={theme.primary}
          />
        }
      >
        {notebooks.length === 0 ? (
          renderEmptyState()
        ) : (
          <>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
              Your Notebooks
            </Text>
            {notebooks.map(renderNotebook)}
          </>
        )}
      </ScrollView>

      {/* Create Notebook Modal */}
      <Modal
        visible={isModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsModalVisible(false)}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.divider }]}>
            <TouchableOpacity onPress={() => setIsModalVisible(false)}>
              <Text style={[styles.cancelButton, { color: theme.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              New Notebook
            </Text>
            <TouchableOpacity onPress={handleCreateNotebook} disabled={!newTitle.trim()}>
              <Text style={[styles.createButton, { color: !newTitle.trim() ? theme.textTertiary : theme.primary }]}>
                Create
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.modalContent}>
            <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>Title</Text>
            <TextInput
              style={[styles.textInput, { backgroundColor: theme.cardAlt, color: theme.textPrimary }]}
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder="e.g., Transformer Research"
              placeholderTextColor={theme.textTertiary}
              autoFocus
            />

            <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>
              Description (optional)
            </Text>
            <TextInput
              style={[styles.textInput, styles.textAreaInput, { backgroundColor: theme.cardAlt, color: theme.textPrimary }]}
              value={newDescription}
              onChangeText={setNewDescription}
              placeholder="What is this research about?"
              placeholderTextColor={theme.textTertiary}
              multiline
              numberOfLines={3}
            />

            <View style={[styles.featuresList, { backgroundColor: isDark ? 'rgba(19, 127, 236, 0.1)' : '#f0f9ff' }]}>
              <Text style={[styles.featuresTitle, { color: theme.primary }]}>
                Your notebook will include:
              </Text>
              <View style={styles.featureItem}>
                <Ionicons name="checkmark-circle" size={18} color={theme.success} />
                <Text style={[styles.featureText, { color: theme.textSecondary }]}>
                  Add papers from search or library
                </Text>
              </View>
              <View style={styles.featureItem}>
                <Ionicons name="checkmark-circle" size={18} color={theme.success} />
                <Text style={[styles.featureText, { color: theme.textSecondary }]}>
                  AI research assistant with arXiv search
                </Text>
              </View>
              <View style={styles.featureItem}>
                <Ionicons name="checkmark-circle" size={18} color={theme.success} />
                <Text style={[styles.featureText, { color: theme.textSecondary }]}>
                  Chat about all papers in the notebook
                </Text>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  headerSubtitle: {
    fontSize: typography.fontSize.xs,
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontWeight: '600',
    marginBottom: 2,
  },
  headerTitle: {
    fontSize: typography.fontSize.xxl,
    fontWeight: '700',
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.lg,
    borderRadius: borderRadius.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    ...shadows.md,
  },
  heroLabel: {
    fontSize: typography.fontSize.xs,
    textTransform: 'uppercase',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  heroTitle: {
    fontSize: typography.fontSize.xxxl,
    fontWeight: '800',
    lineHeight: 40,
  },
  heroDivider: {
    width: 1,
    height: 60,
  },
  heroText: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.md,
    lineHeight: 20,
    fontWeight: '500',
  },
  heroButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
  },
  heroButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: typography.fontSize.sm,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  scrollContentEmpty: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
    marginBottom: spacing.md,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  notebookCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.md,
    ...shadows.sm,
  },
  notebookIcon: {
    width: 56,
    height: 56,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  notebookContent: {
    flex: 1,
    marginLeft: spacing.md,
    marginRight: spacing.sm,
  },
  notebookTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
    marginBottom: 4,
  },
  notebookDesc: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.xs,
    lineHeight: 20,
  },
  notebookMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: 4,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: typography.fontSize.xs,
    fontWeight: '500',
  },
  deleteButton: {
    padding: spacing.sm,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    marginTop: -40,
  },
  emptyIcon: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  emptyTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  emptyText: {
    fontSize: typography.fontSize.md,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: spacing.xl,
  },
  emptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.full,
    gap: spacing.xs,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  emptyButtonText: {
    color: '#fff',
    fontSize: typography.fontSize.md,
    fontWeight: '600',
  },
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: '600',
  },
  cancelButton: {
    fontSize: typography.fontSize.md,
  },
  createButton: {
    fontSize: typography.fontSize.md,
    fontWeight: '600',
  },
  modalContent: {
    padding: spacing.lg,
  },
  inputLabel: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  textInput: {
    borderRadius: borderRadius.md,
    padding: spacing.md,
    fontSize: typography.fontSize.md,
    marginBottom: spacing.lg,
  },
  textAreaInput: {
    height: 100,
    textAlignVertical: 'top',
  },
  featuresList: {
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
  },
  featuresTitle: {
    fontSize: typography.fontSize.sm,
    fontWeight: '600',
    marginBottom: spacing.md,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  featureText: {
    fontSize: typography.fontSize.sm,
  },
});

