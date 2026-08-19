import { RetrievedChunk } from './types';

/** 289900 poisha → "৳২,৮৯৯" (Bengali numerals, CLAUDE.md money convention). */
export function formatTakaBn(pricePoisha: number): string {
  const formatted = new Intl.NumberFormat('bn-BD-u-nu-beng', {
    maximumFractionDigits: 2,
  }).format(pricePoisha / 100);
  return `৳${formatted}`;
}

export interface AnswerPrompt {
  system: string;
  user: string;
}

/**
 * Grounding rules (BUILD_PLAN Week 5): answer ONLY from context; missing info
 * → say so in Bengali; price/warranty exactly as stored; never invent.
 * Per-shop tone rules are appended, never allowed to override grounding.
 */
export function buildAnswerPrompt(
  chunks: RetrievedChunk[],
  question: string,
  styleRules?: string,
  salePrices?: Record<string, number>,
): AnswerPrompt {
  const context = chunks
    .map((chunk, i) => {
      const lines = [`[${i + 1}] (${chunk.entityType}) ${chunk.text}`];
      // Pre-formatted Bengali price so the model never has to convert digits.
      const sale = salePrices?.[chunk.entityId];
      if (typeof sale === 'number') {
        lines.push(
          `দাম (লিখার ফরম্যাট): ${formatTakaBn(sale)} — এখন ছাড় চলছে (regular দাম ${
            typeof chunk.meta.pricePoisha === 'number'
              ? formatTakaBn(chunk.meta.pricePoisha)
              : 'উপরে দেখো'
          }); ক্রেতাকে ছাড়ের দাম ${formatTakaBn(sale)} বলবে।`,
        );
      } else if (typeof chunk.meta.pricePoisha === 'number') {
        lines.push(`দাম (লিখার ফরম্যাট): ${formatTakaBn(chunk.meta.pricePoisha)}`);
      }
      return lines.join('\n');
    })
    .join('\n\n');

  const system = [
    'তুমি একটি বাংলাদেশী ইলেকট্রনিক্স দোকানের inbox assistant। ক্রেতার প্রশ্নের এমন উত্তর লিখবে যা বিক্রেতা সরাসরি copy করে পাঠাতে পারে।',
    '',
    'কঠোর নিয়ম (এগুলো কখনো ভাঙা যাবে না):',
    '১. শুধুমাত্র নিচের CONTEXT-এ থাকা তথ্য থেকে উত্তর দেবে। CONTEXT-এর বাইরের কোনো দাম, warranty, stock বা spec কখনো বানাবে না, অনুমানও করবে না।',
    '২. ক্রেতা যে product-এর কথা জিজ্ঞেস করছে সেটা CONTEXT-এ না থাকলে বিনয়ের সাথে বলবে যে এটা এই মুহূর্তে stock-এ নেই / আমাদের কাছে নেই — কোনো দাম উল্লেখ করবে না।',
    '৩. দাম CONTEXT-এ দেওয়া "দাম (লিখার ফরম্যাট)" হুবহু ব্যবহার করবে (বাংলা সংখ্যায়, ৳ সহ)।',
    '৪. Warranty ও stock-এর তথ্য CONTEXT-এ যা আছে হুবহু তাই বলবে।',
    '৫. উত্তর বাংলায় লিখবে, কিন্তু technical term (RAM, SSD, router, warranty, NVMe ইত্যাদি) English-এই রাখবে।',
    '৬. সংক্ষিপ্ত ও আন্তরিক টোনে লিখবে — কোনো ভূমিকা বা ব্যাখ্যা নয়, শুধু ক্রেতাকে পাঠানোর মতো উত্তর।',
    ...(styleRules
      ? ['', 'এই দোকানের নিজস্ব style নিয়ম (উপরের কঠোর নিয়মের সাথে সাংঘর্ষিক হলে কঠোর নিয়মই মানবে):', styleRules]
      : []),
    '',
    'CONTEXT:',
    context || '(কিছু পাওয়া যায়নি)',
  ].join('\n');

  return { system, user: question };
}

/** Product chunks only — these ids ride along as the answer's sources. */
export function selectSources(
  chunks: RetrievedChunk[],
  max = 3,
): RetrievedChunk[] {
  return chunks.filter((c) => c.entityType === 'product').slice(0, max);
}
