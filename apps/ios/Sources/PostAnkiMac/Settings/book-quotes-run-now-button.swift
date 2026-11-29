import SwiftUI

struct BookQuotesRunNowButton: View {
    let model: BookQuotesRunNowModel

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                Button { Task { await model.press() } } label: {
                    Text(model.isBusy ? "Running…" : "Run import now")
                }
                .disabled(!model.canPress)
                .accessibilityIdentifier("run-import-now")

                if model.isBusy { ProgressView().controlSize(.small) }
            }

            if let message = messageText {
                Text(message).zoomFont(.footnote).foregroundStyle(messageStyle)
                    .accessibilityIdentifier("run-import-now-message")
            }
        }
        .task { await model.prepare() }
        .onDisappear { model.stopWatching() }
    }

    private var messageText: String? {
        switch model.state {
        case .idle, .starting, .running: nil
        case .notInstalled: BookQuotesRunNowModel.notInstalledMessage
        case .unavailable: BookQuotesRunNowModel.unavailableMessage
        case .failedToStart: BookQuotesRunNowModel.failedToStartMessage
        case .finished(let message, _): message
        }
    }

    private var messageStyle: Color {
        switch model.state {
        case .failedToStart: .red
        case .finished(_, let isError): isError ? .red : .secondary
        default: .secondary
        }
    }
}
