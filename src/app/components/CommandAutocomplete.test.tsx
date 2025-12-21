/**
 * CommandAutocomplete Tests
 *
 * Tests for the CLI-style autocomplete component.
 * Covers: command filtering, alias expansion, domain suggestions,
 * TLD ghost text, keyboard navigation, and recent searches.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CommandAutocomplete from "./CommandAutocomplete";

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
})();

Object.defineProperty(window, "localStorage", { value: localStorageMock });

describe("CommandAutocomplete", () => {
  const mockOnSubmit = vi.fn();
  const mockDomains = [
    { domain: "test.online" },
    { domain: "example.online" },
    { domain: "moret1.online" },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.clear();
  });

  describe("Rendering", () => {
    it("renders input with placeholder", () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute("placeholder", "domain.online or /help");
    });

    it("renders custom placeholder", () => {
      render(
        <CommandAutocomplete
          onSubmit={mockOnSubmit}
          placeholder="Custom placeholder"
        />
      );
      const input = screen.getByTestId("command-input");
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute("placeholder", "Custom placeholder");
    });

    it("disables input when disabled prop is true", () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} disabled={true} />);
      const input = screen.getByTestId("command-input");
      expect(input).toBeDisabled();
    });

    it("has proper ARIA attributes", () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");
      expect(input).toHaveAttribute("role", "combobox");
      expect(input).toHaveAttribute("aria-label", "Command input");
      expect(input).toHaveAttribute("aria-controls", "autocomplete-listbox");
      expect(input).toHaveAttribute("aria-expanded", "false");
    });
  });

  describe("Command suggestions", () => {
    it("shows all commands when typing /", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/");

      await waitFor(() => {
        expect(screen.getByText("/check <domain>")).toBeInTheDocument();
        expect(screen.getByText("/add <domain>")).toBeInTheDocument();
        expect(screen.getByText("/remove <domain>")).toBeInTheDocument();
        expect(screen.getByText("/refresh <domain>")).toBeInTheDocument();
        expect(screen.getByText("/help")).toBeInTheDocument();
      });
    });

    it("filters commands when typing /ch", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/ch");

      await waitFor(() => {
        expect(screen.getByText("/check <domain>")).toBeInTheDocument();
        expect(screen.queryByText("/add <domain>")).not.toBeInTheDocument();
      });
    });

    it("shows command description", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/check");

      await waitFor(() => {
        expect(screen.getByText("Check availability")).toBeInTheDocument();
      });
    });
  });

  describe("Command aliases", () => {
    it("expands /c to show /check", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/c");

      await waitFor(() => {
        expect(screen.getByText("/check <domain>")).toBeInTheDocument();
      });
    });

    it("expands /a to show /add", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/a");

      await waitFor(() => {
        expect(screen.getByText("/add <domain>")).toBeInTheDocument();
      });
    });

    it("expands /rm to show /remove", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/rm");

      await waitFor(() => {
        expect(screen.getByText("/remove <domain>")).toBeInTheDocument();
      });
    });

    it("expands /h to show /help", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/h");

      await waitFor(() => {
        expect(screen.getByText("/help")).toBeInTheDocument();
      });
    });

    it("expands /? to show /help", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/?");

      await waitFor(() => {
        expect(screen.getByText("/help")).toBeInTheDocument();
      });
    });
  });

  describe("Domain suggestions", () => {
    it("shows matching domains from registry", async () => {
      render(
        <CommandAutocomplete onSubmit={mockOnSubmit} domains={mockDomains} />
      );
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "test");

      await waitFor(() => {
        expect(screen.getByText("test.online")).toBeInTheDocument();
      });
    });

    it("filters domains by partial match", async () => {
      render(
        <CommandAutocomplete onSubmit={mockOnSubmit} domains={mockDomains} />
      );
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "moret");

      await waitFor(() => {
        expect(screen.getByText("moret1.online")).toBeInTheDocument();
        expect(screen.queryByText("test.online")).not.toBeInTheDocument();
      });
    });

    it("does not show domains when typing commands", async () => {
      render(
        <CommandAutocomplete onSubmit={mockOnSubmit} domains={mockDomains} />
      );
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/check");

      await waitFor(() => {
        // Verify commands ARE shown
        expect(screen.getByText("/check <domain>")).toBeInTheDocument();
        // And domains are NOT shown
        expect(screen.queryByText("test.online")).not.toBeInTheDocument();
      });
    });
  });

  describe("TLD ghost text", () => {
    it("shows .online suffix as ghost text", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "cool");

      await waitFor(() => {
        const ghostText = screen.getByTestId("ghost-text");
        expect(ghostText).toBeInTheDocument();
        expect(ghostText).toHaveTextContent(".online");
      });
    });

    it("completes TLD on Tab key", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input") as HTMLInputElement;

      await userEvent.type(input, "cool");
      fireEvent.keyDown(input, { key: "Tab" });

      expect(input).toHaveValue("cool.online");
    });

    it("does not show ghost text for commands", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input") as HTMLInputElement;

      await userEvent.type(input, "/check");

      // Verify input has the command value
      expect(input).toHaveValue("/check");
      // And ghost text is NOT shown for commands
      expect(screen.queryByTestId("ghost-text")).not.toBeInTheDocument();
    });
  });

  describe("Keyboard navigation", () => {
    it("navigates down with ArrowDown", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/");
      fireEvent.keyDown(input, { key: "ArrowDown" });

      // Second item should now be highlighted (aria-selected=true)
      const items = screen.getAllByTestId("suggestion-item");
      expect(items[0]).toHaveAttribute("aria-selected", "false");
      expect(items[1]).toHaveAttribute("aria-selected", "true");
    });

    it("navigates up with ArrowUp", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/");
      fireEvent.keyDown(input, { key: "ArrowDown" });
      fireEvent.keyDown(input, { key: "ArrowUp" });

      // Should be back to first item
      const items = screen.getAllByTestId("suggestion-item");
      expect(items[0]).toHaveAttribute("aria-selected", "true");
      expect(items[1]).toHaveAttribute("aria-selected", "false");
    });

    it("closes dropdown on Escape", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/");
      expect(screen.getByTestId("suggestion-dropdown")).toBeInTheDocument();

      fireEvent.keyDown(input, { key: "Escape" });

      await waitFor(() => {
        expect(screen.queryByTestId("suggestion-dropdown")).not.toBeInTheDocument();
      });
    });

    it("selects item on Enter", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/h");
      fireEvent.keyDown(input, { key: "Enter" });

      // /help should be submitted immediately
      expect(mockOnSubmit).toHaveBeenCalledTimes(1);
      expect(mockOnSubmit).toHaveBeenCalledWith("/help");
    });

    it("sets command with space for commands needing args", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input") as HTMLInputElement;

      await userEvent.type(input, "/ch");
      fireEvent.keyDown(input, { key: "Enter" });

      // Should set value to "/check " (with space) but not submit
      expect(input).toHaveValue("/check ");
      expect(mockOnSubmit).toHaveBeenCalledTimes(0);
    });
  });

  describe("Submit behavior", () => {
    it("submits on Enter when no dropdown", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "mydomain.online");
      fireEvent.keyDown(input, { key: "Escape" }); // Close dropdown
      fireEvent.keyDown(input, { key: "Enter" });

      expect(mockOnSubmit).toHaveBeenCalledTimes(1);
      expect(mockOnSubmit).toHaveBeenCalledWith("mydomain.online");
    });

    it("clears input after submit", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input") as HTMLInputElement;

      await userEvent.type(input, "test.online");
      fireEvent.keyDown(input, { key: "Escape" });
      fireEvent.keyDown(input, { key: "Enter" });

      expect(input).toHaveValue("");
    });

    it("does not submit empty input", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      fireEvent.keyDown(input, { key: "Enter" });

      expect(mockOnSubmit).toHaveBeenCalledTimes(0);
    });
  });

  describe("Recent searches", () => {
    it("saves search to localStorage on submit", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "mydomain.online");
      fireEvent.keyDown(input, { key: "Escape" });
      fireEvent.keyDown(input, { key: "Enter" });

      const stored = JSON.parse(
        localStorageMock.getItem("audio-queendom-recent-commands") || "[]"
      );
      expect(stored).toContain("mydomain.online");
    });

    it("shows commands and recent searches in zero state", async () => {
      // Pre-populate localStorage
      localStorageMock.setItem(
        "audio-queendom-recent-commands",
        JSON.stringify(["previous.online", "another.online"])
      );

      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      fireEvent.focus(input);

      // Commands are shown first
      await waitFor(() => {
        expect(screen.getByText("/check <domain>")).toBeInTheDocument();
        expect(screen.getByText("/help")).toBeInTheDocument();
      });

      // Recent searches are also shown after commands
      expect(screen.getByText("previous.online")).toBeInTheDocument();
      expect(screen.getByText("another.online")).toBeInTheDocument();
    });

    it("limits recent searches to 10", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      // Submit 12 different searches
      for (let i = 0; i < 12; i++) {
        await userEvent.clear(input);
        await userEvent.type(input, `search${i}.online`);
        fireEvent.keyDown(input, { key: "Escape" });
        fireEvent.keyDown(input, { key: "Enter" });
      }

      const stored = JSON.parse(
        localStorageMock.getItem("audio-queendom-recent-commands") || "[]"
      );
      expect(stored).toHaveLength(10);
      // Most recent should be first
      expect(stored[0]).toBe("search11.online");
    });

    it("does not duplicate recent searches", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      // Submit same search twice
      await userEvent.type(input, "same.online");
      fireEvent.keyDown(input, { key: "Escape" });
      fireEvent.keyDown(input, { key: "Enter" });

      await userEvent.type(input, "same.online");
      fireEvent.keyDown(input, { key: "Escape" });
      fireEvent.keyDown(input, { key: "Enter" });

      const stored = JSON.parse(
        localStorageMock.getItem("audio-queendom-recent-commands") || "[]"
      );
      const count = stored.filter((s: string) => s === "same.online").length;
      expect(count).toBe(1);
    });

    it("normalizes searches to lowercase for deduplication", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      // Submit same search with different cases
      await userEvent.type(input, "Test.Online");
      fireEvent.keyDown(input, { key: "Escape" });
      fireEvent.keyDown(input, { key: "Enter" });

      await userEvent.type(input, "test.online");
      fireEvent.keyDown(input, { key: "Escape" });
      fireEvent.keyDown(input, { key: "Enter" });

      const stored = JSON.parse(
        localStorageMock.getItem("audio-queendom-recent-commands") || "[]"
      );
      // Should only have one entry (lowercase)
      expect(stored).toHaveLength(1);
      expect(stored[0]).toBe("test.online");
    });
  });

  describe("Click behavior", () => {
    it("selects suggestion on click", async () => {
      render(
        <CommandAutocomplete onSubmit={mockOnSubmit} domains={mockDomains} />
      );
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "test");

      await waitFor(() => {
        const suggestion = screen.getByText("test.online");
        fireEvent.click(suggestion);
      });

      expect(mockOnSubmit).toHaveBeenCalledTimes(1);
      expect(mockOnSubmit).toHaveBeenCalledWith("test.online");
    });

    it("closes dropdown when clicking outside", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/");
      expect(screen.getByTestId("suggestion-dropdown")).toBeInTheDocument();

      // Click outside
      fireEvent.mouseDown(document.body);

      await waitFor(() => {
        expect(screen.queryByTestId("suggestion-dropdown")).not.toBeInTheDocument();
      });
    });
  });

  describe("Edge cases", () => {
    it("does not submit whitespace-only input", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "   ");
      fireEvent.keyDown(input, { key: "Escape" });
      fireEvent.keyDown(input, { key: "Enter" });

      expect(mockOnSubmit).toHaveBeenCalledTimes(0);
    });

    it("disabled input ignores keystrokes", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} disabled={true} />);
      const input = screen.getByTestId("command-input") as HTMLInputElement;

      // Verify input is disabled
      expect(input).toBeDisabled();

      // Attempt to interact - should have no effect
      await userEvent.type(input, "test");
      fireEvent.keyDown(input, { key: "Enter" });

      // Verify no submission occurred
      expect(mockOnSubmit).toHaveBeenCalledTimes(0);
      // Verify input value unchanged (disabled inputs don't accept input)
      expect(input).toHaveValue("");
    });

    it("handles domains with hyphens and numbers", async () => {
      const domainsWithSpecialChars = [
        { domain: "my-domain-123.online" },
        { domain: "test-1.online" },
      ];
      render(
        <CommandAutocomplete
          onSubmit={mockOnSubmit}
          domains={domainsWithSpecialChars}
        />
      );
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "my-domain");

      await waitFor(() => {
        expect(screen.getByText("my-domain-123.online")).toBeInTheDocument();
      });
    });

    it("case-insensitive domain filtering", async () => {
      render(
        <CommandAutocomplete onSubmit={mockOnSubmit} domains={mockDomains} />
      );
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "TEST");

      await waitFor(() => {
        expect(screen.getByText("test.online")).toBeInTheDocument();
      });
    });

    it("handles localStorage getItem errors gracefully", () => {
      // Temporarily break localStorage
      const originalGetItem = localStorageMock.getItem;
      localStorageMock.getItem = () => {
        throw new Error("localStorage error");
      };

      // Should not throw when rendering
      expect(() => {
        render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      }).not.toThrow();

      // Verify component actually rendered and is functional
      const input = screen.getByTestId("command-input");
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute("placeholder", "domain.online or /help");

      // Restore
      localStorageMock.getItem = originalGetItem;
    });

    it("handles localStorage setItem errors gracefully", async () => {
      // Temporarily break localStorage
      const originalSetItem = localStorageMock.setItem;
      localStorageMock.setItem = () => {
        throw new Error("QuotaExceededError");
      };

      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      // Should not throw when submitting
      await userEvent.type(input, "test.online");
      fireEvent.keyDown(input, { key: "Escape" });

      expect(() => {
        fireEvent.keyDown(input, { key: "Enter" });
      }).not.toThrow();

      // Submit should still work
      expect(mockOnSubmit).toHaveBeenCalledWith("test.online");

      // Restore
      localStorageMock.setItem = originalSetItem;
    });

    it("handles invalid JSON in localStorage", () => {
      // Set invalid JSON
      localStorageMock.setItem("audio-queendom-recent-commands", "not valid json");

      // Should not throw when rendering
      expect(() => {
        render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      }).not.toThrow();

      // Verify component actually rendered and is functional
      const input = screen.getByTestId("command-input");
      expect(input).toBeInTheDocument();
      expect(input).toHaveAttribute("placeholder", "domain.online or /help");
    });

    it("mouse hover updates selection then Enter submits hovered item", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/");

      await waitFor(() => {
        expect(screen.getByTestId("suggestion-dropdown")).toBeInTheDocument();
      });

      // Get all suggestion items
      const items = screen.getAllByTestId("suggestion-item");
      expect(items.length).toBeGreaterThan(1);

      // Hover over second item (index 1)
      fireEvent.mouseEnter(items[1]);

      // Verify second item is now selected
      expect(items[1]).toHaveAttribute("aria-selected", "true");
      expect(items[0]).toHaveAttribute("aria-selected", "false");

      // Press Enter - should submit the hovered item
      fireEvent.keyDown(input, { key: "Enter" });

      // /add is the second command
      expect(mockOnSubmit).toHaveBeenCalledTimes(0); // /add needs args, so it sets value
      expect(input).toHaveValue("/add ");
    });

    it("shows tooltip for long domain names", async () => {
      const longDomains = [
        { domain: "very-long-domain-name-that-would-be-truncated.online" },
      ];
      render(
        <CommandAutocomplete onSubmit={mockOnSubmit} domains={longDomains} />
      );
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "very-long");

      await waitFor(() => {
        // Find the suggestion item
        const suggestionText = screen.getByText(
          "very-long-domain-name-that-would-be-truncated.online"
        );
        // Verify title attribute exists for tooltip
        expect(suggestionText).toHaveAttribute(
          "title",
          "very-long-domain-name-that-would-be-truncated.online"
        );
      });
    });

    it("navigation wraps around at list boundaries", async () => {
      render(<CommandAutocomplete onSubmit={mockOnSubmit} />);
      const input = screen.getByTestId("command-input");

      await userEvent.type(input, "/");

      await waitFor(() => {
        expect(screen.getByTestId("suggestion-dropdown")).toBeInTheDocument();
      });

      const items = screen.getAllByTestId("suggestion-item");
      const itemCount = items.length;

      // Navigate down past the last item - should wrap to first
      for (let i = 0; i < itemCount; i++) {
        fireEvent.keyDown(input, { key: "ArrowDown" });
      }

      // After navigating down itemCount times from 0, should be at index 0 again (wrapped)
      expect(items[0]).toHaveAttribute("aria-selected", "true");

      // Navigate up from first item - should wrap to last
      fireEvent.keyDown(input, { key: "ArrowUp" });
      expect(items[itemCount - 1]).toHaveAttribute("aria-selected", "true");
    });
  });
});
