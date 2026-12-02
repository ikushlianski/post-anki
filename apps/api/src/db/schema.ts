import { relations, sql } from "drizzle-orm";
import type { ChatQueueProposal, ExtractionExample, ImportRunSite } from "@post-anki/shared";
import {
  pgTable,
  text,
  integer,
  bigint,
  smallint,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
  real,
  primaryKey,
  customType,
  numeric,
  vector,
  halfvec,
  pgView,
  date,
} from "drizzle-orm/pg-core";

export const EMBEDDING_DIMENSIONS = 1536;

// Postgres tsvector has no native drizzle column type; shared custom type
// for every tsvector/GIN search column below (topics, modules, knowledge_bits, notes).
const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

export const subjects = pgTable("subjects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  requireSources: boolean("require_sources").notNull().default(false),
  kind: text("kind").notNull().default("architecture-mentor"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  embeddingVec: vector("embedding_vec", { dimensions: EMBEDDING_DIMENSIONS }),
  embeddingHash: text("embedding_hash"),
  embeddedAt: timestamp("embedded_at", { withTimezone: true }),
  // cost-tier-model-selection — nullable, no default: unset means "inherit
  // the global admin-settings tier", a real state, never a sentinel string.
  // Same app-level-validated text-column convention as `curricula.concern`
  // (curated `modelTierSchema` enum from @post-anki/shared, not a pg enum).
  modelTier: text("model_tier"),
  // Sub-subjects: a self-reference, null = top-level. No FK, matching this schema's convention.
  parentId: text("parent_id"),
  // Reserved for drag-to-reorder: nullable, no default; lists order by this, then name.
  sortOrder: integer("sort_order"),
  learningIntent: text("learning_intent"),
  extractionInstructions: text("extraction_instructions"),
  extractionExamples: jsonb("extraction_examples").$type<ExtractionExample[]>(),
  chatInstructions: text("chat_instructions"),
  // Study options: null on each = inherit from the parent subject, then app_settings.
  newCardsPerDay: integer("new_cards_per_day"),
  maxReviewsPerDay: integer("max_reviews_per_day"),
  learningStepsMinutes: jsonb("learning_steps_minutes").$type<number[]>(),
  relearningStepsMinutes: jsonb("relearning_steps_minutes").$type<number[]>(),
  desiredRetention: real("desired_retention"),
  newCardOrder: text("new_card_order"),
  complexityLevel: text("complexity_level"),
  studyIntent: text("study_intent"),
  examDate: text("exam_date"),
  examPlannedAt: timestamp("exam_planned_at", { withTimezone: true }),
  detailLevel: text("detail_level"),
  hintingEnabled: boolean("hinting_enabled"),
},
(table) => [
  index("subjects_embedding_vec_hnsw_idx").using("hnsw", table.embeddingVec.op("vector_cosine_ops")),
],
);

export const subjectDaySkips = pgTable(
  "subject_day_skips",
  {
    subjectId: text("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    dayKey: date("day_key", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.subjectId, table.dayKey] })],
);

export const curricula = pgTable(
  "curricula",
  {
    id: text("id").primaryKey(),
    subjectId: text("subject_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    status: text("status").notNull().default("draft"),
    learningStatus: text("learning_status").notNull().default("not_started"),
    speed: text("speed").notNull().default("normal"),
    hinting: boolean("hinting").notNull().default(true),
    defaultDepth: text("default_depth").notNull().default("working"),
    strictOrder: boolean("strict_order").notNull().default(false),
    preAssessmentCompletedAt: timestamp("pre_assessment_completed_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // learning-list-intake — nullable, no default: a curriculum that is not
    // cross-cutting simply has no concern, exactly as gaps.concern already
    // models it. Same 6-value `concernSchema` from @post-anki/shared,
    // app-level validated — deliberately NOT a pg enum, matching every other
    // enum-ish text column in this file.
    concern: text("concern"),
    // cost-tier-model-selection — nullable, no default: unset means
    // "inherit the subject's tier, then the global default", the same
    // cascade-friendly real-null shape as `concern` above.
    modelTier: text("model_tier"),
    // learning-list-fold-in — nullable, additive: marks a curriculum as the
    // implicit, single, per-Area catch-all container that a folded-in single
    // (learning-list destination `fold_in`) lands in, since `topics.
    // curriculum_id` is NOT NULL but folding an article in must never spawn a
    // course the learner has to browse or finish. NULL for every ordinary
    // curriculum — this is the ONLY thing that marks a curriculum as a
    // container; nothing else does. Holds the `domain_nodes.id` of the Area
    // (`domain_nodes.kind = 'area'`) it backs, at most one container per
    // (subject, Area) — see curricula_container_area_node_id_unique below.
    // Written and read by findOrCreateAreaContainer (learning-list/
    // area-container.repo.ts); every curricula listing read path filters
    // this non-null so the container never shows up as a course to browse.
    containerAreaNodeId: text("container_area_node_id"),
    // course-priority-reordering (#69) — drag-and-drop learner-controlled
    // order within a subject. Scoped per subject (order 1..N per subject).
    // Containers (containerAreaNodeId IS NOT NULL) stay at 0 and are never
    // reordered. All other curricula assigned by nextOrder() per subject at
    // create time; reorder endpoint updates via assignOrders() inside
    // db.transaction(). Live-synced via Electric (no column allowlist).
    order: integer("order").notNull().default(0),
    // subject-category-nesting — nullable, no default: null means "directly
    // under the subject", the same real, permanent state every curriculum
    // has today. No .references() FK, matching subjectId's own convention;
    // cross-subject integrity is enforced app-side by
    // validateCategoryBelongsToSubject, not the database. See
    // subject_categories below.
    categoryId: text("category_id"),
    // durable-course-jobs — last touch by a durable research job; null whenever no
    // job owns the row. Read only by the timeout sweep, never by the product.
    researchTouchedAt: timestamp("research_touched_at", { withTimezone: true }),
    researchOwner: text("research_owner"),
  },
  (table) => [
    // The find-or-create DB-level race guard (mirrors milestones_entity_
    // criteria_unique's identical reasoning): two concurrent fold-in
    // approvals for the same Area can both observe "no container yet" before
    // either insert commits — this constraint, not the app-level read, is
    // what stops a second container from ever existing for the same
    // (subject, Area) pair. Postgres already treats NULL <> NULL, so every
    // ordinary curriculum (containerAreaNodeId NULL) is naturally exempt
    // without needing the explicit partial WHERE — kept anyway purely for
    // self-documentation.
    uniqueIndex("curricula_container_area_node_id_unique")
      .on(table.subjectId, table.containerAreaNodeId)
      .where(sql`${table.containerAreaNodeId} is not null`),
  ],
);

// subject-category-nesting — a second, independent self-referential tree
// from domainNodes below: purely organizational (which subject a category
// belongs to, which category if any is its parent, and a name), with none
// of domainNodes' AI-suggestion/review/target-depth machinery. Nesting is
// structurally unlimited (parentId can point at another category), but real
// usage today is one level deep — see architecture.md. No .references() FK,
// matching this schema's dominant convention; cross-subject integrity is
// enforced by validateCategoryBelongsToSubject, not the database.
export const subjectCategories = pgTable("subject_categories", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  parentId: text("parent_id"),
  name: text("name").notNull(),
  order: integer("order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Self-referential tree, one forest per subject — sits between a subject and
// its curricula, reflecting the real shape of a domain independent of what's
// actually been studied. No .references() FK, matching this schema's
// dominant convention (plain text columns + app-level validation).
export const domainNodes = pgTable("domain_nodes", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  parentId: text("parent_id"),
  name: text("name").notNull(),
  description: text("description"),
  order: integer("order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // domain-priority-review (issue #52) — nullable, no default: "unset" is a
  // real, representable state (spec.md's Decisions #2). depthLevelSchema
  // ("awareness" | "working" | "deep"), app-level validated.
  targetDepth: text("target_depth"),
  // doc-changelog-scan (issue #49) — nullable, no default: a flag, never an
  // automatic percentage drop (spec.md's Decisions #2). Written only by
  // resolveDomainSupersessionSuggestion() on { status: "accepted" };
  // domainNodeProgress()/percent are completely untouched by either column.
  supersededAt: timestamp("superseded_at", { withTimezone: true }),
  supersededReason: text("superseded_reason"),
  // decouple-curricula-from-domain-nodes (issue #84) — "static_taxonomy" for
  // a node seeded once via seed-domain-taxonomy.ts, independent of any
  // curriculum; "ai_generated" (the default, for backward compatibility) for
  // every node created dynamically by resolveDomainPlacement's
  // sibling-discovery path, exactly as every existing row already is. This
  // is the signal resolveDomainNodeSource() (packages/core/src/curriculum-
  // domain-mapping/) reads to decide which of the two placement paths a
  // subject uses.
  source: text("source").notNull().default("ai_generated"),
  // learning-list-intake — "sub_subject" | "area" | null. Nullable with no
  // default because "unset" is the correct, representable state for every
  // node that predates fixed Areas (the whole 208-node it-taxonomy.yaml
  // tree): it says "this node is ordinary taxonomy", not "this is a broken
  // Area". Only web-dev-areas.yaml seeds a non-null kind today. This is the
  // column that makes "AI may never create an Area" enforceable rather than
  // conventional — resolveAreaPlacement resolves against kind = 'area' rows
  // only, and falls back to that sub-subject's "Other".
  kind: text("kind"),
});

// decouple-curricula-from-domain-nodes (issue #84) — the many-to-many
// replacement for curricula.domain_node_id (dropped in the same migration
// that backfills this table — see apps/api/src/db/migrations/). One row per
// (curriculum, domain node) placement, `status` tracking its own lifecycle:
// "suggested" (the AI mapping agent proposed it, unconfirmed — never counts
// toward a node's rollup or appears on the map), "confirmed" (the user
// approved it, or it was written directly by an explicit placement/the
// non-taxonomy auto path), "rejected" (the user declined it — kept, never
// deleted, same audit-trail convention as domain_priority_suggestions/
// domain_topic_suggestions/domain_supersession_suggestions). `source`
// records how a CONFIRMED row came to be: "ai_suggested" (accepted from a
// suggestion), "manual" (an explicit domainNodeId at create/update time),
// "auto" (the non-taxonomy-subject resolveDomainPlacement path, including
// pre-existing rows migrated from the old column — SCENARIO 10). Deleted
// only when its owning curriculum is deleted (SCENARIO 13).
export const curriculumDomainNodeMappings = pgTable(
  "curriculum_domain_node_mappings",
  {
    id: text("id").primaryKey(),
    curriculumId: text("curriculum_id").notNull(),
    domainNodeId: text("domain_node_id").notNull(),
    // DepthLevel ("awareness" | "working" | "deep"), app-level validated —
    // nullable until confirmed (a still-"suggested" row always carries the
    // agent's proposed depth too, but the column stays nullable to mirror
    // domain_nodes.target_depth's own "unset is representable" precedent).
    depth: text("depth"),
    status: text("status").notNull().default("suggested"),
    source: text("source").notNull().default("ai_suggested"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    // getDomainMapForSubject() reads WHERE status = 'confirmed' on every
    // domain-map page load; listMappingsForCurriculum() reads WHERE
    // curriculum_id = ? on every curriculum detail page load — both hot,
    // frequent reads.
    index("curriculum_domain_node_mappings_domain_node_id_status_idx").on(
      table.domainNodeId,
      table.status,
    ),
    index("curriculum_domain_node_mappings_curriculum_id_idx").on(table.curriculumId),
    // learning-list fold-in creates a container's Area mapping on approval,
    // and two captures folding into the same Area can run concurrently. A
    // check-then-insert alone raced and produced duplicate live mappings, so
    // uniqueness is enforced here and the writer retries on 23505. Rejected
    // rows are excluded: re-suggesting a node whose mapping was rejected is
    // legitimate, and must not be blocked by an old tombstone.
    uniqueIndex("curriculum_domain_node_mappings_live_pair_unique")
      .on(table.curriculumId, table.domainNodeId)
      .where(sql`${table.status} <> 'rejected'`),
  ],
);

// One row per suggestion a domain-priority review run produces. No
// .references() FK, matching domain_nodes' own convention (plain text
// columns + app-level validation). `source` is the discriminator seam #49
// (doc-scan) and #53 (job-market-scan) plug their own producers into later.
export const domainPrioritySuggestions = pgTable(
  "domain_priority_suggestions",
  {
    id: text("id").primaryKey(),
    domainNodeId: text("domain_node_id").notNull(),
    subjectId: text("subject_id").notNull(),
    currentTargetDepth: text("current_target_depth"),
    suggestedTargetDepth: text("suggested_target_depth").notNull(),
    reason: text("reason").notNull(),
    source: text("source").notNull().default("general-knowledge"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  // getLastReviewedAt() runs WHERE subject_id = ? ORDER BY created_at DESC
  // LIMIT 1 on every review-status page load; rows are never deleted, so
  // without this it degrades into a growing per-subject scan-and-sort.
  (table) => [
    index("domain_priority_suggestions_subject_created_at_idx").on(
      table.subjectId,
      table.createdAt.desc(),
    ),
  ],
);

// doc-changelog-scan (issue #49) — one row per (subject, tracked tool)
// (apps/api/src/domain-map/tracked-tools.ts's TRACKED_TOOLS constant), the
// "never a firehose" watermark. last_content_hash null = never successfully
// scanned. Only advanced by the orchestrator for a tool INCLUDED in a
// successful agent call (spec.md's Decisions #9) — a changed tool whose
// agent call then fails keeps its OLD hash so it's retried next run.
//
// The subject dimension is load-bearing, not a convenience: keyed by
// tool_key alone, the first gated subject a scheduled run processed
// advanced every tool's hash, and every later subject in the same run read
// "nothing changed" and got no suggestions at all, indefinitely.
export const trackedToolScanState = pgTable(
  "tracked_tool_scan_state",
  {
    subjectId: text("subject_id").notNull(),
    toolKey: text("tool_key").notNull(),
    lastContentHash: text("last_content_hash"),
    lastScannedAt: timestamp("last_scanned_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.subjectId, table.toolKey] })],
);

// doc-changelog-scan (issue #49) — "propose a brand-new node" (the scan's
// (a) output). Neither this nor domain_supersession_suggestions below reuses
// domain_priority_suggestions (spec.md's Decisions #1: that row's
// domain_node_id is NOT NULL and its payload is suggested_target_depth,
// neither of which fits "no node id exists yet" or "flag, not a depth
// change"). Mirrors that table's pending|accepted|rejected + resolved_at +
// source shape as a pattern, not a literal shared row.
export const domainTopicSuggestions = pgTable("domain_topic_suggestions", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  // Nullable = attach at the subject root. Resolved to a real existing node
  // id AT SUGGESTION-CREATE TIME via domain-node-name-resolver.ts, never a
  // name re-resolved later (spec.md's Decisions #11).
  proposedParentNodeId: text("proposed_parent_node_id"),
  proposedNodeName: text("proposed_node_name").notNull(),
  reason: text("reason").notNull(),
  source: text("source").notNull().default("doc-scan"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  // Set to the newly inserted domain_nodes row's id on accept; null while
  // pending/rejected.
  createdDomainNodeId: text("created_domain_node_id"),
});

// doc-changelog-scan (issue #49) — "flag an existing node as possibly
// superseded" (the scan's (b) output). See domainTopicSuggestions' own
// comment above for why this is a sibling table, not a reuse.
export const domainSupersessionSuggestions = pgTable("domain_supersession_suggestions", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  domainNodeId: text("domain_node_id").notNull(),
  reason: text("reason").notNull(),
  source: text("source").notNull().default("doc-scan"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

// deepen-widen-recommendations (issue #90) — one row per structural
// deepen/widen suggestion (computeDeepenCandidates/computeWidenCandidates,
// @post-anki/core). Sibling in shape to domain_priority_suggestions
// (pending|accepted|rejected vocabulary, source discriminator seam,
// resolved_at), but with a DELIBERATELY STRONGER suppression guarantee — see
// the unique index below. `source_node_id` is the node the recommendation
// was derived from (the mastered node for deepen; the actively-studied
// sibling for widen), stored rather than re-derived at read time so a
// suggestion stays explicable even if the tree changes state before it's
// reviewed. `created_curriculum_id` is set on accept only, mirroring
// domain_topic_suggestions.created_domain_node_id's own "set on accept"
// pattern above.
export const domainRecommendations = pgTable(
  "domain_recommendations",
  {
    id: text("id").primaryKey(),
    subjectId: text("subject_id").notNull(),
    domainNodeId: text("domain_node_id").notNull(),
    sourceNodeId: text("source_node_id").notNull(),
    // "deepen" | "widen", app-level validated — matches this schema's
    // dominant convention of plain text + zod validation, not a pg enum.
    axis: text("axis").notNull(),
    reason: text("reason").notNull(),
    source: text("source").notNull().default("structural"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdCurriculumId: text("created_curriculum_id"),
  },
  (table) => [
    // The mechanism behind "reject never resurfaces the same node" (issue
    // #90's own Done-when clause) — a TRUE unique index, no partial WHERE,
    // deliberately diverging from curriculum_domain_node_mappings' own
    // partial-unique-excluding-rejected pattern above: once ANY row exists
    // for (subject_id, domain_node_id), in any status, no second row can
    // ever be inserted for it, on either axis. That table's suppression
    // requirement is the opposite of this one's (re-suggestable after
    // rejection there; permanently suppressed here), so the divergence is
    // required, not an oversight.
    uniqueIndex("domain_recommendations_subject_node_unique").on(
      table.subjectId,
      table.domainNodeId,
    ),
    // The review page's list query — same shape as
    // domain_priority_suggestions_subject_created_at_idx above.
    index("domain_recommendations_subject_status_created_idx").on(
      table.subjectId,
      table.status,
      table.createdAt.desc(),
    ),
  ],
);

export const sources = pgTable("sources", {
  id: text("id").primaryKey(),
  curriculumId: text("curriculum_id").notNull(),
  kind: text("kind").notNull(),
  value: text("value").notNull(),
  title: text("title"),
  fetchedText: text("fetched_text"),
  // source-discovery-tier — which discovery path surfaced this candidate
  // ("llms_txt" | "docs_crawl" | "trusted_search", SourceDiscoveryTier from
  // @post-anki/shared). Nullable, no default: a pre-migration source simply
  // has no tier. Plain text, not a pg enum, matching this file's convention.
  discoveryTier: text("discovery_tier"),
  approvalStatus: text("approval_status").notNull().default("approved"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // content-library (module 5) — nullable, additive: a source that predates
  // this column, or one never re-fetched, simply has no recorded attempt.
  // This is what makes fetch state a real readable field instead of an
  // inference from `fetchedText IS NULL` — that null was already ambiguous
  // between "never attempted" and "attempted and failed" (see
  // resolveFetchState in packages/core/src/content-library/). Written on
  // EVERY re-fetch attempt regardless of outcome; `fetchedText` itself is
  // only overwritten when `lastFetchOutcome` is `"ok"` — a failed re-fetch
  // must never clobber a previously-good body.
  lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true }),
  // App-level validated: "ok" | "blocked" | "http_error" | "network_error"
  // (guardedFetchText's own outcome vocabulary) — deliberately not a pg enum,
  // matching every other enum-ish text column in this file.
  lastFetchOutcome: text("last_fetch_outcome"),
  embeddingVec: vector("embedding_vec", { dimensions: EMBEDDING_DIMENSIONS }),
  embeddingHash: text("embedding_hash"),
  embeddedAt: timestamp("embedded_at", { withTimezone: true }),
  // Same provenance marker as `modules.mergedFromCurriculumId`/
  // `topics.mergedFromCurriculumId` below — see that comment. Guards
  // `deleteAllCurriculumSources` (the "Retry research" recovery path) the
  // same way `clearCurriculumStructure` is already guarded for modules/
  // topics: a source row merged in from an absorbed curriculum survives.
  mergedFromCurriculumId: text("merged_from_curriculum_id"),
},
(table) => [
  index("sources_embedding_vec_hnsw_idx").using("hnsw", table.embeddingVec.op("vector_cosine_ops")),
],
);

// `mergedFromCurriculumId` (on modules, topics, AND sources) is the
// provenance marker docs/architecture/curriculum-merge/review.md's
// "Proposed alternative" #1 asks for: NULL means "this row traces back to
// its curriculum's own research/parse history", non-NULL names the
// curriculum a `mergeCurricula` reassignment moved it in from.
// `clearCurriculumStructure` — the recovery clear behind "Retry
// research"/"Reparse" — deletes only NULL-marked rows, so a curriculum
// that failed after absorbing another one's content no longer destroys
// that content on recovery. Deliberately NOT the `ontology_merges` audit
// log: that stores per-merge counts, not row identity, so it cannot answer
// "was THIS row merged in".
//
// It lives on modules and topics separately (rather than modules alone)
// because `updateTopic` reparents a topic across modules
// (`updateTopicInput.moduleId`), so a merged-in topic can end up under an
// original module and vice versa — module-derived provenance alone would
// lose it.
export const modules = pgTable(
  "modules",
  {
    id: text("id").primaryKey(),
    curriculumId: text("curriculum_id").notNull(),
    title: text("title").notNull(),
    order: integer("order").notNull(),
    priority: integer("priority").notNull().default(0),
    learningStatus: text("learning_status").notNull().default("not_started"),
    level: text("level"),
    mergedFromCurriculumId: text("merged_from_curriculum_id"),
    // DB-generated tsvector/GIN search column (notes.searchVector's pattern,
    // generated instead of app-maintained — too many write paths to keep in sync).
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`to_tsvector('english', "title")`,
    ),
  },
  (table) => [index("modules_search_vector_idx").using("gin", table.searchVector)],
);

export const topics = pgTable("topics", {
  id: text("id").primaryKey(),
  moduleId: text("module_id").notNull(),
  curriculumId: text("curriculum_id").notNull(),
  mergedFromCurriculumId: text("merged_from_curriculum_id"),
  title: text("title").notNull(),
  summary: text("summary"),
  order: integer("order").notNull(),
  priority: integer("priority").notNull().default(0),
  included: boolean("included").notNull().default(true),
  selfGrade: integer("self_grade"),
  depth: text("depth").notNull().default("working"),
  learningStatus: text("learning_status").notNull().default("not_started"),
  progressStatus: text("progress_status").notNull().default("not_started"),
  progressMaturity: integer("progress_maturity").notNull().default(0),
  progressAttempts: integer("progress_attempts").notNull().default(0),
  progressLastInteractedAt: timestamp("progress_last_interacted_at", {
    withTimezone: true,
  }),
  // Generalized recall-gap mastery tracking (issue #57) — the monotonic
  // per-topic counter mastery scheduling needs for probe-session quiz
  // answers, analogous to phrases.sequenceNumber's role for phrase-bank but
  // scoped to answered-question events per topic instead of
  // phrase-generation events per subject/level/pack. Incremented once per
  // answered probe-session question that touches a mastery-tracked gap on
  // this topic (see gap-mastery.repo.ts).
  gapMasterySequenceNumber: integer("gap_mastery_sequence_number").notNull().default(0),
  // learning-list-intake — same nullable `concernSchema` text column as
  // curricula.concern/gaps.concern, app-level validated, no pg enum.
  concern: text("concern"),
  // Provenance back to the `sources` row that produced this topic. Without
  // it a topic folded into a shared Area is unattributable, and a declined
  // nudge cannot know which content to make dormant (architecture.md's
  // "Provenance loss" failure mode). Nullable: every topic that predates
  // learning-list intake has no single originating source, and topics
  // authored directly still won't.
  sourceId: text("source_id"),
  // Depth is elected when a topic FIRST comes up for study, not for every
  // topic at capture time. A null here means "never asked" — distinct from
  // `depth`, which always carries a value because of its own default. Once
  // set, gap generation is capped at the elected depth.
  depthElectedAt: timestamp("depth_elected_at", { withTimezone: true }),
  // The highest depth the underlying material could support, which is what
  // makes headroom ("you know the basics — want the advanced pass?")
  // computable against the elected depth. depthLevelSchema
  // ("awareness" | "working" | "deep"), app-level validated; null means no
  // headroom is known, never "no headroom exists".
  availableDepth: text("available_depth"),
  // lms-buildout 0.2 — separates "not yet released" from "learner excluded
  // it" for lazy slice release (see learning-list/slice-release.ts). Today
  // slice release picks its next batch from `included = false` alone, which
  // cannot tell a topic still queued for its first release apart from one a
  // learner deliberately dropped via `updateTopic({ included: false })` —
  // the latter must never be resurrected by a later release.
  //
  // NULL is NOT "unknown, skip" — it means "not declined", i.e. still
  // releasable. Every topic that predates this column, and every topic
  // `confirmStructure` creates with `defaultIncluded: false`
  // (curriculum-structure.ts) for the ordinary (non-learning-list) queued-
  // structure flow, carries NULL and must keep being treated as eligible for
  // release. Only an explicit "declined" here means "do not release this,
  // ever, until the learner re-includes it" — the app-level values are
  // "declined" (learner excluded) and "queued" (informational: known to be
  // awaiting first release). This column is intentionally NOT wired into
  // `updateTopic`/`slice-release.ts` yet — see topic-progress.repo.ts's
  // rowReleaseState/setTopicReleaseState for the accessor that a later
  // change wires the real predicate through.
  releaseState: text("release_state"),
  // lms-buildout 0.5 — persists shouldOfferHeadroom's `lastOfferAt` input
  // (packages/core/src/learning-list/headroom-offer.ts), which today only
  // lives in the web app's React state (apps/web/src/learning-list/
  // topic-depth-gate.tsx) and resets on reload, defeating the cooling-off
  // period. Set when the headroom offer is shown/declined; null means never
  // offered. Storage only — nothing writes it yet (see topic-progress.repo.ts's
  // rowHeadroomOfferedAt/setTopicHeadroomOfferedAt accessor).
  headroomOfferedAt: timestamp("headroom_offered_at", { withTimezone: true }),
  // Same DB-generated tsvector/GIN column as modules.searchVector above (title + summary).
  searchVector: tsvector("search_vector").generatedAlwaysAs(
    sql`to_tsvector('english', "title" || ' ' || coalesce("summary", ''))`,
  ),
},
  (table) => [
    index("topics_curriculum_id_progress_last_interacted_at_idx").on(
      table.curriculumId,
      table.progressLastInteractedAt.desc(),
    ),
    index("topics_search_vector_idx").using("gin", table.searchVector),
  ],
);

export const appSettings = pgTable("app_settings", {
  id: text("id").primaryKey(),
  testToggle: boolean("test_toggle").notNull().default(false),
  // cost-tier-model-selection — global default, always set (no null state
  // at this level, unlike subjects.modelTier/curricula.modelTier which
  // inherit). Curated `modelTierSchema` enum from @post-anki/shared.
  modelTier: text("model_tier").notNull().default("cheap"),
  // Model for the knowledge-item detector and the question, fill-blank and
  // basic card writers. Allowlist lives in @post-anki/shared.
  knowledgeItemModelId: text("knowledge_item_model_id")
    .notNull()
    .default("openrouter/deepseek/deepseek-v4-flash"),
  newCardsPerDay: integer("new_cards_per_day").notNull().default(20),
  maxReviewsPerDay: integer("max_reviews_per_day").notNull().default(200),
  mixNewWithDue: boolean("mix_new_with_due").notNull().default(true),
  triageEnabled: boolean("triage_enabled").notNull().default(false),
  learningStepsMinutes: jsonb("learning_steps_minutes")
    .$type<number[]>()
    .notNull()
    .default(sql`'[1,10]'::jsonb`),
  relearningStepsMinutes: jsonb("relearning_steps_minutes")
    .$type<number[]>()
    .notNull()
    .default(sql`'[10]'::jsonb`),
  desiredRetention: real("desired_retention").notNull().default(0.9),
  fusionEnabled: boolean("fusion_enabled").notNull().default(false),
  fusionModelIds: jsonb("fusion_model_ids")
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const courseRefocusDismissals = pgTable(
  "course_refocus_dismissals",
  {
    id: text("id").primaryKey(),
    curriculumId: text("curriculum_id").notNull(),
    reason: text("reason").notNull(),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("course_refocus_dismissals_curriculum_reason_unique").on(
      table.curriculumId,
      table.reason,
    ),
  ],
);

export const gaps = pgTable("gaps", {
  id: text("id").primaryKey(),
  topicId: text("topic_id").notNull(),
  label: text("label").notNull(),
  depth: text("depth").notNull().default("working"),
  origin: text("origin").notNull().default("ai"),
  state: text("state").notNull().default("open"),
  wanted: boolean("wanted").notNull().default(false),
  concern: text("concern"),
  lastEvaluatedAt: timestamp("last_evaluated_at", { withTimezone: true }),
  // Gap triage (issue #29) — a permanent 1:1 attribute of a gap, same shape
  // as `wanted`/`concern` above, not a `gap_mastery`-style sidecar (triage
  // is never a cycling/resettable counter). `triageState`'s literal enum
  // value is `user_deferred`, not `deferred` — reserves `auto_deferred` as a
  // future sibling (issue #33) without another migration touching this
  // column. `state` (open|covered|skipped) is completely untouched by any
  // of this — triage is an orthogonal concept layered on top.
  triageState: text("triage_state").notNull().default("untriaged"),
  triagedAt: timestamp("triaged_at", { withTimezone: true }),
  deferredUntil: timestamp("deferred_until", { withTimezone: true }),
  deferralCount: integer("deferral_count").notNull().default(0),
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  dismissedCheckinSentAt: timestamp("dismissed_checkin_sent_at", { withTimezone: true }),
  // Auto-defer timer (issue #33). "The moment this gap most recently entered
  // the untriaged state" — one column covering BOTH of the issue's timer
  // rules (starts at creation; full reset on every return to untriaged).
  // notNull + defaultNow deliberately backfills existing rows with the
  // migration timestamp, so no historical gap mass-auto-defers on deploy day.
  untriagedSince: timestamp("untriaged_since", { withTimezone: true }).notNull().defaultNow(),
  // Stamped by the sweep only. `triagedAt` is deliberately NOT written on an
  // auto-defer — that column means "the user decided something," and this is
  // explicitly system housekeeping, not a user choice.
  autoDeferredAt: timestamp("auto_deferred_at", { withTimezone: true }),
});

// Generalized recall-gap mastery tracking (issue #57) — a SIDECAR to `gaps`,
// 1:1 via `gapId` (real unique index below), not new columns on `gaps`
// itself. This keeps `gaps.state`'s existing 3-value enum and its three
// pre-existing single-verdict writers (probe.service.ts, socratic.service.ts
// — including the give-up path — and probe-session.service.ts's own
// pre-existing single-verdict cover) completely untouched: none of them
// read or are gated by this table. Only probe-session.service.ts's
// answerProbeSession is rewritten to consult/write this table for gaps it
// touches, and becomes the sole writer allowed to flip `gaps.state` to
// "covered" for a mastery-tracked gap — and only once masteryStage reaches
// the mastery threshold. See docs/architecture/generalize-gap-tracking.md.
export const gapMastery = pgTable(
  "gap_mastery",
  {
    id: text("id").primaryKey(),
    gapId: text("gap_id").notNull(),
    status: text("status").notNull().default("new"),
    masteryStage: integer("mastery_stage").notNull().default(0),
    correctCountInCycle: integer("correct_count_in_cycle").notNull().default(0),
    incorrectCountInCycle: integer("incorrect_count_in_cycle").notNull().default(0),
    lastCorrectAtSequence: integer("last_correct_at_sequence"),
    scheduledForSequence: integer("scheduled_for_sequence"),
    // Plain text, references probe_sessions.id BY VALUE — no .references() FK,
    // matching this schema's dominant convention for cross-table ids (see
    // e.g. gaps.topicId, decideBlindSpots.decideSessionId above). This is
    // what proves "resurfaces in a later SESSION" (spec.md Decision 4) — a
    // correct answer only advances masteryStage when the CURRENT
    // probe_sessions.id differs from this stored value; a same-session
    // replenish repeat does not.
    lastCorrectSessionId: text("last_correct_session_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    masteredAt: timestamp("mastered_at", { withTimezone: true }),
  },
  (table) => [
    // Genuine DB-level 1:1 backstop, not just an app-level convention —
    // matches phrase_bank_entries' own unique-index precedent for its
    // concurrency guarantee (architecture.md's Concurrency design).
    uniqueIndex("gap_mastery_gap_id_unique").on(table.gapId),
  ],
);

// LRU archetype rotation (issue #36) — a SIDECAR to `gaps`, 1:1 via `gapId`
// (real unique index below), mirroring `gap_mastery`'s own documented
// reasoning above for the identical choice: keeps `gaps`' existing writers
// untouched, this state is cross-cutting/orthogonal to gap state exactly
// like mastery is.
export const gapArchetypeState = pgTable(
  "gap_archetype_state",
  {
    id: text("id").primaryKey(),
    gapId: text("gap_id").notNull(),
    // Nullable at the column level defensively (matches gap_mastery's own
    // style of tolerating a not-yet-fully-populated row), but in practice
    // NEVER actually null once a row exists: the only insert path
    // (recordArchetypeClassification) always supplies a normalized
    // non-empty array in the same write that creates the row. Frozen once
    // written — never re-derived, so the rotation's candidate pool never
    // silently drifts session to session.
    applicableArchetypes: jsonb("applicable_archetypes").$type<string[]>(),
    // All 5 archetype keys always present, ISO timestamp or null.
    // Per-archetype (not just "last archetype used overall") because LRU
    // selection needs the full recency ordering across the candidate set,
    // not just the single most recent value.
    archetypeLastUsedAt: jsonb("archetype_last_used_at")
      .$type<Record<string, string | null>>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("gap_archetype_state_gap_id_unique").on(table.gapId)],
);

export const apiTokens = pgTable("api_tokens", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
});

export const probeSessions = pgTable("probe_sessions", {
  id: text("id").primaryKey(),
  scope: text("scope").notNull(),
  scopeId: text("scope_id").notNull(),
  curriculumId: text("curriculum_id"),
  // "practice" (default) is the pre-existing open-ended/replenishing/
  // gap-mastery-feeding session every row before this column existed was —
  // "exam" is a one-shot, fixed-count mock exam (exam-prep-mock-exam-session).
  mode: text("mode").notNull().default("practice"),
  status: text("status").notNull().default("active"),
  total: integer("total").notNull().default(0),
  correct: integer("correct").notNull().default(0),
  answered: integer("answered").notNull().default(0),
  replenishing: boolean("replenishing").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const probeSessionQuestions = pgTable("probe_session_questions", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  order: integer("order").notNull(),
  topicId: text("topic_id"),
  gapId: text("gap_id"),
  prompt: text("prompt").notNull(),
  options: jsonb("options").$type<string[]>().notNull(),
  correctAnswerIndex: integer("correct_answer_index").notNull(),
  difficulty: text("difficulty").notNull().default("medium"),
  kind: text("kind").notNull().default("mcq"),
  type: text("type").notNull().default("single"),
  correctAnswerIndexes: jsonb("correct_answer_indexes").$type<number[]>(),
  answeredIndex: integer("answered_index"),
  answeredIndexes: jsonb("answered_indexes").$type<number[]>(),
  outcome: text("outcome"),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  optionExplanations: jsonb("option_explanations").$type<
    { text: string; citationUrl: string | null }[]
  >(),
  // Generalized recall-gap mastery tracking (issue #57) — persists the
  // AI-generated concept label even when it doesn't match an existing gap at
  // generation time (gapId stays null), so a miss on a never-before-seen
  // concept can still spawn a new gap at answer time (SCENARIO 2).
  gapLabel: text("gap_label"),
});

export const socraticSessions = pgTable("socratic_sessions", {
  id: text("id").primaryKey(),
  topicId: text("topic_id").notNull(),
  curriculumId: text("curriculum_id").notNull(),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  // Soft checkpoint at 5+ exchanges (issue #27) — stamped once so the
  // checkpoint never re-fires later in the same session's lifetime. Null
  // until the checkpoint has been shown.
  checkpointShownAt: timestamp("checkpoint_shown_at", { withTimezone: true }),
  reviewFiledCount: integer("review_filed_count"),
  endReason: text("end_reason"),
});

export const socraticTurns = pgTable("socratic_turns", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  gapId: text("gap_id"),
  conceptLabel: text("concept_label").notNull(),
  order: integer("order").notNull(),
  prompt: text("prompt").notNull(),
  answer: text("answer"),
  degree: text("degree"),
  action: text("action"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  // LRU archetype rotation (issue #36) — which archetype framed THIS turn's
  // question, for same-session continuation (a retry on the same gap within
  // the same still-active session reuses this instead of re-rolling) and
  // the last-3-sessions context block. Null for a turn asked before this
  // column existed.
  archetype: text("archetype"),
  referenceAnswer: text("reference_answer"),
  rung: text("rung"),
});

export const nodeFeedback = pgTable("node_feedback", {
  id: text("id").primaryKey(),
  nodeType: text("node_type").notNull(),
  nodeId: text("node_id").notNull(),
  comment: text("comment").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const studyItemFeedback = pgTable(
  "study_item_feedback",
  {
    id: text("id").primaryKey(),
    itemType: text("item_type").notNull(),
    itemId: text("item_id").notNull(),
    topicId: text("topic_id"),
    itemText: text("item_text").notNull(),
    rating: text("rating").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("study_item_feedback_item_unique").on(table.itemType, table.itemId)],
);

export const openQuestions = pgTable(
  "open_questions",
  {
    id: text("id").primaryKey(),
    sourceType: text("source_type").notNull(),
    sourceItemId: text("source_item_id").notNull(),
    topicId: text("topic_id"),
    topicTitle: text("topic_title"),
    questionText: text("question_text").notNull(),
    status: text("status").notNull().default("open"),
    answerText: text("answer_text"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [index("open_questions_status_created_at").on(table.status, table.createdAt)],
);

export const topicRecommendations = pgTable("topic_recommendations", {
  id: text("id").primaryKey(),
  topicId: text("topic_id").notNull(),
  text: text("text").notNull(),
  citations: jsonb("citations").$type<string[]>().notNull().default([]),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull(),
});

export const tags = pgTable(
  "tags",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("tags_normalized_name_unique").on(table.normalizedName)],
);

export const tagAssignments = pgTable(
  "tag_assignments",
  {
    id: text("id").primaryKey(),
    tagId: text("tag_id").notNull(),
    nodeType: text("node_type").notNull(),
    nodeId: text("node_id").notNull(),
    source: text("source").notNull().default("manual").$type<"auto" | "manual">(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("tag_assignments_tag_node_unique").on(
      table.tagId,
      table.nodeType,
      table.nodeId,
    ),
  ],
);

// Mirrors `@post-anki/shared`'s `structureSnapshotSchema` shape (Phase 5
// draft-structure shaping). Kept as a locally-declared type here — not
// imported from the shared package — matching this file's existing
// convention of inline `$type<...>()` annotations for every other jsonb
// column (see `optionExplanations`/`citations` above); this is purely a
// TypeScript annotation for Drizzle, not a runtime validator.
interface StructureSnapshotJson {
  modules: {
    title: string;
    level: string;
    topics: {
      title: string;
      summary: string | null;
      suggestedDepth: string;
      sourceUrl: string | null;
    }[];
    tags: string[] | null;
  }[];
  strictOrder: boolean | null;
}

// A proposal recorded by the tool-calling structure editor's
// `suggestSplitIntoCourses` tool — proposal-only, mirrors
// `@post-anki/shared`'s `splitSuggestionSchema` shape (see that file's
// comment; kept as a local type here for the same reason as
// `StructureSnapshotJson` above).
interface SplitSuggestionJson {
  reason: string;
  groups: { courseName: string; moduleTitles: string[] }[];
}

export const curriculumStructureTurns = pgTable(
  "curriculum_structure_turns",
  {
    id: text("id").primaryKey(),
    curriculumId: text("curriculum_id").notNull(),
    role: text("role").notNull(),
    message: text("message").notNull(),
    structureSnapshot: jsonb("structure_snapshot").$type<StructureSnapshotJson>(),
    splitSuggestion: jsonb("split_suggestion").$type<SplitSuggestionJson>(),
    toolActions: jsonb("tool_actions").$type<string[]>(),
    // "pending" | "complete" | "failed" (see `@post-anki/shared`'s
    // `structureTurnStatusSchema`) — existing rows default to "complete" via
    // the migration's column default, since every turn written before this
    // column existed always represented a fully-resolved turn.
    status: text("status").notNull().default("complete"),
    order: integer("order").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // At most one pending assistant turn per curriculum at a time — the
    // real DB-level guarantee behind `submitStructureTurn`'s concurrency
    // guard. A check-then-act read in application code can't close this
    // race (two concurrent requests can both observe "no pending turn"),
    // so the constraint itself is what makes a second concurrent turn for
    // the same curriculum fail atomically on insert.
    uniqueIndex("curriculum_structure_turns_pending_assistant_unique")
      .on(table.curriculumId)
      .where(sql`${table.role} = 'assistant' AND ${table.status} = 'pending'`),
  ],
);

// One candidate row per URL surfaced by the SUPPLEMENTAL (research-gap-
// triggered) trusted-source search in a structure-shaping chat turn
// (Phase 5) — held here for explicit learner approval before ever reaching
// the structure-editor agent's prompt (see `curriculum-structure.ts`'s
// `submitStructureTurn`/`resolveSupplementalResearch`), the same
// approve/reject gate Phase 1's `sources` table applies to a course's
// original sources, just at a later stage and via its own table since this
// one triggers a mid-conversation edit rather than full curriculum
// generation. `structureTurnId` is nullable text, not a real FK, matching
// this schema's existing convention for cross-table text ids (e.g.
// `curriculum_structure_turns`'s own `curriculum_id` column) — it identifies
// which assistant turn surfaced the batch, but a row is never deleted
// alongside its turn.
export const structureResearchCandidates = pgTable("structure_research_candidates", {
  id: text("id").primaryKey(),
  curriculumId: text("curriculum_id").notNull(),
  structureTurnId: text("structure_turn_id"),
  label: text("label").notNull(),
  title: text("title").notNull(),
  value: text("value").notNull(),
  // "pending" | "approved" | "rejected" (see `@post-anki/shared`'s
  // `researchCandidateApprovalStatusSchema`) — mirrors `sources.approval_
  // status`'s shape, with `rejected` added since a removed candidate here is
  // recorded rather than deleted, unlike Phase 1's `deleteSource`.
  approvalStatus: text("approval_status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// One row per finished `generateWithRetry()` call in
// `curriculum-structure.ts` — written AFTER the whole retry sequence
// resolves or throws, never per-attempt (per-attempt detail already exists
// via `onFailedAttempt`'s pino log). `curriculumId` is nullable since not
// every future LLM call this table might record is curriculum-scoped, even
// though today's three call sites always pass one. The three token columns
// are nullable because a failed call (no model response) has no usage data
// to report.
export const llmCallEvents = pgTable("llm_call_events", {
  id: text("id").primaryKey(),
  curriculumId: text("curriculum_id"),
  op: text("op").notNull(),
  agentKey: text("agent_key").notNull(),
  durationMs: integer("duration_ms").notNull(),
  success: boolean("success").notNull(),
  errorMessage: text("error_message"),
  promptTokens: integer("prompt_tokens"),
  completionTokens: integer("completion_tokens"),
  totalTokens: integer("total_tokens"),
  // Null for calls that do not pin a model (every agent except the
  // knowledge-item writers).
  modelId: text("model_id"),
  purpose: text("purpose"),
  knowledgeBitId: text("knowledge_bit_id"),
  knowledgeSourceId: text("knowledge_source_id"),
  costUsd: numeric("cost_usd", { precision: 12, scale: 6 }),
  outcome: text("outcome"),
  runId: text("run_id"),
  clusterId: text("cluster_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("llm_call_events_created_at_idx").on(t.createdAt),
  index("llm_call_events_op_created_at_idx").on(t.op, t.createdAt),
]);

export const llmDailySpend = pgTable("llm_daily_spend", {
  day: text("day").primaryKey(),
  spentUsd: numeric("spent_usd", { precision: 14, scale: 6 }).notNull().default("0"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userStreaks = pgTable("user_streaks", {
  id: text("id").primaryKey(),
  currentStreak: integer("current_streak").notNull().default(0),
  longestStreak: integer("longest_streak").notNull().default(0),
  lastActiveDate: text("last_active_date"),
  restDates: jsonb("rest_dates").$type<string[]>().notNull().default([]),
  pausedUntil: text("paused_until"),
  lastBrokenStreak: integer("last_broken_streak").notNull().default(0),
});

export const subjectPriorities = pgTable(
  "subject_priorities",
  {
    id: text("id").primaryKey(),
    subjectId: text("subject_id").notNull(),
    periodKind: text("period_kind").notNull(),
    periodKey: text("period_key").notNull(),
    title: text("title").notNull(),
    targetMetric: text("target_metric").notNull().default("none"),
    targetValue: integer("target_value"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("subject_priorities_period_idx").on(table.subjectId, table.periodKind, table.periodKey)],
);

export const studyGoals = pgTable("study_goals", {
  id: text("id").primaryKey(),
  dailyReviewTarget: integer("daily_review_target"),
});

export const motivationSettings = pgTable("motivation_settings", {
  id: text("id").primaryKey(),
  timeZone: text("time_zone"),
  streakMinReviews: integer("streak_min_reviews").notNull().default(5),
  restDaysPerMonth: integer("rest_days_per_month").notNull().default(2),
});

export const motivationGoalDays = pgTable("motivation_goal_days", {
  day: text("day").primaryKey(),
  reviews: integer("reviews").notNull(),
  threshold: integer("threshold").notNull(),
});

export const addKnowledgeGoals = pgTable("add_knowledge_goals", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull().unique(),
  period: text("period").notNull(),
  targetNotes: integer("target_notes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const lectures = pgTable(
  "lectures",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id").notNull(),
    title: text("title").notNull(),
    status: text("status").notNull().default("generating"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("lectures_topic_id_unique").on(table.topicId)],
);

export const lectureSections = pgTable("lecture_sections", {
  id: text("id").primaryKey(),
  lectureId: text("lecture_id").notNull(),
  order: integer("order").notNull(),
  heading: text("heading").notNull(),
  body: text("body").notNull(),
});

export const lectureCitations = pgTable("lecture_citations", {
  id: text("id").primaryKey(),
  lectureId: text("lecture_id").notNull(),
  title: text("title").notNull(),
  url: text("url").notNull(),
});

export const lectureSourceCandidates = pgTable("lecture_source_candidates", {
  id: text("id").primaryKey(),
  topicId: text("topic_id").notNull(),
  title: text("title").notNull(),
  url: text("url").notNull(),
  whySelected: text("why_selected").notNull(),
  reviewStatus: text("review_status").notNull().default("pending"),
  fetchedText: text("fetched_text"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const topicCardSets = pgTable(
  "topic_card_sets",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id").notNull(),
    status: text("status").notNull().default("generating"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Lets a stuck "generating" row be reclaimed after a threshold.
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("topic_card_sets_topic_id_unique").on(table.topicId)],
);

export const topicCards = pgTable("topic_cards", {
  id: text("id").primaryKey(),
  cardSetId: text("card_set_id").notNull(),
  order: integer("order").notNull(),
  concept: text("concept").notNull(),
});

export const topicCardVariants = pgTable("topic_card_variants", {
  id: text("id").primaryKey(),
  cardId: text("card_id").notNull(),
  order: integer("order").notNull(),
  prompt: text("prompt").notNull(),
  answer: text("answer").notNull(),
  embeddingVec: halfvec("embedding_vec", { dimensions: EMBEDDING_DIMENSIONS }),
  embeddingHash: text("embedding_hash"),
  embeddedAt: timestamp("embedded_at", { withTimezone: true }),
},
(table) => [
  index("topic_card_variants_embedding_vec_hnsw_idx").using("hnsw", table.embeddingVec.op("halfvec_cosine_ops")),
],
);

export const facts = pgTable("facts", {
  id: text("id").primaryKey(),
  body: text("body").notNull(),
  source: text("source").notNull(),
  sourceRef: text("source_ref").notNull().unique(),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  embeddingVec: halfvec("embedding_vec", { dimensions: EMBEDDING_DIMENSIONS }),
  embeddingHash: text("embedding_hash"),
  embeddedAt: timestamp("embedded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // Set only when the distiller matched this fact to a topic; no FK, matching this schema's convention.
  topicId: text("topic_id"),
},
(table) => [
  index("facts_embedding_vec_hnsw_idx").using("hnsw", table.embeddingVec.op("halfvec_cosine_ops")),
],
);

// A distiller row that didn't match a topic; suggestedPlacement is never auto-applied.
export const contentInbox = pgTable("content_inbox", {
  id: text("id").primaryKey(),
  body: text("body").notNull(),
  sourceRef: text("source_ref").notNull().unique(),
  suggestedPlacement: text("suggested_placement").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Bounded-retry counter for a biz-education row that fails distillRow every run;
// keyed by the same `sourceRef` facts/content_inbox already use for this row's identity.
export const bizEducationDistillFailures = pgTable("biz_education_distill_failures", {
  sourceRef: text("source_ref").primaryKey(),
  failureCount: integer("failure_count").notNull().default(0),
  lastFailedAt: timestamp("last_failed_at", { withTimezone: true }),
});

// Raw submitted text (prose, notion) awaiting bit-detection.
export const knowledgeSources = pgTable(
  "knowledge_sources",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    rawText: text("raw_text"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Set only for kind: "notion" rows: the Notion data source it came from.
    notionDatabaseId: text("notion_database_id"),
    // Set only for kind: "notion" rows: the source Notion page id, unique so
    // re-importing the same database is a no-op instead of duplicating rows.
    notionPageId: text("notion_page_id"),
    // Set only for kind: "phrase" rows: normalized phrase key, unique so re-posting a phrase is a no-op.
    importKey: text("import_key"),
    // Set only for Anki-imported rows: cloze-free, lowercased text used to skip same-sentence notes.
    textKey: text("text_key"),
    // Set only when bit-detection marks this source "failed", so it's
    // explainable instead of silently stuck.
    failureReason: text("failure_reason"),
    // Bumped on every status-changing write (claim, fail, mark detected,
    // stale reset), so a row stuck in "processing" past a threshold can be
    // reclaimed instead of stuck forever.
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    // Subject the source is filed under when pasted with one; nullable, no FK, no default.
    subjectId: text("subject_id"),
    // Model chosen when the source was pasted; null means "use the admin default".
    extractionModelId: text("extraction_model_id"),
    // Which extraction pass this source is on (bumped on regeneration). Default 1 (added in migration 0093).
    extractionRun: integer("extraction_run").notNull().default(1),
    // Set once a source has been explicitly marked exhausted by the learner (added in migration 0096).
    processedAt: timestamp("processed_at", { withTimezone: true }),
    // Article link for sources imported from a URL; copied onto extracted bits as a source link.
    sourceUrl: text("source_url"),
    // Author named by the page's own metadata at URL import; null when absent.
    sourceAuthor: text("source_author"),
    // Where an AI-session or AI-explanation source came from (tool name, session title).
    origin: text("origin"),
    // Short background-generated summary of an imported article.
    summary: text("summary"),
    // Automatic subject proposal, never an owner choice; only written while subject_id is null.
    suggestedSubjectId: text("suggested_subject_id"),
    suggestedSubjectConfidence: text("suggested_subject_confidence"),
    subjectSuggestionCheckedAt: timestamp("subject_suggestion_checked_at", { withTimezone: true }),
    nothingExtractedAt: timestamp("nothing_extracted_at", { withTimezone: true }),
    targetPhrases: jsonb("target_phrases").$type<string[]>(),
    highlights: jsonb("highlights").$type<{ start: number; end: number }[]>(),
  },
  (table) => ({
    notionPageIdUnique: uniqueIndex("knowledge_sources_notion_page_id_unique").on(
      table.notionPageId,
    ),
    importKeyUnique: uniqueIndex("knowledge_sources_import_key_unique").on(table.importKey),
    textKeyIdx: index("knowledge_sources_text_key_idx").on(table.textKey),
  }),
);

// One row per detected knowledge bit; staging table, not `facts` (see
// detect-knowledge-bits/architecture.md's "Why a separate knowledge_bits table").
export const knowledgeBits = pgTable(
  "knowledge_bits",
  {
    id: text("id").primaryKey(),
    knowledgeSourceId: text("knowledge_source_id").notNull(),
    // The bit's position within its source — the idempotency key alongside
    // knowledgeSourceId below, so re-running detection can never duplicate.
    ordinal: integer("ordinal").notNull(),
    body: text("body").notNull(),
    background: text("background"),
    userNote: text("user_note"),
    // Bit-level review gate (ki-approval-gate/spec.md) — distinct from knowledgeSources.status's
    // own "pending", which means "not yet detected". Every row, old and new, defaults here.
    approvalState: text("approval_state").notNull().default("pending"),
    // True when the bit was created from AI web search/fetch rather than the learner's own source.
    isAiGenerated: boolean("is_ai_generated").notNull().default(false),
    sourceLinks: jsonb("source_links").$type<string[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    embeddingVec: halfvec("embedding_vec", { dimensions: EMBEDDING_DIMENSIONS }),
    embeddingHash: text("embedding_hash"),
    embeddedAt: timestamp("embedded_at", { withTimezone: true }),
    taggedAt: timestamp("tagged_at", { withTimezone: true }),
    tagFailedAt: timestamp("tag_failed_at", { withTimezone: true }),
    // Set only when the placement scan matched this bit to a topic; no FK, matching this schema's convention.
    topicId: text("topic_id"),
    placementSuggestion: text("placement_suggestion"),
    // Set whenever a placement scan produces either a match (topicId) or a suggestion
    // (placementSuggestion) — i.e. this bit has been processed, don't rescan it.
    placementCheckedAt: timestamp("placement_checked_at", { withTimezone: true }),
    placementFailedAt: timestamp("placement_failed_at", { withTimezone: true }),
    // Set when an admin accepts or rejects a placementSuggestion. A pending suggestion is
    // placementSuggestion IS NOT NULL AND topicId IS NULL AND placementSuggestionResolvedAt IS NULL.
    placementSuggestionResolvedAt: timestamp("placement_suggestion_resolved_at", {
      withTimezone: true,
    }),
    // Set once a wh_question variant has been generated (or generation failed) for this bit —
    // failure is retryable up to whQuestionGenerationAttempts' cap, same convention as fillBlank*.
    whQuestionGeneratedAt: timestamp("wh_question_generated_at", { withTimezone: true }),
    whQuestionGenerationFailedAt: timestamp("wh_question_generation_failed_at", {
      withTimezone: true,
    }),
    // Same terminal-state convention, tracked independently of whQuestion* since this is a
    // separate generation pass (kind="fill_in_the_blank") over the same bits.
    fillBlankGeneratedAt: timestamp("fill_blank_generated_at", { withTimezone: true }),
    // Set on each failed attempt; the bit stays retryable until fillBlankGenerationAttempts hits
    // its cap.
    fillBlankGenerationFailedAt: timestamp("fill_blank_generation_failed_at", {
      withTimezone: true,
    }),
    fillBlankGenerationAttempts: integer("fill_blank_generation_attempts").notNull().default(0),
    // Set before the LLM call, cleared on success/failure — the claim-then-act guard against two
    // concurrent scans both paying for the same bit. Stale claims become unclaimed again.
    fillBlankGenerationClaimedAt: timestamp("fill_blank_generation_claimed_at", {
      withTimezone: true,
    }),
    // The real claim-ownership identity (fillBlankGenerationClaimedAt alone is only
    // millisecond-resolution, so two near-simultaneous claims could collide on it).
    fillBlankGenerationClaimToken: text("fill_blank_generation_claim_token"),
    basicCardGeneratedAt: timestamp("basic_card_generated_at", { withTimezone: true }),
    basicCardGenerationFailedAt: timestamp("basic_card_generation_failed_at", {
      withTimezone: true,
    }),
    basicCardGenerationAttempts: integer("basic_card_generation_attempts").notNull().default(0),
    basicCardGenerationClaimedAt: timestamp("basic_card_generation_claimed_at", {
      withTimezone: true,
    }),
    basicCardGenerationClaimToken: text("basic_card_generation_claim_token"),
    // Same claim-then-act + attempts-cap-retry pattern as fillBlank*, mirrored for wh_question.
    whQuestionGenerationAttempts: integer("wh_question_generation_attempts").notNull().default(0),
    whQuestionGenerationClaimedAt: timestamp("wh_question_generation_claimed_at", {
      withTimezone: true,
    }),
    whQuestionGenerationClaimToken: text("wh_question_generation_claim_token"),
    // Tracks whether this bit was created by AI extraction or added manually by the user.
    origin: text("origin").$type<"extracted" | "manual">().notNull().default("extracted"),
    inboxAt: timestamp("inbox_at", { withTimezone: true }),
    chatAt: timestamp("chat_at", { withTimezone: true }),
    chatSnoozedUntil: timestamp("chat_snoozed_until", { withTimezone: true }),
    chatFirstPrompt: text("chat_first_prompt"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    exampleAiGeneratedAt: timestamp("example_ai_generated_at", { withTimezone: true }),
    exampleAiCount: integer("example_ai_count").notNull().default(0),
    reviewFlag: text("review_flag"),
    // AI-suggested better version of the bit's phrase; shown beside the original, never replaces it.
    aiSuggestion: text("ai_suggestion"),
    generatedByModelId: text("generated_by_model_id"),
    duplicateOfBitId: text("duplicate_of_bit_id"),
    duplicateSimilarity: real("duplicate_similarity"),
    duplicateCheckedAt: timestamp("duplicate_checked_at", { withTimezone: true }),
    duplicateReason: text("duplicate_reason"),
    similarBitIds: jsonb("similar_bit_ids").$type<string[]>(),
    // Same DB-generated tsvector/GIN column as modules.searchVector above (body).
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`to_tsvector('english', "body")`,
    ),
  },
  (table) => ({
    sourceOrdinalUnique: uniqueIndex("knowledge_bits_source_id_ordinal_unique").on(
      table.knowledgeSourceId,
      table.ordinal,
    ),
    inboxAtIdx: index("knowledge_bits_inbox_at_idx")
      .on(table.inboxAt)
      .where(sql`${table.approvalState} = 'inbox'`),
    chatAtIdx: index("knowledge_bits_chat_at_idx")
      .on(table.chatAt)
      .where(sql`${table.approvalState} = 'chat'`),
    approvedBrowserIdx: index("knowledge_bits_approved_browser_idx")
      .on(table.createdAt.desc(), table.id)
      .where(sql`${table.approvalState} = 'approved'`),
    pendingCreatedAtIdIdx: index("knowledge_bits_pending_created_at_id_idx")
      .on(table.createdAt, table.id)
      .where(sql`${table.approvalState} = 'pending'`),
    searchVectorIdx: index("knowledge_bits_search_vector_idx").using("gin", table.searchVector),
    embeddingVecIdx: index("knowledge_bits_embedding_vec_hnsw_idx").using(
      "hnsw",
      table.embeddingVec.op("halfvec_cosine_ops"),
    ),
  }),
);

// One row per generated question variant for a knowledge bit — kind is "wh_question",
// "fill_in_the_blank" or "basic", each independently scanned and reusing this same table. No FK on
// knowledgeBitId, matching this schema's existing no-FK convention on knowledgeBits-adjacent tables.
export const knowledgeBitQuestionVariants = pgTable(
  "knowledge_bit_question_variants",
  {
    id: text("id").primaryKey(),
    knowledgeBitId: text("knowledge_bit_id").notNull(),
    kind: text("kind").notNull(),
    order: integer("order").notNull(),
    prompt: text("prompt").notNull(),
    answer: text("answer").notNull(),
    // Optional framing line shown above the prompt (e.g. who is speaking to whom) — nullable.
    context: text("context"),
    // fill-in-the-blank source sentence — nullable, no default; only present for kind="fill_in_the_blank".
    sentence: text("sentence"),
    cardKey: text("card_key"),
    embeddingVec: halfvec("embedding_vec", { dimensions: EMBEDDING_DIMENSIONS }),
    embeddingHash: text("embedding_hash"),
    embeddedAt: timestamp("embedded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Set instead of deleting when a body edit would otherwise drop a variant that already has
    // real learner attempts attached (knowledgeBitVariantAttempts.variantId has no FK to this
    // table, so deleting the row would orphan that history). Null means "still the active variant
    // for this slot" — the unique index below only enforces one-per-slot among those.
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
  },
  (table) => [
    // One *active* variant per (bit, kind, slot) — scoped to non-superseded rows so a body edit
    // can leave an answered-and-superseded row in place for the same slot while regeneration still
    // inserts a fresh active row without a conflict.
    uniqueIndex("knowledge_bit_question_variants_bit_kind_order_unique")
      .on(table.knowledgeBitId, table.kind, table.order)
      .where(sql`${table.supersededAt} is null`),
    index("knowledge_bit_question_variants_card_key_idx").on(table.cardKey),
  ],
);

export const knowledgeBitRewordedDrafts = pgTable(
  "knowledge_bit_reworded_drafts",
  {
    id: text("id").primaryKey(),
    knowledgeBitId: text("knowledge_bit_id")
      .notNull()
      .references(() => knowledgeBits.id, { onDelete: "cascade" }),
    prompt: text("prompt").notNull(),
    answer: text("answer").notNull(),
    angle: text("angle").notNull(),
    modelId: text("model_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decision: text("decision"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    variantId: text("variant_id").references(() => knowledgeBitQuestionVariants.id, { onDelete: "set null" }),
  },
  (table) => [index("knowledge_bit_reworded_drafts_bit_idx").on(table.knowledgeBitId)],
);

// One row per learner attempt at a knowledge-bit question variant — never updated, only inserted,
// so spaced-repetition re-answering is a new row rather than overwriting the last verdict. Plain
// text variantId, no FK, matching this schema's dominant cross-table convention (gaps.topicId,
// gapMastery.lastCorrectSessionId, knowledgeBits.knowledgeSourceId).
export const knowledgeBitVariantAttempts = pgTable("knowledge_bit_variant_attempts", {
  id: text("id").primaryKey(),
  variantId: text("variant_id").notNull(),
  userAnswer: text("user_answer").notNull(),
  score: integer("score").notNull(),
  verdict: text("verdict").notNull(),
  feedback: text("feedback").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// One row per knowledge bit, upserted after every graded attempt — simplified SM-2: ease starts
// at 2.5, a good/ok answer grows the interval by roughly that factor and nudges ease up; a shaky
// answer grows the interval only a little, capped low; a failed answer resets the interval short.
// This is what a due-today queue reads from, never knowledgeBitVariantAttempts directly (that
// stays an append-only attempt log).
export const knowledgeBitSchedules = pgTable(
  "knowledge_bit_schedules",
  {
    knowledgeBitId: text("knowledge_bit_id").notNull(),
    cardKey: text("card_key").notNull().default(""),
    easeFactor: real("ease_factor").notNull().default(2.5),
    intervalDays: real("interval_days").notNull().default(0),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull().defaultNow(),
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
    reviewCount: integer("review_count").notNull().default(0),
    phase: text("phase").notNull().default("review"),
    learningStep: integer("learning_step").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    buriedUntil: timestamp("buried_until", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.knowledgeBitId, table.cardKey] }),
    index("knowledge_bit_schedules_bit_idx").on(table.knowledgeBitId),
  ],
);

export const knowledgeBitCards = pgView("knowledge_bit_cards", {
  knowledgeBitId: text("knowledge_bit_id").notNull(),
  cardKey: text("card_key").notNull(),
}).existing();

export const knowledgeBitNoteSchedules = pgView("knowledge_bit_note_schedules", {
  knowledgeBitId: text("knowledge_bit_id").notNull(),
  easeFactor: real("ease_factor").notNull(),
  intervalDays: real("interval_days").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
  reviewCount: integer("review_count").notNull(),
  phase: text("phase").notNull(),
  learningStep: integer("learning_step").notNull(),
  lapses: integer("lapses").notNull(),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  buriedUntil: timestamp("buried_until", { withTimezone: true }),
}).existing();

export interface KnowledgeBitScheduleSnapshot {
  easeFactor: number;
  intervalDays: number;
  dueAt: string;
  lastReviewedAt: string | null;
  reviewCount: number;
  phase?: string;
  learningStep?: number;
  lapses?: number;
  suspendedAt?: string | null;
  buriedUntil?: string | null;
}

export interface KnowledgeBitBuriedSibling {
  cardKey: string;
  prevBuriedUntil: string | null;
  buriedUntil: string;
  createdRow: boolean;
}

// One row per self-graded Anki review, append-only. prevSchedule is the schedule row as it was
// before the grade (null for a new card), so undo and leech detection need no later migration.
export const knowledgeBitReviews = pgTable(
  "knowledge_bit_reviews",
  {
    id: text("id").primaryKey(),
    knowledgeBitId: text("knowledge_bit_id").notNull(),
    variantId: text("variant_id").notNull(),
    grade: text("grade").notNull(),
    wasNew: boolean("was_new").notNull(),
    durationMs: integer("duration_ms"),
    prevSchedule: jsonb("prev_schedule").$type<KnowledgeBitScheduleSnapshot>(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    requestId: text("request_id").unique(),
    cardKey: text("card_key").notNull().default(""),
    buriedSiblings: jsonb("buried_siblings").$type<KnowledgeBitBuriedSibling[]>(),
  },
  (table) => [
    index("knowledge_bit_reviews_bit_reviewed_at_idx").on(table.knowledgeBitId, table.reviewedAt),
    index("knowledge_bit_reviews_bit_card_reviewed_idx").on(
      table.knowledgeBitId,
      table.cardKey,
      table.reviewedAt,
    ),
    index("knowledge_bit_reviews_variant_idx").on(table.variantId),
  ],
);

export const reviewPointEvents = pgTable(
  "review_point_events",
  {
    id: text("id").primaryKey(),
    eventType: text("event_type").notNull().default("review"),
    reviewId: text("review_id").notNull().unique(),
    knowledgeBitId: text("knowledge_bit_id").notNull(),
    subjectId: text("subject_id"),
    awardedDay: text("awarded_day").notNull(),
    points: integer("points").notNull(),
    reason: text("reason").notNull(),
    intervalDaysAfter: real("interval_days_after"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
  },
  (table) => [
    index("review_point_events_bit_day_idx").on(table.knowledgeBitId, table.awardedDay),
    index("review_point_events_subject_idx").on(table.subjectId),
  ],
);

// One row per review decision on a pending suggestion. A rejection is written at reject time
// with reasonCode "unspecified"; a later call sets the real reason. Approved rows keep the
// card text as a positive example for the next extraction prompt.
export const knowledgeBitFeedback = pgTable(
  "knowledge_bit_feedback",
  {
    id: text("id").primaryKey(),
    knowledgeSourceId: text("knowledge_source_id").notNull(),
    knowledgeBitId: text("knowledge_bit_id").notNull(),
    subjectId: text("subject_id"),
    modelId: text("model_id"),
    verdict: text("verdict").notNull(),
    reasonCode: text("reason_code"),
    note: text("note"),
    statement: text("statement").notNull(),
    front: text("front"),
    back: text("back"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Which extraction run produced the bit this feedback is about (added in migration 0093).
    extractionRun: integer("extraction_run"),
    // 1-5 quality rating for the specific card (added in migration 0093).
    rating: smallint("rating"),
    // 1-5 rating for the phrasing/wording quality (added in migration 0093).
    wordingRating: smallint("wording_rating"),
  },
  (table) => [
    index("knowledge_bit_feedback_subject_created_idx").on(table.subjectId, table.createdAt),
    index("knowledge_bit_feedback_model_idx").on(table.modelId),
    index("knowledge_bit_feedback_bit_idx").on(table.knowledgeBitId),
  ],
);

// One row per bulk card-triage session; feedbackText is the user's pasted or dictated summary.
export const cardTriageSessions = pgTable(
  "card_triage_sessions",
  {
    id: text("id").primaryKey(),
    subjectId: text("subject_id"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    status: text("status").notNull().default("open"),
    acceptedCount: integer("accepted_count").notNull().default(0),
    rejectedCount: integer("rejected_count").notNull().default(0),
    feedbackText: text("feedback_text"),
    client: text("client"),
    startKey: text("start_key"),
    endedBy: text("ended_by"),
    undecidedCount: integer("undecided_count"),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("card_triage_sessions_start_key_unique")
      .on(table.startKey)
      .where(sql`${table.startKey} is not null`),
  ],
);

// One row per decision made inside a triage session. Decision facts are insert-only; only note,
// reasonCode and undoneAt change. A changed verdict adds a new row and marks the old one undone.
export const cardTriageDecisions = pgTable(
  "card_triage_decisions",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    knowledgeBitId: text("knowledge_bit_id").notNull(),
    verdict: text("verdict").notNull(),
    reasonCode: text("reason_code"),
    note: text("note"),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
    orderIndex: integer("order_index").notNull(),
    msSincePrevious: integer("ms_since_previous"),
    dwellMs: integer("dwell_ms"),
    subjectId: text("subject_id"),
    knowledgeSourceId: text("knowledge_source_id"),
    extractionModelId: text("extraction_model_id"),
    extractionRun: integer("extraction_run"),
    reviewFlag: text("review_flag"),
    variants: jsonb("variants").$type<{ id: string; kind: string; kept: boolean }[]>(),
    front: text("front"),
    back: text("back"),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    source: text("source").notNull().default("client"),
    feedbackId: text("feedback_id"),
    fusionModelIds: jsonb("fusion_model_ids").$type<string[]>(),
  },
  (table) => [
    index("card_triage_decisions_session_order_idx").on(table.sessionId, table.orderIndex),
    index("card_triage_decisions_bit_idx").on(table.knowledgeBitId),
    index("card_triage_decisions_rejected_latest_idx")
      .on(table.knowledgeBitId, table.decidedAt.desc(), table.id.desc())
      .where(sql`${table.verdict} = 'rejected' and ${table.undoneAt} is null`),
    uniqueIndex("card_triage_decisions_live_unique")
      .on(table.sessionId, table.knowledgeBitId)
      .where(sql`${table.undoneAt} is null`),
  ],
);

// Short style preferences distilled from a session. subjectId null means global; superseded_at
// null means the row is part of the active set.
export const cardStyleNotes = pgTable(
  "card_style_notes",
  {
    id: text("id").primaryKey(),
    subjectId: text("subject_id"),
    sessionId: text("session_id"),
    text: text("text").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
  },
  (table) => [index("card_style_notes_subject_superseded_idx").on(table.subjectId, table.supersededAt)],
);

export const notionSyncItems = pgTable("notion_sync_items", {
  notionId: text("notion_id").primaryKey(),
  connector: text("connector").notNull(),
  destination: text("destination").notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
  lastEditedTime: timestamp("last_edited_time", { withTimezone: true }),
});

export const notionConnectorRuns = pgTable("notion_connector_runs", {
  connector: text("connector").primaryKey(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }).notNull(),
});

export const notionImportLog = pgTable(
  "notion_import_log",
  {
    id: text("id").primaryKey(),
    connector: text("connector").notNull(),
    notionBlockId: text("notion_block_id").notNull(),
    originalText: text("original_text").notNull(),
    knowledgeSourceId: text("knowledge_source_id").notNull(),
    importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deleteError: text("delete_error"),
  },
  (table) => [index("notion_import_log_connector_deleted_idx").on(table.connector, table.deletedAt)],
);

// One row per extraction run rating; tracks the overall quality of a source's extraction pass
// so model selection can learn from both good and bad runs (added in migration 0093).
export const knowledgeSourceExtractionGrade = pgTable(
  "knowledge_source_extraction_grade",
  {
    id: text("id").primaryKey(),
    knowledgeSourceId: text("knowledge_source_id").notNull(),
    subjectId: text("subject_id"),
    modelId: text("model_id"),
    runNumber: integer("run_number").notNull(),
    rating: smallint("rating").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("knowledge_source_extraction_grade_source_run_unique").on(
      table.knowledgeSourceId,
      table.runNumber,
    ),
    index("knowledge_source_extraction_grade_model_idx").on(table.modelId),
  ],
);

export const languagePracticeSettings = pgTable("language_practice_settings", {
  subjectId: text("subject_id").primaryKey(),
  level: text("level").notNull().default("B1_B2"),
  pack: text("pack").notNull().default("General"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const phrases = pgTable(
  "phrases",
  {
    id: text("id").primaryKey(),
    subjectId: text("subject_id").notNull(),
    batchId: text("batch_id").notNull(),
    level: text("level").notNull(),
    pack: text("pack").notNull(),
    position: integer("position").notNull(),
    russian: text("russian").notNull(),
    referenceEnglish: text("reference_english").notNull(),
    domain: text("domain").notNull(),
    // References phraseBankEntries.id (declared below in this file — safe,
    // since drizzle resolves this callback lazily after the whole module has
    // loaded). ON DELETE SET NULL: nothing in the app deletes a
    // phrase_bank_entries row today (mastery archives via status:
    // "mastered", never a delete) — see architecture.md's "Migration"
    // section for the full reasoning.
    targetPhraseBankEntryId: text("target_phrase_bank_entry_id").references(
      (): typeof phraseBankEntries.id => phraseBankEntries.id,
      { onDelete: "set null" },
    ),
    sequenceNumber: integer("sequence_number").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // DB-level backstop for the nextSequenceBase race (SCENARIO 2 /
    // architecture.md race 1) — two concurrent batch-generation calls can no
    // longer land overlapping sequence numbers for the same
    // subject/level/pack scope, even if the advisory lock were ever bypassed.
    uniqueIndex("phrases_subject_level_pack_sequence_number_idx").on(
      table.subjectId,
      table.level,
      table.pack,
      table.sequenceNumber,
    ),
  ],
);

export const phraseBankEntries = pgTable(
  "phrase_bank_entries",
  {
    id: text("id").primaryKey(),
    subjectId: text("subject_id").notNull(),
    level: text("level").notNull(),
    pack: text("pack").notNull(),
    phraseText: text("phrase_text").notNull(),
    category: text("category"),
    status: text("status").notNull().default("new"),
    masteryStage: integer("mastery_stage").notNull().default(0),
    correctCountInCycle: integer("correct_count_in_cycle").notNull().default(0),
    incorrectCountInCycle: integer("incorrect_count_in_cycle").notNull().default(0),
    lastCorrectAtSentenceCount: integer("last_correct_at_sentence_count"),
    lastCorrectDate: timestamp("last_correct_date", { withTimezone: true }),
    scheduledForSentenceCount: integer("scheduled_for_sentence_count"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    masteredAt: timestamp("mastered_at", { withTimezone: true }),
  },
  (table) => [
    // DB-level backstop for the linkOrCreateTargetPhrases race (SCENARIO 3 /
    // architecture.md race 2) — matches matchExistingPhraseBankEntry's
    // existing case-insensitive, TRIMMED comparison (normalizePhraseText:
    // text.trim().toLowerCase() in packages/core/src/phrase-bank/phrase-bank.ts).
    // architecture.md's own SQL sketch names only lower(phrase_text), but
    // scenarios.md SCENARIO 1's locked acceptance criteria explicitly
    // requires a whitespace-only variant ("get to the bottom of " with a
    // trailing space) to also collide — lower() alone would not catch that,
    // only lower(trim(...)) matches the app-level comparison this index is
    // meant to back up. Expression index; see architecture.md's "Migration"
    // section for the drizzle-kit-generation caveat.
    //
    // PARTIAL — excludes status = 'mastered', same pattern as
    // curriculum_structure_turns_pending_assistant_unique above.
    // matchExistingPhraseBankEntry itself excludes mastered candidates from
    // matching (phrase-bank.ts:61) — a mastered phrase re-encountered later
    // is meant to start a fresh entry, not collide with the mastered one. A
    // plain (non-partial) unique index here would 500 that request the
    // moment this migration landed, a regression an earlier, non-partial
    // draft of this index actually introduced and this project's own
    // integration test (phrase-bank-concurrency.integration.test.ts,
    // "a mastered entry's phrase text can be introduced again...") caught.
    uniqueIndex("phrase_bank_entries_subject_level_pack_phrase_text_idx")
      .on(table.subjectId, table.level, table.pack, sql`lower(trim(${table.phraseText}))`)
      .where(sql`${table.status} <> 'mastered'`),
  ],
);

export const phraseBankAppearances = pgTable("phrase_bank_appearances", {
  id: text("id").primaryKey(),
  phraseBankEntryId: text("phrase_bank_entry_id").notNull(),
  phraseId: text("phrase_id").notNull(),
  sentenceCount: integer("sentence_count").notNull(),
  result: text("result").notNull(),
  score: integer("score").notNull(),
  wasOverdue: boolean("was_overdue").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attempts = pgTable("attempts", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  phraseId: text("phrase_id").notNull(),
  userAnswer: text("user_answer").notNull(),
  score: integer("score").notNull(),
  verdict: text("verdict").notNull(),
  feedback: text("feedback").notNull(),
  nativeAlternatives: jsonb("native_alternatives").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// One row per freeform "check my writing" submission (language-practice
// subjects only) — mirrors attempts' graded-result shape (score/verdict/
// feedback/nativeAlternatives) but carries the submitted `text` itself in
// place of attempts' phraseId + userAnswer, since there is no originating
// phrase to reference. No FK into subjects, matching every other
// language-practice table's existing convention (phrases/attempts/
// phraseBankEntries all carry a plain subjectId text column, no FK).
export const writingChecks = pgTable("writing_checks", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  text: text("text").notNull(),
  score: integer("score").notNull(),
  verdict: text("verdict").notNull(),
  feedback: text("feedback").notNull(),
  nativeAlternatives: jsonb("native_alternatives").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// One row per /decide submission. Standalone — no subjectId/topicId column
// (spec.md's Decision #2: real architectural decisions are inherently
// cross-cutting, not tied to one subject's studied content; the shipped UI
// never had a subject picker). strengths/questions stay plain jsonb arrays
// (nothing asks them to be individually actionable, unlike blindSpots).
export const decideSessions = pgTable("decide_sessions", {
  id: text("id").primaryKey(),
  decision: text("decision").notNull(),
  opinion: text("opinion").notNull(),
  verdict: text("verdict").notNull(),
  strengths: jsonb("strengths").$type<string[]>().notNull(),
  questions: jsonb("questions").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// One row per blind spot a decide session's mentor evaluation surfaces —
// individually actionable (status pending/accepted/rejected), modeled
// directly on the already-shipped domain_priority_suggestions
// accept/reject pattern (spec.md's Decision #1/#3). No .references() FK,
// matching this schema's dominant convention (plain text columns + app-level
// validation, e.g. writingChecks.subjectId above). `source` is the
// discriminator seam #57 (generalized gap-tracking) plugs into later.
export const decideBlindSpots = pgTable("decide_blind_spots", {
  id: text("id").primaryKey(),
  decideSessionId: text("decide_session_id").notNull(),
  description: text("description").notNull(),
  status: text("status").notNull().default("pending"),
  source: text("source").notNull().default("decide"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

// ontology-audit-trail (issue #62) — an append-only log of every "absorb
// source into target" merge across the four current merge functions
// (mergeSubjects/mergeTags/mergeCurricula/mergeDomainNodes). One row per
// successful merge, written inside that merge's own transaction (see
// ontology-merge.repo.ts's insertOntologyMergeLog). target_name/source_name
// are snapshots taken at merge time, not live joins — the source row is
// deleted by the merge itself, so a live join would 404 forever after.
// reassigned_counts is jsonb typed Record<string, number> rather than fixed
// columns — the four merges' count fields don't share a vocabulary
// (curriculaMoved/domainNodesMoved for subjects; assignmentsMoved/
// assignmentsDeduped/sessionsMoved for tags; modulesMoved/topicsMoved/
// sourcesMoved/socraticSessionsMoved/probeSessionsMoved for curricula;
// curriculaMoved/childNodesMoved for domain nodes) — mirrors this schema's
// existing typed-jsonb-for-varying-shape pattern (structureSnapshot,
// toolActions, nativeAlternatives). This is explicitly NOT the same
// mechanism as the still-open "make clearCurriculumStructure
// provenance-aware" wishlist item — see docs/architecture/
// ontology-audit-trail/architecture.md.
export const ontologyMerges = pgTable(
  "ontology_merges",
  {
    id: text("id").primaryKey(),
    entityType: text("entity_type").notNull(),
    targetId: text("target_id").notNull(),
    targetName: text("target_name").notNull(),
    sourceId: text("source_id").notNull(),
    sourceName: text("source_name").notNull(),
    reassignedCounts: jsonb("reassigned_counts").$type<Record<string, number>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("ontology_merges_created_at_idx").on(table.createdAt.desc())],
);

// ai-duplicate-detection (issue #63) — one row per candidate duplicate pair
// an embedding-similarity scan surfaces. Sibling in shape to
// domain_priority_suggestions/domain_topic_suggestions (source discriminator,
// status pending/accepted/rejected), plus a fourth status this feature
// introduces: "stale", for a pair invalidated by an unrelated merge/delete
// rather than resolved by a human (spec.md Decision #5) — kept distinct from
// "rejected" so a pair a human explicitly said "not a duplicate" to is never
// conflated with one that just became moot.
//
// subjectAId/subjectBId store an UNORDERED pair, but always in CANONICAL
// lexicographic order (subjectAId < subjectBId) — this is what lets the
// plain two-column partial unique index below enforce "at most one pending
// row per pair" regardless of which subject a caller names first (spec.md
// Decision #6).
export const subjectDuplicateSuggestions = pgTable(
  "subject_duplicate_suggestions",
  {
    id: text("id").primaryKey(),
    subjectAId: text("subject_a_id").notNull(),
    subjectBId: text("subject_b_id").notNull(),
    similarity: real("similarity").notNull(),
    reason: text("reason").notNull(),
    source: text("source").notNull().default("embedding-similarity"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    // DB-level race guard, not just an app-level check-then-act guard
    // (red-team finding, mirrors curriculum_structure_turns_pending_
    // assistant_unique above) — a human double-clicking "Scan for
    // duplicates", or two browser tabs, can both observe "no pending row
    // yet" for the same pair before either insert commits. The constraint
    // itself is what makes the second concurrent insert fail atomically;
    // the repo catches that specific violation and treats it as a no-op.
    uniqueIndex("subject_duplicate_suggestions_pending_pair_unique")
      .on(table.subjectAId, table.subjectBId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

// learning-list-intake — one row per thing captured into the learning list,
// from paste through classification to whatever it became. No .references()
// FK, matching this schema's dominant convention (plain text columns +
// app-level validation).
//
// `url` and `rawText` are both nullable because the two capture modes are
// genuinely different: a pasted link stores the URL (and, once fetched,
// the extracted text), a pasted video description stores only the text
// (spec.md's scope boundary — no transcript fetching). At least one is
// always present; that's an app-level invariant, not a DB constraint,
// because Postgres cannot express it without a CHECK this file has no
// precedent for.
//
// `verdict` (single | series | unknown) and `recommendation` (fold_in |
// mini_course | park) are separate columns rather than one derived field
// specifically so an overridden recommendation never destroys the
// classifier's original verdict — S2 shows the deciding signals back to the
// user, which requires the verdict to survive the override.
//
// `questionsGenerated` is the ingestion CURSOR, not a total: it is what
// nextIngestionSlice resumes from after a nudge is accepted, so a dormant
// item that wakes up continues instead of restarting. `questionCeiling` is
// the hard stop that bounds runaway generation independently of liveness
// (architecture.md's "Runaway generation" failure mode) — nullable until
// planQuestionCeiling has run.
export const learningListItems = pgTable(
  "learning_list_items",
  {
    id: text("id").primaryKey(),
    url: text("url"),
    rawText: text("raw_text"),
    title: text("title"),
    kind: text("kind").notNull(),
    verdict: text("verdict"),
    recommendation: text("recommendation"),
    status: text("status").notNull().default("captured"),
    curriculumId: text("curriculum_id"),
    questionsGenerated: integer("questions_generated").notNull().default(0),
    questionCeiling: integer("question_ceiling"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The learning list itself is a status-filtered, newest-first read on
    // every page load, and the nudge sweep re-reads the same slice — the
    // one hot path this table has.
    index("learning_list_items_status_created_at_idx").on(table.status, table.createdAt.desc()),
  ],
);

// learning-list-intake — the 1–10 liveness score, polymorphic over the three
// things that carry one (learning-list items, curricula and domain nodes),
// following the existing tag_assignments / study_item_feedback / node_feedback
// convention rather than three parallel column sets on three tables. One
// scale, one decay rule, one nudge history.
//
// Deliberately a STORED ANCHOR, not a stored current score: `score` is the
// last explicitly-set value (starting score on approval, or the result of
// applyNudgeResponse), and the live score is derived at read time by decaying
// it against `lastActivityAt`. A scheduled recompute that missed a run would
// otherwise silently mark live items dead (architecture.md's "Liveness
// recomputation drift").
//
// A missing row reads as UNSET, never as dead — this is what lets every
// pre-existing curriculum and domain node keep behaving normally until its
// first recorded activity.
//
// `lastNudgeResponse` is the only thing that can make an entity dormant.
// A decayed score stops GENERATION; only an explicit decline stops
// SURFACING (spec.md's isDormant deriver).
export const liveness = pgTable(
  "liveness",
  {
    id: text("id").primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    score: integer("score").notNull(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    lastNudgeAt: timestamp("last_nudge_at", { withTimezone: true }),
    lastNudgeResponse: text("last_nudge_response"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // One liveness row per entity, enforced at the DB rather than by a
    // check-then-insert: answer submission and the nudge sweep can both
    // observe "no row yet" for the same entity before either insert
    // commits (the same race guard subject_duplicate_suggestions_pending_
    // pair_unique above exists for). Also the read index — every liveness
    // lookup is by exactly this pair.
    uniqueIndex("liveness_entity_unique").on(table.entityType, table.entityId),
  ],
);

// lms-buildout 0.7 — `domain_nodes` is a strict single-parent tree
// (`parentId`), but some nodes genuinely belong under more than one place:
// AWS sits under Web Development for the fixed-Areas taxonomy (see
// web-dev-areas.yaml) but is also Cloud Computing (it-taxonomy.yaml's own
// root). This table adds an explicit SECONDARY edge without disturbing the
// tree — `parentId` still decides where a node renders; this is an
// additional cross-reference read alongside it, never a substitute. No
// .references() FK, matching domain_nodes' own convention.
//
// `kind` is app-level validated free text, not a pg enum — "also_in" is the
// only value seeded today (seed-domain-taxonomy.ts's AWS/Cloud Computing
// link), but this stays open so a second link semantic never needs a
// migration. Directional: fromNodeId "is also" toNodeId, not symmetric —
// a reverse lookup reads the toNodeId index below.
export const domainNodeLinks = pgTable(
  "domain_node_links",
  {
    id: text("id").primaryKey(),
    fromNodeId: text("from_node_id").notNull(),
    toNodeId: text("to_node_id").notNull(),
    kind: text("kind").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Existence-checked SELECT-before-INSERT (seed-domain-taxonomy.ts) relies
    // on this being unique so a second seed run creates nothing new.
    uniqueIndex("domain_node_links_from_to_kind_unique").on(
      table.fromNodeId,
      table.toNodeId,
      table.kind,
    ),
    // Reverse lookup — "what links to this node" — isn't covered by the
    // composite unique index above, which only serves fromNodeId-first reads.
    index("domain_node_links_to_node_id_idx").on(table.toNodeId),
  ],
);

// learning-paths (module 1) — the taxonomy's own prerequisite graph,
// revived from `it-taxonomy.yaml`'s `prerequisites:` field (dropped since
// the intake module, see `parse-taxonomy-yaml.ts`'s own history). An edge
// table, not a column on `domain_nodes` — same reasoning as
// `domain_node_links` above: never put a foreign id inside `domain_nodes`
// itself. No `.references()` FK, matching this schema's dominant
// convention. Seeded in a second pass by `seed-domain-taxonomy.ts`, after
// every node in every taxonomy YAML file has been inserted, so a forward or
// cross-branch reference (e.g. `cloud-computing`'s prerequisites naming
// `networking`, declared earlier in the file) resolves regardless of
// declaration order. `resolvePathOrder` (packages/core/src/learning-path/)
// restricts these edges to a path's chosen target set at read time — this
// table itself has no notion of "path".
export const domainNodePrerequisites = pgTable(
  "domain_node_prerequisites",
  {
    id: text("id").primaryKey(),
    domainNodeId: text("domain_node_id").notNull(),
    prerequisiteNodeId: text("prerequisite_node_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Existence-checked SELECT-before-INSERT (seed-domain-taxonomy.ts) relies
    // on this being unique so a second seed run creates no duplicate edges —
    // same idempotency convention as domain_node_links_from_to_kind_unique.
    uniqueIndex("domain_node_prerequisites_node_prerequisite_unique").on(
      table.domainNodeId,
      table.prerequisiteNodeId,
    ),
    // "what does this node require" is the only read direction
    // resolvePathOrder needs — a node's own prerequisites, forward.
    index("domain_node_prerequisites_domain_node_id_idx").on(table.domainNodeId),
  ],
);

// learning-paths (module 1) — an ordered route through EXISTING taxonomy
// nodes toward a target role (e.g. "Frontend Engineer"). A path never
// creates a domain node, a curriculum, or any content — it is a read/order
// overlay on structure that already exists (spec.md's Decisions). No
// `.references()` FK, matching this schema's dominant convention.
export const learningPaths = pgTable("learning_paths", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  targetRoleLabel: text("target_role_label").notNull(),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

// learning-paths (module 1) — a path's ordered steps. `domainNodeId` is the
// ONLY foreign reference a step carries — never a curriculum id. Content is
// discovered live via `curriculum_domain_node_mappings` (status
// "confirmed") under that node's subtree, exactly like the domain map
// already does; this is the same inversion `decouple-curricula-from-
// domain-nodes` established (spec.md's Decisions). Deliberately no
// progress/status column: a step's status is always derived at read time
// (`pathProgress`/`nextPathStep`), never stored, so it can never drift from
// live curriculum/gap data.
export const learningPathSteps = pgTable(
  "learning_path_steps",
  {
    id: text("id").primaryKey(),
    pathId: text("path_id").notNull(),
    domainNodeId: text("domain_node_id").notNull(),
    // Snapshotted at creation from resolvePathOrder's output, never
    // recomputed — if prerequisite edges change later (a future taxonomy
    // edit), an in-progress path does not silently reshuffle underneath the
    // learner (spec.md's Decisions).
    order: integer("order").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Every path-detail read fetches a path's own steps, in order.
    index("learning_path_steps_path_id_idx").on(table.pathId),
  ],
);

// learning-brain (module 2) — app-maintained tsvector (note.repo.ts), not generated:
// a note's body is only ever inserted, never updated, so it can't drift.

// learning-brain (module 2) — one polymorphic table for a note or highlight
// captured against a topic, gap or source, following the existing
// `tag_assignments`/`node_feedback`/`study_item_feedback` `nodeType`/
// `nodeId` convention rather than three parallel tables. No `.references()`
// FK, matching that same convention. `isHighlight` is a flag on the same
// row, not a separate entity — a highlight and a note are mechanically
// identical (captured text at a point). `concern` reuses the existing
// `concernSchema` vocabulary (see curricula.concern/topics.concern above),
// app-level validated, no pg enum. `lastSurfacedAt` is an anti-repeat
// heuristic only for the pull-only review surface — never a review-debt
// signal, never written by anything but that surface (spec.md's Decisions).
export const notes = pgTable(
  "notes",
  {
    id: text("id").primaryKey(),
    nodeType: text("node_type").notNull(),
    nodeId: text("node_id").notNull(),
    body: text("body").notNull(),
    isHighlight: boolean("is_highlight").notNull().default(false),
    concern: text("concern"),
    searchVector: tsvector("search_vector"),
    lastSurfacedAt: timestamp("last_surfaced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Full-text search — GIN, per spec.md's explicit "native Postgres
    // tsvector/GIN, no new dependency" data-model instruction.
    index("notes_search_vector_idx").using("gin", table.searchVector),
    // "notes attached to this thing" — the capture surfaces' own hot read.
    index("notes_node_type_node_id_idx").on(table.nodeType, table.nodeId),
  ],
);

// study-scheduling (module 3) — a single table across a session's whole
// lifecycle (planned -> in_progress -> completed/abandoned), not a separate
// "schedule" and "run record" — mirrors probe_sessions' own single-table-
// with-status-lifecycle precedent (spec.md's Decisions). No `.references()`
// FK, matching this schema's dominant convention. `targetType`/`targetId`
// are both nullable together: `targetType: null` means "anything" (the
// same unscoped candidate pool gatherPushCandidates already produces), not
// a broken reference. `questionsAnswered`/`questionsCorrect` are running
// counters incremented as each existing single-gap probe endpoint answer
// resolves — no new per-answer table, unlike probe_session_questions.
export const studySessions = pgTable(
  "study_sessions",
  {
    id: text("id").primaryKey(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    plannedDurationMinutes: integer("planned_duration_minutes").notNull(),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    status: text("status").notNull().default("planned"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    questionsAnswered: integer("questions_answered").notNull().default(0),
    questionsCorrect: integer("questions_correct").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The schedule list (upcoming/missed) and the consistency rollup
    // (planned-vs-completed in a rolling window) both filter by status and
    // order by scheduledFor — the two hot reads this table has.
    index("study_sessions_status_scheduled_for_idx").on(table.status, table.scheduledFor),
  ],
);

// content-library (module 5) — one row per candidate duplicate pair the
// library's two-tier detection surfaces: exact normalized-URL matches
// (`matchKind: "url_match"`, `similarity: null` — there is no score, just a
// match) and embedding-similarity matches (`matchKind: "embedding_similarity"`,
// a real float). Sibling to subject_duplicate_suggestions above, same
// pending/acknowledged/dismissed lifecycle and same partial-unique
// concurrency guard, but deliberately reporting-only: resolving a suggestion
// here only ever moves `status`, never merges or deletes a `sources` row.
// `topics.sourceId` is a provenance link a declined liveness nudge depends on
// to make the right content dormant — auto-merging two source rows the way
// mergeSubjects does for subjects would silently orphan that link for any
// topic pointing at the "losing" source. No `.references()` FK, matching
// this schema's dominant convention.
//
// sourceAId/sourceBId store an UNORDERED pair, always in CANONICAL
// lexicographic order (sourceAId < sourceBId), same convention as
// subjectDuplicateSuggestions — this is what lets the plain two-column
// partial unique index below enforce "at most one pending row per pair"
// regardless of which source a caller names first.
export const sourceDuplicateSuggestions = pgTable(
  "source_duplicate_suggestions",
  {
    id: text("id").primaryKey(),
    sourceAId: text("source_a_id").notNull(),
    sourceBId: text("source_b_id").notNull(),
    similarity: real("similarity"),
    matchKind: text("match_kind").notNull(),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    // DB-level race guard, not just an app-level check-then-act guard —
    // mirrors subject_duplicate_suggestions_pending_pair_unique's identical
    // reasoning: a double-click on "scan for duplicates", or two browser
    // tabs, can both observe "no pending row yet" for the same pair before
    // either insert commits.
    uniqueIndex("source_duplicate_suggestions_pending_pair_unique")
      .on(table.sourceAId, table.sourceBId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

// milestones (module 6) — a one-time, un-losable fact: this curriculum or
// this Area (domain_nodes.kind = 'area') reached 100% mastered. Polymorphic
// over the two entity types, mirroring `liveness`'s identical
// entityType/entityId convention rather than doubling the repo/controller
// code path for a mechanically identical write. No `.references()` FK,
// matching this schema's dominant convention.
//
// `criteriaKey` is kept as an open string ("full_mastery" is the only value
// today), not a 2-value enum — mirrors domain_node_links.kind's same
// "stays open" precedent, so a future criteria type needs no migration.
//
// Never updated after insert and never deleted by any code path: a later
// structural change (a new topic added to an already-100%-mastered
// curriculum, a new curriculum mapped under an already-100%-mastered Area)
// can drop the LIVE percent back below 100, but the awarded milestone does
// not care — milestone.repo.ts's read path never re-derives from live
// percent for an already-awarded row, it only reads this table.
export const milestones = pgTable(
  "milestones",
  {
    id: text("id").primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    criteriaKey: text("criteria_key").notNull(),
    achievedAt: timestamp("achieved_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The concurrent-double-award guard: two tabs, or a retry, both
    // observing "not yet awarded" before either insert commits — same race
    // shape as lectures_topic_id_unique/subject_duplicate_suggestions_
    // pending_pair_unique. milestone.repo.ts catches the 23505 this raises
    // and treats it as a no-op, never a second row.
    uniqueIndex("milestones_entity_criteria_unique").on(
      table.entityType,
      table.entityId,
      table.criteriaKey,
    ),
  ],
);

// study-material-generation (module 7) — worked examples and analogies,
// requested per topic. One polymorphic table with a `kind` column, not two
// tables — mirrors learning_list_items.kind/notes.isHighlight's established
// single-table-multi-kind convention: one repo, one controller, one review
// pattern, two prompt branches. No `.references()` FK, matching this
// schema's dominant convention.
//
// Deliberately NO unique index on `topicId`, unlike `lectures_topic_id_
// unique` — "on demand" explicitly means re-requesting is allowed, a second
// worked example with a different angle is a new row, not an overwrite.
// History accumulates by design; unlike `notes`, this content is
// AI-generated and never counted as a debt, so there is no
// `.product/REJECTED.md` revision-log tension in letting rows pile up.
//
// `citations` is a flat jsonb array, not a split lecture_citations-style
// table — a worked example or analogy is a single body of text with a flat
// citation list, never multiple ordered sections the way a lecture is.
// Mirrors probe_session_questions.optionExplanations' existing
// jsonb $type<...>() precedent for a small structured array that doesn't
// need its own table.
export const studyMaterials = pgTable(
  "study_materials",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("generating"),
    body: text("body"),
    citations: jsonb("citations").$type<{ title: string; url: string }[]>(),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Non-unique — see the no-unique-index comment above. listStudyMaterials
    // reads every row for a topic, newest first, and rows are never deleted
    // (re-request accumulates a new row) — same growing-scan-and-sort hazard
    // domain_priority_suggestions_subject_created_at_idx exists to prevent.
    index("study_materials_topic_id_created_at_idx").on(table.topicId, table.createdAt.desc()),
  ],
);

export const modelComparisonRun = pgTable("model_comparison_run", {
  id: text("id").primaryKey(),
  excerpt: text("excerpt").notNull(),
  modelIds: jsonb("model_ids").$type<string[]>().notNull(),
  estimatedCostUsd: numeric("estimated_cost_usd", { precision: 10, scale: 6 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const modelComparisonResult = pgTable(
  "model_comparison_result",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    modelId: text("model_id").notNull(),
    status: text("status").notNull(),
    ms: integer("ms").notNull(),
    returned: integer("returned").notNull(),
    cards: jsonb("cards").$type<{ statement: string; question: string; answer: string; kind: string; quote: string }[]>().notNull(),
    dropped: jsonb("dropped").$type<string[]>().notNull(),
    error: text("error"),
    extractionRating: smallint("extraction_rating"),
    extractionNote: text("extraction_note"),
    gradedAt: timestamp("graded_at", { withTimezone: true }),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    actualCostUsd: numeric("actual_cost_usd", { precision: 10, scale: 6 }),
    estimatedCostUsd: numeric("estimated_cost_usd", { precision: 10, scale: 6 }),
  },
  (table) => [
    uniqueIndex("model_comparison_result_run_model_unique").on(table.runId, table.modelId),
    index("model_comparison_result_model_idx").on(table.modelId),
  ],
);

export const modelComparisonCardGrade = pgTable(
  "model_comparison_card_grade",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    modelId: text("model_id").notNull(),
    cardIndex: integer("card_index").notNull(),
    rating: smallint("rating"),
    wordingRating: smallint("wording_rating"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("model_comparison_card_grade_card_unique").on(table.runId, table.modelId, table.cardIndex),
  ],
);

export const subjectSuggestions = pgTable(
  "subject_suggestions",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    parentSubjectId: text("parent_subject_id"),
    proposedName: text("proposed_name").notNull(),
    reason: text("reason").notNull(),
    evidenceIds: jsonb("evidence_ids").$type<string[]>().notNull(),
    evidenceSamples: jsonb("evidence_samples").$type<string[]>().notNull(),
    evidenceCount: integer("evidence_count").notNull(),
    status: text("status").notNull().default("pending"),
    dedupeKey: text("dedupe_key").notNull(),
    createdSubjectId: text("created_subject_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("subject_suggestions_dedupe_key_unique").on(table.dedupeKey)],
);

export const subjectSuggestionRuns = pgTable("subject_suggestion_runs", {
  id: text("id").primaryKey(),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
  trigger: text("trigger").notNull(),
  calls: integer("calls").notNull(),
  created: integer("created").notNull(),
  poolSize: integer("pool_size").notNull(),
});

export const cardSubjectSuggestions = pgTable(
  "card_subject_suggestions",
  {
    id: text("id").primaryKey(),
    knowledgeBitId: text("knowledge_bit_id").notNull(),
    knowledgeSourceId: text("knowledge_source_id").notNull(),
    suggestedSubjectId: text("suggested_subject_id"),
    confidence: text("confidence"),
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("card_subject_suggestions_bit_unique").on(table.knowledgeBitId),
    index("card_subject_suggestions_status_idx").on(table.status, table.createdAt),
  ],
);

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [index("sessions_userId_idx").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("accounts_userId_idx").on(table.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const knowledgeBitChatMessages = pgTable(
  "knowledge_bit_chat_messages",
  {
    id: text("id").primaryKey(),
    knowledgeBitId: text("knowledge_bit_id").notNull(),
    seq: integer("seq").notNull(),
    role: text("role").$type<"user" | "assistant">().notNull(),
    text: text("text").notNull(),
    clientMessageId: text("client_message_id"),
    modelId: text("model_id"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    proposals: jsonb("proposals").$type<ChatQueueProposal[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    bitSeqUnique: uniqueIndex("knowledge_bit_chat_messages_bit_seq_unique").on(
      table.knowledgeBitId,
      table.seq,
    ),
    bitClientMessageUnique: uniqueIndex("knowledge_bit_chat_messages_bit_client_message_unique").on(
      table.knowledgeBitId,
      table.clientMessageId,
    ),
  }),
);

export const notionIngestionSources = pgTable("notion_ingestion_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  pageId: text("page_id").notNull().unique(),
  pageUrl: text("page_url").notNull(),
  subjectId: text("subject_id")
    .notNull()
    .references(() => subjects.id),
  pipeline: text("pipeline").notNull().default("meeting_phrases"),
  itemsPerRun: integer("items_per_run").notNull(),
  frequency: text("frequency").notNull(),
  removeAfterImport: boolean("remove_after_import").notNull().default(false),
  paused: boolean("paused").notNull().default(false),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notionIngestionRuns = pgTable("notion_ingestion_runs", {
  id: text("id").primaryKey(),
  sourceId: text("source_id")
    .notNull()
    .references(() => notionIngestionSources.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull(),
  status: text("status").notNull(),
  readCount: integer("read_count").notNull().default(0),
  imported: integer("imported").notNull().default(0),
  skippedExisting: integer("skipped_existing").notNull().default(0),
  ignored: integer("ignored").notNull().default(0),
  removed: integer("removed").notNull().default(0),
  removeFailed: integer("remove_failed").notNull().default(0),
  errorCode: text("error_code"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const connectorSecrets = pgTable("connector_secrets", {
  name: text("name").primaryKey(),
  ciphertext: text("ciphertext").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const knowledgeBitFusionModels = pgTable(
  "knowledge_bit_fusion_models",
  {
    bitId: text("bit_id")
      .notNull()
      .references(() => knowledgeBits.id, { onDelete: "cascade" }),
    modelId: text("model_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.bitId, table.modelId] })],
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  accounts: many(accounts),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, {
    fields: [accounts.userId],
    references: [users.id],
  }),
}));

export const ankiImportNotes = pgTable(
  "anki_import_notes",
  {
    id: text("id").primaryKey(),
    importId: text("import_id").notNull(),
    noteKey: text("note_key").notNull(),
    deck: text("deck").notNull(),
    rawText: text("raw_text").notNull(),
    position: integer("position").notNull(),
    status: text("status").notNull().default("staged"),
    sourceId: text("source_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    importNoteUnique: uniqueIndex("anki_import_notes_import_note_unique").on(
      table.importId,
      table.noteKey,
    ),
    importStatusPositionIdx: index("anki_import_notes_import_status_position_idx").on(
      table.importId,
      table.status,
      table.position,
    ),
  }),
);

export const synthesisMiningExaminedBits = pgTable(
  "synthesis_mining_examined_bits",
  {
    id: text("id").primaryKey(),
    bitId: text("bit_id").notNull(),
    runId: text("run_id").notNull(),
    clusterId: text("cluster_id"),
    outcome: text("outcome").notNull(),
    examinedAt: timestamp("examined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("synthesis_mining_examined_bits_bit_unique").on(table.bitId),
    index("synthesis_mining_examined_bits_run_idx").on(table.runId),
  ],
);

export const synthesisMiningClusters = pgTable(
  "synthesis_mining_clusters",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    subjectId: text("subject_id").notNull(),
    bitIds: jsonb("bit_ids").$type<string[]>().notNull(),
    evidenceBitIds: jsonb("evidence_bit_ids").$type<string[]>().notNull().default([]),
    evidenceLink: jsonb("evidence_link").$type<{ bitId: string; snippet: string }[]>(),
    outcome: text("outcome").notNull(),
    sourceId: text("source_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("synthesis_mining_clusters_run_idx").on(table.runId)],
);

export const importRuns = pgTable(
  "import_runs",
  {
    runId: text("run_id").primaryKey(),
    importer: text("importer").notNull().default("book-quotes"),
    trigger: text("trigger").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }).notNull(),
    outcome: text("outcome").notNull(),
    sites: jsonb("sites").$type<ImportRunSite[]>().notNull(),
    filed: integer("filed").notNull(),
    alreadyPresent: integer("already_present").notNull(),
    skipped: integer("skipped").notNull(),
    failed: integer("failed").notNull(),
    remainingUnfiled: integer("remaining_unfiled").notNull(),
    warnings: jsonb("warnings").$type<string[]>().notNull(),
    errorText: text("error_text"),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("import_runs_started_at_idx").on(table.startedAt)],
);
