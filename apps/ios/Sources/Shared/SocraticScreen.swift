import PostAnkiAPI
import SwiftUI

struct SocraticScreen: View {
    let topicId: String
    let title: String
    @State private var model: SocraticModel
    @State private var confirmsRestart = false
    @State private var showsNextTopic = false

    init(topic: Topic) {
        self.init(topicId: topic.id, title: topic.title)
    }

    init(topicId: String, title: String) {
        self.topicId = topicId
        self.title = title
        _model = State(initialValue: SocraticModel(topicId: topicId))
    }

    var body: some View {
        Group {
            if let reason = model.blockedReason {
                ContentUnavailableView("Not available yet", systemImage: "lock", description: Text(reason))
            } else {
                dialogue
            }
        }
        .navigationTitle(title)
        .inlineNavigationTitle()
        .toolbar {
            if model.session != nil && !model.isFinished {
                ToolbarItem(placement: .primaryAction) {
                    Button("Finish") { Task { await model.finish() } }
                        .disabled(model.isSending)
                }
            }
        }
        .task { await model.start() }
        .sheet(isPresented: $model.showsSummary) {
            SocraticSummarySheet(summary: model.summary, nextTopic: model.nextTopic) {
                model.showsSummary = false
                showsNextTopic = true
            }
                .macSheetMinSize()
        }
        .navigationDestination(isPresented: $showsNextTopic) {
            if let next = model.nextTopic {
                SocraticScreen(topicId: next.topicId, title: next.title)
            }
        }
        .confirmationDialog("Start again?", isPresented: $confirmsRestart, titleVisibility: .visible) {
            Button("Start again", role: .destructive) {
                Task { await model.start(regenerate: true) }
            }
        } message: {
            Text("This closes the current dialogue and begins a new one.")
        }
    }

    private var dialogue: some View {
        VStack(spacing: 0) {
            List {
                if model.isStarting && model.messages.isEmpty {
                    ProgressView()
                }

                if model.total > 0 {
                    Text("\(model.covered)/\(model.total) concepts, maturity \(Int((model.maturity * 100).rounded()))%")
                        .zoomFont(.caption)
                        .foregroundStyle(.secondary)
                }

                ForEach(model.messages) { message in
                    VStack(alignment: .leading, spacing: 4) {
                        if let badge = SocraticProgressBadge.label(for: message.degree) {
                            Text(badge)
                                .zoomFont(.caption)
                                .foregroundStyle(.secondary)
                        }

                        ChatMessageRow(entry: message.entry, assistantLabel: "Mentor")
                    }
                }

                if model.showsCheckpoint {
                    checkpointCard
                }

                if model.allCovered {
                    Text("You've covered every concept in this topic.")
                        .foregroundStyle(.secondary)
                }

                if model.isFinished || model.allCovered {
                    Button("Start again") { confirmsRestart = true }
                }

                if let message = model.errorMessage {
                    Text(message).foregroundStyle(.red)

                    if !model.hasStarted {
                        Button("Try again") { Task { await model.start() } }
                    }
                }
            }

            if model.currentTurn != nil && !model.isFinished {
                Divider()

                ChatComposerBar(
                    draft: $model.draft,
                    placeholder: "Your answer…",
                    isSending: model.isSending,
                    lastReply: model.messages.last.flatMap { $0.role == .mentor ? $0.text : nil }
                ) {
                    Task { await model.send() }
                }
            }
        }
    }

    private var checkpointCard: some View {
        ZoomVStack(alignment: .leading, spacing: 8) {
            Text("Good checkpoint").zoomFont(.headline)

            if let concepts = model.checkpoint?.solidConcepts, !concepts.isEmpty {
                Text("Solid so far: " + concepts.joined(separator: ", "))
            }

            if let count = model.checkpoint?.exchangeCount {
                Text("\(count) exchanges").zoomFont(.caption).foregroundStyle(.secondary)
            }

            HStack {
                Button("Keep going") { model.showsCheckpoint = false }
                Button("Finish") { Task { await model.finish() } }
            }
            .buttonStyle(.bordered)
        }
    }
}

struct SocraticSummarySheet: View {
    let summary: SocraticSummary?
    var nextTopic: SocraticNextTopic?
    var onNextTopic: () -> Void = {}
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                if let summary {
                    Section("Topic") {
                        Text(summary.topicTitle)

                        if let depth = summary.depth {
                            Text("Depth: \(depth)").foregroundStyle(.secondary)
                        }
                    }

                    if !summary.solidConcepts.isEmpty {
                        Section("Solid concepts") {
                            ForEach(summary.solidConcepts, id: \.self) { Text($0) }
                        }
                    }

                    if let count = summary.reviewFiledCount, count > 0 {
                        Section { Text("\(count) sent for review") }
                    }

                    if let missed = summary.missedConcepts, !missed.isEmpty {
                        Section("Missed concepts") {
                            ForEach(missed, id: \.self) { Text($0) }
                        }
                    }

                    if let gap = summary.mostRecentGap {
                        Section("Most recent gap") { Text(gap.label) }
                    }

                    if let nextTopic {
                        Section {
                            Button("Next: \(nextTopic.title)") {
                                dismiss()
                                onNextTopic()
                            }
                        }
                    }
                } else {
                    Text("Session ended.")
                }
            }
            .navigationTitle("Summary")
            .inlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}

enum SocraticProgressBadge {
    static func label(for degree: String?) -> String? {
        switch degree {
        case "correct": "On track"
        case "slightly_wrong": "Partly there"
        case "mostly_wrong": "Not yet"
        default: nil
        }
    }
}
