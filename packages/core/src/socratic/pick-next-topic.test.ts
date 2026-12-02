import { describe, expect, it } from "vitest";

import { pickNextTopic, type TopicProgress } from "./pick-next-topic";

const topics: TopicProgress[] = [
  { id: "a", included: true, openConceptCount: 0 },
  { id: "b", included: false, openConceptCount: 3 },
  { id: "c", included: true, openConceptCount: 0 },
  { id: "d", included: true, openConceptCount: 2 },
];

describe("pickNextTopic", () => {
  it("should skip excluded topics and topics with no open concepts", () => {
    expect(pickNextTopic(topics, "a")?.id).toBe("d");
  });

  it("should return null when nothing later is left to study", () => {
    expect(pickNextTopic(topics, "d")).toBeNull();
  });
});
