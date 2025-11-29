/**
 * LaTeX Text Renderer
 * 
 * Renders inline $math$ and common LaTeX expressions in React Native.
 */

import React from 'react';
import { Text } from 'react-native';

// Common LaTeX symbol mappings
const LATEX_SYMBOLS: Record<string, string> = {
  // Greek letters
  '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\delta': 'δ',
  '\\epsilon': 'ε', '\\zeta': 'ζ', '\\eta': 'η', '\\theta': 'θ',
  '\\iota': 'ι', '\\kappa': 'κ', '\\lambda': 'λ', '\\mu': 'μ',
  '\\nu': 'ν', '\\xi': 'ξ', '\\pi': 'π', '\\rho': 'ρ',
  '\\sigma': 'σ', '\\tau': 'τ', '\\upsilon': 'υ', '\\phi': 'φ',
  '\\chi': 'χ', '\\psi': 'ψ', '\\omega': 'ω',
  '\\Gamma': 'Γ', '\\Delta': 'Δ', '\\Theta': 'Θ', '\\Lambda': 'Λ',
  '\\Xi': 'Ξ', '\\Pi': 'Π', '\\Sigma': 'Σ', '\\Phi': 'Φ',
  '\\Psi': 'Ψ', '\\Omega': 'Ω',
  
  // Math operators
  '\\times': '×', '\\div': '÷', '\\pm': '±', '\\mp': '∓',
  '\\cdot': '·', '\\ast': '∗', '\\star': '⋆',
  '\\leq': '≤', '\\geq': '≥', '\\neq': '≠', '\\approx': '≈',
  '\\equiv': '≡', '\\sim': '∼', '\\simeq': '≃',
  '\\ll': '≪', '\\gg': '≫', '\\subset': '⊂', '\\supset': '⊃',
  '\\subseteq': '⊆', '\\supseteq': '⊇', '\\in': '∈', '\\notin': '∉',
  '\\cup': '∪', '\\cap': '∩', '\\setminus': '∖',
  '\\forall': '∀', '\\exists': '∃', '\\neg': '¬',
  '\\land': '∧', '\\lor': '∨', '\\oplus': '⊕', '\\otimes': '⊗',
  
  // Arrows
  '\\to': '→', '\\rightarrow': '→', '\\leftarrow': '←',
  '\\Rightarrow': '⇒', '\\Leftarrow': '⇐', '\\Leftrightarrow': '⇔',
  '\\mapsto': '↦', '\\uparrow': '↑', '\\downarrow': '↓',
  
  // Misc
  '\\infty': '∞', '\\partial': '∂', '\\nabla': '∇',
  '\\sum': '∑', '\\prod': '∏', '\\int': '∫',
  '\\sqrt': '√', '\\propto': '∝', '\\angle': '∠',
  '\\circ': '∘', '\\bullet': '•', '\\ldots': '…', '\\cdots': '⋯',
  '\\prime': '′', '\\emptyset': '∅', '\\varnothing': '∅',
  
  // Special
  '\\mathbb{R}': 'ℝ', '\\mathbb{N}': 'ℕ', '\\mathbb{Z}': 'ℤ',
  '\\mathbb{Q}': 'ℚ', '\\mathbb{C}': 'ℂ',
  '\\ell': 'ℓ', '\\hbar': 'ℏ',
};

/**
 * Convert LaTeX math expression to Unicode
 */
function convertLatexToUnicode(latex: string): string {
  let result = latex;
  
  // Remove $ delimiters
  result = result.replace(/^\$|\$$/g, '');
  
  // Replace LaTeX symbols
  for (const [tex, unicode] of Object.entries(LATEX_SYMBOLS)) {
    result = result.replace(new RegExp(tex.replace(/\\/g, '\\\\'), 'g'), unicode);
  }
  
  // Handle subscripts: _{...} or _x
  result = result.replace(/\_\{([^}]+)\}/g, (_, content) => {
    return toSubscript(content);
  });
  result = result.replace(/\_([a-zA-Z0-9])/g, (_, char) => {
    return toSubscript(char);
  });
  
  // Handle superscripts: ^{...} or ^x
  result = result.replace(/\^\{([^}]+)\}/g, (_, content) => {
    return toSuperscript(content);
  });
  result = result.replace(/\^([a-zA-Z0-9])/g, (_, char) => {
    return toSuperscript(char);
  });
  
  // Handle fractions: \frac{a}{b} -> a/b
  result = result.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1/$2');
  
  // Handle \text{...}
  result = result.replace(/\\text\{([^}]+)\}/g, '$1');
  result = result.replace(/\\textit\{([^}]+)\}/g, '$1');
  result = result.replace(/\\textbf\{([^}]+)\}/g, '$1');
  result = result.replace(/\\mathrm\{([^}]+)\}/g, '$1');
  result = result.replace(/\\mathcal\{([^}]+)\}/g, '$1');
  result = result.replace(/\\mathbf\{([^}]+)\}/g, '$1');
  
  // Remove remaining braces
  result = result.replace(/[{}]/g, '');
  
  // Clean up extra whitespace
  result = result.replace(/\s+/g, ' ').trim();
  
  return result;
}

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  'a': 'ₐ', 'e': 'ₑ', 'h': 'ₕ', 'i': 'ᵢ', 'j': 'ⱼ',
  'k': 'ₖ', 'l': 'ₗ', 'm': 'ₘ', 'n': 'ₙ', 'o': 'ₒ',
  'p': 'ₚ', 'r': 'ᵣ', 's': 'ₛ', 't': 'ₜ', 'u': 'ᵤ',
  'v': 'ᵥ', 'x': 'ₓ', '+': '₊', '-': '₋', '=': '₌',
  '(': '₍', ')': '₎',
};

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  'a': 'ᵃ', 'b': 'ᵇ', 'c': 'ᶜ', 'd': 'ᵈ', 'e': 'ᵉ',
  'f': 'ᶠ', 'g': 'ᵍ', 'h': 'ʰ', 'i': 'ⁱ', 'j': 'ʲ',
  'k': 'ᵏ', 'l': 'ˡ', 'm': 'ᵐ', 'n': 'ⁿ', 'o': 'ᵒ',
  'p': 'ᵖ', 'r': 'ʳ', 's': 'ˢ', 't': 'ᵗ', 'u': 'ᵘ',
  'v': 'ᵛ', 'w': 'ʷ', 'x': 'ˣ', 'y': 'ʸ', 'z': 'ᶻ',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  'T': 'ᵀ', 'H': 'ᴴ',
};

function toSubscript(text: string): string {
  return text.split('').map(c => SUBSCRIPT_MAP[c] || c).join('');
}

function toSuperscript(text: string): string {
  return text.split('').map(c => SUPERSCRIPT_MAP[c] || c).join('');
}

interface LatexTextProps {
  children: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  style?: any; // Accept same styles as RN Text component
  numberOfLines?: number;
}

/**
 * Text component that renders LaTeX math expressions
 */
export function LatexText({ children, style, numberOfLines }: LatexTextProps) {
  const renderText = () => {
    if (!children) return null;
    
    // Split by $...$ patterns
    const parts = children.split(/(\$[^$]+\$)/g);
    
    return parts.map((part, index) => {
      if (part.startsWith('$') && part.endsWith('$')) {
        // This is a math expression
        const converted = convertLatexToUnicode(part);
        return (
          <Text key={index} style={{ fontStyle: 'italic' }}>
            {converted}
          </Text>
        );
      }
      return part;
    });
  };

  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {renderText()}
    </Text>
  );
}

/**
 * Convert a string with LaTeX to plain Unicode (for non-Text contexts)
 */
export function latexToUnicode(text: string): string {
  if (!text) return '';
  
  return text.replace(/\$([^$]+)\$/g, (_, latex) => {
    return convertLatexToUnicode('$' + latex + '$');
  });
}

export default LatexText;

