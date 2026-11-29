import PostAnkiAPI
import SwiftUI

struct RunHistoryRow: View {
    let run: ImportRun
    let isOpen: Bool
    let onToggle: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button(action: onToggle) {
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(run.startedLabel()).zoomFont(.body.weight(.medium))
                        Text(run.summaryLine).zoomFont(.footnote).foregroundStyle(.secondary)
                    }

                    Spacer()
                    Text(run.outcomeLabel).foregroundStyle(outcomeColor)
                    Image(systemName: isOpen ? "chevron.up" : "chevron.down")
                        .foregroundStyle(.secondary)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("run-history-toggle-\(run.id)")

            if isOpen { RunHistoryDetails(run: run) }
        }
    }

    private var outcomeColor: Color {
        switch run.outcome {
        case "success": .green
        case "partial": .orange
        default: .red
        }
    }
}
