/**
 * Domain Generator Tests
 *
 * Tests for track name → domain candidate generation.
 * These are pure functions - no mocking needed.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  normalizeTrackName,
  generateDomainCandidates,
  parseDomain,
} from './domain-generator';

describe('domain-generator', () => {
  beforeEach(() => {
    // Set default TLD for tests
    vi.stubEnv('TLDS', 'online');
  });

  describe('normalizeTrackName', () => {
    it('converts to lowercase', () => {
      expect(normalizeTrackName('HELLO')).toBe('hello');
      expect(normalizeTrackName('HeLLo WoRLd')).toBe('helloworld');
    });

    it('removes special characters', () => {
      expect(normalizeTrackName('Hello!World')).toBe('helloworld');
      expect(normalizeTrackName('Test@#$%Track')).toBe('testtrack');
      // 'Music (feat. Artist)' -> 'musicfeatartist' -> truncated to 10 chars
      expect(normalizeTrackName('Music (feat. Artist)')).toBe('musicfeata');
    });

    it('removes spaces', () => {
      expect(normalizeTrackName('hello world')).toBe('helloworld');
      // '  multiple   spaces  ' -> 'multiplespaces' -> truncated to 10 chars
      expect(normalizeTrackName('  multiple   spaces  ')).toBe('multiplesp');
    });

    it('limits to 10 characters', () => {
      expect(normalizeTrackName('abcdefghijklmnop')).toBe('abcdefghij');
      expect(normalizeTrackName('this is a very long track name')).toBe('thisisaver');
    });

    it('handles empty string', () => {
      expect(normalizeTrackName('')).toBe('');
    });

    // CRITICAL EDGE CASE: Only special characters should return empty
    it('handles string with ONLY special characters', () => {
      expect(normalizeTrackName('!!!@@@###')).toBe('');
      expect(normalizeTrackName('...')).toBe('');
      expect(normalizeTrackName('♪♫♬')).toBe(''); // Unicode music symbols
    });

    it('handles numbers', () => {
      expect(normalizeTrackName('Track 123')).toBe('track123');
      expect(normalizeTrackName('99 Problems')).toBe('99problems');
    });

    it('handles unicode characters by removing them', () => {
      // Accented characters are removed (non-alphanumeric)
      expect(normalizeTrackName('Café')).toBe('caf');
      expect(normalizeTrackName('Résumé')).toBe('rsum');
    });

    it('handles mixed content', () => {
      expect(normalizeTrackName('Fatha Fig Ya')).toBe('fathafigya');
      // 'More Trumpets!' -> 'moretrumpets' -> truncated to 10 chars
      expect(normalizeTrackName('More Trumpets!')).toBe('moretrumpe');
    });
  });

  describe('generateDomainCandidates', () => {
    // CRITICAL: Short names must return empty array
    it('returns empty array for names < 3 chars after normalization', () => {
      expect(generateDomainCandidates('Hi', ['online'])).toEqual([]);
      expect(generateDomainCandidates('A', ['online'])).toEqual([]);
      expect(generateDomainCandidates('!!', ['online'])).toEqual([]);
    });

    it('returns empty array for names that normalize to empty', () => {
      expect(generateDomainCandidates('!!!@@@', ['online'])).toEqual([]);
      expect(generateDomainCandidates('...', ['online'])).toEqual([]);
    });

    it('generates base and base9 candidates for single TLD', () => {
      const candidates = generateDomainCandidates('Happy Birthday', ['online']);
      expect(candidates).toEqual(['happy.online', 'happy9.online']);
    });

    it('uses first 5 characters as base', () => {
      const candidates = generateDomainCandidates('Watermelon Sugar', ['online']);
      expect(candidates[0]).toBe('water.online');
      expect(candidates[1]).toBe('water9.online');
    });

    it('handles exactly 3 character names', () => {
      const candidates = generateDomainCandidates('Cat', ['online']);
      expect(candidates).toEqual(['cat.online', 'cat9.online']);
    });

    it('handles exactly 5 character names', () => {
      const candidates = generateDomainCandidates('Hello', ['online']);
      expect(candidates).toEqual(['hello.online', 'hello9.online']);
    });

    it('handles multiple TLDs in order', () => {
      const candidates = generateDomainCandidates('Hello', ['online', 'site']);
      expect(candidates).toEqual([
        'hello.online',
        'hello.site',
        'hello9.online',
        'hello9.site',
      ]);
    });

    it('generates correct candidates for Fatha Fig Ya', () => {
      // Real example from the project
      const candidates = generateDomainCandidates('Fatha Fig Ya', ['online']);
      expect(candidates).toEqual(['fatha.online', 'fatha9.online']);
    });

    it('uses TLDs from environment when not specified', () => {
      vi.stubEnv('TLDS', 'online');
      const candidates = generateDomainCandidates('Hello');
      expect(candidates).toEqual(['hello.online', 'hello9.online']);
    });

    // EDGE CASE: Names with numbers
    it('handles names starting with numbers', () => {
      const candidates = generateDomainCandidates('99 Problems', ['online']);
      expect(candidates).toEqual(['99pro.online', '99pro9.online']);
    });

    // EDGE CASE: Short normalized names (exactly 3 chars)
    it('handles names that normalize to exactly 3 characters', () => {
      const candidates = generateDomainCandidates('Cat!', ['online']);
      expect(candidates).toEqual(['cat.online', 'cat9.online']);
    });
  });

  describe('parseDomain', () => {
    it('parses simple domain', () => {
      expect(parseDomain('example.com')).toEqual({
        label: 'example',
        tld: 'com',
      });
    });

    it('parses domain with subdomain', () => {
      expect(parseDomain('sub.example.com')).toEqual({
        label: 'sub.example',
        tld: 'com',
      });
    });

    it('parses .online domain', () => {
      expect(parseDomain('happy.online')).toEqual({
        label: 'happy',
        tld: 'online',
      });
    });

    it('parses domain with numeric label', () => {
      expect(parseDomain('99pro.online')).toEqual({
        label: '99pro',
        tld: 'online',
      });
    });

    it('throws for invalid domain format (no TLD)', () => {
      expect(() => parseDomain('nodot')).toThrow('Invalid domain format');
    });

    it('throws for empty string', () => {
      expect(() => parseDomain('')).toThrow('Invalid domain format');
    });
  });
});
