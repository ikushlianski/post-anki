import PostAnkiAPI
import SwiftUI

struct RunHistoryDetails: View {
    let run: ImportRun

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("\(run.triggerLabel) · \(run.startedLabel()) to \(run.endedLabel())")
                .foregroundStyle(.secondary)
            Text(run.countsLine)

            ForEach(Array(run.sites.enumerated()), id: \.offset) { _, site in
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(site.site): \(site.ok ? "worked" : "did not work"), \(site.fetched) fetched")

                    if let error = site.error {
                        Text(error).foregroundStyle(.red)
                    }
                }
            }

            ForEach(Array(run.warnings.enumerated()), id: \.offset) { _, warning in
                Text("Warning: \(warning)").foregroundStyle(.orange)
            }

            if let errorText = run.errorText {
                Text(errorText).foregroundStyle(.red)
            }
        }
        .zoomFont(.footnote)
        .textSelection(.enabled)
        .accessibilityIdentifier("run-history-details-\(run.id)")
    }
}
