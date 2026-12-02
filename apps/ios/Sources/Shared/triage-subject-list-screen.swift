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
    @State private var confirmingAll = false
    @State private var message: String?
    @State private var removedCount = 0
    @State private var serverTotal: Int?
    @State private var choices: [String: String] = [:]

    private var bits: [PendingReviewBit] {
        let all = sources.flatMap(\.bits)

        return newest ? all.sorted { ($0.createdAt ?? "", $0.id) > ($1.createdAt ?? "", $1.id) } : all
    }
    private var ready: [PendingReviewBit] { bits.filter { !$0.variants.isEmpty } }

    var body: some View {
        List {
            if loading {
                ProgressView()
            } else {
                if let message { Text(message) }

                if bits.isEmpty { Text("No pending items in this subject.") }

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

                if bits.count < max(0, (serverTotal ?? expectedCount) - removedCount) { Text("Only the first \(bits.count) pending items are shown.") }

                if ready.count > 200 { Text("Review fewer than 201 ready items at a time.") }

                if newest && (serverTotal ?? 0) - removedCount > 0 {
                    Button("Approve all pending (\(max(0, (serverTotal ?? 0) - removedCount))") { confirmingAll = true }
                        .disabled(busy)
                }

                if !ready.isEmpty {
                    Button("Approve displayed ready (\(ready.count))") { confirming = true }
                        .disabled(busy || ready.count > 200)
                }
            }
        }
        .navigationTitle(name)
        .task { await load() }
        .confirmationDialog("Approve all pending items, including those not shown?", isPresented: $confirmingAll) {
            Button("Approve all pending") { Task { await approveAllPending() } }
            Button("Cancel", role: .cancel) { }
        } message: {
            Text("Items needing manual review will remain pending.")
        }
        .confirmationDialog("Approve \(ready.count) ready items?", isPresented: $confirming) {
            Button("Approve") { Task { await approve() } }
            Button("Cancel", role: .cancel) { }
        } message: {
            Text("Items needing manual review will remain pending.")
        }
    }

    private func load() async {
        do {
            let page = try await APIClient.listPendingReviewPage(limit: nil, subjectId: subjectId, attention: false, newest: newest)
            sources = page.sources
            serverTotal = page.total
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

    private func approveAllPending() async {
        guard !busy else { return }

        busy = true
        defer { busy = false }

        do {
            let result = try await APIClient.approveAllPendingKnowledgeBits()
            let removed = Set(result.approved + result.skipped.filter { $0.reason == "already_decided" || $0.reason == "not_found" }.map(\.id))
            sources = sources.map { $0.withBits($0.bits.filter { !removed.contains($0.id) }) }
            removedCount += removed.count
            let manual = result.skipped.filter { $0.reason == "needs_manual_review" }.count
            message = "Approved \(result.approved.count). \(manual) need manual review; \(result.skipped.count - manual) other items skipped."
            await onChanged()
        } catch {
            message = "Couldn't approve pending items. Try again."
        }
    }

    private func approve() async {
        guard !busy else { return }

        busy = true
        defer { busy = false }

        do {
            let result = try await APIClient.approveKnowledgeBits(ids: ready.map(\.id))
            let removed = Set(result.approved + result.skipped.filter { $0.reason == "already_decided" || $0.reason == "not_found" }.map(\.id))
            sources = sources.map { $0.withBits($0.bits.filter { !removed.contains($0.id) }) }
            removedCount += removed.count
            let manual = result.skipped.filter { $0.reason == "needs_manual_review" }.count
            message = "Approved \(result.approved.count). \(manual) need manual review; \(result.skipped.count - manual) other items skipped."
            await onChanged()
        } catch {
            message = "Couldn't approve these items. Try again."
        }
    }
}
