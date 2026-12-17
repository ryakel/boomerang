import Foundation
import Capacitor
import BoomerangKit
import WidgetKit
import LocalAuthentication
import Security
import UIKit

// Bridges connection credentials from the WebView's JS into native shared
// storage, so Swift-side surfaces that run OUTSIDE the WebView process — the
// Share Extension, App Intents, native APNs — can use the same credentials
// without the user entering them twice.
//
// Storage split (BoomerangKit):
//   - base URL            → App Group UserDefaults (not a secret)
//   - legacy API token    → Keychain (migrated out of the plaintext defaults)
//   - device token pair   → Keychain (auth Phase A; WebView mirrors on change)
//
// The WebView owns the source of truth AND the refresh dance — see the
// invariant in SharedCredentials.swift: native code never rotates the pair.
// This class only stores what JS hands it; it never invents config.
//
// The App Group identifier resolves from Info.plist (BoomerangAppGroup <- the
// BOOMERANG_APP_GROUP build setting) inside BoomerangKit — never hardcoded.

@objc(BoomerangNative)
public class BoomerangNative: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BoomerangNative"
    public let jsName = "BoomerangNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setSharedConfig", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSharedConfig", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setDeviceTokens", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getDeviceTokens", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearDeviceTokens", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "runAppAttest", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWidgetSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hasWidgetToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWidgetToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "privateStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "privateStoreKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "privateReadKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "privateSetActive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "privatePrint", returnType: CAPPluginReturnPromise)
    ]

    // Private notes (BOOM-69). All five are read and written on the main
    // thread only.
    private var privateActive = false          // a private screen is showing
    private var privateCover: UIView?          // what the app switcher sees instead
    private var privateCoverHeld = false       // the app went to the background under the cover
    private var privateLockOwed = false        // sent privateLock; the screens haven't locked yet
    private var privatePrinting = false        // the print sheet is up

    // The app uses the scene lifecycle, so the app delegate's background
    // callbacks are not a reliable signal. These notifications are.
    override public func load() {
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(privateWillResignActive),
                           name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(privateDidEnterBackground),
                           name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(privateDidBecomeActive),
                           name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    @objc func setSharedConfig(_ call: CAPPluginCall) {
        if let base = call.getString("base") {
            BoomerangShared.setApiBase(base)
        }
        if let token = call.getString("token") {
            SharedCredentials.setLegacyToken(token)
        }
        call.resolve(["stored": true])
    }

    @objc func getSharedConfig(_ call: CAPPluginCall) {
        call.resolve([
            "base": BoomerangShared.apiBase,
            "token": SharedCredentials.legacyToken
        ])
    }

    // Mirror of the WebView's device pair (auth Phase A). JS calls this on
    // every enroll/rotate so extensions always hold a live access token, and
    // so the pair survives WebView storage eviction (getDeviceTokens is the
    // recovery path on boot).
    @objc func setDeviceTokens(_ call: CAPPluginCall) {
        let pair = DevicePair(
            device_id: call.getString("device_id") ?? "",
            access_token: call.getString("access_token") ?? "",
            refresh_token: call.getString("refresh_token") ?? "",
            access_expires: call.getDouble("access_expires") ?? 0
        )
        guard !pair.access_token.isEmpty, !pair.refresh_token.isEmpty else {
            // An empty mirror must never clobber a stored pair — explicit
            // clears go through clearDeviceTokens.
            call.resolve(["stored": false])
            return
        }
        SharedCredentials.setDevicePair(pair)
        call.resolve(["stored": true])
    }

    @objc func getDeviceTokens(_ call: CAPPluginCall) {
        guard let pair = SharedCredentials.devicePair else {
            call.resolve(["present": false])
            return
        }
        call.resolve([
            "present": true,
            "device_id": pair.device_id,
            "access_token": pair.access_token,
            "refresh_token": pair.refresh_token,
            "access_expires": pair.access_expires
        ])
    }

    @objc func clearDeviceTokens(_ call: CAPPluginCall) {
        SharedCredentials.clearDevicePair()
        call.resolve(["cleared": true])
    }

    // The Today widget's snapshot (BOOM-61). JS builds it (src/widgetSnapshot.js)
    // and hands it over as a JSON string; this writes it into the App Group
    // container, where the widget extension reads it, then asks WidgetKit to
    // redraw. No credentials, no network: the widget only ever reads this file.
    @objc func setWidgetSnapshot(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let data = json.data(using: .utf8),
              (try? JSONSerialization.jsonObject(with: data)) != nil else {
            call.reject("Widget snapshot must be a JSON string.")
            return
        }
        guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: BoomerangShared.appGroupId) else {
            call.reject("App Group container unavailable.")
            return
        }
        do {
            try data.write(to: dir.appendingPathComponent("widget-today.json"), options: .atomic)
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve(["stored": true])
        } catch {
            call.reject("Could not save the widget snapshot: \(error.localizedDescription)")
        }
    }

    // The Today widget's own read-only token (BOOM-64), minted by the server
    // for GET /api/widget/today and kept in the shared Keychain, where the
    // widget extension reads it on each refresh. It is not the device pair:
    // the widget never touches that, and this token can do nothing else.
    @objc func hasWidgetToken(_ call: CAPPluginCall) {
        call.resolve(["present": !(BoomKeychain.get("widget_token") ?? "").isEmpty])
    }

    @objc func setWidgetToken(_ call: CAPPluginCall) {
        guard let token = call.getString("token"), token.hasPrefix("bwt_") else {
            call.reject("Not a widget token.")
            return
        }
        let ok = BoomKeychain.set("widget_token", token)
        if ok { WidgetCenter.shared.reloadAllTimelines() }
        call.resolve(["stored": ok])
    }

    // Phase B native half: run the DCAppAttest flow against the server. With
    // the server's verifier still a 501 stub, outcome "server_pending" is the
    // success signal that the native side works end-to-end on this device.
    @objc func runAppAttest(_ call: CAPPluginCall) {
        Task {
            let outcome = await AppAttestClient.run()
            call.resolve([
                "outcome": outcome.label,
                "detail": outcome.detail
            ])
        }
    }

    // MARK: - Private notes (BOOM-69, wiki/Private-Notes.md)
    //
    // The phone's half of the second lock. The key is minted by the server and
    // kept here in a Keychain item that only Face ID or the passcode releases.
    // This code stores it, hands it back after a successful prompt, tells the
    // screens to lock when the app leaves the foreground, and covers the app
    // in the app switcher. It never logs the key and never sends it anywhere:
    // the web layer trades it for a short pass.

    // Never prompts. `available` tells the screens this build has these calls,
    // so an older build simply doesn't offer private notes.
    @objc func privateStatus(_ call: CAPPluginCall) {
        call.resolve([
            "available": true,
            "hasKey": PrivateKeyStore.exists(),
            "passcodeSet": PrivateKeyStore.deviceHasPasscode()
        ])
    }

    @objc func privateStoreKey(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), key.hasPrefix("bpk_") else {
            call.reject("Not a private notes key.", "bad_key")
            return
        }
        let status = PrivateKeyStore.store(key)
        if status == errSecSuccess {
            call.resolve(["stored": true])
        } else {
            call.reject("Could not save the key on this iPhone. A passcode must be set.", "keychain_\(status)")
        }
    }

    // Shows Face ID (or the passcode) and resolves with the key. The Keychain
    // read blocks while the prompt is up, so it runs off the main thread.
    @objc func privateReadKey(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Open private notes"
        DispatchQueue.global(qos: .userInitiated).async {
            let (key, status) = PrivateKeyStore.read(reason: reason)
            if let key = key {
                call.resolve(["key": key])
            } else if status == errSecItemNotFound {
                call.reject("No key on this iPhone.", "no_key")
            } else if status == errSecUserCanceled {
                call.reject("Cancelled.", "cancelled")
            } else {
                call.reject("Could not unlock.", "keychain_\(status)")
            }
        }
    }

    // The screens say when a private screen is showing. Turning it off never
    // lifts the cover while the app is out of the foreground.
    @objc func privateSetActive(_ call: CAPPluginCall) {
        let active = call.getBool("active") ?? false
        DispatchQueue.main.async {
            self.privateActive = active
            if !active {
                let owed = self.privateLockOwed
                self.privateLockOwed = false
                if owed, self.privateCover != nil,
                   UIApplication.shared.applicationState == .active {
                    // The screens have locked after coming back. Give the web
                    // view a moment to draw the locked screen, then uncover.
                    self.privateLiftCover(after: 0.2)
                }
            }
            call.resolve(["active": active])
        }
    }

    // Opens the iOS print sheet for the export. The job name is what a print
    // queue and a saved PDF show, so the caller keeps it neutral.
    @objc func privatePrint(_ call: CAPPluginCall) {
        guard let html = call.getString("html"), !html.isEmpty else {
            call.reject("Nothing to print.", "empty")
            return
        }
        let jobName = call.getString("jobName") ?? "Notes"
        DispatchQueue.main.async {
            // One sheet at a time, so the background handler always knows
            // whether there is a preview to close.
            if self.privatePrinting {
                call.reject("Already printing.", "busy")
                return
            }
            let printer = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = jobName
            printer.printInfo = info
            printer.printFormatter = UIMarkupTextPrintFormatter(markupText: html)
            var answered = false
            self.privatePrinting = true
            let shown = printer.present(animated: true) { [weak self] _, completed, _ in
                self?.privatePrinting = false
                if answered { return }
                answered = true
                call.resolve(["completed": completed])
            }
            if !shown && !answered {
                answered = true
                self.privatePrinting = false
                call.reject("Printing isn't available on this iPhone.", "unavailable")
            }
        }
    }

    // Control Center, a banner, the app switcher and the Face ID sheet all
    // land here. None of them locks; a private screen is only covered.
    @objc private func privateWillResignActive() {
        if privateActive { privateShowCover() }
    }

    // The lock. The screens also watch for this themselves, but a web view
    // can be suspended before its own event runs; this one is delivered when
    // it wakes, before anything is drawn.
    @objc private func privateDidEnterBackground() {
        if privateActive {
            privateShowCover()
            privateLockOwed = true
        }
        if privateCover != nil { privateCoverHeld = true }
        if privatePrinting {
            // The print preview shows the export. Don't leave it up.
            UIPrintInteractionController.shared.dismiss(animated: false)
        }
        if privateCover != nil {
            // The keyboard is a window of its own, above the cover, and its
            // suggestion bar can show words from the note. Put it away.
            bridge?.viewController?.view.endEditing(true)
        }
        notifyListeners("privateLock", data: [:])
    }

    @objc private func privateDidBecomeActive() {
        guard privateCover != nil else { return }
        if privateLockOwed {
            // The screens haven't locked yet. Say it again, in case the
            // first one was lost while the web view slept. privateSetActive(false)
            // lifts the cover when they lock; this is the limit on waiting.
            // Asked of privateLockOwed, not privateActive: a quick Face ID on
            // the way back can make the screens active again before this
            // runs, and that fresh unlock must not be locked.
            notifyListeners("privateLock", data: [:])
            privateLiftCover(after: 2.0)
        } else if privateCoverHeld {
            // The screens locked before the app was suspended. Give the web
            // view a moment to draw.
            privateLiftCover(after: 0.2)
        } else {
            // Never left the foreground (Control Center, Face ID): nothing
            // locked, so there is nothing to wait for.
            privateCover?.removeFromSuperview()
            privateCover = nil
        }
    }

    private func privateShowCover() {
        guard privateCover == nil, let window = bridge?.viewController?.view.window else { return }
        let cover = UIView(frame: window.bounds)
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.backgroundColor = .systemBackground
        let icon = UIImageView(image: UIImage(systemName: "lock.fill"))
        icon.tintColor = .secondaryLabel
        icon.contentMode = .scaleAspectFit
        icon.frame = CGRect(x: 0, y: 0, width: 44, height: 44)
        icon.center = CGPoint(x: cover.bounds.midX, y: cover.bounds.midY)
        icon.autoresizingMask = [.flexibleLeftMargin, .flexibleRightMargin,
                                 .flexibleTopMargin, .flexibleBottomMargin]
        cover.addSubview(icon)
        window.addSubview(cover)
        privateCover = cover
    }

    private func privateLiftCover(after delay: TimeInterval) {
        guard let cover = privateCover else { return }
        let lift: () -> Void = { [weak self] in
            // Only this cover, and only in the foreground: the app may have
            // gone back to the background while the delay ran.
            guard let self = self, self.privateCover === cover,
                  UIApplication.shared.applicationState == .active else { return }
            cover.removeFromSuperview()
            self.privateCover = nil
            self.privateCoverHeld = false
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: lift)
    }
}

// The private notes key: one Keychain item, in the app's own access group (no
// group is named, so the widget, the watch and the share extension cannot
// read it), on this device only, and only while a passcode is set. Reading
// the value needs Face ID or the passcode every time. Removing the phone's
// passcode deletes the item; setup then asks for the password again.
private enum PrivateKeyStore {
    private static func base() -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "boomerang.private",
            kSecAttrAccount as String: "key"
        ]
    }

    static func deviceHasPasscode() -> Bool {
        var error: NSError?
        return LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: &error)
    }

    // Is there a key? Asks for attributes only, with interaction refused, so
    // it can never put up a prompt.
    static func exists() -> Bool {
        let context = LAContext()
        context.interactionNotAllowed = true
        var query = base()
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnAttributes as String] = true
        query[kSecUseAuthenticationContext as String] = context
        var out: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &out)
        return status == errSecSuccess || status == errSecInteractionNotAllowed
    }

    static func store(_ key: String) -> OSStatus {
        guard let access = SecAccessControlCreateWithFlags(
            nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .userPresence, nil) else {
            return errSecParam
        }
        SecItemDelete(base() as CFDictionary)
        var query = base()
        query[kSecValueData as String] = Data(key.utf8)
        query[kSecAttrAccessControl as String] = access
        return SecItemAdd(query as CFDictionary, nil)
    }

    static func read(reason: String) -> (String?, OSStatus) {
        let context = LAContext()
        context.localizedReason = reason
        var query = base()
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        query[kSecReturnData as String] = true
        query[kSecUseAuthenticationContext as String] = context
        var out: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &out)
        guard status == errSecSuccess, let data = out as? Data,
              let key = String(data: data, encoding: .utf8) else {
            return (nil, status == errSecSuccess ? errSecDecode : status)
        }
        return (key, status)
    }
}
