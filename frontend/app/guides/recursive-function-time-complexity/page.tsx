import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage, ContentSection, CodeBlock } from "@/components/content/content-page";
import { OG_IMAGE } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Recursive Function Time Complexity: How to Calculate It",
  description:
    "Find the time complexity of a recursive function in Python: factorial, binary search, Fibonacci, memoization, merge sort, subsets and the master theorem.",
  alternates: { canonical: "/guides/recursive-function-time-complexity" },
  openGraph: {
    title: "Recursive Function Time Complexity: How to Calculate It",
    description:
      "Count calls and work per call, or sum over the call tree. Worked Python examples from factorial to subsets.",
    url: "/guides/recursive-function-time-complexity",
    images: [OG_IMAGE],
    // "article" is the only OpenGraph type the Metadata type allows modifiedTime on.
    type: "article",
    modifiedTime: "2026-12-24",
  },
};

export default function RecursiveFunctionTimeComplexityGuide() {
  return (
    <ContentPage
      eyebrow="Guide"
      title="Recursive Function Time Complexity"
      dek="Count the calls, count the work in each call, and add it up. Seven Python examples show how."
      lastUpdated="2026-12-24"
      articlePath="/guides/recursive-function-time-complexity"
    >
      <ContentSection heading="How do you find the time complexity of a recursive function?">
        <p>
          The time complexity of a recursive function is the total work done across all of its
          calls. If every call does the same amount of work, multiply the number of calls by the
          work per call. If the work differs from call to call, draw the call tree and add up the
          work in every node.
        </p>
      </ContentSection>

      <ContentSection heading="The method">
        <p>
          Work per call means everything except the recursive calls themselves. Include loops,
          slices and copies. Stack space is separate: it follows the longest chain of calls that
          are open at the same time, not the total number of calls.
        </p>
      </ContentSection>

      <ContentSection heading="Factorial: O(n)">
        <CodeBlock>{`def factorial(n):
    if n <= 1:
        return 1
    return n * factorial(n - 1)    # one call, one multiplication`}</CodeBlock>
        <p>
          For n of at least 1 there are n calls, each doing constant work. Time is O(n), and the
          stack is O(n) because every call waits for the next one. This treats each multiplication
          as O(1). Python integers can grow very large, and multiplying huge numbers takes longer.
        </p>
      </ContentSection>

      <ContentSection heading="Binary search: O(log n), unless you slice">
        <p>The list must be sorted. Pass indices, so that no data is copied.</p>
        <CodeBlock>{`def binary_search(nums, target, low=0, high=None):
    if high is None:
        high = len(nums) - 1
    if low > high:
        return -1
    mid = (low + high) // 2
    if nums[mid] == target:
        return mid
    if nums[mid] < target:
        return binary_search(nums, target, mid + 1, high)
    return binary_search(nums, target, low, mid - 1)`}</CodeBlock>
        <p>
          Each call does constant work and keeps at most half of the range. So there are O(log n)
          calls, O(log n) time and O(log n) stack. Slicing looks shorter:
        </p>
        <CodeBlock>{`def contains(nums, target):
    if not nums:
        return False
    mid = len(nums) // 2
    if nums[mid] == target:
        return True
    if nums[mid] < target:
        return contains(nums[mid + 1:], target)    # copies half
    return contains(nums[:mid], target)            # copies half`}</CodeBlock>
        <p>
          There are still O(log n) calls, but the work per call is no longer constant. In the worst
          case the slices copy about n/2, then n/4, then n/8 items. That adds up to less than n, so
          the function is O(n).
        </p>
      </ContentSection>

      <ContentSection heading="Naive Fibonacci: exponential">
        <CodeBlock>{`def fib(n):
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)    # two calls`}</CodeBlock>
        <p>
          Each call makes at most two more, and the tree is at most n levels deep, so O(2ⁿ) is a
          correct upper bound. It is not tight, because the{" "}
          <code className="font-mono text-sm text-ink-primary">n - 2</code> branch ends sooner. The
          tight bound is Θ(φⁿ), where φ is about 1.618. Each step up in n multiplies the number of
          calls by about 1.618, not 2. The stack is only O(n), since one branch is explored at a
          time. These bounds treat each addition as O(1).
        </p>
      </ContentSection>

      <ContentSection heading="Memoized Fibonacci: O(n)">
        <CodeBlock>{`def fib_memo(n, memo=None):
    if memo is None:
        memo = {}
    if n <= 1:
        return n
    if n not in memo:
        memo[n] = fib_memo(n - 1, memo) + fib_memo(n - 2, memo)
    return memo[n]`}</CodeBlock>
        <p>
          Each value from 2 to n is computed once, and each computation makes two calls. That is 2n
          − 1 calls for n of at least 1. Dictionary lookups are O(1) on average, so time is O(n).
          The dictionary and the stack use O(n) space.
        </p>
      </ContentSection>

      <ContentSection heading="Merge sort: O(n log n)">
        <CodeBlock>{`def merge_sort(nums):
    if len(nums) <= 1:
        return nums
    mid = len(nums) // 2
    left = merge_sort(nums[:mid])     # T(n/2)
    right = merge_sort(nums[mid:])    # T(n/2)
    merged = []                       # merging is O(n)
    i = j = 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:
            merged.append(left[i])
            i += 1
        else:
            merged.append(right[j])
            j += 1
    merged.extend(left[i:])
    merged.extend(right[j:])
    return merged`}</CodeBlock>
        <p>
          The recurrence is T(n) = 2T(n/2) + O(n). Calls differ in size, so add the work level by
          level. Each level of the tree handles n items in total, and there are about log₂ n
          levels. The total is O(n log n). Slicing does not change this, because each call already
          does O(n) work to merge.
        </p>
      </ContentSection>

      <ContentSection heading="Subsets: O(n × 2ⁿ)">
        <CodeBlock>{`def subsets(nums):
    result = []
    current = []

    def explore(i):
        if i == len(nums):
            result.append(current.copy())    # copies up to n items
            return
        explore(i + 1)                       # leave nums[i] out
        current.append(nums[i])
        explore(i + 1)                       # take nums[i]
        current.pop()

    explore(0)
    return result`}</CodeBlock>
        <p>
          There are 2ⁿ subsets and fewer than 2ⁿ⁺¹ calls. Only the leaves copy a list, and the
          average copy holds n/2 items. That gives O(n × 2ⁿ) time. The output takes O(n × 2ⁿ)
          space, while the stack takes only O(n).
        </p>
      </ContentSection>

      <ContentSection heading="The master theorem">
        <p>
          This is a shortcut for T(n) = aT(n/b) + f(n), where a ≥ 1 and b &gt; 1 are constants. Let
          d = log_b a, then compare f(n) with nᵈ.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink-primary">Case 1:</strong> if f(n) = O(n^(d − ε)) for some
            ε &gt; 0, then T(n) = Θ(nᵈ).
          </li>
          <li>
            <strong className="text-ink-primary">Case 2:</strong> if f(n) = Θ(nᵈ), then T(n) =
            Θ(nᵈ log n).
          </li>
          <li>
            <strong className="text-ink-primary">Case 3:</strong> if f(n) = Ω(n^(d + ε)) for some
            ε &gt; 0, and a·f(n/b) ≤ c·f(n) for some constant c &lt; 1 and all large n, then T(n)
            = Θ(f(n)). The second condition is called the regularity condition.
          </li>
        </ul>
        <p>
          Merge sort has a = 2, b = 2 and d = 1, so it is case 2. The slicing search has a = 1, b =
          2, d = 0 and linear f(n), so it is case 3. The theorem does not apply to T(n − 1)
          recurrences like factorial or Fibonacci, and some divide-and-conquer recurrences fall
          between the cases.
        </p>
      </ContentSection>

      <ContentSection heading="Common mistakes">
        <ul className="list-disc space-y-1 pl-5">
          <li>Reading two recursive calls as O(2ⁿ). Merge sort makes two and is O(n log n).</li>
          <li>Forgetting that slices and copies cost time inside each call.</li>
          <li>Using the total number of calls as the stack space.</li>
          <li>
            Writing <code className="font-mono text-sm text-ink-primary">memo={"{}"}</code> as a
            default argument. Python keeps that dictionary between calls.
          </li>
          <li>Ignoring Python&rsquo;s recursion limit, about 1,000 frames by default.</li>
        </ul>
      </ContentSection>

      <ContentSection heading="Summary table">
        <div className="overflow-x-auto rounded-ds-md border border-line">
          <table className="w-full min-w-[480px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-panel/60">
                <th scope="col" className="px-4 py-3 text-ink-primary">Function</th>
                <th scope="col" className="px-4 py-3 font-mono text-ink-primary">Time</th>
                <th scope="col" className="px-4 py-3 font-mono text-ink-primary">Space</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Factorial</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Binary search with indices</td>
                <td className="px-4 py-3 font-mono text-primary">O(log n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(log n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Binary search with slicing</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Naive Fibonacci</td>
                <td className="px-4 py-3 font-mono text-primary">Θ(φⁿ)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Memoized Fibonacci</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Merge sort</td>
                <td className="px-4 py-3 font-mono text-primary">O(n log n)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr>
                <td className="px-4 py-3 text-ink-secondary">Subsets, including output</td>
                <td className="px-4 py-3 font-mono text-primary">O(n × 2ⁿ)</td>
                <td className="px-4 py-3 font-mono text-primary">O(n × 2ⁿ)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </ContentSection>

      <ContentSection heading="Check your own function">
        <p>
          Paste your code into the{" "}
          <Link href="/big-o-calculator" className="text-primary hover:underline">
            Big-O Calculator
          </Link>
          . Treat the result as an estimate, then check it by counting calls and work per call.
        </p>
      </ContentSection>

      <ContentSection heading="Related pages">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <Link href="/guides/nested-loops-time-complexity" className="text-primary hover:underline">
              Nested Loops Time Complexity
            </Link>
            : counting work when the repetition comes from loops.
          </li>
          <li>
            <Link href="/guides/how-to-analyze-time-complexity" className="text-primary hover:underline">
              How to Analyze Time Complexity of Any Algorithm
            </Link>
            : the general method.
          </li>
          <li>
            <Link href="/guides/space-complexity-explained" className="text-primary hover:underline">
              Space Complexity Explained
            </Link>
            : why recursion costs stack space.
          </li>
          <li>
            <Link href="/algorithms/binary-search" className="text-primary hover:underline">
              Binary Search
            </Link>
            : the halving argument in detail.
          </li>
          <li>
            <Link href="/algorithms/merge-sort" className="text-primary hover:underline">
              Merge Sort
            </Link>
            : the recursion tree behind O(n log n).
          </li>
          <li>
            <Link href="/complexity-cheatsheet" className="text-primary hover:underline">
              Big-O Cheat Sheet
            </Link>
            : how the complexity classes rank.
          </li>
        </ul>
      </ContentSection>
    </ContentPage>
  );
}
