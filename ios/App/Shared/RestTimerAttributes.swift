import ActivityKit
import Foundation

/// The rest countdown shown on the Lock Screen and in the Dynamic Island.
/// Compiled into both the app (which starts it) and the widget (which draws it).
@available(iOS 16.1, *)
struct RestTimerAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// When the rest ends. The system counts down to it on its own, so the
        /// app does not need to be running.
        var endsAt: Date
        /// Length of the whole rest in seconds (for the progress bar).
        var total: Int
    }

    /// Exercise name, e.g. "Back Squat".
    var exercise: String
}
