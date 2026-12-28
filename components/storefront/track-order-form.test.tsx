import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrackOrderForm } from "@/components/storefront/track-order-form";

const fetchMock = vi.fn();

function renderAt(hash: string) {
  window.history.replaceState(null, "", `/track-order${hash}`);
  render(
    <TrackOrderForm whatsappNumber="923001234567" contactEmail="shop@example.com" />,
  );
  return screen.getByLabelText("Order number");
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("TrackOrderForm with a link from the confirmation email", () => {
  it("fills in the order number without looking anything up", async () => {
    const input = renderAt("#AP-2026-0001");
    // Let any effect or pending promise run first.
    await act(async () => {});
    expect(input).toHaveValue("AP-2026-0001");
    expect(screen.getByLabelText("Phone number used at checkout")).toHaveValue("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets the customer change or clear the number, and sends the edited one", async () => {
    fetchMock.mockResolvedValue({
      json: async () => ({ ok: false, message: "Not found." }),
    });
    const input = renderAt("#AP-2026-0001");
    fireEvent.change(input, { target: { value: "" } });
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "AP-2026-0002" } });
    expect(input).toHaveValue("AP-2026-0002");

    fireEvent.change(screen.getByLabelText("Phone number used at checkout"), {
      target: { value: "03009876543" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Track my order" }));
    expect(await screen.findByText("Not found.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      orderNumber: "AP-2026-0002",
      phone: "03009876543",
    });
  });

  it.each([
    "",
    "#main-content",
    "#AP-2026-1",
    "#AP-2026-0001-extra",
    "#%3Cscript%3E",
  ])("leaves the order number empty for the hash %j", async (hash) => {
    const input = renderAt(hash);
    await act(async () => {});
    expect(input).toHaveValue("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
