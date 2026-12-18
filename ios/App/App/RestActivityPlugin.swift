import Foundation
import Capacitor
import ActivityKit

/// Starts, moves and ends the rest countdown on the Lock Screen / Dynamic Island.
/// Called from the web code as the "RestActivity" plugin. Needs iOS 16.2+;
/// on older versions every call resolves without doing anything.
@objc(RestActivityPlugin)
public class RestActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RestActivityPlugin"
    public let jsName = "RestActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    @objc func isAvailable(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            call.resolve(["available": ActivityAuthorizationInfo().areActivitiesEnabled])
        } else {
            call.resolve(["available": false])
        }
    }

    /// { endsAt: epoch ms, total: seconds, label: exercise name }
    /// Updates the countdown already showing for the same exercise, otherwise
    /// replaces whatever is showing.
    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(["started": false]); return }
        guard let endsAtMs = call.getDouble("endsAt") else { call.reject("endsAt is required"); return }
        let endsAt = Date(timeIntervalSince1970: endsAtMs / 1000)
        let total = max(1, call.getInt("total") ?? 90)
        let label = call.getString("label") ?? "Rest"
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { call.resolve(["started": false]); return }

        let content = ActivityContent(
            state: RestTimerAttributes.ContentState(endsAt: endsAt, total: total),
            staleDate: endsAt
        )
        Task {
            let running = Activity<RestTimerAttributes>.activities
            if let same = running.first(where: { $0.attributes.exercise == label && $0.activityState == .active }) {
                await same.update(content)
                for other in running where other.id != same.id {
                    await other.end(nil, dismissalPolicy: .immediate)
                }
                call.resolve(["started": true])
                return
            }
            for other in running {
                await other.end(nil, dismissalPolicy: .immediate)
            }
            do {
                _ = try Activity.request(attributes: RestTimerAttributes(exercise: label), content: content, pushType: nil)
                call.resolve(["started": true])
            } catch {
                call.resolve(["started": false, "error": error.localizedDescription])
            }
        }
    }

    /// { after?: seconds } — 0 or missing removes it now; otherwise it stays
    /// (showing "Rest Done") for that long first.
    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { call.resolve(); return }
        let after = call.getDouble("after") ?? 0
        let policy: ActivityUIDismissalPolicy = after > 0 ? .after(Date().addingTimeInterval(after)) : .immediate
        Task {
            for activity in Activity<RestTimerAttributes>.activities {
                await activity.end(nil, dismissalPolicy: policy)
            }
            call.resolve()
        }
    }
}
