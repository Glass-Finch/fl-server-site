/**
 * Tests for DnsDetailsSection component
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import DnsDetailsSection from "./DnsDetailsSection";
import type { DnsDetails } from "@/types/domain";

describe("DnsDetailsSection", () => {
  const mockDetails: DnsDetails = {
    records: [{ type: "A", host: "@", value: "76.76.21.21" }],
    verification: { txtHost: "_vercel.example.com", txtValue: "abc123", verified: true },
    vercel: { added: true, verified: true },
    expectedARecord: "76.76.21.21",
  };

  const defaultProps = {
    details: mockDetails,
    onClose: vi.fn(),
  };

  it("renders Vercel verification status as Verified when verified", () => {
    render(<DnsDetailsSection {...defaultProps} />);

    expect(screen.getByText("Vercel:")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
  });

  it("renders Vercel verification status as Pending when not verified", () => {
    const pendingDetails = {
      ...mockDetails,
      vercel: { added: true, verified: false },
    };
    render(<DnsDetailsSection {...defaultProps} details={pendingDetails} />);

    expect(screen.getByText("Pending")).toBeInTheDocument();
  });

  it("renders A Record value", () => {
    render(<DnsDetailsSection {...defaultProps} />);

    expect(screen.getByText("A Record:")).toBeInTheDocument();
    expect(screen.getByText("76.76.21.21")).toBeInTheDocument();
  });

  it("shows Not set when no A record exists", () => {
    const noARecordDetails = {
      ...mockDetails,
      records: [],
    };
    render(<DnsDetailsSection {...defaultProps} details={noARecordDetails} />);

    expect(screen.getByText("Not set")).toBeInTheDocument();
  });

  it("renders expected A Record", () => {
    render(<DnsDetailsSection {...defaultProps} />);

    expect(screen.getByText(/expected: 76.76.21.21/)).toBeInTheDocument();
  });

  it("renders TXT verification host when present", () => {
    render(<DnsDetailsSection {...defaultProps} />);

    expect(screen.getByText("TXT:")).toBeInTheDocument();
    expect(screen.getByText("_vercel.example.com")).toBeInTheDocument();
  });

  it("does not render TXT section when txtHost is null", () => {
    const noTxtDetails = {
      ...mockDetails,
      verification: { txtHost: null, txtValue: null, verified: false },
    };
    render(<DnsDetailsSection {...defaultProps} details={noTxtDetails} />);

    expect(screen.queryByText("TXT:")).toBeNull();
  });

  it("calls onClose when Close button clicked", () => {
    const onClose = vi.fn();
    render(<DnsDetailsSection {...defaultProps} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("uses correct color classes for verified status", () => {
    render(<DnsDetailsSection {...defaultProps} />);

    const verifiedSpan = screen.getByText("Verified");
    expect(verifiedSpan).toHaveClass("text-[var(--status-live)]");
  });

  it("uses correct color classes for pending status", () => {
    const pendingDetails = {
      ...mockDetails,
      vercel: { added: true, verified: false },
    };
    render(<DnsDetailsSection {...defaultProps} details={pendingDetails} />);

    const pendingSpan = screen.getByText("Pending");
    expect(pendingSpan).toHaveClass("text-[var(--status-propagating)]");
  });
});
