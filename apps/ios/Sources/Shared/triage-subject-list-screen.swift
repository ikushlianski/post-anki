import PostAnkiAPI
import SwiftUI

struct TriageSubjectListScreen: View {
    let subjectId: String?
    let name: String
    let expectedCount: Int
    var newest = false
    let onChanged: () async -> Void
    @State private var sources: [PendingReviewSource] = []
    @State private var loading = true
    @State private var busy = false
    @State private var confirming = false
    @State private var message: String?
    @State private var removedCount = 0
    @State private var serverTotal: Int?
    @State private var choices: [String: String] = [:]

    private var bits: [PendingReviewBit] {
        let all = sources.flatMap(\.bits)

        return newest ? all.sorted { ($0.createdAt ?? "", $0.id) > ($1.createdAt ?? "", $1.id) } : all
    }
    private var pendingCount: Int { max(0, (serverTotal ?? expectedCount) - removedCount) }

    var body: some View {
        List {
            if loading {
                ProgressView()
            } else {
                if let message { Text(message) }

                if subjectId != nil, pendingCount > 0, serverTotal != nil || !bits.isEmpty {
                    Button {
                        confirming = true
                    } label: {
                        Label("Skip Triage and Accept", systemImage: "checkmark.circle")
                            .zoomFont(.headline)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                    .disabled(busy)
                    .accessibilityIdentifier("skip-triage-and-accept")
                    .listRowSeparator(.hidden)
                }

                if bits.isEmpty, pendingCount == 0 { Text("No pending items.") }

                ForEach(bits) { bit in
                    VStack(alignment: .leading, spacing: 8) {
                        if newest, let date = bit.createdAt { Text(date).zoomFont(.subheadline).foregroundStyle(.secondary) }

                        if bit.variants.isEmpty { Text("Questions are still being prepared.") }

                        ForEach(bit.variants) { variant in
                            PendingReviewVariantBlock(variant: variant)
                        }

                        if let example = bit.background, !example.isEmpty {
                            Text("Example: \(example)").foregroundStyle(.secondary)
                        }

                        if bit.offersSentenceChoice {
                            Picker("Choose an answer", selection: Binding(
                                get: { choices[bit.id] ?? "" },
                                set: { choices[bit.id] = $0.isEmpty ? nil : $0 }
                            )) {
                                Text("Choose an answer").tag("")
                                ForEach(bit.variants) { variant in
                                    Text(variant.answer).tag(variant.id)
                                }
                            }
                            .disabled(busy)
                        }

                        HStack {
                            Button("Reject") { Task { await decide(bit, approve: false) } }
                                .disabled(busy)
                            Button("Approve") { Task { await decide(bit, approve: true) } }
                                .disabled(busy || bit.variants.isEmpty || (bit.offersSentenceChoice && choices[bit.id] == nil))
                        }
                        .buttonStyle(.borderless)
                    }
                    .listRowSeparator(.hidden)
                }

                if bits.count < pendingCount { Text("Showing \(bits.count) of \(pendingCount) pending items.") }
            }
        }
        .navigationTitle(name)
        .task { await load() }
        .confirmationDialog("Accept all ready cards in \(name)?", isPresented: $confirming, titleVisibility: .visible) {
            Button("Accept ready cards") { Task { await acceptSubject() } }
            Button("Cancel", role: .cancel) { }
        } message: {
            Text("This includes cards from this subject outside the displayed list. Cards that still need a question or a manual choice stay pending.")
        }
    }

    private func load() async {
        do {
            let page = try await APIClient.listPendingReviewPage(limit: nil, subjectId: subjectId, attention: false, newest: newest)
            sources = page.sources
            serverTotal = page.total
            removedCount = 0
            loading = false
        } catch {
            loading = false
            message = "Couldn't load these items. Go back and try again."
        }
    }

    private func decide(_ bit: PendingReviewBit, approve: Bool) async {
        guard !busy else { return }

        let choice = choices[bit.id]
        guard !approve || !bit.offersSentenceChoice || choice != nil else { return }

        let snapshot = sources
        busy = true
        message = nil
        sources = sources.map { $0.withBits($0.bits.filter { $0.id != bit.id }) }
        defer { busy = false }

        do {
            if !approve {
                _ = try await APIClient.rejectKnowledgeBit(id: bit.id)
            } else if bit.offersSentenceChoice, let choice {
                _ = try await APIClient.triageKnowledgeBit(id: bit.id, keepVariantIds: [choice])
            } else {
                try await APIClient.approveKnowledgeBit(id: bit.id)
            }

            removedCount += 1
            await onChanged()
        } catch {
            sources = snapshot
            message = "Couldn't \(approve ? "approve" : "reject") this item. Try again."
        }
    }

    private func acceptSubject() async {
        guard let subjectId, !busy else { return }

        busy = true
        message = "Accepting ready cards…"
        defer { busy = false }

        guard await PendingDecisionQueue.shared.pendingIds().isEmpty else {
            message = "Wait for your triage decisions to sync, then try again."
            return
        }

        do {
            let result = try await APIClient.approvePendingKnowledgeBits(subjectId: subjectId)
            let removed = Set(result.approved + result.skipped.filter { $0.reason == "already_decided" || $0.reason == "not_found" }.map(\.id))
            sources = sources.map { $0.withBits($0.bits.filter { !removed.contains($0.id) }) }
            removedCount += removed.count
            let pending = result.skipped.filter { $0.reason == "no_variant" || $0.reason == "needs_manual_review" }.count
            let accepted = "Accepted \(CountLabel.text(result.approved.count, "card"))."
            await load()
            message = pending == 0 ? accepted : "\(accepted) \(CountLabel.text(pending, "card")) still pending."
            await onChanged()
        } catch {
            message = "Couldn't accept cards in this subject. Try again."
        }
    }
}
