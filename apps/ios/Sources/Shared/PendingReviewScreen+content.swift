import PostAnkiAPI
import SwiftUI

extension PendingReviewScreen {
    #if os(iOS)
    func startTriage() async {
        if let stored = session.storedSession { focus.subjectFilter = stored.subjectId }

        if await session.start() { focusOpen = true }
    }

    func startFreshTriage(subjectId: String?) {
        Task {
            if await session.startFresh(subjectId: subjectId) {
                finishedSubjectId = nil
                focusOpen = true
            }
        }
    }
    #endif

    func startMacTriage(subjectId: String?) {
        Task {
            await triage.setScope(subjectId)
            await triage.recorder.begin(subjectId: subjectId)
            finishedSubjectId = nil
            macTriageStarted = true
        }
    }

    func leaveMacTriage(completed: Bool = false) {
        if completed { rememberFinishedSubject(triage.subjectFilter) }
        macTriageStarted = false
        triage.subjectFilter = nil
        model.scopeSubjectId = nil

        Task {
            await triage.settlePending()
            await triage.recorder.end(undecidedCount: triage.remaining)
            await model.load()
            await subjects.load()
        }
    }

    func rememberFinishedSubject(_ subjectId: String?) {
        finishedSubjectId = subjectId
        finishedSubjectOrder = subjects.rows.map(\.subjectId)
    }

    var showsTriage: Bool {
        #if os(iOS)
        return focusOpen
        #else
        return layout == .triage && !model.sources.isEmpty
        #endif
    }

    var visibleSources: [PendingReviewSource] {
        #if os(iOS)
        return PendingReviewInboxScope.visibleSources(model.sources, subjectId: focus.subjectFilter, resumed: session.storedSession)
        #else
        return model.sources
        #endif
    }

    var isMac: Bool {
        #if os(macOS)
        return true
        #else
        return false
        #endif
    }

    @ViewBuilder
    var layoutToggle: some View {
        #if os(macOS)
        Picker("Layout", selection: $layout) {
            ForEach(PendingReviewLayout.allCases) { Text($0.rawValue).tag($0) }
        }
        .pickerStyle(.segmented)
        #else
        Button(layout == .list ? "Triage" : "List") {
            layout = layout == .list ? .triage : .list
        }
        #endif
    }

    @ViewBuilder
    var recentReview: some View {
        Section {
            NavigationLink {
                TriageSubjectListScreen(subjectId: nil, name: "Latest items", expectedCount: subjects.totalPending, newest: true) {
                    await model.load()
                    await subjects.load()
                }
            } label: {
                Label("Latest items", systemImage: "clock.arrow.circlepath")
                    .zoomFont(.headline)
            }
            .listRowSeparator(.hidden)
        }
    }

    var isEmptyState: Bool {
        model.hasLoaded && model.sources.isEmpty && model.attentionNotices.isEmpty
    }

    @ViewBuilder
    var content: some View {
        if !model.hasLoaded && model.errorMessage == nil {
            ProgressView()
        } else if !model.hasLoaded, let message = model.errorMessage {
            #if os(macOS)
            MacLoadStateView(failure: model.failureKind ?? .other) { Task { await model.load() } }
            #else
            ContentUnavailableView {
                Label("Couldn't load", systemImage: "exclamationmark.triangle")
            } description: {
                Text(message)
            } actions: {
                Button("Try again") { Task { await model.load() } }
            }
            #endif
        } else if isEmptyState {
            #if os(macOS)
            ContentUnavailableView {
                Label("Nothing to review", systemImage: "checkmark.seal")
            } description: {
                Text(TriageText.emptyHint)
            }
            #else
            ContentUnavailableView {
                Label("Nothing to review", systemImage: "checkmark.seal")
            } description: {
                Text(TriageText.emptyHint)
            } actions: {
                ChatQueueLink()

                if model.counts.inboxCount > 0 { TriageInboxLink(count: model.counts.inboxCount) }
            }
            #endif
        } else if showsTriage && isMac && !macTriageStarted {
            List {
                recentReview
                nextTriageSubject
                TriageSubjectsSection(
                    model: subjects,
                    onReviewChanged: { await model.load(); await subjects.load() },
                    onPick: { startMacTriage(subjectId: $0) },
                    onTriageAll: { startMacTriage(subjectId: nil) }
                )
            }
            .refreshable { await subjects.load() }
        } else if showsTriage && isMac {
            PendingReviewTriageView(
                model: triage,
                editingBit: $editingBit,
                onBackToSubjects: { leaveMacTriage() }
            )
                .saveFailurePrompt(
                    triage.saveFailure,
                    onRetry: { Task { await triage.retryFailedSave() } },
                    onSkip: { Task { await triage.skipFailedSave() } }
                )
        } else {
            List {
                recentReview
                nextTriageSubject
                #if os(iOS)
                if !model.sources.isEmpty {
                    TriageEntrySection(
                        stored: session.storedSession,
                        subjects: subjects,
                        sources: model.sources,
                        isStarting: session.busy,
                        startError: session.error,
                        onResume: { Task { await startTriage() } },
                        onReviewChanged: { await model.load(); await subjects.load() },
                        onPick: { startFreshTriage(subjectId: $0) }
                    )
                }
                #endif

                if !model.attentionNotices.isEmpty {
                    AttentionBlock(
                        notices: model.attentionNotices,
                        coordinator: retries,
                        onDiscard: { await model.discardNote(sourceId: $0) }
                    )
                }

                #if os(iOS)
                Section { ChatQueueLink() }

                if model.counts.inboxCount > 0 {
                    Section { TriageInboxLink(count: model.counts.inboxCount) }
                }
                #endif

                if let message = model.errorMessage {
                    Text(message)
                        .zoomFont(.caption)
                        .foregroundStyle(.red)
                }

                if let notice = model.notice {
                    Text(notice)
                        .zoomFont(.caption)
                        .foregroundStyle(.secondary)
                }

                #if os(iOS)
                collapsibleItems
                #else
                itemSections
                #endif
            }
            .refreshable {
                await model.load()
                await subjects.load()
            }
        }
    }

    @ViewBuilder
    private var nextTriageSubject: some View {
        if let finishedSubjectId, let next = subjects.nextSubject(after: finishedSubjectId, in: finishedSubjectOrder) {
            Section {
                Button {
                    #if os(iOS)
                    startFreshTriage(subjectId: next.subjectId)
                    #else
                    startMacTriage(subjectId: next.subjectId)
                    #endif
                } label: {
                    Label("Triage next: \(next.path)", systemImage: "arrow.right.circle")
                        .zoomFont(.headline)
                }
                .accessibilityIdentifier("triage-next-subject")
            }
        }
    }
}
