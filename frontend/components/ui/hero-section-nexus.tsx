"use client";

import Link from "next/link";
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  type Transition,
} from "framer-motion";
import {
  ArrowRight,
  Code2,
  History,
  LayoutDashboard,
  Menu,
  ScanLine,
  Sparkles,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type SVGProps,
} from "react";
import { Logo } from "@/components/layout/logo";
import { AppLink } from "@/components/ui/app-link";
import { CleanMotionBackground } from "@/components/ui/clean-motion-background";
import { cn } from "@/lib/utils";

const ROTATING_WORDS = [
  "Complexity",
  "Algorithms",
  "Optimization",
  "Data Structures",
  "Code Analysis",
] as const;

const NAV_ITEMS = [
  { label: "Analyzer", href: "/analyzer", fullLoad: true },
  { label: "Dashboard", href: "/dashboard", fullLoad: true },
  { label: "History", href: "/analyses", fullLoad: true },
  { label: "Snippets", href: "/snippets", fullLoad: true },
  { label: "Cheat Sheet", href: "/complexity-cheatsheet", fullLoad: false },
] as const;

interface Dot {
  x: number;
  y: number;
  opacity: number;
}

/** All in CSS pixels. */
const DOT_SPACING = 28;
const DOT_RADIUS = 1.1;
const GLOW_RADIUS = 150;
/** Room for the largest dot plus its shadow around the glow. */
const GLOW_MARGIN = 40;

function RotatingText({
  words,
  className,
  intervalMs = 2200,
}: {
  words: readonly string[];
  className?: string;
  intervalMs?: number;
}) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const word = words[index] ?? words[0];
  const characters = useMemo(() => Array.from(word), [word]);
  const transition: Transition = { type: "spring", damping: 20, stiffness: 280 };

  useEffect(() => {
    // Auto-rotating text must be stoppable (WCAG 2.2.2); reduced motion pins the first word.
    if (reduceMotion) return;
    const timer = window.setInterval(() => {
      setIndex((value) => (value + 1) % words.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, reduceMotion, words.length]);

  return (
    <span className={cn("relative inline-flex min-w-[9.5ch] align-bottom", className)}>
      <span className="sr-only">{word}</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={word}
          aria-hidden="true"
          className="inline-flex whitespace-pre"
          initial="hidden"
          animate="visible"
          exit="exit"
          variants={{
            hidden: {},
            visible: {},
            exit: {},
          }}
        >
          {characters.map((character, characterIndex) => (
            <motion.span
              key={`${word}-${characterIndex}`}
              className="inline-block"
              variants={{
                hidden: { y: "100%", opacity: 0 },
                visible: { y: 0, opacity: 1 },
                exit: { y: "-100%", opacity: 0 },
              }}
              transition={{
                ...transition,
                delay: (characters.length - characterIndex) * 0.012,
              }}
            >
              {character === " " ? "\u00A0" : character}
            </motion.span>
          ))}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Dot field that brightens around the pointer. Painted once, then only the patch
 * around the pointer is redrawn, and only when it moves: an idle page costs no
 * animation frames.
 */
function InteractiveDots() {
  const reduceMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let dots: Dot[] = [];
    let width = 0;
    let height = 0;
    let scale = 1;
    let raf = 0;
    let pointer: { x: number; y: number } | null = null;
    let lit: { x: number; y: number } | null = null;

    const paint = (x: number, y: number, w: number, h: number) => {
      context.save();
      context.beginPath();
      context.rect(x, y, w, h);
      context.clip();
      context.clearRect(x, y, w, h);
      for (const dot of dots) {
        if (
          dot.x < x - GLOW_MARGIN ||
          dot.x > x + w + GLOW_MARGIN ||
          dot.y < y - GLOW_MARGIN ||
          dot.y > y + h + GLOW_MARGIN
        ) {
          continue;
        }
        const boost = pointer
          ? Math.max(0, 1 - Math.hypot(dot.x - pointer.x, dot.y - pointer.y) / GLOW_RADIUS)
          : 0;
        context.beginPath();
        context.fillStyle = `rgba(0, 229, 153, ${Math.min(0.92, dot.opacity + boost * 0.55)})`;
        context.shadowColor = "rgba(0, 229, 153, 0.42)";
        // Shadows ignore the canvas transform, so scale them by hand.
        context.shadowBlur = boost > 0 ? 16 * scale : 0;
        context.arc(dot.x, dot.y, DOT_RADIUS + boost * 2.4, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
    };

    const paintGlow = () => {
      raf = 0;
      const reach = GLOW_RADIUS + GLOW_MARGIN;
      const areas = [lit, pointer].filter((p) => p !== null);
      lit = pointer;
      for (const { x, y } of areas) paint(x - reach, y - reach, reach * 2, reach * 2);
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(paintGlow);
    };

    const layout = () => {
      const rect = canvas.getBoundingClientRect();
      scale = window.devicePixelRatio || 1;
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * scale));
      canvas.height = Math.max(1, Math.floor(height * scale));
      context.setTransform(scale, 0, 0, scale, 0, 0);
      dots = [];
      for (let x = DOT_SPACING / 2; x < width; x += DOT_SPACING) {
        for (let y = DOT_SPACING / 2; y < height; y += DOT_SPACING) {
          dots.push({ x, y, opacity: 0.22 + Math.random() * 0.2 });
        }
      }
      pointer = lit = null;
      paint(0, 0, width, height);
    };

    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      schedule();
    };
    const onLeave = () => {
      pointer = null;
      schedule();
    };

    layout();
    window.addEventListener("resize", layout);
    // Reduced motion keeps the still field without the pointer glow.
    if (!reduceMotion) {
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerleave", onLeave);
    }

    return () => {
      window.removeEventListener("resize", layout);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      window.cancelAnimationFrame(raf);
    };
  }, [reduceMotion]);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />;
}

function MiniCodeTrace() {
  const rows = [
    ["01", "for item in collection"],
    ["02", "  compare target"],
    ["03", "  halve search window"],
    ["04", "return complexity"],
  ] as const;

  return (
    <motion.div
      className="mx-auto mt-10 w-full max-w-4xl overflow-hidden rounded-ds-xl border border-line bg-card/80 shadow-ds-xl backdrop-blur"
      initial={{ y: 28 }}
      animate={{ y: 0 }}
      transition={{ delay: 0.55, duration: 0.7, ease: "easeOut" }}
    >
      <div className="flex items-center justify-between border-b border-line bg-surface-panel/75 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-destructive" />
          <span className="size-2.5 rounded-full bg-warn" />
          <span className="size-2.5 rounded-full bg-primary" />
        </div>
        <span className="font-mono text-2xs uppercase tracking-label text-ink-secondary">
          visual trace
        </span>
      </div>
      <div className="grid lg:grid-cols-[1fr_0.82fr]">
        <div className="bg-surface-inset p-5 font-mono text-sm">
          {rows.map(([number, text], index) => (
            <motion.div
              key={number}
              className="flex gap-4 rounded-ds-sm px-2 py-2 text-ink-secondary"
              initial={{ backgroundColor: "rgba(0,0,0,0)" }}
              animate={{
                backgroundColor:
                  index === 2 ? "rgba(0, 229, 153, 0.10)" : "rgba(0,0,0,0)",
              }}
              transition={{ delay: 1 + index * 0.18, duration: 0.35 }}
            >
              <span className="w-6 text-ink-faint">{number}</span>
              <span>{text}</span>
            </motion.div>
          ))}
        </div>
        <div className="space-y-4 border-t border-line bg-surface-panel/50 p-5 lg:border-l lg:border-t-0">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-ds-lg border border-line bg-card p-4">
              <p className="text-xs text-ink-secondary">Time</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-primary">
                O(log n)
              </p>
            </div>
            <div className="rounded-ds-lg border border-line bg-card p-4">
              <p className="text-xs text-ink-secondary">Space</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-info">
                O(1)
              </p>
            </div>
          </div>
          <div className="rounded-ds-lg border border-line bg-card p-4">
            <p className="font-mono text-2xs uppercase tracking-label text-primary">
              AI guidance
            </p>
            <p className="mt-2 text-sm leading-6 text-ink-secondary">
              The loop repeatedly halves the search area, so execution grows
              logarithmically while memory remains constant.
            </p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function NavLink({
  href,
  fullLoad,
  children,
  onClick,
}: {
  href: string;
  fullLoad: boolean;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  const LinkTag = fullLoad ? AppLink : Link;
  return (
    <LinkTag
      href={href}
      onClick={onClick}
      className="group relative py-1 text-sm font-medium text-ink-secondary transition-colors hover:text-foreground"
    >
      {children}
      <span className="absolute inset-x-0 -bottom-1 h-px scale-x-0 bg-primary transition-transform duration-300 group-hover:scale-x-100" />
    </LinkTag>
  );
}

function NavIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <path
        d="M4 16.5c4.5 0 4.7-9 8.2-9 2.9 0 3.2 5.9 7.8 5.9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="20" cy="13.4" r="2" fill="currentColor" />
    </svg>
  );
}

export function HeroSectionNexus() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (latest) => {
    setScrolled(latest > 10);
  });

  // Entrance animations only slide. Fading in from opacity 0 hid the server-
  // rendered headline and buttons until the JavaScript had loaded.
  return (
    <MotionConfig reducedMotion="user">
    <section className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <InteractiveDots />
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(65%_50%_at_50%_0%,rgba(0,229,153,0.13),transparent_70%)]" />
        <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-background to-transparent" />
      </div>

      <motion.header
        className="fixed inset-x-0 top-0 z-50 px-4 py-3"
        animate={{
          y: scrolled ? 2 : 0,
        }}
      >
        <nav className="mx-auto flex h-14 max-w-7xl items-center justify-between rounded-pill border border-line bg-card/75 px-4 shadow-ds-lg backdrop-blur-xl">
          <Link href="/" className="flex items-center gap-2" aria-label="ComplexityLab home">
            <Logo />
          </Link>

          <CleanMotionBackground
            items={NAV_ITEMS.map((item) => ({
              key: item.label,
              label: item.label,
              href: item.href,
              fullLoad: item.fullLoad,
            }))}
            mode="hover"
            ariaLabel="Primary navigation"
            layoutId="landing-nav-hover-highlight"
            className="hidden items-center gap-1 md:flex"
            itemClassName="rounded-pill px-3 py-1.5 text-sm font-medium text-ink-secondary hover:text-foreground"
            indicatorClassName="border-primary/20 bg-gradient-to-r from-emerald-400/10 via-teal-300/10 to-cyan-300/10 shadow-[0_10px_30px_-24px_rgba(0,229,153,0.85)]"
          />

          <div className="hidden items-center gap-3 md:flex">
            <AppLink href="/sign-in" className="text-sm font-medium text-ink-secondary hover:text-foreground">
              Sign in
            </AppLink>
            <AppLink
              href="/analyzer"
              className="inline-flex h-9 items-center gap-2 rounded-ds-md bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-glow-green transition hover:brightness-110"
            >
              Start Analyzing
            </AppLink>
          </div>

          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-ds-md border border-line bg-card text-ink-secondary md:hidden"
            onClick={() => setMobileOpen((value) => !value)}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </nav>

        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              className="mx-auto mt-2 max-w-7xl rounded-ds-xl border border-line bg-card/95 p-4 shadow-ds-xl backdrop-blur-xl md:hidden"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              <div className="grid gap-3">
                {NAV_ITEMS.map((item) => (
                  <NavLink
                    key={item.label}
                    href={item.href}
                    fullLoad={item.fullLoad}
                    onClick={() => setMobileOpen(false)}
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.header>

      <div className="relative z-10 mx-auto flex min-h-screen max-w-7xl flex-col items-center justify-center px-4 pb-16 pt-28 text-center sm:px-6 lg:px-8">
        <motion.div
          className="mb-6 inline-flex items-center gap-2 rounded-pill border border-primary/30 bg-primary/10 px-4 py-1.5 text-xs font-medium text-primary"
          initial={{ y: 16 }}
          animate={{ y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          AI-powered visual complexity lab
        </motion.div>

        <motion.h1
          className="max-w-5xl text-balance font-display text-4xl font-bold leading-[1.02] tracking-normal text-foreground sm:text-6xl lg:text-[76px]"
          initial={{ y: 22 }}
          animate={{ y: 0 }}
          transition={{ delay: 0.12, duration: 0.65, ease: "easeOut" }}
        >
          Master Big-O with
          <br />
          Visual Code Tracing{" "}
          <span className="block overflow-hidden pt-2 text-primary text-glow-primary">
            <RotatingText words={ROTATING_WORDS} />
          </span>
        </motion.h1>

        <motion.p
          className="mx-auto mt-6 max-w-3xl text-pretty text-base leading-7 text-ink-secondary sm:text-lg"
          initial={{ y: 18 }}
          animate={{ y: 0 }}
          transition={{ delay: 0.25, duration: 0.6, ease: "easeOut" }}
        >
          Analyze code, understand time and space complexity, visualize execution
          flow, and improve solutions with AI-powered guidance.
        </motion.p>

        <motion.div
          className="mt-8 flex flex-wrap items-center justify-center gap-3"
          initial={{ y: 18 }}
          animate={{ y: 0 }}
          transition={{ delay: 0.36, duration: 0.55, ease: "easeOut" }}
        >
          <AppLink
            href="/analyzer"
            className="inline-flex h-11 items-center gap-2 rounded-ds-md bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-glow-green transition hover:brightness-110"
          >
            Start Analyzing
            <ArrowRight className="h-4 w-4" aria-hidden />
          </AppLink>
          <AppLink
            href="/dashboard"
            className="inline-flex h-11 items-center gap-2 rounded-ds-md border border-line bg-card/55 px-5 text-sm font-semibold text-foreground backdrop-blur transition hover:border-primary/40 hover:bg-surface-raised"
          >
            View Dashboard
          </AppLink>
        </motion.div>

        <p className="mt-4 text-sm text-ink-secondary">
          <Link href="/big-o-calculator" className="underline underline-offset-4 hover:text-foreground">
            Try the Big-O calculator without signing up
          </Link>
        </p>

        <motion.div
          className="mt-9 flex flex-wrap items-center justify-center gap-3 text-xs text-ink-secondary"
        >
          {[
            [ScanLine, "Analyzer"],
            [LayoutDashboard, "Dashboard"],
            [History, "History"],
            [Code2, "Snippets"],
          ].map(([Icon, label]) => (
            <span
              key={label as string}
              className="inline-flex items-center gap-2 rounded-pill border border-line bg-card/50 px-3 py-1.5 backdrop-blur"
            >
              <Icon className="h-3.5 w-3.5 text-primary" aria-hidden />
              {label as string}
            </span>
          ))}
        </motion.div>

        <MiniCodeTrace />
      </div>

      <NavIcon className="pointer-events-none absolute bottom-10 right-8 hidden h-24 w-24 text-primary/10 lg:block" />
    </section>
    </MotionConfig>
  );
}
