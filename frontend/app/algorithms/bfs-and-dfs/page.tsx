import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage, ContentSection, CodeBlock } from "@/components/content/content-page";
import { OG_IMAGE } from "@/lib/seo";

export const metadata: Metadata = {
  title: "BFS and DFS Time Complexity: O(V + E) Explained",
  description:
    "Why breadth-first and depth-first search run in O(V + E) with an adjacency list and O(V²) with a matrix, plus space costs and correct Python code.",
  alternates: { canonical: "/algorithms/bfs-and-dfs" },
  openGraph: {
    title: "BFS and DFS Time Complexity: O(V + E) Explained",
    description:
      "Time and space complexity of breadth-first and depth-first search, with correct Python code and common mistakes.",
    url: "/algorithms/bfs-and-dfs",
    images: [OG_IMAGE],
    // "article" is the only OpenGraph type the Metadata type allows modifiedTime on.
    type: "article",
    modifiedTime: "2026-12-24",
  },
};

export default function BfsAndDfsPage() {
  return (
    <ContentPage
      eyebrow="Algorithm"
      title="BFS and DFS"
      dek="Breadth-first search explores a graph level by level. Depth-first search follows one path as far as it can, then backs up."
      lastUpdated="2026-12-24"
      articlePath="/algorithms/bfs-and-dfs"
    >
      <ContentSection heading="What is the time complexity of BFS and DFS?">
        <p>
          Breadth-first search (BFS) and depth-first search (DFS) both run in{" "}
          <strong className="text-ink-primary">O(V + E)</strong> time on an adjacency list, where
          V is the number of vertices and E is the number of edges. On an adjacency matrix both
          take O(V²). With each vertex stored at most once, both need O(V) extra space.
        </p>
      </ContentSection>

      <ContentSection heading="Why it is O(V + E)">
        <p>
          A visited set makes sure each vertex is processed once. Processing a vertex means
          reading its neighbor list. A directed edge is read once. An undirected edge is read
          twice, once from each end. Constants drop out, so the total is O(V + E).
        </p>
        <p>
          A matrix has no neighbor list. To find neighbors you scan a whole row of V cells, for
          each of V vertices, even if the graph has few edges.
        </p>
        <p>
          One search only reaches what is connected to the start. To cover a whole graph, loop
          over all vertices and start a search from each unvisited one, sharing the visited set.
        </p>
      </ContentSection>

      <ContentSection heading="BFS in Python">
        <p>
          The graph is a dictionary that maps every vertex to a list of neighbors. Mark a vertex
          when you add it to the queue.
        </p>
        <CodeBlock>{`from collections import deque

def bfs(graph, start):
    distance = {start: 0}
    queue = deque([start])
    while queue:
        node = queue.popleft()
        for neighbor in graph[node]:
            if neighbor not in distance:
                distance[neighbor] = distance[node] + 1
                queue.append(neighbor)
    return distance`}</CodeBlock>
        <p>
          Use <code className="font-mono text-sm text-ink-primary">deque.popleft()</code>, which
          is O(1). <code className="font-mono text-sm text-ink-primary">list.pop(0)</code> is O(n)
          because every remaining item shifts down one place. With a long queue, that breaks the
          O(V + E) bound.
        </p>
        <p>
          BFS finds shortest paths only in <strong className="text-ink-primary">unweighted</strong>{" "}
          graphs, where shortest means fewest edges. If edges have different weights, the path with
          fewest edges may not be the cheapest. For non-negative weights, use Dijkstra&rsquo;s
          algorithm.
        </p>
      </ContentSection>

      <ContentSection heading="Recursive DFS">
        <CodeBlock>{`def dfs_recursive(graph, node, visited=None):
    if visited is None:
        visited = set()
    visited.add(node)
    for neighbor in graph[node]:
        if neighbor not in visited:
            dfs_recursive(graph, neighbor, visited)
    return visited`}</CodeBlock>
        <p>
          This is short, but CPython limits recursion depth, to 1,000 frames by default. A chain
          of a few thousand vertices raises RecursionError. For deep graphs, use a loop. DFS also
          does not promise shortest paths.
        </p>
      </ContentSection>

      <ContentSection heading="Iterative DFS">
        <p>This common version marks a vertex when it is popped:</p>
        <CodeBlock>{`def dfs_iterative(graph, start):
    visited = set()
    stack = [start]
    while stack:
        node = stack.pop()
        if node in visited:
            continue
        visited.add(node)
        for neighbor in graph[node]:
            if neighbor not in visited:
                stack.append(neighbor)
    return visited`}</CodeBlock>
        <p>
          Its time is still O(V + E), but one vertex can be on the stack many times, so the stack
          can hold <strong className="text-ink-primary">O(E)</strong> entries. In a graph where
          all 100 vertices connect to each other, it peaked at 4,852 entries.
        </p>
        <p>To keep the stack at O(V), store one neighbor iterator for each vertex on the path:</p>
        <CodeBlock>{`def dfs_path_stack(graph, start):
    visited = {start}
    stack = [iter(graph[start])]
    while stack:
        for neighbor in stack[-1]:
            if neighbor not in visited:
                visited.add(neighbor)
                stack.append(iter(graph[neighbor]))
                break
        else:
            stack.pop()
    return visited`}</CodeBlock>
      </ContentSection>

      <ContentSection heading="Space: frontier and path">
        <p>
          Both have an O(V) worst case, but they fill memory differently. The BFS queue holds the{" "}
          <strong className="text-ink-primary">frontier</strong>: vertices found but not yet
          processed. On a tree it grows with the maximum width. The stack in recursive DFS, or in
          the iterator version, holds the current{" "}
          <strong className="text-ink-primary">path</strong>. On a tree it grows with the height.
        </p>
        <p>
          On a complete binary tree with 1,023 nodes, the BFS queue peaked at 512 and the DFS path
          at 10. On a chain of 500 nodes, the queue peaked at 1 and the path at 500. The visited
          set is O(V) in every graph version.
        </p>
      </ContentSection>

      <ContentSection heading="Trees and grids">
        <p>
          A tree with n nodes has n − 1 edges, so both searches are O(n). A tree has no cycles, so
          walking from the root down to children needs no visited set.
        </p>
        <p>
          A grid with four-way moves has one vertex per cell and at most four neighbors each, so
          both searches are O(rows · cols).
        </p>
        <CodeBlock>{`from collections import deque

def grid_bfs(grid, start):
    rows, cols = len(grid), len(grid[0])
    seen = {start}
    queue = deque([start])
    while queue:
        r, c = queue.popleft()
        for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] == 0:
                if (nr, nc) not in seen:
                    seen.add((nr, nc))
                    queue.append((nr, nc))
    return seen`}</CodeBlock>
      </ContentSection>

      <ContentSection heading="Common mistakes">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink-primary">Marking on dequeue in BFS.</strong> The same
            vertex gets queued many times, so the queue can reach O(E). If you also skip the
            visited check after popping, vertices are expanded again and again, which can take
            exponential time.
          </li>
          <li>
            <strong className="text-ink-primary">Using a list as a queue.</strong> Each pop(0)
            shifts the rest of the list.
          </li>
          <li>
            <strong className="text-ink-primary">Using a list for visited.</strong> A membership
            test on a list is O(V). Use a set.
          </li>
          <li>
            <strong className="text-ink-primary">Leaving out vertices with no edges.</strong> Give
            them an empty list, or the lookup raises KeyError.
          </li>
        </ul>
      </ContentSection>

      <ContentSection heading="Summary table">
        <div className="overflow-x-auto rounded-ds-md border border-line">
          <table className="w-full min-w-[480px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-panel/60">
                <th scope="col" className="px-4 py-3 text-ink-primary">Search and input</th>
                <th scope="col" className="px-4 py-3 font-mono text-ink-primary">Time</th>
                <th scope="col" className="px-4 py-3 font-mono text-ink-primary">Extra space</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">BFS or DFS, adjacency list</td>
                <td className="px-4 py-3 font-mono text-primary">O(V + E)</td>
                <td className="px-4 py-3 font-mono text-primary">O(V)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">BFS or DFS, adjacency matrix</td>
                <td className="px-4 py-3 font-mono text-primary">O(V²)</td>
                <td className="px-4 py-3 font-mono text-primary">O(V)</td>
              </tr>
              <tr className="border-b border-line">
                <td className="px-4 py-3 text-ink-secondary">DFS that marks on pop, adjacency list</td>
                <td className="px-4 py-3 font-mono text-primary">O(V + E)</td>
                <td className="px-4 py-3 font-mono text-primary">O(V + E)</td>
              </tr>
              <tr>
                <td className="px-4 py-3 text-ink-secondary">BFS or DFS, grid</td>
                <td className="px-4 py-3 font-mono text-primary">O(rows · cols)</td>
                <td className="px-4 py-3 font-mono text-primary">O(rows · cols)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </ContentSection>

      <ContentSection heading="Check your own code">
        <p>
          Paste your traversal into the{" "}
          <Link href="/big-o-calculator" className="text-primary hover:underline">
            Big-O calculator
          </Link>{" "}
          to get an estimate of its time and space complexity. It reads the code without running
          it, so check the result against the reasoning above.
        </p>
      </ContentSection>

      <ContentSection heading="Related pages">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <Link href="/algorithms/binary-search" className="text-primary hover:underline">
              Binary Search
            </Link>
            : searching sorted data in O(log n).
          </li>
          <li>
            <Link href="/algorithms/python-sort" className="text-primary hover:underline">
              Python Sort
            </Link>
            : what sorted() and list.sort() cost.
          </li>
          <li>
            <Link href="/guides/space-complexity-explained" className="text-primary hover:underline">
              Space Complexity Explained
            </Link>
            : how recursion and queues use memory.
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
            : the common complexity classes side by side.
          </li>
        </ul>
      </ContentSection>
    </ContentPage>
  );
}
