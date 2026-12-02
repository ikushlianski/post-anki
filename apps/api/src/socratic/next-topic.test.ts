import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Gap } from "@post-anki/shared";
import type { TopicRow } from "../topic/topic-progress.repo.js";

const listCourseTopicsInOrder = vi.fn();
const listGapsForTopics = vi.fn();

vi.mock("./next-topic.repo.js", () => ({
  listCourseTopicsInOrder: (id: string) => listCourseTopicsInOrder(id),
}));
vi.mock("../gap/gap.repo.js", () => ({
  listGapsForTopics: (ids: string[]) => listGapsForTopics(ids),
}));
vi.mock("../topic/topic-progress.repo.js", () => ({
  rowDepth: (row: TopicRow) => row.depth,
}));

const { findNextTopic } = await import("./next-topic.js");

function row(id: string, included = true): TopicRow {
  return { id, title: `Title ${id}`, curriculumId: "c1", depth: "working", included } as unknown as TopicRow;
}

function gap(state: "open" | "covered"): Gap {
  return { id: "g", topicId: "t", label: "l", depth: "working", state, wanted: true, origin: "ai" } as unknown as Gap;
}

describe("findNextTopic", () => {
  beforeEach(() => {
    listCourseTopicsInOrder.mockResolvedValue([row("a"), row("b", false), row("c"), row("d")]);
  });

  it("should skip excluded and fully covered topics in course order", async () => {
    listGapsForTopics.mockResolvedValue(
      new Map([["a", []], ["b", [gap("open")]], ["c", [gap("covered")]], ["d", [gap("open")]]]),
    );

    expect(await findNextTopic(row("a"))).toEqual({ topicId: "d", title: "Title d" });
  });

  it("should return null on the last topic", async () => {
    listGapsForTopics.mockResolvedValue(new Map([["d", [gap("open")]]]));

    expect(await findNextTopic(row("d"))).toBeNull();
  });
});
