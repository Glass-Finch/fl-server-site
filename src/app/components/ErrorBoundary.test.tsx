/**
 * ErrorBoundary Component Tests
 *
 * Tests the root-level React Error Boundary including:
 * - Catching render errors and showing fallback UI
 * - Displaying error message in fallback
 * - Reload button functionality
 * - Console error logging with component stack
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ErrorBoundary } from "./ErrorBoundary";

// Component that throws during render
function ThrowingComponent({ error }: { error: Error }): never {
  throw error;
}

// Component that renders normally
function NormalComponent(): JSX.Element {
  return <div data-testid="normal-content">Normal content</div>;
}

describe("ErrorBoundary", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let originalLocation: Location;

  beforeEach(() => {
    // Suppress console.error output during tests (ErrorBoundary logs to console)
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Mock window.location.reload
    originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { ...originalLocation, reload: vi.fn() },
      writable: true,
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    Object.defineProperty(window, "location", {
      value: originalLocation,
      writable: true,
    });
  });

  describe("normal rendering", () => {
    it("renders children when no error occurs", () => {
      render(
        <ErrorBoundary>
          <NormalComponent />
        </ErrorBoundary>
      );

      expect(screen.getByTestId("normal-content")).toBeTruthy();
      expect(screen.getByText("Normal content")).toBeTruthy();
    });

    it("does not show fallback UI when no error", () => {
      render(
        <ErrorBoundary>
          <NormalComponent />
        </ErrorBoundary>
      );

      expect(screen.queryByText("Something went wrong")).toBeNull();
      expect(screen.queryByText("Reload Application")).toBeNull();
    });
  });

  describe("error handling", () => {
    it("catches render errors and shows fallback UI", () => {
      const testError = new Error("Test render error");

      render(
        <ErrorBoundary>
          <ThrowingComponent error={testError} />
        </ErrorBoundary>
      );

      // Fallback UI should be visible
      expect(screen.getByText("Something went wrong")).toBeTruthy();
      expect(
        screen.getByText("An unexpected error occurred. The application needs to reload.")
      ).toBeTruthy();
    });

    it("displays the error message in the fallback", () => {
      const testError = new Error("Specific error message for testing");

      render(
        <ErrorBoundary>
          <ThrowingComponent error={testError} />
        </ErrorBoundary>
      );

      // Error message should be visible in code block
      expect(screen.getByText("Specific error message for testing")).toBeTruthy();
    });

    it("shows Reload Application button in fallback", () => {
      const testError = new Error("Test error");

      render(
        <ErrorBoundary>
          <ThrowingComponent error={testError} />
        </ErrorBoundary>
      );

      const reloadButton = screen.getByRole("button", {
        name: /reload application/i,
      });
      expect(reloadButton).toBeTruthy();
    });

    it("calls window.location.reload when Reload button is clicked", () => {
      const testError = new Error("Test error");

      render(
        <ErrorBoundary>
          <ThrowingComponent error={testError} />
        </ErrorBoundary>
      );

      const reloadButton = screen.getByRole("button", {
        name: /reload application/i,
      });
      fireEvent.click(reloadButton);

      expect(window.location.reload).toHaveBeenCalledTimes(1);
    });
  });

  describe("error logging", () => {
    it("logs error to console with message and stack", () => {
      const testError = new Error("Console log test error");

      render(
        <ErrorBoundary>
          <ThrowingComponent error={testError} />
        </ErrorBoundary>
      );

      // Find the ErrorBoundary's console.error call (not React's internal ones)
      const errorBoundaryLogCall = consoleErrorSpy.mock.calls.find(
        (call: unknown[]) =>
          typeof call[0] === "string" && call[0].includes("[ErrorBoundary] Caught error:")
      );

      expect(errorBoundaryLogCall).toBeDefined();
      expect(errorBoundaryLogCall![1]).toEqual(
        expect.objectContaining({
          message: "Console log test error",
          stack: expect.stringContaining("Console log test error"),
          componentStack: expect.any(String),
        })
      );
    });

    it("includes componentStack in error log", () => {
      const testError = new Error("Component stack test");

      render(
        <ErrorBoundary>
          <ThrowingComponent error={testError} />
        </ErrorBoundary>
      );

      const errorBoundaryLogCall = consoleErrorSpy.mock.calls.find(
        (call: unknown[]) =>
          typeof call[0] === "string" && call[0].includes("[ErrorBoundary] Caught error:")
      );

      expect(errorBoundaryLogCall).toBeDefined();
      const loggedObject = errorBoundaryLogCall![1] as { componentStack: string };
      expect(loggedObject.componentStack).toBeDefined();
      expect(typeof loggedObject.componentStack).toBe("string");
      // Component stack should contain ThrowingComponent
      expect(loggedObject.componentStack).toContain("ThrowingComponent");
    });
  });

  describe("styling", () => {
    it("applies copper aesthetic styling to fallback UI", () => {
      const testError = new Error("Styling test");

      const { container } = render(
        <ErrorBoundary>
          <ThrowingComponent error={testError} />
        </ErrorBoundary>
      );

      // Check for copper-themed class names
      const panelDiv = container.querySelector(".bg-\\[var\\(--bg-panel\\)\\]");
      expect(panelDiv).toBeTruthy();

      const copperBorder = container.querySelector(".border-\\[var\\(--copper-border\\)\\]");
      expect(copperBorder).toBeTruthy();
    });
  });
});
