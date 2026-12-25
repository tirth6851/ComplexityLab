import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage, ContentSection, CodeBlock } from "@/components/content/content-page";
import { OG_IMAGE } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Nested Loops Time Complexity: O(n²), O(n log n) or O(n)?",
  description:
    "How to find the time complexity of nested loops in Python: n times m, dependent inner loops, doubling loops, sliding windows and hidden loops such as list membership tests.",
  alternates: { canonical: "/guides/nested-loops-time-complexity" },
  openGraph: {
    title: "Nested Loops Time Complexity: O(n²), O(n log n) or O(n)?",
    description:
      "How to find the time complexity of nested loops in Python, including dependent, doubling, sliding window and hidden loops.",
    url: "/guides/nested-loops-time-complexity",
    images: [OG_IMAGE],
    // "article" is the only OpenGraph type the Metadata type allows modifiedTime on.
    type: "article",
    modifiedTime: "2026-12-24",
  },
};

export default function NestedLoopsTimeComplexityGuide() {
  return (
    <ContentPage
      eyebrow="Guide"
      title="Nested Loops Time Complexity"
      dek="Nested loops are not always O(n²). Count how often the innermost line runs, and the answer follows."
      lastUpdated="2026-12-24"
      articlePath="/guides/nested-loops-time-complexity"
    >
      <ContentSection heading="What is the time complexity of nested loops?">
        <p>
          The time complexity of nested loops is the total number of times the innermost work
          runs, added up over every pass of the outer loop. With constant-time work inside, an
          outer loop of n passes and an inner loop of m passes cost O(n × m). This is O(n²) when
          both loops grow in step with n, but some nested loops are only O(n log n) or O(n).
        </p>
      </ContentSection>

      <ContentSection heading="Independent loops multiply">
        <p>Here the inner loop does not care where the outer loop is.</p>
        <CodeBlock>{`def count_matches(a, b):
    matches = 0
    for x in a:              # n times
        for y in b:          # m times for each x
            if x == y:
                matches += 1
    return matches`}</CodeBlock>
        <p>
          The comparison runs n × m times, so the function is O(n × m). Do not write O(n²) unless
          you know both lists have about the same length. With n = 1,000,000 and m = 10, the
          difference is huge.
        </p>
      </ContentSection>

      <ContentSection heading="Dependent inner loops">
        <p>Sometimes the inner range depends on the outer variable.</p>
        <CodeBlock>{`def count_earlier_smaller(nums):
    found = 0
    for i in range(len(nums)):
        for j in range(i):            # i times
            if nums[j] < nums[i]:
                found += 1
    return found


def count_pairs(nums, target):
    n = len(nums)
    found = 0
    for i in range(n):
        for j in range(i + 1, n):     # n - 1 - i times
            if nums[i] + nums[j] == target:
                found += 1
    return found`}</CodeBlock>
        <p>
          In the first function the inner loop runs 0, then 1, then 2, up to n − 1 times. The
          second does the same counts in reverse order. Both totals are 0 + 1 + … + (n − 1) =
          n(n − 1)/2. That is about half of n², and constant factors drop out, so both are O(n²).
        </p>
      </ContentSection>

      <ContentSection heading="Three nested loops">
        <CodeBlock>{`def count_triples(nums, target):
    n = len(nums)
    found = 0
    for i in range(n):
        for j in range(i + 1, n):
            for k in range(j + 1, n):
                if nums[i] + nums[j] + nums[k] == target:
                    found += 1
    return found`}</CodeBlock>
        <p>
          The check runs once for each group of three positions: n(n − 1)(n − 2)/6 times. The
          largest term is n³/6, so this is O(n³).
        </p>
      </ContentSection>

      <ContentSection heading="An inner loop that doubles: O(n log n)">
        <CodeBlock>{`def doubling_inner(n):
    steps = 0
    for i in range(n):
        j = 1
        while j < n:          # j = 1, 2, 4, 8, ...
            steps += 1
            j *= 2
    return steps`}</CodeBlock>
        <p>
          Doubling reaches n after about log₂ n steps. The outer loop repeats that n times, so the
          total is O(n log n).
        </p>
      </ContentSection>

      <ContentSection heading="A doubling outer loop: O(n)">
        <CodeBlock>{`def doubling_outer(n):
    steps = 0
    i = 1
    while i < n:              # i = 1, 2, 4, 8, ...
        for j in range(i):    # i steps
            steps += 1
        i *= 2
    return steps`}</CodeBlock>
        <p>
          It is tempting to say log n passes times n, which gives O(n log n). That bound is too
          high, because most passes are tiny. The real total is 1 + 2 + 4 + … up to the last power
          of two below n. This sum is always less than 2n, so the function is O(n). If the inner
          loop were <code className="font-mono text-sm text-ink-primary">range(n)</code>, it would
          be O(n log n).
        </p>
      </ContentSection>

      <ContentSection heading="An inner loop with a constant bound">
        <CodeBlock>{`def sum_next_three(nums):
    totals = []
    n = len(nums)
    for i in range(n):
        total = 0
        for j in range(i, min(i + 3, n)):    # at most 3 times
            total += nums[j]
        totals.append(total)
    return totals`}</CodeBlock>
        <p>
          The inner loop never runs more than 3 times, however long the list is. That is at most
          3n steps, so O(n).
        </p>
      </ContentSection>

      <ContentSection heading="Sliding window: a while inside a for">
        <p>
          This finds the longest run of items whose sum is at most{" "}
          <code className="font-mono text-sm text-ink-primary">limit</code>. It assumes the numbers
          and the limit are not negative.
        </p>
        <CodeBlock>{`def longest_window(nums, limit):
    left = 0
    total = 0
    best = 0
    for right in range(len(nums)):
        total += nums[right]
        while total > limit:        # left only moves forward
            total -= nums[left]
            left += 1
        best = max(best, right - left + 1)
    return best`}</CodeBlock>
        <p>
          In a single pass of the outer loop, the inner loop can run many times. But{" "}
          <code className="font-mono text-sm text-ink-primary">left</code> never resets and never
          passes the end of the list. So the inner body runs at most n times in the whole function,
          not n times per pass. Total time is O(n). Many two-pointer solutions work the same way.
        </p>
      </ContentSection>

      <ContentSection heading="Loops one after another add">
        <CodeBlock>{`def total_of_both(a, b):
    total = 0
    for x in a:          # n steps
        total += x
    for y in b:          # m steps
        total += y
    return total`}</CodeBlock>
        <p>
          The first loop finishes before the second starts, so the cost is O(n + m). If an O(n)
          loop is followed by an O(n²) pair of loops, the sum O(n + n²) simplifies to O(n²).
        </p>
      </ContentSection>

      <ContentSection heading="Hidden loops">
        <p>Some single lines do a loop for you.</p>
        <CodeBlock>{`def common_slow(a, b):
    result = []
    for x in a:              # n times
        if x in b:           # scans the list b: up to m steps
            result.append(x)
    return result


def common_fast(a, b):
    seen = set(b)            # m steps, once
    result = []
    for x in a:              # n times
        if x in seen:        # O(1) on average
            result.append(x)
    return result`}</CodeBlock>
        <p>
          The first version is O(n × m) in the worst case. The second is O(n + m) on average.
          Slicing is another hidden loop, because it copies items.
        </p>
        <CodeBlock>{`def prefix_lengths(nums):
    lengths = []
    for i in range(len(nums)):
        prefix = nums[:i + 1]      # copies i + 1 items
        lengths.append(len(prefix))
    return lengths`}</CodeBlock>
        <p>
          It looks like one loop, but it copies 1 + 2 + … + n = n(n + 1)/2 items. That is O(n²).
        </p>
      </ContentSection>

      <ContentSection heading="Common mistakes">
        <ul className="list-disc space-y-1 pl-5">
          <li>Calling every pair of nested loops O(n²) without reading the loop bounds.</li>
          <li>Using one letter for two inputs that can have very different sizes.</li>
          <li>Multiplying loops that run one after another, when they should be added.</li>
          <li>
            Counting <code className="font-mono text-sm text-ink-primary">in</code> on a list,
            slicing or <code className="font-mono text-sm text-ink-primary">sum()</code> as one
            step.
          </li>
          <li>Assuming a while inside a for must be quadratic. Check whether it restarts.</li>
        </ul>
      </ContentSection>

      <ContentSection heading="Summary table">
        <div className="overflow-x-auto rounded-ds-md border border-line">
          <table className="w-full min-w-[480px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-panel/60">
                <th scope="col" className="px-4 py-3 text-ink-primary">Loop pattern</th>
                <th scope="col" className="px-4 py-3 font-mono text-ink-primary">Work</th>
                <th scope="col" className="px-4 py-3 font-mono text-ink-primary">Time</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Independent loops over a and b</td>
                <td className="px-4 py-3 font-mono text-primary">n × m</td>
                <td className="px-4 py-3 font-mono text-primary">O(n × m)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Inner range(i) or range(i + 1, n)</td>
                <td className="px-4 py-3 font-mono text-primary">n(n − 1)/2</td>
                <td className="px-4 py-3 font-mono text-primary">O(n²)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Three loops, i &lt; j &lt; k</td>
                <td className="px-4 py-3 font-mono text-primary">n(n − 1)(n − 2)/6</td>
                <td className="px-4 py-3 font-mono text-primary">O(n³)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Inner variable doubles</td>
                <td className="px-4 py-3 font-mono text-primary">about n log₂ n</td>
                <td className="px-4 py-3 font-mono text-primary">O(n log n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Outer doubles, inner range(i)</td>
                <td className="px-4 py-3 font-mono text-primary">under 2n</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Inner bound fixed at 3</td>
                <td className="px-4 py-3 font-mono text-primary">at most 3n</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Window that never resets</td>
                <td className="px-4 py-3 font-mono text-primary">at most 2n</td>
                <td className="px-4 py-3 font-mono text-primary">O(n)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Loops one after another</td>
                <td className="px-4 py-3 font-mono text-primary">n + m</td>
                <td className="px-4 py-3 font-mono text-primary">O(n + m)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">Membership test on a list, inside a loop</td>
                <td className="px-4 py-3 font-mono text-primary">up to n × m</td>
                <td className="px-4 py-3 font-mono text-primary">O(n × m)</td>
              </tr>
              <tr>
                <td className="px-4 py-3 text-ink-secondary">Growing slice inside a loop</td>
                <td className="px-4 py-3 font-mono text-primary">n(n + 1)/2</td>
                <td className="px-4 py-3 font-mono text-primary">O(n²)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </ContentSection>

      <ContentSection heading="Check your own loops">
        <p>
          Have code in front of you? Paste it into the{" "}
          <Link href="/big-o-calculator" className="text-primary hover:underline">
            Big-O Calculator
          </Link>
          . Treat the result as an estimate, and check it by counting how often the innermost line
          runs.
        </p>
      </ContentSection>

      <ContentSection heading="Related pages">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <Link href="/guides/recursive-function-time-complexity" className="text-primary hover:underline">
              Recursive Function Time Complexity
            </Link>
            : the same counting idea for functions that call themselves.
          </li>
          <li>
            <Link href="/guides/how-to-analyze-time-complexity" className="text-primary hover:underline">
              How to Analyze Time Complexity of Any Algorithm
            </Link>
            : the general method.
          </li>
          <li>
            <Link href="/complexity-cheatsheet" className="text-primary hover:underline">
              Big-O Cheat Sheet
            </Link>
            : how the complexity classes rank.
          </li>
          <li>
            <Link href="/guides/space-complexity-explained" className="text-primary hover:underline">
              Space Complexity Explained
            </Link>
            : the memory side of the same code.
          </li>
        </ul>
      </ContentSection>
    </ContentPage>
  );
}
