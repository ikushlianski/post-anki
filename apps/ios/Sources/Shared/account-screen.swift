import PostAnkiAPI
import SwiftUI

struct AccountScreen: View {
    @State private var model = SignInGateModel()
    @State private var hasToken = TokenStore.read() != nil
    @State private var confirmingSignOut = false
    @State private var gamification: GamificationProfile?

    var body: some View {
        Form {
            if hasToken {
                Section {
                    Text("Signed in")
                        .foregroundStyle(.secondary)

                    Button("Sign out", role: .destructive) { confirmingSignOut = true }
                }

                if let gamification {
                    Section("Activity points") {
                        LabeledContent("Points today", value: gamification.todayPoints.formatted())
                        LabeledContent("Total points", value: gamification.player.totalPoints.formatted())
                        LabeledContent("Level", value: gamification.player.level.formatted())
                    }
                }
            } else {
                Section("Sign in to Post Anki") {
                    TextField("Email", text: $model.email)
                        #if os(iOS)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .textContentType(.username)
                        #endif
                        .autocorrectionDisabled()

                    SecureField("Password", text: $model.password)
                        #if os(iOS)
                        .textContentType(.password)
                        #endif
                        .submitLabel(.go)
                        .onSubmit { Task { await signIn() } }

                    Button("Sign in") { Task { await signIn() } }
                        .disabled(!model.canSubmit || model.isSigningIn)
                }

                if let errorMessage = model.errorMessage {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        #if os(macOS)
        .formStyle(.grouped)
        #endif
        .navigationTitle("Account")
        .task(id: hasToken) {
            gamification = nil
            if hasToken {
                let profile = try? await APIClient.gamificationProfile()
                if !Task.isCancelled { gamification = profile }
            }
        }
        .confirmationDialog("Sign out of this device?", isPresented: $confirmingSignOut) {
            Button("Sign out", role: .destructive) { Task { await signOut() } }
        }
    }

    private func signIn() async {
        await model.signIn()
        hasToken = TokenStore.read() != nil
    }

    private func signOut() async {
        await PasswordSignIn.signOut()
        await SignOutCleanup.run()
        try? TokenStore.clear()
        hasToken = false
        NotificationCenter.default.post(name: .postAnkiSettingsDidSave, object: nil)
    }
}
