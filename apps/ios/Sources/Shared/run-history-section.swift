import PostAnkiAPI
import SwiftUI

struct RunHistorySection: View {
    let model: RunHistoryModel
    var action: AnyView?

    static var startsFromMacLine: String? {
        #if os(iOS)
        "Import runs start from the Mac app. This list is read-only."
        #else
        nil
        #endif
    }

    var body: some View {
        Section {
            if let line = Self.startsFromMacLine {
                Text(line).zoomFont(.footnote).foregroundStyle(.secondary)
                    .accessibilityIdentifier("run-history-mac-line")
            }

            if let action { action }

            if let message = model.errorMessage {
                Text(message).foregroundStyle(.red)
                    .accessibilityIdentifier("run-history-error")
            }

            if model.showsEmptyState {
                Text(RunHistoryModel.emptyMessage).zoomFont(.footnote).foregroundStyle(.secondary)
                    .accessibilityIdentifier("run-history-empty")
            }

            ForEach(model.runs) { run in
                RunHistoryRow(run: run, isOpen: model.openRunId == run.id) { model.toggle(run) }
            }
        } header: {
            Text("Book quotes import runs")
        }
        .task { await model.load() }
    }
}
