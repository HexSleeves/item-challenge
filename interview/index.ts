/**
 *
 * NOTE: PLEASE USE PREFERRED LANGUAGE
 *
 * Part 1: Most Frequent Secure Tag
 *
 * You are given an array of ExamItem objects.
 *
 * Implement the function `mostFrequentSecureTag`.
 *
 * Rules:
 * - Only consider items where:
 *     - securityLevel === "secure" OR
 *     - securityLevel === "highly-secure"
 * - Count every occurrence of every tag across those items.
 * - Return the tag that appears the most total times.
 * - If there is a tie, you may return any one of them.
 * - If there are no secure items, or no tags on secure items,
 *   return null.
 *
 * Example:
 *
 * const items = [
 *   {
 *     id: "1",
 *     securityLevel: "secure",
 *     metadata: { tags: ["algebra", "functions"] },
 *   },
 *   {
 *     id: "2",
 *     securityLevel: "highly-secure",
 *     metadata: { tags: ["algebra"] },
 *   },
 *   {
 *     id: "3",
 *     securityLevel: "standard",
 *     metadata: { tags: ["algebra"] },
 *   },
 * ];
 *
 * mostFrequentSecureTag(items); // "algebra"
 */

/**
 * Minimal ExamItem shape needed for this exercise.
 */
export interface ExamItem {
  id: string;
  metadata: {
    tags: string[];
  };
  securityLevel: string; // "standard" | "secure" | "highly-secure"
}

export function mostFrequentSecureTag(items: ExamItem[]): string | null {
  const countMap: Record<string, number> = {};

  for (const item of items) {
    // Handle these items
    if (
      item.securityLevel === "secure" ||
      item.securityLevel === "highly-secure"
    ) {
      // Assumption that tags will always exist
      const tags = item.metadata.tags;
      for (const tag of tags) {
        countMap[tag] = (countMap[tag] ?? 0) + 1;
      }
    }
  }

  const entries = Object.entries(countMap);
  // If no tags return null
  if (entries.length === 0) return null;

  const sortedEntries = Object.entries(countMap).sort((a, b) => b[1] - a[1]);
  const maxTagEntry = sortedEntries[0];
  return maxTagEntry[0];
}

const items = [
  {
    id: "1",
    securityLevel: "secure",
    metadata: {
      tags: ["algebra", "functions", "functions", "functions", "functions"],
    },
  },
  {
    id: "2",
    securityLevel: "highly-secure",
    metadata: { tags: ["algebra"] },
  },
  {
    id: "3",
    securityLevel: "standard",
    metadata: { tags: ["algebra"] },
  },
];

console.log("=".repeat(80))
console.log("PART 1")
console.log("=".repeat(80))
console.log("MostFrequentSecureTag:", mostFrequentSecureTag(items));
console.log()

/**
 * --------------------------------------------------
 * Part 2 — Most Dominant Secure Tag
 * --------------------------------------------------
 *
 * Now implement `mostDominantSecureTag`.
 *
 * This time, instead of counting all tag occurrences globally:
 *
 * - For each secure item:
 *     - Determine which tag(s) appear most frequently
 *       within that item.
 *     - If there is a tie for most frequent tag within
 *       the item, that item contributes 1 "dominance vote"
 *       to EACH of the tied tags.
 * - After evaluating all secure items,
 *   return the tag with the most dominance votes.
 *
 * Notes:
 * - If there is a tie in total dominance votes across all items,
 *   you may return any one of the tied tags.
 * - If there are no secure items, or no tags on secure items,
 *   return null.
 *
 */

export function mostDominantSecureTag(items: ExamItem[]): string | null {
  const dominantMap: Record<string, number> = {};

  for (const item of items) {
    // Handle these items
    if (
      item.securityLevel === "secure" ||
      item.securityLevel === "highly-secure"
    ) {
      // Assumption that tags will always exist
      const tags = item.metadata.tags;
      const tagMap: Record<string, number> = {};

      // Grab entire tag limit
      for (const tag of tags) {
        tagMap[tag] = (tagMap[tag] ?? 0) + 1;
      }

      // Figure out max of ITEM level
      const sortedEntries = Object.entries(tagMap).sort((a, b) => b[1] - a[1]);
      const maxTagEntry = sortedEntries[0];
      const maxTag = maxTagEntry[0];

      // Set dominate to 1 or + 1
      dominantMap[maxTag] = (dominantMap[maxTag] ?? 0) + 1;
    }
  }

  const entries = Object.entries(dominantMap);
  // If no tags return null
  if (entries.length === 0) return null;

  const sortedEntries = Object.entries(dominantMap).sort((a, b) => b[1] - a[1]);
  const dominantEntry = sortedEntries[0];
  return dominantEntry[0];
}

const itemsPart2 = [
     {
       id: "1",
       securityLevel: "secure",
       metadata: { tags: ["algebra", "functions", "functions", "functions"] },
     },
     {
       id: "2",
       securityLevel: "highly-secure",
       metadata: { tags: ["algebra"] },
     },
     {
       id: "3",
       securityLevel: "secure",
       metadata: { tags: ["algebra"] },
     },
   ];

console.log("=".repeat(80))
console.log("PART 2")
console.log("=".repeat(80))
console.log("MostDominantSecureTag:", mostDominantSecureTag(itemsPart2));
