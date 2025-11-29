
import { searchPapers } from './app/src/services/arxivApi';

async function test() {
    console.log('Testing arXiv search...');

    // Test 1: Specific query
    console.log('\n--- Test 1: Specific Query "attention is all you need" ---');
    try {
        const results1 = await searchPapers('attention is all you need');
        console.log(`Found ${results1.length} papers`);
        if (results1.length > 0) {
            console.log('Top result:', results1[0].title);
        }
    } catch (e) {
        console.error('Test 1 failed:', e);
    }

    // Test 2: Broad query
    console.log('\n--- Test 2: Broad Query "machine learning" ---');
    try {
        const results2 = await searchPapers('machine learning', 5);
        console.log(`Found ${results2.length} papers`);
        results2.forEach(p => console.log(`- ${p.title}`));
    } catch (e) {
        console.error('Test 2 failed:', e);
    }
}

test();
