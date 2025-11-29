# PaperPocket

<!-- PLACEHOLDER: Add PaperPocket icon here -->
<p align="center">
  <img src="paperpocket-images/icon-placeholder.png" alt="PaperPocket Logo" width="120" height="120">
</p>

<p align="center">
  <strong>A Mobile AI-Powered Research Paper Discovery and Analysis Application</strong>
</p>

---

## Table of Contents

1. [Overview](#overview)
2. [Features](#features)
   - [Personalized Dashboard](#personalized-dashboard)
   - [Intelligent Search](#intelligent-search)
   - [Paper Details and Analysis](#paper-details-and-analysis)
   - [Research Notebooks](#research-notebooks)
   - [AI Research Agent](#ai-research-agent)
   - [Library Management](#library-management)
   - [Settings and Customization](#settings-and-customization)
3. [Technical Architecture](#technical-architecture)
   - [Core Technologies](#core-technologies)
   - [TF-IDF Algorithm](#tf-idf-algorithm)
   - [Recommendation Engine](#recommendation-engine)
   - [Search Engine Implementation](#search-engine-implementation)
   - [AI Agent Architecture](#ai-agent-architecture)
4. [Installation](#installation)
5. [Future Development](#future-development)
6. [Acknowledgements](#acknowledgements)
7. [License](#license)

---

## Overview

PaperPocket is a React Native mobile application designed to assist researchers, students, and academics in discovering, organizing, and comprehending academic papers from arXiv. The application combines intelligent paper recommendations with on-device artificial intelligence to provide a seamless research experience, including offline AI-powered analysis capabilities.

### Primary Objectives

- Provide personalized paper recommendations based on user research interests
- Enable natural language interaction with research papers through an on-device AI agent
- Facilitate organization of papers into thematic research notebooks
- Support offline reading and analysis workflows

---

## Features

### Personalized Dashboard

<p align="center">
  <img src="paperpocket-images/dashboardforyou.png" alt="Dashboard For You" width="280">
  <img src="paperpocket-images/dashboardmorepapers.png" alt="Dashboard More Papers" width="280">
</p>

The home dashboard surfaces papers tailored to user interests using a Term Frequency-Inverse Document Frequency (TF-IDF) similarity algorithm. The recommendation engine performs the following operations:

1. **Interest Profile Construction**: Combines user-selected topics, arXiv categories, and saved papers into a weighted term frequency vector
2. **Cosine Similarity Computation**: Calculates similarity scores between the user profile and paper abstracts
3. **Category and Recency Boosting**: Applies multiplicative boosts to papers matching preferred categories and recent publication dates
4. **Citation-Aware Ranking**: Integrates citation count data from the Semantic Scholar API to prioritize influential papers

The "For You" section updates automatically, adapting to user interactions to surface increasingly relevant research.

---

### Intelligent Search

<p align="center">
  <img src="paperpocket-images/searchpage.png" alt="Search Page" width="280">
  <img src="paperpocket-images/searchpagewithreslts.png" alt="Search Results" width="280">
  <img src="paperpocket-images/searchpagewithresultsbookmarked.png" alt="Bookmarked Results" width="280">
</p>

The search system implements a hybrid search architecture combining multiple retrieval methods:

- **arXiv API Query**: Direct search against the arXiv paper database containing millions of preprints
- **Local TF-IDF Index**: Fast semantic matching against previously viewed and saved papers
- **Multi-Factor Relevance Scoring**: Ranking algorithm considering title/abstract keyword matches, category alignment, citation counts, and publication recency

Users can save papers directly from search results to build their personal research library.

---

### Paper Details and Analysis

<p align="center">
  <img src="paperpocket-images/paperdetailsview.png" alt="Paper Details" width="280">
  <img src="paperpocket-images/paperchat.png" alt="Paper Chat" width="280">
</p>

Each paper view provides:

- **Comprehensive Metadata Display**: Authors, publication date, arXiv categories, and citation counts
- **LaTeX Rendering**: Proper typesetting of mathematical notation in titles and abstracts
- **Related Papers**: Similar papers computed using TF-IDF cosine similarity on abstracts
- **AI Paper Chat**: Context-aware question answering about the paper content

The Similar Papers feature employs the same cosine similarity algorithm used in recommendations, identifying papers with overlapping terminology and concepts.

---

### Research Notebooks

<p align="center">
  <img src="paperpocket-images/notebooks.png" alt="Notebooks" width="280">
  <img src="paperpocket-images/notebookspapers.png" alt="Notebook Papers" width="280">
</p>

The notebook system enables organization of research into thematic collections:

- **Custom Collections**: Group related papers by project, topic, or literature review
- **Paper Management**: Add papers from search results, recommendations, or the saved library
- **Activity Tracking**: Monitor paper counts and last modification timestamps

---

### AI Research Agent

<p align="center">
  <img src="paperpocket-images/notebookschat1.png" alt="Notebook Chat 1" width="280">
  <img src="paperpocket-images/notebookschat2.png" alt="Notebook Chat 2" width="280">
  <img src="paperpocket-images/notebookschats.png" alt="Notebook Chats" width="280">
</p>

Each notebook includes a dedicated AI Research Agent powered by on-device inference. The agent provides the following capabilities:

**Analysis Functions**:
- **Paper Summarization**: Generate concise summaries of complex research papers
- **Methodology Comparison**: Compare approaches across multiple papers within a notebook
- **Research Gap Identification**: Identify unexplored areas based on the paper collection
- **Simplified Explanations**: Provide accessible explanations of technical concepts for non-experts
- **Literature Search**: Find related papers directly through the chat interface

**Technical Implementation**:

The research agent utilizes a Retrieval-Augmented Generation (RAG) architecture:

1. **Context Assembly**: Aggregates relevant paper content (titles, abstracts, key sections) into the model context window
2. **Tool Calling**: Executes predefined tools for arXiv search and paper detail retrieval
3. **Intent Detection**: Pattern-based routing to appropriate handlers (summarization, comparison, search)
4. **On-Device Inference**: Executes the LFM2-1.2B language model locally via Cactus React Native

**Model Specifications**:
| Parameter | Value |
|-----------|-------|
| Model | LFM2-1.2B (Liquid Foundation Model) |
| Context Window | 32,768 tokens |
| Inference | Fully on-device |
| Download Size | Approximately 600MB |

---

### Library Management

<p align="center">
  <img src="paperpocket-images/library.png" alt="Library" width="280">
</p>

The personal research library provides:

- **Offline Storage**: Papers cached locally for offline access
- **Sorting Options**: Sort by date added, title, or publication date
- **Quick Search**: Instant filtering across the library
- **Batch Operations**: Manage multiple papers simultaneously

---

### Settings and Customization

<p align="center">
  <img src="paperpocket-images/settings.png" alt="Settings" width="280">
</p>

Configuration options include:

- **AI Model Management**: Download, update, or manage the on-device AI model
- **Interest Management**: Add or remove research topics and arXiv categories
- **Notification Preferences**: Configure daily digest and new paper alerts
- **Data Management**: Clear cache, export library, or reset preferences

---

## Technical Architecture

### Core Technologies

| Component | Technology |
|-----------|------------|
| Framework | React Native with Expo |
| Navigation | React Navigation (Stack + Bottom Tabs) |
| State Management | Zustand |
| AI/ML | Cactus React Native (On-device LLM) |
| Storage | Expo FileSystem + AsyncStorage |
| UI Components | Custom components with Ionicons |

---

### TF-IDF Algorithm

The Term Frequency-Inverse Document Frequency (TF-IDF) algorithm is central to both the recommendation and search systems. TF-IDF produces a numerical statistic reflecting the importance of a term to a document within a corpus.

#### Term Frequency (TF)

Term Frequency measures how frequently a term appears in a document, normalized by document length:

$$TF(t, d) = \frac{f_{t,d}}{\sum_{t' \in d} f_{t',d}}$$

Where:
- $f_{t,d}$ is the raw count of term $t$ in document $d$
- The denominator is the total number of terms in document $d$

#### Inverse Document Frequency (IDF)

Inverse Document Frequency measures the informativeness of a term across the corpus. Rare terms receive higher weights:

$$IDF(t, D) = \log\left(\frac{|D|}{1 + |\{d \in D : t \in d\}|}\right)$$

Where:
- $|D|$ is the total number of documents in the corpus
- $|\{d \in D : t \in d\}|$ is the number of documents containing term $t$
- The addition of 1 in the denominator prevents division by zero

#### TF-IDF Weight

The final TF-IDF weight combines both components:

$$TFIDF(t, d, D) = TF(t, d) \times IDF(t, D)$$

#### Cosine Similarity

Document similarity is computed using cosine similarity between TF-IDF vectors:

$$\text{similarity}(\vec{A}, \vec{B}) = \frac{\vec{A} \cdot \vec{B}}{||\vec{A}|| \times ||\vec{B}||} = \frac{\sum_{i=1}^{n} A_i B_i}{\sqrt{\sum_{i=1}^{n} A_i^2} \times \sqrt{\sum_{i=1}^{n} B_i^2}}$$

Where $\vec{A}$ and $\vec{B}$ are TF-IDF vectors representing two documents. The result ranges from 0 (no similarity) to 1 (identical term distributions).

---

### Recommendation Engine

The personalization system implements a multi-factor scoring function:

$$\text{Score}(p) = \alpha \cdot \text{CosSim}(\vec{v}_p, \vec{v}_u) + \beta \cdot \mathbb{1}_{[\text{cat}(p) \in C_u]} + \gamma \cdot e^{-\lambda \cdot \Delta t} + \delta \cdot \log(1 + c_p)$$

Where:
- $\vec{v}_p$ is the TF-IDF vector of paper $p$
- $\vec{v}_u$ is the aggregated interest vector of user $u$
- $\text{cat}(p)$ is the set of arXiv categories for paper $p$
- $C_u$ is the set of user-preferred categories
- $\Delta t$ is the time since publication (in days)
- $c_p$ is the citation count from Semantic Scholar
- $\alpha, \beta, \gamma, \delta, \lambda$ are tunable hyperparameters

The indicator function $\mathbb{1}_{[\cdot]}$ returns 1 if the paper's category matches user preferences, 0 otherwise.

---

### Search Engine Implementation

The TF-IDF Search Index operates as follows:

1. **Tokenization**: Text is normalized (lowercased), punctuation removed, and stopwords filtered
2. **TF Computation**: Term frequency calculated and normalized by document length
3. **IDF Computation**: Inverse document frequency computed across the indexed corpus
4. **Vector Representation**: Each paper represented as a sparse TF-IDF vector
5. **Query Processing**: User queries transformed into TF-IDF vectors using the same pipeline
6. **Ranking**: Documents ranked by cosine similarity to the query vector

---

### AI Agent Architecture

The research agent implements an agentic loop with tool calling capabilities:

```
User Query
    │
    ▼
Intent Detection (Pattern Matching)
    │
    ▼
Context Assembly (RAG)
    │
    ▼
LLM Inference
    │
    ├──► Tool Call Required? ──► Execute Tool ──► Append Results ──┐
    │                                                               │
    ▼                                                               │
Final Response ◄────────────────────────────────────────────────────┘
    │
    ▼
Post-processing (Token Cleanup)
    │
    ▼
Display to User
```

**Intent Detection Patterns**:

| Pattern Category | Example Triggers | Handler |
|-----------------|------------------|---------|
| Search | `find`, `search`, `related papers` | arXiv Search Tool |
| Summarization | `summarize`, `explain`, `tell me about` | Direct RAG Response |
| Comparison | `compare`, `difference`, `contrast` | Paper Comparison Mode |
| Gap Analysis | `research gaps`, `what's missing` | Gap Analysis Handler |

---

## Installation

### Prerequisites

- Node.js version 18 or higher
- Expo CLI
- iOS Simulator (macOS) or Android Emulator, or a physical device

### Setup Instructions

```bash
# Clone the repository
git clone https://github.com/sidcraftscode/PaperPocket.git
cd PaperPocket/app

# Install dependencies
npm install

# Install iOS CocoaPods dependencies (macOS only)
cd ios && pod install && cd ..

# Start the development server
npx expo start
```

### Running on Device

```bash
# iOS
npx expo run:ios

# Android
npx expo run:android
```

---

## Future Development

### Planned Features

- PDF Viewer with annotation support
- Citation graph visualization
- Collaborative notebook sharing
- Export to reference managers (BibTeX, Zotero, Mendeley)
- Full-text search within paper content
- Custom model support for fine-tuned domain models
- Voice interface for hands-free interaction
- Companion application for Apple Watch

### Technical Improvements

- Vector database integration (FAISS/Chroma) for dense embeddings
- Streaming token-by-token response display
- Background synchronization
- Semantic chunking for improved RAG performance
- Multi-modal processing for figures and tables
- Domain-specific fine-tuned models (Computer Science, Physics, Biology)

---

## Acknowledgements

This project draws inspiration from several tools and resources in the research community:

- **arXiv Sanity**: The TF-IDF-based recommendation approach and paper similarity methodology
- **Semantic Scholar**: Citation data integration for paper ranking
- **Cactus**: On-device large language model inference capabilities
- **arXiv**: Open access to scientific preprints

---

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.

---

<p align="center">
  Developed with ❤️ for the research community
</p>
