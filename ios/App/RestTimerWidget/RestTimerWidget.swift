import ActivityKit
import SwiftUI
import WidgetKit

@main
struct RestTimerWidgetBundle: WidgetBundle {
    var body: some Widget {
        RestTimerLiveActivity()
    }
}

private let accent = Color(red: 0.98, green: 0.45, blue: 0.09)   // app orange
private let done = Color(red: 0.13, green: 0.77, blue: 0.37)     // green

struct RestTimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestTimerAttributes.self) { context in
            LockScreenRestView(context: context)
                .activityBackgroundTint(Color.black.opacity(0.85))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(isOver(context) ? "Rest Done" : "Rest", systemImage: "timer")
                        .font(.headline)
                        .foregroundColor(isOver(context) ? done : accent)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Countdown(state: context.state, over: isOver(context))
                        .font(.title2.monospacedDigit().weight(.semibold))
                        .frame(maxWidth: 90, alignment: .trailing)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(isOver(context) ? "Time for your next set: \(context.attributes.exercise)" : context.attributes.exercise)
                            .font(.subheadline)
                            .lineLimit(1)
                        RestProgress(state: context.state, over: isOver(context))
                    }
                }
            } compactLeading: {
                Image(systemName: "timer").foregroundColor(isOver(context) ? done : accent)
            } compactTrailing: {
                Countdown(state: context.state, over: isOver(context))
                    .font(.caption.monospacedDigit().weight(.semibold))
                    .frame(width: 42)
            } minimal: {
                Image(systemName: "timer").foregroundColor(isOver(context) ? done : accent)
            }
            .keylineTint(accent)
        }
    }
}

private func isOver(_ context: ActivityViewContext<RestTimerAttributes>) -> Bool {
    context.isStale || context.state.endsAt <= Date()
}

private func range(_ state: RestTimerAttributes.ContentState) -> ClosedRange<Date> {
    let start = state.endsAt.addingTimeInterval(-Double(state.total))
    return min(start, state.endsAt)...state.endsAt
}

/// Counts down by itself (drawn by the system), then shows "GO".
struct Countdown: View {
    let state: RestTimerAttributes.ContentState
    let over: Bool
    var body: some View {
        if over {
            Text("GO").foregroundColor(done)
        } else {
            Text(timerInterval: range(state), countsDown: true)
                .multilineTextAlignment(.trailing)
                .foregroundColor(.white)
        }
    }
}

struct RestProgress: View {
    let state: RestTimerAttributes.ContentState
    let over: Bool
    var body: some View {
        if over {
            ProgressView(value: 1).tint(done)
        } else {
            ProgressView(timerInterval: range(state), countsDown: true) { EmptyView() } currentValueLabel: { EmptyView() }
                .tint(accent)
        }
    }
}

struct LockScreenRestView: View {
    let context: ActivityViewContext<RestTimerAttributes>
    var body: some View {
        let over = isOver(context)
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Label(over ? "Rest Done" : "Resting", systemImage: "timer")
                        .font(.headline)
                        .foregroundColor(over ? done : accent)
                    Text(over ? "Time for your next set: \(context.attributes.exercise)" : context.attributes.exercise)
                        .font(.subheadline)
                        .foregroundColor(.white.opacity(0.8))
                        .lineLimit(1)
                }
                Spacer()
                Countdown(state: context.state, over: over)
                    .font(.system(size: 34, weight: .bold).monospacedDigit())
                    .frame(maxWidth: 120, alignment: .trailing)
            }
            RestProgress(state: context.state, over: over)
        }
        .padding(16)
    }
}
