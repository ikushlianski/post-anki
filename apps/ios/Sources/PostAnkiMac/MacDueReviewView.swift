import PostAnkiAPI
import SwiftUI

struct MacDueReviewView: View {
    @Environment(\.zoomScale) private var zoomScale

    private var zoom: CGFloat { CGFloat(zoomScale) }

    @State private var model: DueReviewModel
    @State private var editRoute: DueReviewEditRoute?
    private let title: String

    init(scope: DueReviewScope? = nil, aheadDays: Int = 0) {
        _model = State(initialValue: DueReviewModel(scope: scope, aheadDays: aheadDays))
        title = scope?.title ?? "Review"
    }

    private var showsCounts: Bool {
        model.state == .card || model.state == .empty
    }

    var body: some View {
        VStack(spacing: 0) {
            if showsCounts, let counts = model.remainingCounts {
                ReviewCountsStrip(counts: counts)
                    .zoomPadding(.horizontal)
                    .zoomPadding(.top, 8)
            }

            if showsCounts, let text = GoalStreak.footnote(goal: model.dailyGoal, streak: model.goalStreak) {
                Text(text)
                    .zoomFont(.footnote)
                    .foregroundStyle(.secondary)
                    .monospacedDigit()
                    .zoomPadding(.top, 4)
            }

            content
        }
        .navigationTitle(model.aheadLabel ?? title)
        .toolbar {
            toolbarContent
        }
        .saveFailurePrompt(
            model.saveFailure,
            onRetry: { Task { await model.retryFailedSave() } },
            onSkip: { Task { await model.skipFailedSave() } }
        )
        .sheet(item: $editRoute) { route in
            DueReviewEditSheet(model: model, route: route) { editRoute = nil }
            .frame(minWidth: 420 * zoom, minHeight: 360 * zoom)
        }
        .dueReviewChatSheet(model: model)
        .dueReviewMoveSheet(model: model)
        .dueReviewCardToolSheets(model: model)
        .task { await model.loadIfNeeded() }
    }

    private var content: some View {
        Group {
            switch model.state {
            case .loading:
                ProgressView("Loading cards...")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            case .card:
                MacDueReviewCardView(model: model)
            case .empty:
                DueReviewEmptyView(model: model)
            case .error(let message):
                MacLoadStateView(failure: .other, detail: message) { Task { await model.load() } }
            case .unauthorized:
                MacLoadStateView(failure: .unauthorized) { Task { await model.load() } }
            }
        }
    }

    @ToolbarContentBuilder
    private var toolbarContent: some ToolbarContent {
        ToolbarItem {
            MacReloadButton(isDisabled: model.isGrading || model.state == .loading) { Task { await model.load() } }
                .help("Reload cards (Command-R)")
        }

        if model.scope == nil {
            ToolbarItem {
                DueReviewRepeatOnlyToggle(model: model)
                    .help("Show only cards you have studied before")
            }
        }

        ToolbarItem {
            DueReviewShuffleButton(model: model)
                .help("Shuffle the cards you have not answered yet")
        }

        if model.state == .card, !model.isGrading, let card = model.current {
            ToolbarItem {
                DueReviewCardControlsMenu(model: model) {
                    Task { editRoute = await model.editRoute(for: card) }
                }
                .help("Edit, copy, share, chat, move, bury or suspend this card")
            }
        }

        if model.lastGraded != nil, model.state == .card || model.state == .empty || model.state == .loading || model.isErrorState {
            ToolbarItem {
                Button {
                    Task { await model.undo() }
                } label: {
                    Label("Undo", systemImage: "arrow.uturn.backward")
                }
                .keyboardShortcut("z", modifiers: .command)
                .disabled(model.isGrading || model.state == .loading)
                .help("Undo the last grade (Command-Z)")
            }
        }
    }
}

private struct MacDueReviewCardView: View {
    let model: DueReviewModel
    @FocusState private var isCardFocused: Bool
    @State private var knownConfirmationVariantId: String?

    var body: some View {
        ScrollView {
            if let card = model.current {
                DueReviewCardBody(
                    model: model,
                    card: card,
                    showsKeyHints: true,
                    showsKnown: true,
                    showsProgress: true,
                    answerInput: { EmptyView() },
                    revealedFooter: {
                        Text("← grades Again. →, Space, and Return grade Good. 1–4 choose a grade. C chats. S suspends. K marks as known. ↑ asks for confirmation first.")
                            .zoomFont(.footnote)
                            .foregroundStyle(.secondary)
                    },
                    unrevealed: {
                        ZoomVStack(alignment: .leading, spacing: 8) {
                            Button("Show answer") { model.reveal() }
                                .buttonStyle(.borderedProminent)
                                .help("Show the answer (Space, Return, ←, or →)")

                            Text("Press Space, Return, ←, or → to show the answer. C chats. S suspends. K marks as known. ↑ asks for confirmation first.")
                                .zoomFont(.footnote)
                                .foregroundStyle(.secondary)
                        }
                    }
                )
            }
        }
        .focusable()
        .focusEffectDisabled()
        .focused($isCardFocused)
        .onReviewConfirmKey(isOverlayShown: { model.chatCard != nil || knownConfirmationVariantId != nil }) {
            model.handleConfirmKey()
        }
        .onKeyPress(keys: [.leftArrow, .rightArrow, .upArrow], phases: .down) { press in
            let modifiers: EventModifiers = [.command, .control, .option, .shift]
            guard press.modifiers.intersection(modifiers).isEmpty, model.chatCard == nil,
                  knownConfirmationVariantId == nil else { return .ignored }

            if press.key == .upArrow {
                guard !model.isGrading, let card = model.current, !card.isRehearsal else { return .ignored }

                knownConfirmationVariantId = card.variantId

                return .handled
            }

            return model.handleConfirmKey(press.key == .leftArrow ? .again : .good) ? .handled : .ignored
        }
        .alert(
            "Mark this card as already known?",
            isPresented: Binding(
                get: { knownConfirmationVariantId != nil },
                set: { if !$0 { knownConfirmationVariantId = nil } }
            ),
            presenting: knownConfirmationVariantId
        ) { variantId in
            Button("Mark as Known") {
                Task { await model.markCurrentKnown(matchingVariantId: variantId) }
            }
            Button("Cancel", role: .cancel) {}
        } message: { _ in
            Text("This card will move out of your current review queue for 6 to 12 months.")
        }
        .onKeyPress(characters: CharacterSet(charactersIn: "sS")) { press in
            guard press.modifiers.isEmpty || press.modifiers == .shift, !model.isGrading else { return .ignored }

            Task { await model.suspendCurrent() }

            return .handled
        }
        .onKeyPress(characters: CharacterSet(charactersIn: "kK")) { press in
            guard press.modifiers.isEmpty || press.modifiers == .shift, !model.isGrading else { return .ignored }

            Task { await model.markCurrentKnown() }

            return .handled
        }
        .onKeyPress(characters: CharacterSet(charactersIn: "cC")) { press in
            guard press.modifiers.isEmpty || press.modifiers == .shift,
                  !model.isGrading,
                  model.chatCard == nil,
                  let card = model.current else { return .ignored }

            model.chatCard = card

            return .handled
        }
        .onAppear { isCardFocused = true }
        .onChange(of: model.current?.id) { isCardFocused = true }
        .onChange(of: model.chatCard == nil) { _, closed in
            if closed { isCardFocused = true }
        }
    }
}
