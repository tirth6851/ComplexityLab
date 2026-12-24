import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";

const usePathname = vi.fn(() => "/");

vi.mock("next/navigation", () => ({
  usePathname: () => usePathname(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { ConsentGate } from "@/components/legal/consent-gate";
import { CONSENT_BOOT_SCRIPT } from "@/lib/consent";

function clearConsentCookie() {
  document.cookie = "cl-consent=; path=/; max-age=0";
}

describe("ConsentGate", () => {
  beforeEach(() => {
    clearConsentCookie();
    usePathname.mockReturnValue("/");
    document.documentElement.removeAttribute("data-consented");
    document.body.style.overflow = "";
  });

  it("blocks with a dialog when no consent cookie is present", async () => {
    render(<ConsentGate />);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Before you enter the lab")).toBeInTheDocument();
    expect(screen.getByText("Privacy Policy")).toHaveAttribute(
      "href",
      "/privacy",
    );
  });

  it("accept stores the consent cookie and dismisses the dialog", async () => {
    const user = userEvent.setup();
    render(<ConsentGate />);
    await user.click(
      await screen.findByRole("button", { name: "Accept and continue" }),
    );
    expect(document.cookie).toContain("cl-consent=v1");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not reappear once consent is stored", () => {
    document.cookie = "cl-consent=v1; path=/";
    render(<ConsentGate />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("decline navigates away to google.com", async () => {
    const replace = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", {
      value: { ...original, replace },
      writable: true,
    });

    const user = userEvent.setup();
    render(<ConsentGate />);
    await user.click(await screen.findByRole("button", { name: "Decline" }));
    expect(replace).toHaveBeenCalledWith("https://www.google.com");

    Object.defineProperty(window, "location", {
      value: original,
      writable: true,
    });
  });

  it("stays out of the way on the legal pages themselves", async () => {
    usePathname.mockReturnValue("/privacy");
    render(<ConsentGate />);
    // effect runs, but the exempt path suppresses the dialog
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  describe("server render", () => {
    function hydrate() {
      const container = document.createElement("div");
      container.innerHTML = renderToString(<ConsentGate />);
      document.body.appendChild(container);
      return render(<ConsentGate />, { container, hydrate: true });
    }

    it("contains the dialog so it paints before hydration", () => {
      const html = renderToString(<ConsentGate />);
      expect(html).toContain("data-consent-gate");
      expect(html).toContain("Before you enter the lab");
    });

    it.each(["/privacy", "/terms"])("omits the dialog on %s", (path) => {
      usePathname.mockReturnValue(path);
      expect(renderToString(<ConsentGate />)).toBe("");
    });

    it("focuses Accept and locks scroll after hydrating without consent", () => {
      const error = vi.spyOn(console, "error");
      hydrate();
      expect(
        screen.getByRole("button", { name: "Accept and continue" }),
      ).toHaveFocus();
      expect(document.body.style.overflow).toBe("hidden");
      expect(error).not.toHaveBeenCalled();
      error.mockRestore();
    });

    it("removes the dialog without touching focus or scroll when consented", () => {
      document.cookie = "cl-consent=v1; path=/";
      const error = vi.spyOn(console, "error");
      const focus = vi.spyOn(HTMLElement.prototype, "focus");
      hydrate();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(focus).not.toHaveBeenCalled();
      expect(document.body.style.overflow).toBe("");
      expect(error).not.toHaveBeenCalled();
      focus.mockRestore();
      error.mockRestore();
    });

    it("unhides the dialog if the cookie was cleared after first paint", () => {
      document.documentElement.setAttribute("data-consented", "");
      render(<ConsentGate />);
      expect(document.documentElement).not.toHaveAttribute("data-consented");
    });
  });

  describe("pre-paint hiding", () => {
    const runBootScript = () => new Function(CONSENT_BOOT_SCRIPT)();

    it("marks <html> only when the current consent cookie is present", () => {
      document.cookie = "cl-consent=v0; path=/";
      runBootScript();
      expect(document.documentElement).not.toHaveAttribute("data-consented");

      document.cookie = "cl-consent=v1; path=/";
      runBootScript();
      expect(document.documentElement).toHaveAttribute("data-consented");
    });

    it("has a CSS rule hiding the dialog for marked documents", () => {
      expect(readFileSync("app/globals.css", "utf8")).toMatch(
        /html\[data-consented\] \[data-consent-gate\]\s*\{\s*display: none;/,
      );
    });
  });
});
