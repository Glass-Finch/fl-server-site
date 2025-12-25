/**
 * Command Parser Tests
 *
 * Tests for the parseCommandString utility function
 */

import { describe, it, expect } from "vitest";
import { parseCommandString } from "./useCommandParser";

describe("parseCommandString", () => {
  describe("help command", () => {
    it("parses /help", () => {
      const result = parseCommandString("/help");
      expect(result.type).toBe("help");
      expect(result.error).toBeUndefined();
    });

    it("parses /h shorthand", () => {
      const result = parseCommandString("/h");
      expect(result.type).toBe("help");
    });

    it("parses /? shorthand", () => {
      const result = parseCommandString("/?");
      expect(result.type).toBe("help");
    });
  });

  describe("check command", () => {
    it("parses /check with domain", () => {
      const result = parseCommandString("/check cooldomain.online");
      expect(result.type).toBe("check");
      expect(result.domain).toBe("cooldomain.online");
      expect(result.error).toBeUndefined();
    });

    it("parses /c shorthand", () => {
      const result = parseCommandString("/c mydomain");
      expect(result.type).toBe("check");
      expect(result.domain).toBe("mydomain.online");
    });

    it("adds default TLD when missing", () => {
      const result = parseCommandString("/check mydomain");
      expect(result.type).toBe("check");
      expect(result.domain).toBe("mydomain.online");
    });

    it("returns error when domain missing", () => {
      const result = parseCommandString("/check");
      expect(result.type).toBe("check");
      expect(result.error).toBe("Usage: /check <domain>");
    });

    it("returns error for invalid domain", () => {
      const result = parseCommandString("/check ab");
      expect(result.type).toBe("check");
      expect(result.error).toBe("Domain must be at least 3 characters");
    });
  });

  describe("add command", () => {
    it("parses /add with domain", () => {
      const result = parseCommandString("/add existing.online");
      expect(result.type).toBe("add");
      expect(result.domain).toBe("existing.online");
      expect(result.error).toBeUndefined();
    });

    it("parses /a shorthand", () => {
      const result = parseCommandString("/a mydomain");
      expect(result.type).toBe("add");
      expect(result.domain).toBe("mydomain.online");
    });

    it("returns error when domain missing", () => {
      const result = parseCommandString("/add");
      expect(result.type).toBe("add");
      expect(result.error).toBe("Usage: /add <domain> [registrar]");
    });

    describe("registrar parsing", () => {
      it("defaults to namesilo when no registrar specified", () => {
        const result = parseCommandString("/add music.online");
        expect(result.type).toBe("add");
        expect(result.domain).toBe("music.online");
        expect(result.registrar).toBe("namesilo");
        expect(result.error).toBeUndefined();
      });

      it("parses namecheap registrar", () => {
        const result = parseCommandString("/add music.online namecheap");
        expect(result.type).toBe("add");
        expect(result.domain).toBe("music.online");
        expect(result.registrar).toBe("namecheap");
        expect(result.error).toBeUndefined();
      });

      it("parses nc shorthand for namecheap", () => {
        const result = parseCommandString("/add music.online nc");
        expect(result.type).toBe("add");
        expect(result.domain).toBe("music.online");
        expect(result.registrar).toBe("namecheap");
        expect(result.error).toBeUndefined();
      });

      it("parses namesilo registrar explicitly", () => {
        const result = parseCommandString("/add music.online namesilo");
        expect(result.type).toBe("add");
        expect(result.domain).toBe("music.online");
        expect(result.registrar).toBe("namesilo");
        expect(result.error).toBeUndefined();
      });

      it("parses ns shorthand for namesilo", () => {
        const result = parseCommandString("/add music.online ns");
        expect(result.type).toBe("add");
        expect(result.domain).toBe("music.online");
        expect(result.registrar).toBe("namesilo");
        expect(result.error).toBeUndefined();
      });

      it("returns error for invalid registrar", () => {
        const result = parseCommandString("/add music.online godaddy");
        expect(result.type).toBe("add");
        expect(result.error).toBe("Invalid registrar: godaddy. Use 'namesilo' or 'namecheap'");
        expect(result.registrar).toBeUndefined();
      });
    });
  });

  describe("remove command", () => {
    it("parses /remove with domain", () => {
      const result = parseCommandString("/remove old.online");
      expect(result.type).toBe("remove");
      expect(result.domain).toBe("old.online");
      expect(result.error).toBeUndefined();
    });

    it("parses /rm shorthand", () => {
      const result = parseCommandString("/rm domain");
      expect(result.type).toBe("remove");
      expect(result.domain).toBe("domain.online");
    });

    it("returns error when domain missing", () => {
      const result = parseCommandString("/remove");
      expect(result.type).toBe("remove");
      expect(result.error).toBe("Usage: /remove <domain>");
    });
  });

  describe("refresh command", () => {
    it("parses /refresh with domain", () => {
      const result = parseCommandString("/refresh mydomain.online");
      expect(result.type).toBe("refresh");
      expect(result.domain).toBe("mydomain.online");
      expect(result.error).toBeUndefined();
    });

    it("parses /r shorthand", () => {
      const result = parseCommandString("/r domain");
      expect(result.type).toBe("refresh");
      expect(result.domain).toBe("domain.online");
    });

    it("returns error when domain missing", () => {
      const result = parseCommandString("/refresh");
      expect(result.type).toBe("refresh");
      expect(result.error).toBe("Usage: /refresh <domain>");
    });
  });

  describe("domain shorthand (no slash)", () => {
    it("treats valid domain input as check", () => {
      const result = parseCommandString("cooldomain.online");
      expect(result.type).toBe("check");
      expect(result.domain).toBe("cooldomain.online");
    });

    it("adds default TLD for label-only input", () => {
      const result = parseCommandString("mydomain");
      expect(result.type).toBe("check");
      expect(result.domain).toBe("mydomain.online");
    });

    it("returns unknown for invalid domain input", () => {
      const result = parseCommandString("ab");
      expect(result.type).toBe("unknown");
      expect(result.error).toContain("Invalid input");
    });
  });

  describe("unknown commands", () => {
    it("returns unknown for unrecognized commands", () => {
      const result = parseCommandString("/foo");
      expect(result.type).toBe("unknown");
      expect(result.error).toBe("Unknown command: /foo");
    });

    it("returns unknown for empty input", () => {
      const result = parseCommandString("");
      expect(result.type).toBe("unknown");
      expect(result.error).toBe("Empty command");
    });

    it("returns unknown for whitespace-only input", () => {
      const result = parseCommandString("   ");
      expect(result.type).toBe("unknown");
      expect(result.error).toBe("Empty command");
    });
  });

  describe("case insensitivity", () => {
    it("handles uppercase commands", () => {
      const result = parseCommandString("/CHECK domain");
      expect(result.type).toBe("check");
      expect(result.domain).toBe("domain.online");
    });

    it("handles mixed case commands", () => {
      const result = parseCommandString("/ReFrEsH domain");
      expect(result.type).toBe("refresh");
    });
  });

  describe("whitespace handling", () => {
    it("handles extra whitespace between command and arg", () => {
      const result = parseCommandString("/check    domain");
      expect(result.type).toBe("check");
      expect(result.domain).toBe("domain.online");
    });

    it("trims leading and trailing whitespace", () => {
      const result = parseCommandString("  /check domain  ");
      expect(result.type).toBe("check");
      expect(result.domain).toBe("domain.online");
    });
  });

  describe("raw property", () => {
    it("preserves original input in raw", () => {
      const result = parseCommandString("/CHECK Domain.Online");
      expect(result.raw).toBe("/CHECK Domain.Online");
    });
  });
});
