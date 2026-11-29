import PostAnkiAPI
import SwiftUI

struct AdminSettingsScreen: View {
    @State private var model: AdminSettingsModel
    @State private var draftCards = AdminSettingsLimits.defaultNewCardsPerDay
    @State private var cardsTask: Task<Void, Never>?
    @State private var draftReviews = AdminSettingsLimits.defaultMaxReviewsPerDay
    @State private var reviewsTask: Task<Void, Never>?

    @State private var history: RunHistoryModel
    private let historyAction: AnyView?

    init(
        model: AdminSettingsModel = AdminSettingsModel(),
        history: RunHistoryModel = RunHistoryModel(),
        historyAction: AnyView? = nil
    ) {
        _model = State(initialValue: model)
        _history = State(initialValue: history)
        self.historyAction = historyAction
    }

    var body: some View {
        Form {
            if let errorMessage = model.errorMessage {
                Section {
                    Text(errorMessage).foregroundStyle(.red)
                    Button("Try again") { Task { await model.load() } }
                }
            } else if model.settings == nil {
                ProgressView()
            } else {
                settingsSections
            }

            RunHistorySection(model: history, action: historyAction)

            ApiKeysSection()
        }
        .zoomFont(.body)
        #if os(macOS)
        .formStyle(.grouped)
        #endif
        .navigationTitle("Admin settings")
        .refreshable {
            async let settings: Void = model.load()
            async let runs: Void = history.load()

            _ = await (settings, runs)
        }
        .task {
            await model.load()
            draftCards = model.newCardsPerDay
            draftReviews = model.maxReviewsPerDay
        }
    }

    @ViewBuilder
    private var settingsSections: some View {
        Section {
            Picker("Model tier", selection: tierBinding) {
                ForEach(AdminModelTier.all) { Text($0.label).tag($0.id) }
            }
        } footer: {
            footer(
                "Global default model cost tier for every AI call that has no subject or curriculum override.",
                field: .modelTier
            )
        }

        Section {
            Picker("Knowledge item model", selection: itemModelBinding) {
                ForEach(AdminExtractionModel.all) { Text($0.label).tag($0.id) }
            }

            if let selected = AdminExtractionModel.all.first(where: { $0.id == model.knowledgeItemModelId }) {
                Text(selected.priceText).zoomFont(.footnote).foregroundStyle(.secondary)
                Text(selected.note).zoomFont(.footnote).foregroundStyle(.secondary)
            }
        } footer: {
            footer(
                "Model for detecting knowledge items and writing their questions and cards. Applies from the next run. Prices checked \(AdminExtractionModel.pricesCheckedOn).",
                field: .knowledgeItemModel
            )
        }

        FusionSettingsSection(model: model)

        Section {
            Stepper(value: cardsBinding, in: AdminSettingsLimits.newCardsPerDay) {
                LabeledContent("New cards per day", value: "\(draftCards)")
            }
        } footer: {
            footer(
                "Most new cards shown in a day, from 1 to 200. Reviews that are due are not limited.",
                field: .newCardsPerDay
            )
        }

        Section {
            Stepper(value: reviewsBinding, in: AdminSettingsLimits.maxReviewsPerDay, step: 10) {
                LabeledContent("Reviews per day", value: draftReviews == 0 ? "Unlimited" : "\(draftReviews)")
            }
        } footer: {
            footer(
                "Most reviews in a day before the session says you are done for today. 0 means unlimited. You can still review ahead.",
                field: .maxReviewsPerDay
            )
        }

        Section {
            Toggle("Mix new cards with cards I've already seen", isOn: mixBinding)
            } footer: {
            footer(
                "On: new cards are shown in between the cards you have already seen. Off: new cards come in a separate block.",
                field: .mixNewWithDue
            )
        }

        Section {
            Toggle("Triage new cards before studying", isOn: triageBinding)
            } footer: {
            footer(
                "Off: new cards go straight into their subject and can be studied at once. On: each new card waits in Triage until you approve it.",
                field: .triageEnabled
            )
        }
    }

    private func footer(_ text: String, field: AdminSettingField) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(text)

            if model.hasFailed(field) {
                Text("Couldn't save").foregroundStyle(.red)
            }
        }
    }

    private var tierBinding: Binding<String> {
        Binding(
            get: { model.modelTier },
            set: { model.setModelTier($0) }
        )
    }

    private var itemModelBinding: Binding<String> {
        Binding(
            get: { model.knowledgeItemModelId },
            set: { model.setKnowledgeItemModel($0) }
        )
    }

    private var mixBinding: Binding<Bool> {
        Binding(
            get: { model.mixNewWithDue },
            set: { model.setMixNewWithDue($0) }
        )
    }

    private var triageBinding: Binding<Bool> {
        Binding(
            get: { model.triageEnabled },
            set: { value in
                model.setTriageEnabled(value)

                Task {
                    await model.settle()
                    await PendingReviewCountStore.shared.refresh()
                }
            }
        )
    }

    private var reviewsBinding: Binding<Int> {
        Binding(
            get: { draftReviews },
            set: { value in
                draftReviews = value
                reviewsTask?.cancel()
                reviewsTask = Task {
                    try? await Task.sleep(for: .milliseconds(600))

                    guard !Task.isCancelled else { return }

                    model.setMaxReviewsPerDay(value)
                    await model.settle()

                    guard !Task.isCancelled else { return }

                    draftReviews = model.maxReviewsPerDay
                }
            }
        )
    }

    private var cardsBinding: Binding<Int> {
        Binding(
            get: { draftCards },
            set: { value in
                draftCards = value
                cardsTask?.cancel()
                cardsTask = Task {
                    try? await Task.sleep(for: .milliseconds(600))

                    guard !Task.isCancelled else { return }

                    model.setNewCardsPerDay(value)
                    await model.settle()

                    guard !Task.isCancelled else { return }

                    draftCards = model.newCardsPerDay
                }
            }
        )
    }
}
