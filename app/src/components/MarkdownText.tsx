/**
 * MarkdownText Component
 * 
 * Renders markdown text with support for:
 * - Bold (**text**)
 * - Italic (*text* or _text_)
 * - Headers (# ## ###)
 * - Lists (- or *)
 * - Numbered lists (1. 2. 3.)
 * - Code (`code`)
 * - Links [text](url)
 */

import React, { useMemo } from 'react';
import { Text, View, StyleSheet, Linking } from 'react-native';
import { typography, spacing, getThemeColors } from '../theme';

interface MarkdownTextProps {
  children: string;
  style?: any;
}

interface ParsedElement {
  type: 'text' | 'bold' | 'italic' | 'code' | 'header' | 'listItem' | 'numberedItem' | 'link' | 'newline';
  content: string;
  level?: number; // For headers
  url?: string; // For links
}

export function MarkdownText({ children, style }: MarkdownTextProps) {
  // Force light mode
  const isDark = false;
  const theme = getThemeColors(isDark);

  const elements = useMemo(() => parseMarkdown(children || ''), [children]);

  const renderElement = (element: ParsedElement, index: number) => {
    switch (element.type) {
      case 'header':
        const headerSize = element.level === 1 ? 20 : element.level === 2 ? 18 : 16;
        return (
          <Text
            key={index}
            style={[
              styles.header,
              { fontSize: headerSize, color: theme.textPrimary },
            ]}
          >
            {element.content}
          </Text>
        );

      case 'bold':
        return (
          <Text key={index} style={[styles.bold, { color: theme.textPrimary }]}>
            {element.content}
          </Text>
        );

      case 'italic':
        return (
          <Text key={index} style={[styles.italic, { color: theme.textPrimary }]}>
            {element.content}
          </Text>
        );

      case 'code':
        return (
          <Text
            key={index}
            style={[
              styles.code,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)',
                color: theme.primary,
              },
            ]}
          >
            {element.content}
          </Text>
        );

      case 'link':
        return (
          <Text
            key={index}
            style={[styles.link, { color: theme.primary }]}
            onPress={() => element.url && Linking.openURL(element.url)}
          >
            {element.content}
          </Text>
        );

      case 'listItem': {
        // Parse inline markdown within list item content
        const inlineElements = parseInlineMarkdown(element.content);
        return (
          <View key={index} style={styles.listItem}>
            <Text style={[styles.bullet, { color: theme.textSecondary }]}>•</Text>
            <Text style={[styles.listText, { color: theme.textPrimary }, style]}>
              {inlineElements.map((el, i) => renderInlineElement(el, i, theme, style))}
            </Text>
          </View>
        );
      }

      case 'numberedItem': {
        // Parse inline markdown within numbered item content
        const inlineElements = parseInlineMarkdown(element.content);
        return (
          <View key={index} style={styles.listItem}>
            <Text style={[styles.number, { color: theme.textSecondary }]}>
              {element.level}.
            </Text>
            <Text style={[styles.listText, { color: theme.textPrimary }, style]}>
              {inlineElements.map((el, i) => renderInlineElement(el, i, theme, style))}
            </Text>
          </View>
        );
      }

      case 'newline':
        return <Text key={index}>{'\n'}</Text>;

      case 'text':
      case 'bold':
      case 'italic':
      case 'code':
      case 'link':
      default:
        // For inline elements, render them inline
        return renderInlineElement(element, index, theme, style);
    }
  };

  // Helper to render inline elements (bold, italic, code, etc.)
  const renderInlineElement = (element: ParsedElement, index: number, themeColors: any, textStyle: any) => {
    switch (element.type) {
      case 'bold':
        return (
          <Text key={index} style={[styles.bold, { color: themeColors.textPrimary }]}>
            {element.content}
          </Text>
        );
      case 'italic':
        return (
          <Text key={index} style={[styles.italic, { color: themeColors.textPrimary }]}>
            {element.content}
          </Text>
        );
      case 'code':
        return (
          <Text
            key={index}
            style={[
              styles.code,
              {
                backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)',
                color: themeColors.primary,
              },
            ]}
          >
            {element.content}
          </Text>
        );
      case 'link':
        return (
          <Text
            key={index}
            style={[styles.link, { color: themeColors.primary }]}
            onPress={() => element.url && Linking.openURL(element.url)}
          >
            {element.content}
          </Text>
        );
      case 'newline':
        return <Text key={index}>{'\n'}</Text>;
      default:
        return (
          <Text key={index} style={[{ color: themeColors.textPrimary }, textStyle]}>
            {element.content}
          </Text>
        );
    }
  };

  // Check if content has block elements (lists, headers)
  const hasBlockElements = elements.some(
    (e) => e.type === 'listItem' || e.type === 'numberedItem' || e.type === 'header'
  );

  if (hasBlockElements) {
    // Group consecutive inline elements together
    const groupedElements: Array<{ type: 'block' | 'inline'; elements: ParsedElement[] }> = [];
    let currentInlineGroup: ParsedElement[] = [];

    for (const element of elements) {
      if (element.type === 'listItem' || element.type === 'numberedItem' || element.type === 'header') {
        // Push any pending inline group
        if (currentInlineGroup.length > 0) {
          groupedElements.push({ type: 'inline', elements: currentInlineGroup });
          currentInlineGroup = [];
        }
        // Push block element
        groupedElements.push({ type: 'block', elements: [element] });
      } else {
        // Accumulate inline elements
        currentInlineGroup.push(element);
      }
    }
    // Don't forget the last inline group
    if (currentInlineGroup.length > 0) {
      groupedElements.push({ type: 'inline', elements: currentInlineGroup });
    }

    return (
      <View style={styles.container}>
        {groupedElements.map((group, groupIndex) => {
          if (group.type === 'block') {
            return renderElement(group.elements[0], groupIndex);
          } else {
            // Render all inline elements in a single Text
            return (
              <Text key={groupIndex} style={[styles.text, { color: theme.textPrimary }, style]}>
                {group.elements.map((el, i) => renderInlineElement(el, i, theme, style))}
              </Text>
            );
          }
        })}
      </View>
    );
  }

  // Inline rendering for simple text
  return (
    <Text style={[styles.text, { color: theme.textPrimary }, style]}>
      {elements.map((element, index) => renderInlineElement(element, index, theme, style))}
    </Text>
  );
}

function parseMarkdown(text: string): ParsedElement[] {
  const elements: ParsedElement[] = [];
  
  // Normalize multiple newlines to max 2 (one blank line)
  const normalizedText = text.replace(/\n{3,}/g, '\n\n');
  const lines = normalizedText.split('\n');

  let lastWasNewline = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    
    // Skip empty lines but track them for spacing
    if (line.trim() === '') {
      if (!lastWasNewline && i > 0 && i < lines.length - 1) {
        elements.push({ type: 'newline', content: '' });
        lastWasNewline = true;
      }
      continue;
    }
    
    lastWasNewline = false;
    
    // Headers
    const headerMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headerMatch) {
      elements.push({
        type: 'header',
        content: headerMatch[2],
        level: headerMatch[1].length,
      });
      continue;
    }

    // Bullet lists
    const bulletMatch = line.match(/^[\-\*]\s+(.+)$/);
    if (bulletMatch) {
      elements.push({
        type: 'listItem',
        content: bulletMatch[1],
      });
      continue;
    }

    // Numbered lists
    const numberedMatch = line.match(/^(\d+)\.\s+(.+)$/);
    if (numberedMatch) {
      elements.push({
        type: 'numberedItem',
        content: numberedMatch[2],
        level: parseInt(numberedMatch[1]),
      });
      continue;
    }

    // Parse inline elements
    const inlineElements = parseInlineMarkdown(line);
    elements.push(...inlineElements);
    
    // Add line break for next line (but not after last line)
    if (i < lines.length - 1 && lines[i + 1].trim() !== '') {
      elements.push({ type: 'newline', content: '' });
    }
  }

  return elements;
}

function parseInlineMarkdown(text: string): ParsedElement[] {
  const elements: ParsedElement[] = [];
  
  // Combined regex for all inline patterns
  const regex = /(\*\*(.+?)\*\*)|(\*(.+?)\*)|(_(.+?)_)|(`(.+?)`)|(\[(.+?)\]\((.+?)\))/g;
  
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    // Add text before match
    if (match.index > lastIndex) {
      elements.push({
        type: 'text',
        content: text.slice(lastIndex, match.index),
      });
    }

    if (match[1]) {
      // Bold **text**
      elements.push({ type: 'bold', content: match[2] });
    } else if (match[3]) {
      // Italic *text*
      elements.push({ type: 'italic', content: match[4] });
    } else if (match[5]) {
      // Italic _text_
      elements.push({ type: 'italic', content: match[6] });
    } else if (match[7]) {
      // Code `code`
      elements.push({ type: 'code', content: match[8] });
    } else if (match[9]) {
      // Link [text](url)
      elements.push({ type: 'link', content: match[10], url: match[11] });
    }

    lastIndex = regex.lastIndex;
  }

  // Add remaining text
  if (lastIndex < text.length) {
    elements.push({
      type: 'text',
      content: text.slice(lastIndex),
    });
  }

  // If no matches, return the whole text
  if (elements.length === 0 && text) {
    elements.push({ type: 'text', content: text });
  }

  return elements;
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'column',
    flexShrink: 1,
  },
  text: {
    fontSize: typography.fontSize.md,
    lineHeight: 22,
    flexShrink: 1,
  },
  header: {
    fontWeight: '700',
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  bold: {
    fontWeight: '700',
  },
  italic: {
    fontStyle: 'italic',
  },
  code: {
    fontFamily: 'monospace',
    fontSize: typography.fontSize.sm,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  link: {
    textDecorationLine: 'underline',
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginVertical: 1,
    paddingVertical: 2,
  },
  bullet: {
    width: 16,
    fontSize: typography.fontSize.md,
  },
  number: {
    width: 20,
    fontSize: typography.fontSize.md,
  },
  listText: {
    flex: 1,
    fontSize: typography.fontSize.md,
    lineHeight: 22,
  },
});

export default MarkdownText;
