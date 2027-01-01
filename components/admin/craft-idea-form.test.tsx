import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { actions, push, refresh } = vi.hoisted(() => ({
  actions: {
    saveAdminIdea: vi.fn(),
    publishAdminIdea: vi.fn(),
    unpublishAdminIdea: vi.fn(),
    deleteAdminIdea: vi.fn(),
    deleteAdminIdeaCover: vi.fn(),
  },
  push: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/actions/admin-craft-ideas", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ bfcacheId: "visit-1", push, refresh }) }));

import { CraftIdeaForm } from "@/components/admin/craft-idea-form";
import type { AdminIdeaEdit } from "@/lib/queries/admin-craft-ideas";

const draft: AdminIdeaEdit = {
  id: "idea-1",
  title: "Felt play ideas",
  slug: "felt-play-ideas",
  summary: "Three quiet games.",
  sections: [{ heading: "", text: "Lay out the pieces." }],
  status: "DRAFT",
  slugLocked: false,
  cover: null,
  ageRange: "",
  timeNeeded: "",
  materials: [],
  productIds: [],
};
const withPhoto: AdminIdeaEdit = {
  ...draft,
  cover: { url: "https://res.cloudinary.com/test-cloud/cover.jpg", alt: "" },
};
const button = (name: string) => screen.getByRole("button", { name });

// Typing through a form is slow when the full suite runs in parallel.
describe("CraftIdeaForm", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const action of Object.values(actions)) {
      action.mockResolvedValue({ success: true, message: "Done.", ideaId: "idea-1" });
    }
  });
  afterEach(cleanup);

  it("creates a draft with a web address made from the title, then opens it", async () => {
    const user = userEvent.setup();
    render(
      <CraftIdeaForm idea={null} products={[{ id: "p1", title: "Felt Set", status: "PUBLISHED" }]} />,
    );
    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Title"), "Felt play ideas");
    await user.type(screen.getByLabelText("Text of section 1"), "Lay out the pieces.");
    await user.selectOptions(screen.getByLabelText("Add a product"), "p1");
    await user.click(button("Add"));
    await user.click(button("Create draft"));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/craft-ideas/idea-1"));
    expect(actions.saveAdminIdea).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: "Felt play ideas",
        slug: "felt-play-ideas",
        sections: [{ heading: "", text: "Lay out the pieces." }],
        productIds: ["p1"],
      }),
      undefined,
    );
  });

  it("saves the photo description with the rest of the form", async () => {
    const user = userEvent.setup();
    render(<CraftIdeaForm idea={withPhoto} products={[]} />);
    await user.type(screen.getByLabelText("Photo description"), "Felt animals");
    expect(screen.getByText("Unsaved changes")).toBeVisible();

    await user.click(button("Save changes"));
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument());
    expect(actions.saveAdminIdea).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ coverAlt: "Felt animals" }),
      "idea-1",
    );
    await waitFor(() => expect(button("Publish")).toBeEnabled());
  });

  it("saves unsaved changes before it publishes", async () => {
    const user = userEvent.setup();
    render(<CraftIdeaForm idea={withPhoto} products={[]} />);
    await user.type(screen.getByLabelText("Photo description"), "Felt animals");
    await user.click(button("Save and publish"));

    await waitFor(() =>
      expect(actions.publishAdminIdea).toHaveBeenCalledExactlyOnceWith({ ideaId: "idea-1" }),
    );
    expect(actions.saveAdminIdea.mock.invocationCallOrder[0]).toBeLessThan(
      actions.publishAdminIdea.mock.invocationCallOrder[0],
    );
  });

  it("does not publish when saving fails", async () => {
    actions.saveAdminIdea.mockResolvedValue({ success: false, message: "Not saved." });
    const user = userEvent.setup();
    render(<CraftIdeaForm idea={withPhoto} products={[]} />);
    await user.type(screen.getByLabelText("Photo description"), "Felt animals");
    await user.click(button("Save and publish"));

    await waitFor(() => expect(button("Save and publish")).toBeEnabled());
    expect(actions.saveAdminIdea).toHaveBeenCalledTimes(1);
    expect(actions.publishAdminIdea).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Photo description")).toHaveValue("Felt animals");
  });

  it("clears the description when the photo is deleted", async () => {
    const user = userEvent.setup();
    const cover = { ...withPhoto.cover!, alt: "Old words" };
    render(<CraftIdeaForm idea={{ ...withPhoto, cover }} products={[]} />);
    await user.click(button("Delete photo"));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: /delete/i }));
    await waitFor(() =>
      expect(screen.queryByLabelText("Photo description")).not.toBeInTheDocument(),
    );
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Title"), " again");
    await user.click(button("Save changes"));
    await waitFor(() => expect(actions.saveAdminIdea).toHaveBeenCalledTimes(1));
    expect(actions.saveAdminIdea.mock.calls[0][0]).toMatchObject({ coverAlt: "" });
  });

  it("creates a draft from a title alone", async () => {
    const user = userEvent.setup();
    render(<CraftIdeaForm idea={null} products={[]} />);
    await user.type(screen.getByLabelText("Title"), "Felt play ideas");
    await user.click(button("Create draft"));

    await waitFor(() => expect(actions.saveAdminIdea).toHaveBeenCalledTimes(1));
    expect(actions.saveAdminIdea.mock.calls[0][0]).toMatchObject({ sections: [], productIds: [] });
  });

  it("moves to the web address when it is already used", async () => {
    const message = "This web address is already used by another idea.";
    actions.saveAdminIdea.mockResolvedValue({
      success: false,
      message: "Check the highlighted fields and try again.",
      fieldErrors: { slug: message },
    });
    const user = userEvent.setup();
    render(<CraftIdeaForm idea={draft} products={[]} />);
    await user.type(screen.getByLabelText("Title"), " again");
    await user.click(button("Save changes"));

    expect(await screen.findByText(message)).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText("Web address")).toHaveFocus());
    expect(screen.getByLabelText("Title")).toHaveValue("Felt play ideas again");
  });

  it("asks before it removes a section with text", async () => {
    const user = userEvent.setup();
    render(<CraftIdeaForm idea={draft} products={[]} />);
    await user.click(button("Remove section 1"));
    const dialog = within(await screen.findByRole("dialog", { name: "Remove section 1?" }));
    expect(screen.getByLabelText("Text of section 1")).toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: "Remove section" }));
    await waitFor(() =>
      expect(screen.queryByLabelText("Text of section 1")).not.toBeInTheDocument(),
    );
  });

  it("asks before it deletes", async () => {
    const user = userEvent.setup();
    render(<CraftIdeaForm idea={draft} products={[]} />);

    await user.click(button("Delete"));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete idea" }));
    expect(actions.deleteAdminIdea).not.toHaveBeenCalled();

    await user.click(dialog.getByRole("button", { name: "Delete forever" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/craft-ideas"));
    expect(actions.deleteAdminIdea).toHaveBeenCalledExactlyOnceWith({ ideaId: "idea-1" });
  });
});
