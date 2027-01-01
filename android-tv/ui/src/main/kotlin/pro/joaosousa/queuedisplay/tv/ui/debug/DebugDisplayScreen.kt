package pro.joaosousa.queuedisplay.tv.ui.debug

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import pro.joaosousa.queuedisplay.tv.domain.BuildInfo
import pro.joaosousa.queuedisplay.tv.domain.display.DisplayState
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme

private val Warning = Color(0xFFFFB74D)

/** What the box shows until it is claimed and reads its screen: signing in, or why it can't. */
@Composable
fun DebugDisplayScreen(
    state: DisplayState,
    appName: String,
    buildInfo: BuildInfo,
    modifier: Modifier = Modifier,
) {
    Surface(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().padding(horizontal = 48.dp, vertical = 32.dp)) {
            Text("$appName · ${buildInfo.label}", style = MaterialTheme.typography.titleMedium, color = Muted)
            Spacer(Modifier.height(16.dp))
            when (state) {
                DisplayState.SigningIn -> Text("Signing in…", style = MaterialTheme.typography.headlineMedium)
                is DisplayState.Failed -> {
                    Text("Can't read the display config", style = MaterialTheme.typography.headlineMedium, color = Warning)
                    Text(state.message, style = MaterialTheme.typography.bodyLarge)
                    Text("Retrying in ${state.retryInMillis / 1000} s", style = MaterialTheme.typography.bodyMedium, color = Muted)
                }
                // The pairing screen and the screen's template replace this one (DisplayActivity).
                is DisplayState.Unclaimed, is DisplayState.Claimed -> Unit
            }
        }
    }
}

private val Muted @Composable get() = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.6f)

@Preview(device = "id:tv_1080p")
@Composable
private fun DebugDisplayScreenPreview() {
    QueueDisplayTheme {
        DebugDisplayScreen(
            state = DisplayState.Failed("Offline", 15_000),
            appName = "Queue Display",
            buildInfo = BuildInfo("0.1.0", 1, "debug"),
        )
    }
}
