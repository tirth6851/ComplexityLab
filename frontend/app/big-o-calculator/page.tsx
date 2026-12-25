import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage, ContentSection } from "@/components/content/content-page";
import { PUBLIC_AI_IP_DAILY_CAP, PUBLIC_MAX_CODE_LENGTH } from "@/lib/limits";
import { OG_IMAGE } from "@/lib/seo";
import { Calculator } from "./calculator";

const TITLE = "Big-O Calculator: Time and Space Complexity of Your Code";
const DESCRIPTION =
  "Paste code and get its time and space complexity with a short explanation. Free, no sign-up. Python, Java, C++, JavaScript, TypeScript, Go and Rust.";
const URL = "https://www.complexitylab.top/big-o-calculator";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/big-o-calculator" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/big-o-calculator", type: "website", images: [OG_IMAGE] },
};

/** Rendered on the page and copied into the FAQPage structured data. */
const FAQS = [
  {
    q: "Do I need an account?",
    a: "No. You can paste code and get a result without signing up. An account adds saved analyses, snippets and a history.",
  },
  {
    q: "Is my code saved?",
    a: "No. The calculator reads your code in your own browser. Your code leaves your device only if you press \"Get a second opinion\", which sends it to our AI provider, Groq. ComplexityLab does not save or log it.",
  },
  {
    q: "How accurate is the result?",
    a: "Treat it as an estimate. Static analysis cannot know everything about a program, such as the cost of a library call or how your input is shaped. Check the reasoning against the code, especially before an interview.",
  },
  {
    q: "Does it use AI?",
    a: `Not for the main answer. That comes from fixed rules about loops, recursion and library calls, so the same code always gets the same answer. You can ask AI for a second opinion up to ${PUBLIC_AI_IP_DAILY_CAP} times a day, within a daily limit shared by all visitors.`,
  },
  {
    q: "Can it time my code?",
    a: "Yes, for JavaScript. Press \"Measure it\" and the calculator runs your function in your browser with bigger and bigger inputs, then shows how the time grows. A timer cannot separate close classes such as O(n) and O(n log n), and it only sees the inputs it tried.",
  },
  {
    q: "Which languages are supported?",
    a: "TypeScript, JavaScript, Python, Java, Go, Rust and C++.",
  },
] as const;

const jsonLd = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      name: "ComplexityLab Big-O Calculator",
      url: URL,
      description: DESCRIPTION,
      applicationCategory: "EducationalApplication",
      operatingSystem: "Any",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  ],
}).replace(/</g, "\\u003c");

const linkClass = "text-primary hover:underline";

export default function BigOCalculatorPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <ContentPage
        eyebrow="Tool"
        title="Big-O Calculator"
        dek="Paste a function and get its time and space complexity, with a short explanation of why. No sign-up."
      >
        <Calculator />

        <ContentSection heading="What this calculator does">
          <p>
            It reads your source code and works out how the running time and extra memory
            grow as the input grows. It looks at loops and how they nest, recursion, library
            calls that hide a loop, and the data structures the code builds. When it cannot
            follow part of the code, it says so. JavaScript can also be timed for real. You
            can submit up to {PUBLIC_MAX_CODE_LENGTH.toLocaleString("en-US")} characters.
          </p>
        </ContentSection>

        <ContentSection heading="How to read the result">
          <p>
            <strong className="text-ink-primary">Time complexity</strong> is how the number
            of steps grows with the input size n. O(n) means double the input is roughly
            double the work. O(n²) means double the input is roughly four times the work.
          </p>
          <p>
            <strong className="text-ink-primary">Space complexity</strong> is the extra
            memory the code needs beyond the input itself, including the recursion call
            stack. See{" "}
            <Link href="/guides/space-complexity-explained" className={linkClass}>
              space complexity explained
            </Link>
            .
          </p>
          <p>
            Big-O drops constants and smaller terms, so it compares growth, not speed in
            seconds. The{" "}
            <Link href="/complexity-cheatsheet" className={linkClass}>
              Big-O cheat sheet
            </Link>{" "}
            lists the common classes, and{" "}
            <Link href="/guides/how-to-analyze-time-complexity" className={linkClass}>
              how to analyze time complexity
            </Link>{" "}
            shows how to work them out by hand.
          </p>
        </ContentSection>

        <ContentSection heading="Questions and answers">
          {FAQS.map((item) => (
            <div key={item.q} className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-ink-primary">{item.q}</h3>
              <p>{item.a}</p>
            </div>
          ))}
        </ContentSection>
      </ContentPage>
    </>
  );
}
