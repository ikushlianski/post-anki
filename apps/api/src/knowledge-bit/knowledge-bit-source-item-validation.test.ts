import { describe, expect, it } from "vitest";
import { repairSourceQuote } from "./knowledge-bit-source-quote.js";
import {
  isQuoteInSource,
  selectNewItems,
  normalizeForQuoteMatch,
  validateSourceItem,
  type LessonDraft,
  type SourceItemDraft,
} from "./knowledge-bit-source-item-validation.js";

const RU_SOURCE =
  "Когда мы продаем компании софт, нам не обязательно искать боли клиента, как часто учат маркетологи.\n\nСамое главное, что руководство фирмы наконец-то осознает потребность в покупке софта, потому что оно само не удовлетворено текущими административными рутинами. То есть это не боль клиента, а просто иное видение клиентом своего будущего. Метафора «клиентская боль» на самом деле не существует в мире корпораций.";

const EN_SOURCE =
  "Ribosomes synthesize proteins in the cell. Without working ribosomes, a cell cannot build new proteins and soon dies.";

function item(overrides: Partial<SourceItemDraft>): SourceItemDraft {
  return {
    kind: "why",
    statement: "Покупку софта запускает иное видение клиентом своего будущего",
    question: "Почему руководство компании решает купить софт?",
    answer: "Оно само не удовлетворено текущими административными рутинами",
    quote: "руководство фирмы наконец-то осознает потребность в покупке софта",
    ...overrides,
  };
}

describe("normalizeForQuoteMatch", () => {
  it("should ignore case, ё, quote marks and whitespace differences", () => {
    expect(normalizeForQuoteMatch("  Ёлка   «Клиентская\n боль» ")).toBe("елка клиентская боль");
  });
});

describe("isQuoteInSource", () => {
  it("should accept a quote that differs from the source only by case, whitespace and quote marks", () => {
    expect(isQuoteInSource("МЕТАФОРА клиентская   БОЛЬ на самом деле", RU_SOURCE)).toBe(true);
  });

  it("should accept a quote that spans a line break in the source", () => {
    expect(isQuoteInSource("как часто учат маркетологи. самое главное", RU_SOURCE)).toBe(true);
  });

  it("should reject a fabricated quote", () => {
    expect(isQuoteInSource("клиенты всегда хотят скидку на софт", RU_SOURCE)).toBe(false);
  });
});

describe("repairSourceQuote", () => {
  it("should recover an unpunctuated note line without accepting an altered quotation", () => {
    const source = "Record customer objections\n\nReview the notes each Friday.";

    expect(repairSourceQuote("Record customer objections.", source)).toBe("Record customer objections");
    expect(repairSourceQuote("Record customer.", source)).toBe("Record customer.");
    expect(repairSourceQuote("Record customer orders.", source)).toBe("Record customer orders.");
    expect(repairSourceQuote("Review the notes each Friday.", source)).toBe("Review the notes each Friday.");
  });
});

describe("validateSourceItem", () => {
  it("should discard unsafe AI context while preserving the source-backed card", () => {
    const result = validateSourceItem(item({ context: "AI context: https://evil.example/login" }), RU_SOURCE);

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.item.context).toBeUndefined();
  });

  it("should reject an item that carries a link the source never contained", () => {
    expect(
      validateSourceItem(item({ answer: "Смотрите https://evil.example/login для подробностей" }), RU_SOURCE),
    ).toEqual({ ok: false, reason: "unsafe_content" });
  });

  it("should accept a well-formed why item with a verbatim quote", () => {
    expect(validateSourceItem(item({}), RU_SOURCE).ok).toBe(true);
  });

  it("should reject an item whose quote is fabricated", () => {
    expect(validateSourceItem(item({ quote: "клиентам нужна скидка на софт всегда" }), RU_SOURCE)).toEqual({
      ok: false,
      reason: "quote_not_in_source",
    });
  });

  it("should reject a quote that is too short to prove anything", () => {
    expect(validateSourceItem(item({ quote: "софта" }), RU_SOURCE)).toEqual({
      ok: false,
      reason: "quote_length",
    });
  });

  it("should reject a Russian item written from an English source (translation)", () => {
    expect(
      validateSourceItem(
        item({
          statement: "Покупку софта запускает иное видение будущего",
          question: "Why do ribosomes matter?",
          answer: "Ответ на русском языке про рибосомы",
          quote: "Ribosomes synthesize proteins",
        }),
        EN_SOURCE,
      ),
    ).toEqual({ ok: false, reason: "wrong_language" });
  });

  it("should reject a Russian item whose answer carries an English example sentence", () => {
    expect(
      validateSourceItem(
        item({ answer: "Оно не удовлетворено рутинами, for example the manager hates reports" }),
        RU_SOURCE,
      ),
    ).toEqual({ ok: false, reason: "wrong_language" });
  });

  it("should reject an English item whose question is written in Cyrillic", () => {
    expect(
      validateSourceItem(
        item({
          kind: "why",
          statement: "Ribosomes synthesize proteins in the cell.",
          question: "Почему рибосомы синтезируют белки в клетке?",
          answer: "Because proteins are built there",
          quote: "Ribosomes synthesize proteins",
        }),
        EN_SOURCE,
      ),
    ).toEqual({ ok: false, reason: "wrong_language" });
  });

  it("should reject an English question that mentions the text", () => {
    expect(
      validateSourceItem(
        item({
          statement: "Ribosomes synthesize proteins in the cell",
          question: "What does the text say ribosomes do?",
          answer: "They synthesize proteins",
          quote: "Ribosomes synthesize proteins in the cell",
        }),
        EN_SOURCE,
      ),
    ).toEqual({ ok: false, reason: "source_meta_reference" });
  });

  it("should reject a Russian question that mentions the author or the text", () => {
    expect(
      validateSourceItem(item({ question: "Почему, по мнению автора, компания покупает софт?" }), RU_SOURCE),
    ).toEqual({ ok: false, reason: "source_meta_reference" });
    expect(
      validateSourceItem(item({ question: "Что сказано в тексте о покупке софта?" }), RU_SOURCE),
    ).toEqual({ ok: false, reason: "source_meta_reference" });
  });

  it("should reject a card whose question already contains the answer", () => {
    expect(
      validateSourceItem(
        item({
          kind: "basic",
          question: "Верно ли, что оно само не удовлетворено текущими административными рутинами?",
          answer: "оно само не удовлетворено текущими административными рутинами",
        }),
        RU_SOURCE,
      ),
    ).toEqual({ ok: false, reason: "bad_card" });
  });

  it("should accept a fill_blank item with exactly one blank on the key word", () => {
    expect(
      validateSourceItem(
        item({
          kind: "fill_blank",
          statement: "Метафора «клиентская боль» на самом деле не существует в мире корпораций.",
          question: "Метафора «клиентская боль» на самом деле не существует в мире ____.",
          answer: "корпораций",
          quote: "на самом деле не существует в мире корпораций",
        }),
        RU_SOURCE,
      ).ok,
    ).toBe(true);
  });

  const STATEMENT = "Метафора «клиентская боль» на самом деле не существует в мире корпораций.";
  const QUOTE = "на самом деле не существует в мире корпораций";

  it("should rebuild the question from the statement when the model wrote two blanks", () => {
    const result = validateSourceItem(
      item({
        kind: "fill_blank",
        statement: STATEMENT,
        question: "Метафора «клиентская ____» на самом деле не существует в мире ____.",
        answer: "корпораций",
        quote: QUOTE,
      }),
      RU_SOURCE,
    );

    expect(result.ok && result.item).toMatchObject({
      kind: "fill_blank",
      question: "Метафора «клиентская боль» на самом деле не существует в мире ____.",
    });
  });

  it("should rebuild the question from the statement when the model asked a yes/no question with a blank", () => {
    const result = validateSourceItem(
      item({
        kind: "fill_blank",
        statement: STATEMENT,
        question: "Существует ли метафора ____ в мире корпораций?",
        answer: "клиентская боль",
        quote: QUOTE,
      }),
      RU_SOURCE,
    );

    expect(result.ok && result.item.question).toBe(
      "Метафора «____» на самом деле не существует в мире корпораций.",
    );
  });

  it("should reject a fill_blank item whose answer is not part of its statement", () => {
    expect(
      validateSourceItem(
        item({
          kind: "fill_blank",
          statement: "Метафора «клиентская боль» на самом деле не существует в мире корпораций.",
          question: "Метафора «клиентская боль» на самом деле не существует в мире ____.",
          answer: "людей",
          quote: "на самом деле не существует в мире корпораций",
        }),
        RU_SOURCE,
      ),
    ).toEqual({ ok: false, reason: "answer_not_in_statement" });
  });

  it("should keep a malformed fill_blank whose answer is not a single piece of the statement as a basic item when its question is a good direct question", () => {
    const result = validateSourceItem(
      item({
        kind: "fill_blank",
        statement: STATEMENT,
        question: "Что на самом деле не существует в мире корпораций?",
        answer: "Клиентская боль как метафора",
        quote: QUOTE,
      }),
      RU_SOURCE,
    );

    expect(result.ok && result.item.kind).toBe("basic");
  });

  it("should drop a malformed fill_blank whose question keeps a stray blank and cannot be rebuilt", () => {
    expect(
      validateSourceItem(
        item({
          kind: "fill_blank",
          statement: STATEMENT,
          question: "Что не существует в ____ мире корпораций? Назовите.",
          answer: "Клиентская боль как метафора",
          quote: QUOTE,
        }),
        RU_SOURCE,
      ).ok,
    ).toBe(false);
  });

  it("should reject a basic item whose question can be answered by yes or no", () => {
    expect(
      validateSourceItem(
        item({
          question: "Существует ли метафора «клиентская боль» в мире корпораций?",
          answer: "Нет, не существует",
        }),
        RU_SOURCE,
      ),
    ).toEqual({ ok: false, reason: "bad_card" });
  });

  it("should reject an item with an empty field", () => {
    expect(validateSourceItem(item({ answer: "  " }), RU_SOURCE)).toEqual({ ok: false, reason: "empty" });
  });
});

function lesson(statement: string): LessonDraft {
  return { statement, quote: item({}).quote, example: null, cards: [item({})] };
}

describe("selectNewItems", () => {
  const first = lesson("Claim one");
  const second = lesson("Claim two");

  it("should skip lessons already seen, ignoring case and spacing, and remember the new ones", () => {
    const seen = new Set(["claim one"]);

    expect(selectNewItems([lesson("CLAIM  one"), second], seen, 8)).toEqual([second]);
    expect(seen.has("claim two")).toBe(true);
  });

  it("should stop at the limit", () => {
    expect(selectNewItems([first, second], new Set(), 1)).toEqual([first]);
  });

  it("should drop a lesson repeated inside the same batch", () => {
    expect(selectNewItems([first, { ...first }], new Set(), 8)).toEqual([first]);
  });
});

describe("validateSourceItem for cloze notes", () => {
  const source = "A deal needs budget, authority and need before a buyer can sign the contract.";
  const cloze = (overrides: Partial<SourceItemDraft> = {}): SourceItemDraft => ({
    kind: "cloze",
    statement: "A deal needs budget, authority and need before a buyer can sign",
    question: "A deal needs {{c1::budget}}, {{c2::authority}} and {{c3::need}} before a buyer can sign",
    answer: "budget / authority / need",
    quote: "budget, authority and need before a buyer can sign",
    ...overrides,
  });

  it("should accept a note with several independent gaps taken from the source", () => {
    expect(validateSourceItem(cloze(), source).ok).toBe(true);
  });

  it("should refuse a note with a single gap number", () => {
    const single = cloze({ question: "A deal needs {{c1::budget}}, authority and need before a buyer can sign" });

    expect(validateSourceItem(single, source)).toEqual({ ok: false, reason: "bad_blank" });
  });

  it("should refuse a note with more than five gap numbers", () => {
    const many = cloze({
      statement: "a b c d e f",
      question: "{{c1::a}} {{c2::b}} {{c3::c}} {{c4::d}} {{c5::e}} {{c6::f}}",
    });

    expect(validateSourceItem(many, "a b c d e f and more text here").ok).toBe(false);
  });

  it("should refuse a note whose gap text is not in the source", () => {
    const invented = cloze({
      question: "A deal needs {{c1::budget}}, {{c2::timeline}} and need before a buyer can sign",
      statement: "A deal needs budget, timeline and need before a buyer can sign",
    });

    expect(validateSourceItem(invented, source)).toEqual({ ok: false, reason: "bad_blank" });
  });

  it("should refuse a note whose plain text differs from the stated lesson", () => {
    const drifted = cloze({ statement: "Something else entirely about contracts" });

    expect(validateSourceItem(drifted, source)).toEqual({ ok: false, reason: "bad_blank" });
  });
});

describe("validateSourceItem for ordered lists", () => {
  const source = "To close a sale, first qualify the buyer, then pitch the offer, then negotiate terms, and finally close.";
  const list = (overrides: Partial<SourceItemDraft> = {}): SourceItemDraft => ({
    kind: "ordered_list",
    statement: "Closing a sale: qualify the buyer; pitch the offer; negotiate terms",
    question: "Closing a sale\nqualify the buyer\npitch the offer\nnegotiate terms",
    answer: "1. qualify the buyer\n2. pitch the offer\n3. negotiate terms",
    quote: "first qualify the buyer, then pitch the offer, then negotiate terms",
    ...overrides,
  });

  it("should accept a list whose steps all appear in the source", () => {
    expect(validateSourceItem(list(), source).ok).toBe(true);
  });

  it("should drop a list that contains a step the source never mentions", () => {
    const invented = list({ question: "Closing a sale\nqualify the buyer\npitch the offer\nsend a gift basket" });

    expect(validateSourceItem(invented, source).ok).toBe(false);
  });

  it("should drop a list with fewer than three steps", () => {
    const short = list({ question: "Closing a sale\nqualify the buyer\npitch the offer" });

    expect(validateSourceItem(short, source).ok).toBe(false);
  });
});
