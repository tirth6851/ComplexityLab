import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage, ContentSection, CodeBlock } from "@/components/content/content-page";
import { OG_IMAGE } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Python Sort Time Complexity: sorted() and list.sort()",
  description:
    "Python's sorted() and list.sort() are O(n log n) on average and in the worst case, and O(n) on ordered data. Space, key functions, stability and pitfalls.",
  alternates: { canonical: "/algorithms/python-sort" },
  openGraph: {
    title: "Python Sort Time Complexity: sorted() and list.sort()",
    description:
      "Why Python's sort is O(n log n), when it drops to O(n), what it costs in memory, and when not to sort at all.",
    url: "/algorithms/python-sort",
    images: [OG_IMAGE],
    // "article" is the only OpenGraph type the Metadata type allows modifiedTime on.
    type: "article",
    modifiedTime: "2026-12-24",
  },
};

export default function PythonSortPage() {
  return (
    <ContentPage
      eyebrow="Algorithm"
      title="Python Sort"
      dek="What sorted() and list.sort() cost in time and memory, and when a cheaper tool does the job."
      lastUpdated="2026-12-24"
      articlePath="/algorithms/python-sort"
    >
      <ContentSection heading="What is the time complexity of Python's sort?">
        <p>
          Python&rsquo;s <strong className="text-ink-primary">sorted()</strong> and{" "}
          <strong className="text-ink-primary">list.sort()</strong> take O(n log n) time on
          average and in the worst case, where n is the number of items. On data that is already
          in order they take O(n). This assumes that comparing two items takes constant time.
        </p>
      </ContentSection>

      <ContentSection heading="Timsort and runs">
        <p>
          CPython, the standard Python interpreter, uses Timsort. It is a merge sort that looks
          for <strong className="text-ink-primary">runs</strong>: stretches of the input that are
          already ascending or strictly descending. It reverses descending runs, extends short
          runs with binary insertion sort, and merges runs until one remains.
        </p>
        <p>
          Since Python 3.11, CPython has used the Powersort strategy to choose which runs to merge
          first.
        </p>
        <p>You can see the effect of runs by counting comparisons:</p>
        <CodeBlock>{`class Counted:
    total = 0

    def __init__(self, value):
        self.value = value

    def __lt__(self, other):
        Counted.total += 1
        return self.value < other.value


def comparisons(values):
    items = [Counted(value) for value in values]
    Counted.total = 0
    items.sort()
    return Counted.total`}</CodeBlock>
        <p>
          On CPython 3.11, 1,000 items in ascending order took 999 comparisons. So did 1,000
          distinct items in descending order. The same numbers shuffled took about 8,600.
        </p>
      </ContentSection>

      <ContentSection heading="Space complexity">
        <p>
          list.sort() reorders the list itself, but it is not O(1) space. Merging needs a
          temporary buffer. Without a key function it can reach about n/2 pointers, so worst-case
          auxiliary space is O(n). Data that is already in order needs no merge buffer.
        </p>
        <p>
          With a key function, Python also stores all n keys, and the merge buffer holds keys as
          well as items. That is still O(n). sorted() builds a new list of n references and then
          sorts it, so it uses O(n) extra space even on ordered input.
        </p>
      </ContentSection>

      <ContentSection heading="Key functions, reverse and stability">
        <p>
          The <code className="font-mono text-sm text-ink-primary">key</code> function is called
          exactly once per element, not once per comparison. An O(m) key function therefore adds
          O(n · m) time in total.
        </p>
        <p>
          The sort is <strong className="text-ink-primary">stable</strong>: items with equal keys
          keep their original order. Passing reverse=True does not change the complexity, and ties
          still keep their original order. Reversing an ascending result does not do that.
        </p>
        <CodeBlock>{`scores = [("ana", 90), ("bo", 85), ("cy", 90)]

high_first = sorted(scores, key=lambda row: row[1], reverse=True)
# [('ana', 90), ('cy', 90), ('bo', 85)]

flipped = sorted(scores, key=lambda row: row[1])[::-1]
# [('cy', 90), ('ana', 90), ('bo', 85)]`}</CodeBlock>
      </ContentSection>

      <ContentSection heading="Strings and dictionaries">
        <p>
          Comparing two strings is not always constant time. Python may have to read through a
          shared prefix before it finds a difference. If strings have length up to L, one
          comparison is O(L) in the worst case, and the sort is O(L · n log n). The same idea
          applies to long tuples and to a slow custom comparison method.
        </p>
        <p>
          To sort a dictionary by value, sort its items. This takes O(n log n) time and O(n)
          space. Calling sorted() on the dictionary itself returns only the sorted keys.
        </p>
        <CodeBlock>{`prices = {"tea": 3, "cake": 5, "gum": 1}

by_price = dict(sorted(prices.items(), key=lambda pair: pair[1]))
# {'gum': 1, 'tea': 3, 'cake': 5}`}</CodeBlock>
      </ContentSection>

      <ContentSection heading="When not to sort">
        <p>If you only need a few values, do not order all of them.</p>
        <CodeBlock>{`import heapq

nums = [41, 7, 93, 15, 62, 8]

smallest = min(nums)                        # O(n)
largest = max(nums)                         # O(n)
three_smallest = heapq.nsmallest(3, nums)   # O(n log k), here k = 3`}</CodeBlock>
        <p>
          min() and max() make one pass with O(1) extra space. heapq.nsmallest(k, nums) takes
          O(n log k) time and O(k) space, which helps when k is much smaller than n. When k is
          close to n, use sorted().
        </p>
      </ContentSection>

      <ContentSection heading="Sorting inside a loop">
        <p>
          A sort inside a loop is a common hidden cost. This function sorts a fresh copy of
          everything seen so far on every pass. For an even count, it takes the upper of the two middle
          values as the median:
        </p>
        <CodeBlock>{`def running_medians_slow(nums):
    seen = []
    medians = []
    for x in nums:
        seen.append(x)
        medians.append(sorted(seen)[len(seen) // 2])
    return medians`}</CodeBlock>
        <p>
          On random input that is O(n² log n) in total. Calling seen.sort() on every pass would cost less,
          about O(n) per pass, because only the new item is out of place. It is simpler still to insert
          each item where it belongs:
        </p>
        <CodeBlock>{`import bisect

def running_medians(nums):
    seen = []
    medians = []
    for x in nums:
        bisect.insort(seen, x)
        medians.append(seen[len(seen) // 2])
    return medians`}</CodeBlock>
        <p>
          bisect.insort finds the position with O(log n) comparisons, but inserting into a list
          shifts later items, which is O(n). The total is O(n²) in the worst case. If the data
          does not change inside the loop, sort it once before the loop.
        </p>
      </ContentSection>

      <ContentSection heading="Summary table">
        <div className="overflow-x-auto rounded-ds-md border border-line">
          <table className="w-full min-w-[480px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-panel/60">
                <th scope="col" className="px-4 py-3 text-ink-primary">Operation</th>
                <th scope="col" className="px-4 py-3 font-mono text-ink-primary">Time</th>
                <th scope="col" className="px-4 py-3 font-mono text-ink-primary">Extra space</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">list.sort(), already in order, no key</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(1)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">list.sort(), average and worst</td>
                <td className="px-4 py-3 font-mono text-primary">O(n log n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">sorted(), average and worst</td>
                <td className="px-4 py-3 font-mono text-primary">O(n log n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">min() or max()</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(1)</td>
              </tr>
              <tr>
                <td className="px-4 py-3 text-ink-secondary">heapq.nsmallest(k, items)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n log k)</td>
                <td className="px-4 py-3 font-mono text-primary">O(k)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </ContentSection>

      <ContentSection heading="Check your own code">
        <p>
          Paste your function into the{" "}
          <Link href="/big-o-calculator" className="text-primary hover:underline">
            Big-O calculator
          </Link>{" "}
          to get an estimate of its time and space complexity. It reads the code without running
          it, so check the result against your own reasoning.
        </p>
      </ContentSection>

      <ContentSection heading="Related pages">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <Link href="/algorithms/merge-sort" className="text-primary hover:underline">
              Merge Sort
            </Link>
            : the merging idea that Timsort builds on.
          </li>
          <li>
            <Link href="/algorithms/quicksort" className="text-primary hover:underline">
              Quicksort
            </Link>
            : a sort with an O(n²) worst case.
          </li>
          <li>
            <Link href="/algorithms/binary-search" className="text-primary hover:underline">
              Binary Search
            </Link>
            : fast lookups once your data is sorted.
          </li>
          <li>
            <Link href="/algorithms/bfs-and-dfs" className="text-primary hover:underline">
              BFS and DFS
            </Link>
            : the two basic ways to search a graph.
          </li>
          <li>
            <Link href="/complexity-cheatsheet" className="text-primary hover:underline">
              Big-O Cheat Sheet
            </Link>
            : how O(n), O(n log n) and O(n²) compare.
          </li>
        </ul>
      </ContentSection>
    </ContentPage>
  );
}
